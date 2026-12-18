-- Fase 1. Reserva identificadores de inicio de sesión y prepara una puerta de autorización de solo lectura.
-- La conexión administrativa de producción se aprovisiona por separado, sin roles heredados ni credenciales en Git.
DO $entorno$
BEGIN
  IF current_database() IN ('fastrestaurant_v2_test', 'fastrestaurant_v2_dev')
     AND current_user = 'fastrestaurant_v2_app'
     AND session_user = 'fastrestaurant_v2_app' THEN
    RETURN;
  END IF;

  IF current_database() <> 'fastrestaurant_v2_prod'
     OR current_user <> 'fastrestaurant_v2_owner'
     OR session_user <> 'fastrestaurant_v2_migrator' THEN
    RAISE EXCEPTION 'Destino o ejecutor de gestión de usuarios no autorizado' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles AS rol
    WHERE rol.rolname = 'fastrestaurant_v2_users_api'
      AND rol.rolcanlogin AND NOT rol.rolinherit AND NOT rol.rolsuper
      AND NOT rol.rolcreaterole AND NOT rol.rolcreatedb AND NOT rol.rolreplication AND NOT rol.rolbypassrls
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members AS membresia
        WHERE membresia.member = rol.oid OR membresia.roleid = rol.oid
      )
      AND NOT pg_catalog.has_database_privilege(rol.oid, current_database(), 'CREATE,TEMP')
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_namespace AS espacio
        WHERE espacio.nspname !~ '^pg_' AND espacio.nspname <> 'information_schema'
          AND pg_catalog.has_schema_privilege(rol.oid, espacio.oid, 'CREATE')
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_class AS objeto
        JOIN pg_catalog.pg_namespace AS espacio ON espacio.oid = objeto.relnamespace
        WHERE espacio.nspname !~ '^pg_' AND espacio.nspname <> 'information_schema'
          AND CASE
            WHEN objeto.relkind = 'S' THEN
              pg_catalog.has_sequence_privilege(rol.oid, objeto.oid, 'USAGE,SELECT,UPDATE')
            WHEN objeto.relkind IN ('r', 'p', 'v', 'm', 'f') THEN
              pg_catalog.has_table_privilege(rol.oid, objeto.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
              OR pg_catalog.has_any_column_privilege(rol.oid, objeto.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
            ELSE false
          END
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_proc AS rutina
        JOIN pg_catalog.pg_namespace AS espacio ON espacio.oid = rutina.pronamespace
        WHERE espacio.nspname !~ '^pg_' AND espacio.nspname <> 'information_schema'
          AND pg_catalog.has_function_privilege(rol.oid, rutina.oid, 'EXECUTE')
      )
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_database WHERE datdba = rol.oid)
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspowner = rol.oid)
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relowner = rol.oid)
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proowner = rol.oid)
  ) THEN
    RAISE EXCEPTION 'La conexión administrativa dedicada no cumple la política de privilegios mínimos'
      USING ERRCODE = '42501';
  END IF;
END;
$entorno$;

-- Evita que una escritura introduzca una colisión entre la verificación y la activación del registro.
LOCK TABLE public.usuarios IN SHARE ROW EXCLUSIVE MODE;

DO $identificadores$
BEGIN
  -- El login vigente recorta la entrada y compara con lower(). No se corrigen datos históricos aquí.
  IF EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE nombre_usuario IS DISTINCT FROM pg_catalog.btrim(nombre_usuario)
      OR (correo IS NOT NULL AND (correo = '' OR correo IS DISTINCT FROM pg_catalog.btrim(correo)))
  ) THEN
    RAISE EXCEPTION 'Hay identificadores de acceso que requieren revisión previa' USING ERRCODE = '23514';
  END IF;
END;
$identificadores$;

-- Un mismo usuario puede tener el mismo alias en ambos campos. Dos usuarios nunca pueden compartirlo,
-- incluso entre empresas o cuando uno esté inactivo, porque el login busca por nombre o correo globalmente.
CREATE TABLE public.identificadores_acceso_usuario (
  identificador text PRIMARY KEY,
  empresa_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios (empresa_id, id) ON DELETE RESTRICT,
  CHECK (identificador <> '' AND identificador = pg_catalog.lower(pg_catalog.btrim(identificador)))
);

CREATE INDEX identificadores_acceso_por_usuario
  ON public.identificadores_acceso_usuario (empresa_id, usuario_id);

REVOKE ALL ON public.identificadores_acceso_usuario FROM PUBLIC;

-- Una colisión aborta la migración con un mensaje sin nombres ni correos.
DO $reservar$
BEGIN
  INSERT INTO public.identificadores_acceso_usuario (identificador, empresa_id, usuario_id)
  SELECT DISTINCT pg_catalog.lower(alias.valor), usuario.empresa_id, usuario.id
  FROM public.usuarios AS usuario
  CROSS JOIN LATERAL (VALUES (usuario.nombre_usuario), (usuario.correo)) AS alias(valor)
  WHERE alias.valor IS NOT NULL;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Hay identificadores de acceso duplicados; no se modificaron las cuentas'
      USING ERRCODE = '23505';
END;
$reservar$;

CREATE FUNCTION public.reservar_identificadores_de_usuario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $reservar_usuario$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'usuarios'
     OR TG_LEVEL <> 'ROW' OR TG_WHEN <> 'AFTER' OR TG_OP NOT IN ('INSERT', 'UPDATE') THEN
    RAISE EXCEPTION 'Origen de reserva de identificadores inválido' USING ERRCODE = '42501';
  END IF;

  IF NEW.nombre_usuario IS DISTINCT FROM pg_catalog.btrim(NEW.nombre_usuario)
     OR (NEW.correo IS NOT NULL AND (NEW.correo = '' OR NEW.correo IS DISTINCT FROM pg_catalog.btrim(NEW.correo))) THEN
    RAISE EXCEPTION 'Identificador de acceso no normalizado' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.nombre_usuario IS NOT DISTINCT FROM OLD.nombre_usuario
       AND NEW.correo IS NOT DISTINCT FROM OLD.correo THEN
      RETURN NEW;
    END IF;
    DELETE FROM public.identificadores_acceso_usuario
    WHERE empresa_id = OLD.empresa_id AND usuario_id = OLD.id;
  END IF;

  INSERT INTO public.identificadores_acceso_usuario (identificador, empresa_id, usuario_id)
  SELECT DISTINCT pg_catalog.lower(alias.valor), NEW.empresa_id, NEW.id
  FROM (VALUES (NEW.nombre_usuario), (NEW.correo)) AS alias(valor)
  WHERE alias.valor IS NOT NULL;

  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'El identificador de acceso ya está en uso' USING ERRCODE = '23505';
END;
$reservar_usuario$;

REVOKE ALL ON FUNCTION public.reservar_identificadores_de_usuario() FROM PUBLIC;

CREATE TRIGGER reservar_identificadores_de_usuario
AFTER INSERT OR UPDATE OF nombre_usuario, correo ON public.usuarios
FOR EACH ROW EXECUTE FUNCTION public.reservar_identificadores_de_usuario();

-- El catálogo es reutilizable. No contiene asignaciones ni cambia los permisos de ningún usuario.
CREATE TABLE public.permisos_gestion_usuarios (
  codigo text PRIMARY KEY,
  descripcion text NOT NULL
);

REVOKE ALL ON public.permisos_gestion_usuarios FROM PUBLIC;

INSERT INTO public.permisos_gestion_usuarios (codigo, descripcion) VALUES
  ('usuarios.ver', 'Consultar el personal dentro del ámbito administrativo.'),
  ('usuarios.crear', 'Crear cuentas de personal.'),
  ('usuarios.editar', 'Editar perfiles de personal.'),
  ('usuarios.asignar', 'Asignar roles y sucursales autorizados.'),
  ('usuarios.cambiar_estado', 'Activar o desactivar cuentas de personal.'),
  ('usuarios.restablecer_credencial', 'Iniciar el restablecimiento de credenciales.'),
  ('usuarios.revocar_sesiones', 'Revocar sesiones dentro del ámbito administrativo.'),
  ('usuarios.ver_auditoria', 'Consultar actividad administrativa dentro del ámbito.');

INSERT INTO public.permisos (empresa_id, codigo, descripcion)
SELECT empresa.id, permiso.codigo, permiso.descripcion
FROM public.empresas AS empresa
CROSS JOIN public.permisos_gestion_usuarios AS permiso
ON CONFLICT (empresa_id, codigo) DO NOTHING;

-- El token original se comprueba y se resume dentro de PostgreSQL.
-- El resultado solo contiene el actor autenticado y el ámbito de una sucursal.
CREATE FUNCTION public.autorizar_gestion_usuarios(
  token_original text,
  sucursal_objetivo uuid,
  permiso_requerido text
)
RETURNS TABLE (sesion_id uuid, empresa_id uuid, sucursal_id uuid, usuario_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $autorizar$
BEGIN
  IF session_user <> 'fastrestaurant_v2_users_api'
     OR token_original IS NULL OR token_original !~ '^[0-9a-f]{64}$'
     OR sucursal_objetivo IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.permisos_gestion_usuarios AS permiso
       WHERE permiso.codigo = permiso_requerido
     ) THEN
    RAISE EXCEPTION 'Acceso administrativo no autorizado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT sesion.id, sesion.empresa_id, sesion.sucursal_id, sesion.usuario_id
  FROM public.sesiones_usuario AS sesion
  JOIN public.empresas AS empresa ON empresa.id = sesion.empresa_id AND empresa.activa
  WHERE sesion.hash_token = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(token_original, 'UTF8')), 'hex')
    AND sesion.revocada_en IS NULL
    AND sesion.expira_en > pg_catalog.clock_timestamp()
    AND sesion.sucursal_id = sucursal_objetivo
    AND public.usuario_tiene_permiso(sesion.empresa_id, sesion.sucursal_id, sesion.usuario_id, permiso_requerido);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acceso administrativo no autorizado' USING ERRCODE = '42501';
  END IF;
END;
$autorizar$;

REVOKE ALL ON FUNCTION public.autorizar_gestion_usuarios(text, uuid, text) FROM PUBLIC;

DO $accesos$
BEGIN
  IF current_database() = 'fastrestaurant_v2_prod' THEN
    GRANT CONNECT ON DATABASE fastrestaurant_v2_prod TO fastrestaurant_v2_users_api;
    GRANT USAGE ON SCHEMA public TO fastrestaurant_v2_users_api;
    GRANT EXECUTE ON FUNCTION public.autorizar_gestion_usuarios(text, uuid, text)
      TO fastrestaurant_v2_users_api;
    GRANT SELECT ON public.permisos_gestion_usuarios, public.identificadores_acceso_usuario
      TO fastrestaurant_v2_backup;
  END IF;
END;
$accesos$;
