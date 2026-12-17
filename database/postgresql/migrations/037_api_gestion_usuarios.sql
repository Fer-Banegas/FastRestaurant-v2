-- Fase 2. Las altas quedan inactivas y asociadas a la sucursal de preparación.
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

CREATE TABLE public.usuarios_pendientes_alta (
  usuario_id uuid PRIMARY KEY,
  empresa_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios (empresa_id, id),
  FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales (empresa_id, id)
);

-- Una ficha es visible por una asignación de la sucursal o por un alta preparada allí.
CREATE FUNCTION public.usuarios_visibles_gestion(empresa uuid, sucursal uuid)
RETURNS TABLE (id uuid)
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $visibles$
  SELECT asignacion.usuario_id FROM public.usuarios_sucursales_roles AS asignacion
  JOIN public.roles AS rol ON rol.empresa_id = asignacion.empresa_id AND rol.id = asignacion.rol_id
  WHERE asignacion.empresa_id = empresa AND asignacion.sucursal_id = sucursal
    AND asignacion.activo AND rol.activo
  UNION
  SELECT pendiente.usuario_id FROM public.usuarios_pendientes_alta AS pendiente
  WHERE pendiente.empresa_id = empresa AND pendiente.sucursal_id = sucursal
$visibles$;

-- Proyección explícita que comparte lista, detalle y respuesta de escritura.
CREATE FUNCTION public.ficha_gestion_usuario(usuario public.usuarios, pendiente boolean)
RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $ficha$
  SELECT jsonb_build_object(
    'id', usuario.id, 'nombre_usuario', usuario.nombre_usuario,
    'nombre_completo', usuario.nombre_completo, 'correo', usuario.correo,
    'telefono', usuario.telefono, 'activo', usuario.activo,
    'pendiente_alta', pendiente, 'version', usuario.actualizado_en::text
  )
$ficha$;

CREATE FUNCTION public.consultar_gestion_usuarios(token text, sucursal uuid, consulta text, objetivo uuid, pagina integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET TimeZone = 'UTC'
AS $consultar$
DECLARE
  contexto record;
  resultado jsonb;
  -- Se lee una fila adicional para saber si hay otra página sin contar todo el padrón.
  tamano_pagina constant integer := 25;
BEGIN
  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, 'usuarios.ver');

  IF consulta = 'sucursales' THEN
    SELECT jsonb_build_array(jsonb_build_object('id', sede.id, 'codigo', sede.codigo, 'nombre', sede.nombre))
      INTO resultado FROM public.sucursales AS sede
      WHERE sede.empresa_id = contexto.empresa_id AND sede.id = contexto.sucursal_id AND sede.activa;
    RETURN coalesce(resultado, '[]'::jsonb);
  END IF;

  IF consulta = 'roles' THEN
    -- Solo muestra roles activos cuyos permisos tiene el actor en su sucursal.
    SELECT jsonb_agg(jsonb_build_object('id', rol.id, 'codigo', rol.codigo, 'nombre', rol.nombre)
                     ORDER BY rol.nombre, rol.id)
      INTO resultado FROM public.roles AS rol
      WHERE rol.empresa_id = contexto.empresa_id AND rol.activo
        AND NOT EXISTS (
          SELECT 1 FROM public.roles_permisos AS asignacion
          JOIN public.permisos AS permiso ON permiso.empresa_id = asignacion.empresa_id AND permiso.id = asignacion.permiso_id
          WHERE asignacion.empresa_id = rol.empresa_id AND asignacion.rol_id = rol.id
            AND NOT public.usuario_tiene_permiso(contexto.empresa_id, contexto.sucursal_id, contexto.usuario_id, permiso.codigo)
        );
    RETURN coalesce(resultado, '[]'::jsonb);
  END IF;

  IF consulta = 'detalle' THEN
    SELECT public.ficha_gestion_usuario(usuario, pendiente.usuario_id IS NOT NULL) INTO resultado
      FROM public.usuarios_visibles_gestion(contexto.empresa_id, contexto.sucursal_id) AS visible
      JOIN public.usuarios AS usuario ON usuario.id = visible.id AND usuario.empresa_id = contexto.empresa_id
      LEFT JOIN public.usuarios_pendientes_alta AS pendiente ON pendiente.usuario_id = usuario.id
      WHERE usuario.id = objetivo;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Usuario no disponible' USING ERRCODE = 'P0002';
    END IF;
    RETURN resultado;
  END IF;

  IF consulta IS DISTINCT FROM 'lista' OR pagina IS NULL OR pagina NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'Consulta administrativa no válida' USING ERRCODE = '22023';
  END IF;

  WITH seleccion AS (
    SELECT usuario.nombre_completo, usuario.id,
           public.ficha_gestion_usuario(usuario, pendiente.usuario_id IS NOT NULL) AS ficha
    FROM public.usuarios_visibles_gestion(contexto.empresa_id, contexto.sucursal_id) AS visible
    JOIN public.usuarios AS usuario ON usuario.id = visible.id AND usuario.empresa_id = contexto.empresa_id
    LEFT JOIN public.usuarios_pendientes_alta AS pendiente ON pendiente.usuario_id = usuario.id
    ORDER BY usuario.nombre_completo, usuario.id
    LIMIT tamano_pagina + 1 OFFSET (pagina - 1) * tamano_pagina
  ), numerada AS (
    SELECT ficha, row_number() OVER (ORDER BY nombre_completo, id) AS posicion FROM seleccion
  )
  SELECT jsonb_build_object(
    'usuarios', coalesce(jsonb_agg(ficha ORDER BY posicion) FILTER (WHERE posicion <= tamano_pagina), '[]'::jsonb),
    'pagina', pagina, 'hay_mas', count(*) > tamano_pagina
  ) INTO resultado FROM numerada;

  RETURN resultado;
END;
$consultar$;

CREATE FUNCTION public.guardar_gestion_usuario(token text, sucursal uuid, objetivo uuid, version text, datos jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET TimeZone = 'UTC'
AS $guardar$
DECLARE
  contexto record;
  usuario public.usuarios;
  pendiente boolean := true;
  permiso text := 'usuarios.crear';
  nombre text;
  identificador text;
  correo_normalizado text;
  telefono_normalizado text;
  actor_anterior text := current_setting('app.usuario_id', true);
  sesion_anterior text := current_setting('app.sesion_id', true);
  motivo_anterior text := current_setting('app.motivo', true);
  ip_anterior text := current_setting('app.ip', true);
  operacion_anterior text := current_setting('app.clave_operacion', true);
BEGIN
  IF objetivo IS NOT NULL THEN
    permiso := 'usuarios.editar';
  END IF;
  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, permiso);

  IF jsonb_typeof(datos) IS DISTINCT FROM 'object' OR datos = '{}'::jsonb THEN
    RAISE EXCEPTION 'Datos administrativos no válidos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_each(datos) AS campo(clave, valor)
    WHERE campo.clave NOT IN ('nombre_completo', 'nombre_usuario', 'correo', 'telefono')
       OR (jsonb_typeof(campo.valor) <> 'string'
           AND NOT (campo.clave IN ('correo', 'telefono') AND campo.valor = 'null'::jsonb))
  ) THEN
    RAISE EXCEPTION 'Datos administrativos no válidos' USING ERRCODE = '22023';
  END IF;

  IF objetivo IS NOT NULL THEN
    SELECT existente.* INTO usuario FROM public.usuarios AS existente
      WHERE existente.id = objetivo AND existente.empresa_id = contexto.empresa_id
        AND EXISTS (SELECT 1 FROM public.usuarios_visibles_gestion(contexto.empresa_id, contexto.sucursal_id) AS visible WHERE visible.id = objetivo)
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Usuario no disponible' USING ERRCODE = 'P0002';
    END IF;

    -- Una ficha es global dentro de su empresa. Una sola sucursal no puede editar una ficha compartida.
    IF EXISTS (
      SELECT 1 FROM public.usuarios_sucursales_roles AS asignacion
      WHERE asignacion.empresa_id = contexto.empresa_id AND asignacion.usuario_id = objetivo
        AND asignacion.sucursal_id <> contexto.sucursal_id AND asignacion.activo
    ) THEN
      RAISE EXCEPTION 'Edición fuera del ámbito autorizado' USING ERRCODE = '42501';
    END IF;
    IF version IS DISTINCT FROM usuario.actualizado_en::text THEN
      RAISE EXCEPTION 'La ficha cambió desde su consulta' USING ERRCODE = '40001';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.usuarios_pendientes_alta AS alta
      WHERE alta.usuario_id = objetivo AND alta.sucursal_id = contexto.sucursal_id
    ) AND NOT usuario.activo INTO pendiente;
  END IF;

  nombre := coalesce(btrim(datos->>'nombre_completo'), usuario.nombre_completo);
  identificador := usuario.nombre_usuario;
  correo_normalizado := usuario.correo;
  telefono_normalizado := usuario.telefono;
  IF datos ? 'nombre_usuario' THEN
    identificador := lower(btrim(datos->>'nombre_usuario'));
  END IF;
  IF datos ? 'correo' THEN
    correo_normalizado := nullif(lower(btrim(datos->>'correo')), '');
  END IF;
  IF datos ? 'telefono' THEN
    telefono_normalizado := nullif(btrim(datos->>'telefono'), '');
  END IF;

  IF NOT pendiente AND (identificador IS DISTINCT FROM usuario.nombre_usuario OR correo_normalizado IS DISTINCT FROM usuario.correo) THEN
    RAISE EXCEPTION 'Los identificadores de cuentas existentes requieren el flujo de credenciales' USING ERRCODE = '22023';
  END IF;
  IF nombre IS NULL OR length(nombre) NOT BETWEEN 1 AND 120 OR nombre ~ '[[:cntrl:]]'
     OR (datos ? 'telefono' AND (length(telefono_normalizado) > 40 OR telefono_normalizado ~ '[[:cntrl:]]'))
     OR (pendiente AND (
        identificador IS NULL OR length(identificador) NOT BETWEEN 3 AND 50
        OR identificador !~ '^[a-z0-9][a-z0-9._-]*$'
        OR (correo_normalizado IS NOT NULL AND (length(correo_normalizado) > 254
            OR correo_normalizado !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'))
     )) THEN
    RAISE EXCEPTION 'Datos administrativos no válidos' USING ERRCODE = '22023';
  END IF;

  -- Revalida el acceso tras cualquier espera por bloqueo y atribuye el disparador de auditoría.
  SELECT * INTO STRICT contexto FROM public.autorizar_gestion_usuarios(token, sucursal, permiso);
  PERFORM set_config('app.usuario_id', contexto.usuario_id::text, true);
  PERFORM set_config('app.sesion_id', contexto.sesion_id::text, true);
  PERFORM set_config('app.motivo', permiso, true);
  PERFORM set_config('app.ip', '', true);
  PERFORM set_config('app.clave_operacion', '', true);

  IF objetivo IS NULL THEN
    -- El marcador nunca tiene el formato scrypt. La cuenta permanece inactiva y sin roles.
    INSERT INTO public.usuarios (empresa_id, nombre_usuario, nombre_completo, correo, telefono, hash_contrasena, activo)
      VALUES (contexto.empresa_id, identificador, nombre, correo_normalizado, telefono_normalizado, repeat('!', 32), false)
      RETURNING * INTO usuario;
    INSERT INTO public.usuarios_pendientes_alta (usuario_id, empresa_id, sucursal_id)
      VALUES (usuario.id, contexto.empresa_id, contexto.sucursal_id);
  ELSE
    UPDATE public.usuarios AS existente
      SET nombre_completo = nombre, nombre_usuario = identificador, correo = correo_normalizado,
          telefono = telefono_normalizado, actualizado_en = clock_timestamp()
      WHERE existente.id = objetivo AND existente.empresa_id = contexto.empresa_id
      RETURNING existente.* INTO usuario;
  END IF;

  PERFORM set_config('app.usuario_id', coalesce(actor_anterior, ''), true);
  PERFORM set_config('app.sesion_id', coalesce(sesion_anterior, ''), true);
  PERFORM set_config('app.motivo', coalesce(motivo_anterior, ''), true);
  PERFORM set_config('app.ip', coalesce(ip_anterior, ''), true);
  PERFORM set_config('app.clave_operacion', coalesce(operacion_anterior, ''), true);
  RETURN public.ficha_gestion_usuario(usuario, pendiente);
EXCEPTION
  WHEN unique_violation THEN
    -- La función revierte su bloque completo y omite el identificador del error del índice.
    RAISE EXCEPTION 'Identificador de acceso duplicado' USING ERRCODE = '23505';
END;
$guardar$;

REVOKE ALL ON TABLE public.usuarios_pendientes_alta FROM PUBLIC;
REVOKE ALL ON FUNCTION public.usuarios_visibles_gestion(uuid, uuid), public.ficha_gestion_usuario(public.usuarios, boolean),
  public.consultar_gestion_usuarios(text, uuid, text, uuid, integer),
  public.guardar_gestion_usuario(text, uuid, uuid, text, jsonb) FROM PUBLIC;

DO $accesos$
BEGIN
  IF current_database() = 'fastrestaurant_v2_prod' THEN
    GRANT SELECT ON public.usuarios_pendientes_alta TO fastrestaurant_v2_backup;
    GRANT EXECUTE ON FUNCTION public.consultar_gestion_usuarios(text, uuid, text, uuid, integer),
      public.guardar_gestion_usuario(text, uuid, uuid, text, jsonb) TO fastrestaurant_v2_users_api;
  END IF;
END;
$accesos$;
