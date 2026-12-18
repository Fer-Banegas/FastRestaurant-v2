-- Fase 3. Las asignaciones son históricas y el alta continúa bloqueada.
DO $entorno$
BEGIN
  IF current_database() IN ('fastrestaurant_v2_test', 'fastrestaurant_v2_dev')
     AND current_user = 'fastrestaurant_v2_app' AND session_user = current_user THEN
    RETURN;
  END IF;
  IF current_database() <> 'fastrestaurant_v2_prod'
     OR current_user <> 'fastrestaurant_v2_owner'
     OR session_user <> 'fastrestaurant_v2_migrator' THEN
    RAISE EXCEPTION 'Destino administrativo no autorizado' USING ERRCODE = '42501';
  END IF;
END;
$entorno$;

ALTER TABLE public.usuarios_pendientes_alta ADD COLUMN preparado_en timestamptz;

CREATE FUNCTION public.puede_delegar_rol_usuario(empresa uuid, sucursal uuid, actor uuid, rol uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $delegar$
  SELECT EXISTS (SELECT 1 FROM public.roles AS dato WHERE dato.empresa_id = empresa AND dato.id = rol)
    AND NOT EXISTS (
      SELECT 1
      FROM public.roles_permisos AS asignacion
      JOIN public.permisos AS permiso ON permiso.empresa_id = asignacion.empresa_id AND permiso.id = asignacion.permiso_id
      WHERE asignacion.empresa_id = empresa AND asignacion.rol_id = rol AND (
        NOT public.usuario_tiene_permiso(empresa, sucursal, actor, permiso.codigo)
        OR (permiso.codigo LIKE 'usuarios.%'
          AND NOT public.usuario_tiene_permiso(empresa, sucursal, actor, 'usuarios.cambiar_estado'))
      )
    )
$delegar$;

-- El acceso administrativo recuperable requiere poder iniciar sesión y administrar la sucursal.
CREATE FUNCTION public.es_administrador_valido_usuario(empresa uuid, sucursal uuid, objetivo uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $administrador$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios AS usuario
    WHERE usuario.empresa_id = empresa AND usuario.id = objetivo AND usuario.activo
      AND usuario.hash_contrasena ~ '^scrypt\$131072\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$'
      AND NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY['dashboard.ver','usuarios.ver','usuarios.asignar','usuarios.cambiar_estado']) AS requerido(codigo)
        WHERE NOT public.usuario_tiene_permiso(empresa, sucursal, objetivo, requerido.codigo)
      )
  )
$administrador$;

-- También permite consultar una asignación histórica de la misma sucursal para restablecerla.
CREATE FUNCTION public.consultar_acceso_gestion_usuario(token text, sucursal uuid, objetivo uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET TimeZone = 'UTC'
AS $consultar$
DECLARE
  contexto record;
  resultado jsonb;
BEGIN
  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, 'usuarios.ver');
  SELECT public.ficha_gestion_usuario(usuario, alta.usuario_id IS NOT NULL)
    || jsonb_build_object(
      'sucursal_id', sucursal,
      'roles', coalesce((SELECT jsonb_agg(acceso.rol_id ORDER BY acceso.rol_id)
        FROM public.usuarios_sucursales_roles AS acceso
        WHERE acceso.empresa_id = contexto.empresa_id AND acceso.sucursal_id = sucursal
          AND acceso.usuario_id = objetivo AND acceso.activo), '[]'::jsonb),
      'activacion_preparada', alta.preparado_en IS NOT NULL
    ) INTO resultado
  FROM public.usuarios AS usuario
  LEFT JOIN public.usuarios_pendientes_alta AS alta ON alta.usuario_id = usuario.id AND alta.sucursal_id = sucursal
  WHERE usuario.empresa_id = contexto.empresa_id AND usuario.id = objetivo AND (
    alta.usuario_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.usuarios_sucursales_roles AS acceso
      WHERE acceso.empresa_id = contexto.empresa_id AND acceso.sucursal_id = sucursal AND acceso.usuario_id = objetivo
    )
  );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no disponible' USING ERRCODE = 'P0002';
  END IF;
  RETURN resultado;
END;
$consultar$;

CREATE FUNCTION public.modificar_acceso_gestion_usuario(
  token text, sucursal uuid, objetivo uuid, version text, operacion text, roles uuid[]
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET TimeZone = 'UTC'
AS $modificar$
DECLARE
  contexto record;
  usuario public.usuarios;
  permiso text;
  era_administrador boolean;
  retirados integer := 0;
  preparados integer;
  rol_elegido uuid;
  roles_anteriores uuid[];
  actor_anterior text := current_setting('app.usuario_id', true);
  sesion_anterior text := current_setting('app.sesion_id', true);
  motivo_anterior text := current_setting('app.motivo', true);
  ip_anterior text := current_setting('app.ip', true);
  operacion_anterior text := current_setting('app.clave_operacion', true);
BEGIN
  IF operacion IN ('asignar_roles','retirar_sucursal') THEN
    permiso := 'usuarios.asignar';
  ELSIF operacion IN ('preparar_activacion','desactivar') THEN
    permiso := 'usuarios.cambiar_estado';
  ELSE
    RAISE EXCEPTION 'Operación administrativa no válida' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, permiso);
  IF objetivo IS NULL OR objetivo = contexto.usuario_id THEN
    RAISE EXCEPTION 'Operación sobre la propia cuenta no permitida' USING ERRCODE = '42501';
  END IF;

  IF operacion = 'asignar_roles' THEN
    IF roles IS NULL OR cardinality(roles) NOT BETWEEN 1 AND 50
       OR (SELECT count(DISTINCT elegido) FROM unnest(roles) AS elegido) <> cardinality(roles) THEN
      RAISE EXCEPTION 'Lista de roles no válida' USING ERRCODE = '22023';
    END IF;
  ELSIF roles IS NOT NULL THEN
    RAISE EXCEPTION 'La operación no admite una lista de roles' USING ERRCODE = '22023';
  END IF;

  -- Serializa las reducciones de acceso de una misma empresa. Se requiere una instantánea
  -- nueva tras la espera para que dos administradores no puedan retirarse mutuamente.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Aislamiento de transacción no admitido' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(contexto.empresa_id::text, 38));
  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, permiso);

  SELECT ficha.* INTO usuario
    FROM public.usuarios AS ficha
    WHERE ficha.empresa_id = contexto.empresa_id AND ficha.id = objetivo
      AND (
        EXISTS (SELECT 1 FROM public.usuarios_pendientes_alta AS alta
          WHERE alta.empresa_id = contexto.empresa_id AND alta.sucursal_id = sucursal AND alta.usuario_id = objetivo)
        OR EXISTS (SELECT 1 FROM public.usuarios_sucursales_roles AS acceso
          WHERE acceso.empresa_id = contexto.empresa_id AND acceso.sucursal_id = sucursal AND acceso.usuario_id = objetivo)
      )
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no disponible' USING ERRCODE = 'P0002';
  END IF;
  IF version IS DISTINCT FROM usuario.actualizado_en::text THEN
    RAISE EXCEPTION 'La ficha cambió desde su consulta' USING ERRCODE = '40001';
  END IF;

  IF operacion = 'desactivar' AND EXISTS (
    SELECT 1 FROM public.usuarios_sucursales_roles AS asignacion
    WHERE asignacion.empresa_id = contexto.empresa_id AND asignacion.usuario_id = objetivo
      AND asignacion.sucursal_id <> sucursal AND asignacion.activo
  ) THEN
    RAISE EXCEPTION 'La cuenta tiene acceso fuera del ámbito autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(array_agg(asignacion.rol_id), ARRAY[]::uuid[]) INTO roles_anteriores
    FROM public.usuarios_sucursales_roles AS asignacion
    WHERE asignacion.empresa_id = contexto.empresa_id AND asignacion.sucursal_id = sucursal
      AND asignacion.usuario_id = objetivo AND asignacion.activo;

  FOREACH rol_elegido IN ARRAY roles_anteriores || coalesce(roles, ARRAY[]::uuid[]) LOOP
    IF NOT public.puede_delegar_rol_usuario(contexto.empresa_id, sucursal, contexto.usuario_id, rol_elegido) THEN
      RAISE EXCEPTION 'Rol fuera del alcance de delegación' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF operacion = 'asignar_roles' AND EXISTS (
    SELECT 1 FROM unnest(roles) AS elegido(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.roles AS dato WHERE dato.id = elegido.id AND dato.empresa_id = contexto.empresa_id AND dato.activo
    )
  ) THEN
    RAISE EXCEPTION 'Rol no disponible' USING ERRCODE = '42501';
  END IF;

  era_administrador := public.es_administrador_valido_usuario(contexto.empresa_id, sucursal, objetivo);
  PERFORM set_config('app.usuario_id', contexto.usuario_id::text, true);
  PERFORM set_config('app.sesion_id', contexto.sesion_id::text, true);
  PERFORM set_config('app.motivo', 'usuarios.' || operacion, true);
  PERFORM set_config('app.ip', '', true);
  PERFORM set_config('app.clave_operacion', '', true);

  IF operacion IN ('asignar_roles','retirar_sucursal') THEN
    UPDATE public.usuarios_sucursales_roles AS asignacion
       SET activo = false, actualizado_en = clock_timestamp()
     WHERE asignacion.empresa_id = contexto.empresa_id AND asignacion.sucursal_id = sucursal
       AND asignacion.usuario_id = objetivo AND asignacion.activo
       AND NOT (asignacion.rol_id = ANY(coalesce(roles, ARRAY[]::uuid[])));
    GET DIAGNOSTICS retirados = ROW_COUNT;

    IF operacion = 'asignar_roles' THEN
      INSERT INTO public.usuarios_sucursales_roles AS asignacion (empresa_id, sucursal_id, usuario_id, rol_id)
        SELECT contexto.empresa_id, sucursal, objetivo, elegido.id FROM unnest(roles) AS elegido(id)
        ON CONFLICT (empresa_id, sucursal_id, usuario_id, rol_id)
          DO UPDATE SET activo = true, actualizado_en = clock_timestamp() WHERE NOT asignacion.activo;
    END IF;
  ELSIF operacion = 'preparar_activacion' THEN
    -- Aún se necesita una credencial inicial segura. Preparar jamás cambia usuarios.activo.
    IF usuario.activo OR NOT EXISTS (
      SELECT 1 FROM public.roles AS rol
      JOIN public.roles_permisos AS asignacion ON asignacion.empresa_id = rol.empresa_id AND asignacion.rol_id = rol.id
      JOIN public.permisos AS permiso_rol ON permiso_rol.empresa_id = asignacion.empresa_id AND permiso_rol.id = asignacion.permiso_id
      WHERE rol.empresa_id = contexto.empresa_id AND rol.id = ANY(roles_anteriores) AND rol.activo
        AND permiso_rol.codigo = 'dashboard.ver'
    ) THEN
      RAISE EXCEPTION 'El alta requiere una asignación vigente con acceso al inicio' USING ERRCODE = '22023';
    END IF;
    UPDATE public.usuarios_pendientes_alta AS alta SET preparado_en = clock_timestamp()
      WHERE alta.usuario_id = objetivo AND alta.empresa_id = contexto.empresa_id AND alta.sucursal_id = sucursal;
    GET DIAGNOSTICS preparados = ROW_COUNT;
    IF preparados <> 1 THEN
      RAISE EXCEPTION 'La cuenta no tiene un alta pendiente en esta sucursal' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF operacion <> 'preparar_activacion' THEN
    UPDATE public.usuarios_pendientes_alta AS alta SET preparado_en = NULL
      WHERE alta.usuario_id = objetivo AND alta.empresa_id = contexto.empresa_id AND alta.sucursal_id = sucursal
        AND alta.preparado_en IS NOT NULL;
  END IF;

  UPDATE public.usuarios AS ficha SET
    activo = CASE WHEN operacion = 'desactivar' THEN false ELSE ficha.activo END,
    actualizado_en = clock_timestamp()
    WHERE ficha.empresa_id = contexto.empresa_id AND ficha.id = objetivo
    RETURNING ficha.* INTO usuario;

  IF era_administrador AND NOT EXISTS (
    SELECT 1 FROM public.usuarios_sucursales_roles AS acceso
    WHERE acceso.empresa_id = contexto.empresa_id AND acceso.sucursal_id = sucursal AND acceso.activo
      AND public.es_administrador_valido_usuario(contexto.empresa_id, sucursal, acceso.usuario_id)
  ) THEN
    RAISE EXCEPTION 'Debe quedar un acceso administrativo válido en la sucursal' USING ERRCODE = 'P0038';
  END IF;

  -- Los cambios efectivos de roles exigen una sesión nueva en esta sucursal.
  IF retirados > 0 OR operacion = 'desactivar'
     OR (operacion = 'asignar_roles' AND NOT (roles <@ roles_anteriores)) THEN
    UPDATE public.sesiones_usuario AS sesion SET revocada_en = clock_timestamp()
      WHERE sesion.empresa_id = contexto.empresa_id AND sesion.sucursal_id = sucursal
        AND sesion.usuario_id = objetivo AND sesion.revocada_en IS NULL;
  END IF;

  PERFORM set_config('app.usuario_id', coalesce(actor_anterior, ''), true);
  PERFORM set_config('app.sesion_id', coalesce(sesion_anterior, ''), true);
  PERFORM set_config('app.motivo', coalesce(motivo_anterior, ''), true);
  PERFORM set_config('app.ip', coalesce(ip_anterior, ''), true);
  PERFORM set_config('app.clave_operacion', coalesce(operacion_anterior, ''), true);

  RETURN public.ficha_gestion_usuario(usuario,
    EXISTS (SELECT 1 FROM public.usuarios_pendientes_alta AS alta WHERE alta.usuario_id = objetivo)
  ) || jsonb_build_object('sucursal_id', sucursal,
                          'roles', CASE WHEN operacion = 'asignar_roles' THEN roles
                                        WHEN operacion = 'retirar_sucursal' THEN ARRAY[]::uuid[] ELSE roles_anteriores END,
                          'activacion_preparada', operacion = 'preparar_activacion');
END;
$modificar$;

-- La creación de sesión y el retiro se ordenan mediante la misma fila de usuario.
-- Si el retiro ganó el bloqueo, el ingreso vuelve a comprobar el acceso efectivo.
CREATE FUNCTION public.verificar_acceso_al_abrir_sesion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $sesion$
BEGIN
  IF session_user <> 'fastrestaurant_v2_app' THEN
    RETURN NEW;
  END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Aislamiento de apertura de sesión no admitido' USING ERRCODE = '22023';
  END IF;
  PERFORM usuario.id FROM public.usuarios AS usuario
    WHERE usuario.id = NEW.usuario_id AND usuario.empresa_id = NEW.empresa_id
    FOR SHARE;
  IF NOT public.usuario_tiene_permiso(NEW.empresa_id, NEW.sucursal_id, NEW.usuario_id, 'dashboard.ver') THEN
    RAISE EXCEPTION 'El acceso cambió antes de abrir la sesión' USING ERRCODE = 'P0039';
  END IF;
  RETURN NEW;
END;
$sesion$;

CREATE TRIGGER verificar_acceso_al_abrir_sesion
  BEFORE INSERT ON public.sesiones_usuario
  FOR EACH ROW EXECUTE FUNCTION public.verificar_acceso_al_abrir_sesion();

REVOKE ALL ON FUNCTION public.verificar_acceso_al_abrir_sesion(),
  public.puede_delegar_rol_usuario(uuid, uuid, uuid, uuid),
  public.es_administrador_valido_usuario(uuid, uuid, uuid),
  public.consultar_acceso_gestion_usuario(text, uuid, uuid),
  public.modificar_acceso_gestion_usuario(text, uuid, uuid, text, text, uuid[]) FROM PUBLIC;

DO $accesos$
BEGIN
  IF current_database() = 'fastrestaurant_v2_prod' THEN
    GRANT EXECUTE ON FUNCTION public.consultar_acceso_gestion_usuario(text, uuid, uuid),
      public.modificar_acceso_gestion_usuario(text, uuid, uuid, text, text, uuid[])
      TO fastrestaurant_v2_users_api;
  END IF;
END;
$accesos$;
