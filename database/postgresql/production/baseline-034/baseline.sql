--
-- PostgreSQL database dump
--


-- Dumped from database version 18.4 (Homebrew)
-- Dumped by pg_dump version 18.4 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: asignar_numero_area_mesa(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.asignar_numero_area_mesa() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.area_id IS DISTINCT FROM OLD.area_id THEN
    NEW.numero_area := NULL;
  END IF;
  IF NEW.numero_area IS NULL THEN
    SELECT coalesce(max(m.numero_area),0)+1 INTO NEW.numero_area FROM public.mesas m
    WHERE (m.empresa_id,m.sucursal_id,m.area_id)=(NEW.empresa_id,NEW.sucursal_id,NEW.area_id);
  END IF;
  RETURN NEW;
END $$;


--
-- Name: auditar_cambio(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auditar_cambio() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE anterior JSONB; nuevo JSONB; fila JSONB; empresa UUID; actor UUID; sesion UUID; sucursal UUID;
BEGIN
 IF TG_OP<>'INSERT' THEN anterior=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN nuevo=to_jsonb(NEW); END IF;
 fila=coalesce(nuevo,anterior);
 empresa=CASE WHEN TG_TABLE_NAME='empresas' THEN (fila->>'id')::uuid ELSE (fila->>'empresa_id')::uuid END;
 actor=nullif(current_setting('app.usuario_id',true),'')::uuid;
 sesion=nullif(current_setting('app.sesion_id',true),'')::uuid;
 sucursal=(fila->>'sucursal_id')::uuid;
 INSERT INTO public.auditoria_eventos(empresa_id,sucursal_id,usuario_id,sesion_id,actor_tipo,modulo,entidad,registro_id,accion,datos_anteriores,datos_nuevos,motivo,ip,clave_operacion)
 VALUES(empresa,sucursal,actor,sesion,CASE WHEN actor IS NULL THEN 'sistema' ELSE 'usuario' END,TG_ARGV[0],TG_TABLE_NAME,(fila->>'id')::uuid,TG_OP,anterior,nuevo,nullif(current_setting('app.motivo',true),''),nullif(current_setting('app.ip',true),'')::inet,nullif(current_setting('app.clave_operacion',true),'')::uuid);
 RETURN NULL;
END $$;


--
-- Name: bloquear_finanzas(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bloquear_finanzas() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('finanzas:'||NEW.empresa_id::text,0));
 RETURN NEW;
END $$;


--
-- Name: conciliar_existencia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.conciliar_existencia() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE e public.existencias; objetivo UUID; saldo NUMERIC; maxima BIGINT; cuantos BIGINT;
BEGIN
 objetivo=(to_jsonb(NEW)->>CASE WHEN TG_TABLE_NAME='existencias' THEN 'id' ELSE 'existencia_id' END)::uuid;
 SELECT * INTO e FROM public.existencias WHERE id=objetivo FOR UPDATE;
 SELECT coalesce(sum(cantidad_delta),0),coalesce(max(version_saldo),1),count(*) INTO saldo,maxima,cuantos FROM public.movimientos_inventario WHERE existencia_id=objetivo;
 IF e.cantidad<>saldo OR e.version<>maxima OR maxima<>cuantos+1 THEN
   RAISE EXCEPTION 'Existencia no concilia con libro y versiones: %',objetivo USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;


--
-- Name: conciliar_finanzas(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.conciliar_finanzas() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE e UUID=NEW.empresa_id;
BEGIN
 IF EXISTS(SELECT 1 FROM public.pagos p WHERE p.empresa_id=e AND
  (p.importe_total<>(SELECT coalesce(sum(pp.principal+pp.propina),0) FROM public.pagos_partes pp WHERE pp.pago_id=p.id)
   OR NOT EXISTS(SELECT 1 FROM public.intentos_pago i WHERE i.id=p.intento_id AND i.estado='confirmado'))) THEN
   RAISE EXCEPTION 'Pago no concilia con partes o confirmación' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.intentos_pago i WHERE i.empresa_id=e AND i.estado='confirmado' AND NOT EXISTS(SELECT 1 FROM public.pagos p WHERE p.intento_id=i.id)) THEN RAISE EXCEPTION 'Intento confirmado sin pago' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.pagos_partes pp JOIN public.pagos p ON p.id=pp.pago_id JOIN public.metodos_pago mp ON mp.id=pp.metodo_id WHERE pp.empresa_id=e AND
  (pp.principal<>(SELECT coalesce(sum(importe),0) FROM public.pagos_imputaciones WHERE pago_parte_id=pp.id)
  OR pp.propina<>(SELECT coalesce(sum(importe),0) FROM public.propinas WHERE pago_parte_id=pp.id)
  OR (mp.es_efectivo AND (pp.recibido IS NULL OR pp.recibido-pp.cambio<>pp.principal+pp.propina OR NOT EXISTS(SELECT 1 FROM public.movimientos_caja m WHERE m.pago_parte_id=pp.id AND m.turno_id=p.turno_id AND m.importe_delta=pp.principal+pp.propina)))
  OR (NOT mp.es_efectivo AND (pp.cambio<>0 OR EXISTS(SELECT 1 FROM public.movimientos_caja WHERE pago_parte_id=pp.id))))) THEN RAISE EXCEPTION 'Parte, imputación, propina o efectivo no concilian' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.pagos_imputaciones pi JOIN public.pagos_partes pp ON pp.id=pi.pago_parte_id JOIN public.pagos p ON p.id=pp.pago_id JOIN public.cuentas_asignaciones a ON a.id=pi.asignacion_id WHERE pi.empresa_id=e AND p.cuenta_id<>a.cuenta_id) THEN RAISE EXCEPTION 'Imputación fuera de cuenta' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_asignaciones a WHERE a.empresa_id=e AND
   a.importe_original+(SELECT coalesce(sum(importe_delta),0) FROM public.cuentas_eventos WHERE asignacion_id=a.id) < (SELECT coalesce(sum(importe),0) FROM public.pagos_imputaciones WHERE asignacion_id=a.id)) THEN RAISE EXCEPTION 'Exigible menor al importe pagado' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_asignaciones a JOIN public.pedidos_detalle d ON d.id=a.pedido_detalle_id WHERE a.empresa_id=e GROUP BY d.id,d.importe_original HAVING sum(a.importe_original)+(SELECT coalesce(sum(ce.importe_delta),0) FROM public.cuentas_eventos ce JOIN public.cuentas_asignaciones ca ON ca.id=ce.asignacion_id WHERE ca.pedido_detalle_id=d.id)>d.importe_original) THEN RAISE EXCEPTION 'Sobreasignación de producto' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_eventos ce WHERE ce.empresa_id=e AND ce.tipo='redistribucion' AND NOT EXISTS(SELECT 1 FROM public.cuentas_eventos op JOIN public.cuentas_asignaciones a ON a.id=ce.asignacion_id JOIN public.cuentas_asignaciones b ON b.id=op.asignacion_id WHERE op.clave_operacion=ce.clave_operacion AND op.empresa_id=e AND op.asignacion_id=ce.asignacion_pareja_id AND op.asignacion_pareja_id=ce.asignacion_id AND op.importe_delta=-ce.importe_delta AND a.pedido_detalle_id=b.pedido_detalle_id)) THEN RAISE EXCEPTION 'Redistribución sin pareja compensada' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.propinas p WHERE p.empresa_id=e AND (SELECT coalesce(sum(importe),0) FROM public.desembolsos_propinas_detalle WHERE propina_id=p.id)>p.importe) THEN RAISE EXCEPTION 'Propina sobreentregada' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.desembolsos_propinas d WHERE d.empresa_id=e AND (d.importe<>(SELECT coalesce(sum(importe),0) FROM public.desembolsos_propinas_detalle WHERE desembolso_id=d.id) OR NOT EXISTS(SELECT 1 FROM public.movimientos_caja m WHERE m.desembolso_id=d.id AND m.turno_id=d.turno_id AND m.importe_delta=-d.importe))) THEN RAISE EXCEPTION 'Desembolso sin detalle o salida exacta' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.desembolsos_propinas_detalle dd JOIN public.desembolsos_propinas d ON d.id=dd.desembolso_id JOIN public.propinas p ON p.id=dd.propina_id WHERE dd.empresa_id=e AND d.beneficiario_id<>p.beneficiario_id) THEN RAISE EXCEPTION 'Beneficiario incompatible' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.descuentos_asignaciones da JOIN public.cuentas_eventos ce ON ce.id=da.evento_cuenta_id WHERE da.empresa_id=e AND (ce.asignacion_id<>da.asignacion_id OR ce.importe_delta<>-da.importe OR ce.tipo<>'descuento')) THEN RAISE EXCEPTION 'Descuento duplicado o incompatible con evento' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.descuentos_aplicados d JOIN public.descuentos_solicitudes s ON s.id=d.solicitud_id WHERE d.empresa_id=e AND (s.estado<>'aprobado' OR d.importe>s.base_elegible OR d.importe<>(SELECT coalesce(sum(importe),0) FROM public.descuentos_asignaciones WHERE descuento_id=d.id))) THEN RAISE EXCEPTION 'Descuento no autorizado o reparto incorrecto' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;


--
-- Name: conciliar_origen_inventario(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.conciliar_origen_inventario() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE empresa UUID; objetivo UUID; n BIGINT; esperado BIGINT;
BEGIN
 empresa=NEW.empresa_id;
 IF TG_TABLE_NAME='ajustes_inventario' THEN
   IF NEW.estado='aplicado' THEN
     IF NOT EXISTS(SELECT 1 FROM public.ajustes_inventario_detalle WHERE ajuste_id=NEW.id) OR EXISTS(
       SELECT 1 FROM public.ajustes_inventario_detalle d LEFT JOIN public.movimientos_inventario m ON m.ajuste_detalle_id=d.id WHERE d.ajuste_id=NEW.id AND m.id IS NULL) THEN
       RAISE EXCEPTION 'Ajuste aplicado sin todos sus movimientos' USING ERRCODE='23514';
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='movimientos_inventario' THEN
   IF NEW.ajuste_detalle_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.ajustes_inventario a JOIN public.ajustes_inventario_detalle d ON d.ajuste_id=a.id WHERE d.id=NEW.ajuste_detalle_id AND a.estado='aplicado') THEN
     RAISE EXCEPTION 'Movimiento de ajuste sin aplicación en el mismo commit' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='traslados_despachos' THEN
   SELECT count(*) INTO n FROM public.movimientos_inventario WHERE traslado_despacho_id=NEW.id;
   IF n<>2 THEN RAISE EXCEPTION 'Despacho sin pareja origen/tránsito' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='traslados_recepciones' THEN
   SELECT count(*) INTO n FROM public.movimientos_inventario WHERE traslado_recepcion_id=NEW.id;
   IF n<>2 THEN RAISE EXCEPTION 'Recepción sin pareja tránsito/destino' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='consumos_pedidos' THEN
   IF NOT EXISTS(SELECT 1 FROM public.movimientos_inventario WHERE consumo_pedido_id=NEW.id) THEN RAISE EXCEPTION 'Consumo sin movimiento' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='recepciones' THEN
   IF NEW.estado='confirmada' AND (NOT EXISTS(SELECT 1 FROM public.recepciones_detalle WHERE recepcion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.recepciones_detalle d LEFT JOIN public.movimientos_inventario m ON m.recepcion_detalle_id=d.id WHERE d.recepcion_id=NEW.id AND m.id IS NULL)) THEN
      RAISE EXCEPTION 'Recepción confirmada incompleta' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='producciones' THEN
   IF NEW.estado<>'confirmada' THEN RETURN NULL; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.producciones_detalle WHERE produccion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.producciones_detalle d LEFT JOIN public.movimientos_inventario m ON m.produccion_detalle_id=d.id WHERE d.produccion_id=NEW.id AND m.id IS NULL) THEN
     RAISE EXCEPTION 'Producción sin consumo real completo' USING ERRCODE='23514';
   END IF;
   IF NEW.modalidad='anticipada' AND (NOT EXISTS(SELECT 1 FROM public.porciones_preparadas WHERE produccion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.porciones_preparadas pp LEFT JOIN public.movimientos_inventario m ON m.porcion_preparada_id=pp.id WHERE pp.produccion_id=NEW.id AND m.id IS NULL)) THEN
      RAISE EXCEPTION 'Producción anticipada sin salida completa' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NULL;
END $$;


--
-- Name: impedir_uso_lote_vencido(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.impedir_uso_lote_vencido() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  vencimiento date;
  zona text;
BEGIN
  SELECT l.fecha_vencimiento, s.zona_horaria INTO vencimiento, zona
  FROM public.existencias e
  JOIN public.lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
  JOIN public.sucursales s ON (s.empresa_id,s.id)=(e.empresa_id,e.sucursal_id)
  WHERE (e.empresa_id,e.sucursal_id,e.id)=(NEW.empresa_id,NEW.sucursal_id,NEW.existencia_id)
  FOR SHARE OF l,s;

  IF public.lote_inventario_vencido(vencimiento,zona,clock_timestamp()) THEN
    RAISE EXCEPTION 'El lote venció y ya no está disponible para consumo o apartado.'
      USING ERRCODE = '23514', CONSTRAINT = 'lote_inventario_vencido';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: limpiar_auditoria(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.limpiar_auditoria(v jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $_$
DECLARE result JSONB; k TEXT; item JSONB;
BEGIN
 IF v IS NULL THEN RETURN NULL; END IF;
 IF jsonb_typeof(v)='object' THEN
   result='{}'::jsonb;
   FOR k,item IN SELECT * FROM jsonb_each(v) LOOP
     IF k !~* '(password|contrasena|contraseña|token|secret|credential|credencial|(^|_)pin($|_)|cvv|pan_tarjeta)' THEN result=result||jsonb_build_object(k,limpiar_auditoria(item)); END IF;
   END LOOP;
   RETURN result;
 ELSIF jsonb_typeof(v)='array' THEN
   SELECT coalesce(jsonb_agg(limpiar_auditoria(value)),'[]'::jsonb) INTO result FROM jsonb_array_elements(v);
   RETURN result;
 END IF;
 RETURN v;
END $_$;


--
-- Name: lote_inventario_vencido(date, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lote_inventario_vencido(fecha date, zona_horaria text, instante timestamp with time zone) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog'
    AS $$
  SELECT coalesce(fecha < (instante AT TIME ZONE zona_horaria)::date, false);
$$;


--
-- Name: proteger_existencia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.proteger_existencia() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE id=NEW.ubicacion_id AND es_hoja) THEN
   RAISE EXCEPTION 'Existencias solo en ubicaciones hoja' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.insumo_id,NEW.ubicacion_id,NEW.lote_id) IS DISTINCT FROM (OLD.insumo_id,OLD.ubicacion_id,OLD.lote_id) THEN
   RAISE EXCEPTION 'No cambiar el objetivo de una existencia' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;


--
-- Name: proteger_historia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.proteger_historia() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'Registro histórico protegido: % %',TG_TABLE_NAME,TG_OP USING ERRCODE='23514'; END $$;


--
-- Name: proteger_identidad(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.proteger_identidad() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR
    (to_jsonb(NEW)->'empresa_id') IS DISTINCT FROM (to_jsonb(OLD)->'empresa_id') OR
    (to_jsonb(NEW)->'sucursal_id') IS DISTINCT FROM (to_jsonb(OLD)->'sucursal_id') OR
    NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
   RAISE EXCEPTION 'Identidad y ámbito históricos inmutables' USING ERRCODE='23514';
 END IF;
 IF to_jsonb(NEW) ? 'actualizado_en' THEN NEW.actualizado_en=clock_timestamp(); END IF;
 RETURN NEW;
END $$;


--
-- Name: proteger_ubicacion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.proteger_ubicacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE padre public.ubicaciones_inventario; ciclo BOOLEAN;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ubicaciones:'||NEW.empresa_id::text,0));
 IF TG_OP='UPDATE' AND (NEW.padre_id IS DISTINCT FROM OLD.padre_id OR NEW.es_hoja IS DISTINCT FROM OLD.es_hoja) AND
    (EXISTS(SELECT 1 FROM public.existencias WHERE ubicacion_id=OLD.id) OR EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE padre_id=OLD.id)) THEN
   RAISE EXCEPTION 'No reorganizar ubicaciones con existencias o descendientes' USING ERRCODE='23514';
 END IF;
 IF NEW.padre_id IS NOT NULL THEN
   SELECT * INTO padre FROM public.ubicaciones_inventario WHERE id=NEW.padre_id FOR UPDATE;
   IF NOT FOUND OR padre.empresa_id<>NEW.empresa_id OR padre.sucursal_id<>NEW.sucursal_id OR padre.es_hoja THEN
     RAISE EXCEPTION 'Padre debe ser una ubicación contenedora del mismo ámbito' USING ERRCODE='23514';
   END IF;
   WITH RECURSIVE anc AS (
    SELECT id,padre_id FROM public.ubicaciones_inventario WHERE id=NEW.padre_id
    UNION SELECT u.id,u.padre_id FROM public.ubicaciones_inventario u JOIN anc a ON u.id=a.padre_id
   ) SELECT EXISTS(SELECT 1 FROM anc WHERE id=NEW.id) INTO ciclo;
   IF ciclo THEN RAISE EXCEPTION 'Ciclo en ubicaciones' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: sellar_detalle_recepcion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sellar_detalle_recepcion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.recepciones WHERE id=NEW.recepcion_id AND estado='borrador' FOR UPDATE) THEN RAISE EXCEPTION 'Detalle de recepción sellado' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: sellar_recepcion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sellar_recepcion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.estado<>'borrador' THEN RAISE EXCEPTION 'Recepción sellada' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: sincronizar_saldo_apartado_pedido(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sincronizar_saldo_apartado_pedido() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.cerrado_en IS NOT NULL THEN
      RAISE EXCEPTION 'Un apartado nuevo debe estar activo' USING ERRCODE = '23514';
    END IF;
    UPDATE public.existencias SET cantidad_reservada = cantidad_reservada + NEW.cantidad
    WHERE (empresa_id,sucursal_id,id) = (NEW.empresa_id,NEW.sucursal_id,NEW.existencia_id)
      AND cantidad - cantidad_reservada >= NEW.cantidad;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La existencia ya no tiene porciones libres para apartar' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.cerrado_en IS NOT NULL OR
      (NEW.id,NEW.empresa_id,NEW.sucursal_id,NEW.usuario_id,NEW.seleccion_id,NEW.existencia_id,NEW.cantidad,NEW.creado_en)
      IS DISTINCT FROM
      (OLD.id,OLD.empresa_id,OLD.sucursal_id,OLD.usuario_id,OLD.seleccion_id,OLD.existencia_id,OLD.cantidad,OLD.creado_en) THEN
      RAISE EXCEPTION 'No se puede reescribir un apartado de inventario' USING ERRCODE = '23514';
    END IF;
    IF NEW.cerrado_en IS NOT NULL THEN
      UPDATE public.existencias SET cantidad_reservada = cantidad_reservada - OLD.cantidad
      WHERE (empresa_id,sucursal_id,id) = (OLD.empresa_id,OLD.sucursal_id,OLD.existencia_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: usuario_tiene_permiso(uuid, uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.usuario_tiene_permiso(p_empresa uuid, p_sucursal uuid, p_usuario uuid, p_codigo text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
 SELECT EXISTS (
 SELECT 1 FROM public.usuarios u
 JOIN public.usuarios_sucursales_roles ur ON ur.empresa_id=u.empresa_id AND ur.usuario_id=u.id AND ur.activo
 JOIN public.sucursales s ON s.empresa_id=ur.empresa_id AND s.id=ur.sucursal_id AND s.activa
 JOIN public.roles r ON r.empresa_id=ur.empresa_id AND r.id=ur.rol_id AND r.activo
 JOIN public.roles_permisos rp ON rp.empresa_id=r.empresa_id AND rp.rol_id=r.id
 JOIN public.permisos p ON p.empresa_id=rp.empresa_id AND p.id=rp.permiso_id
 WHERE u.empresa_id=p_empresa AND u.id=p_usuario AND u.activo AND ur.sucursal_id=p_sucursal AND p.codigo=p_codigo);
$$;


--
-- Name: validar_ajuste(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_ajuste() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.estado<>'borrador' THEN RAISE EXCEPTION 'El ajuste debe comenzar en borrador' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.estado IN ('rechazado','aplicado') THEN RAISE EXCEPTION 'Ajuste terminal inmutable' USING ERRCODE='23514'; END IF;
 IF OLD.estado<>'borrador' AND
  (to_jsonb(NEW)-ARRAY['estado','revisado_por','revisado_en','motivo_rechazo','aplicado_en','version','actualizado_en']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['estado','revisado_por','revisado_en','motivo_rechazo','aplicado_en','version','actualizado_en']) THEN
   RAISE EXCEPTION 'Solicitud presentada: cantidades y motivo quedan sellados' USING ERRCODE='23514';
 END IF;
 IF NOT ((OLD.estado='borrador' AND NEW.estado IN ('borrador','solicitado')) OR
         (OLD.estado='solicitado' AND NEW.estado IN ('aprobado','rechazado')) OR
         (OLD.estado='aprobado' AND NEW.estado='aplicado')) THEN
   RAISE EXCEPTION 'Transición de ajuste inválida' USING ERRCODE='23514';
 END IF;
 IF NEW.estado='solicitado' THEN
   IF NEW.baja_directa AND EXISTS (
     SELECT 1 FROM public.ajustes_inventario_detalle d
     WHERE d.ajuste_id=NEW.id AND (d.cantidad_delta>=0 OR d.conteo_detalle_id IS NOT NULL)
   ) THEN
     RAISE EXCEPTION 'La baja directa solo admite retiros sin conteo asociado' USING ERRCODE='23514';
   END IF;
   IF NOT EXISTS(SELECT 1 FROM public.ajustes_inventario_detalle WHERE ajuste_id=NEW.id) THEN
     RAISE EXCEPTION 'Ajuste sin detalle' USING ERRCODE='23514';
   END IF;
   NEW.solicitado_en=clock_timestamp();
 END IF;
 IF NEW.estado IN ('aprobado','rechazado','aplicado') THEN
   IF NEW.baja_directa THEN
     IF NEW.estado='rechazado' OR NEW.revisado_por IS DISTINCT FROM NEW.solicitado_por OR
        NOT public.usuario_tiene_permiso(NEW.empresa_id,NEW.sucursal_id,NEW.solicitado_por,'inventario.bajas.aplicar_directa') THEN
       RAISE EXCEPTION 'Se requiere permiso vigente de baja directa' USING ERRCODE='23514';
     END IF;
   ELSIF NEW.revisado_por=NEW.solicitado_por OR NOT public.usuario_tiene_permiso(NEW.empresa_id,NEW.sucursal_id,NEW.revisado_por,'inventario.ajustes.aprobar') THEN
     RAISE EXCEPTION 'Se requiere otro supervisor con permiso vigente' USING ERRCODE='23514';
   END IF;
   IF NEW.estado IN ('aprobado','rechazado') THEN NEW.revisado_en=clock_timestamp(); END IF;
   IF NEW.estado='aplicado' AND (NEW.revisado_por,NEW.revisado_en) IS DISTINCT FROM (OLD.revisado_por,OLD.revisado_en) THEN
     RAISE EXCEPTION 'No cambiar la aprobación al aplicar' USING ERRCODE='23514';
   END IF;
 END IF;
 NEW.version=OLD.version+1;
 RETURN NEW;
END $$;


--
-- Name: validar_auditoria(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_auditoria() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
 NEW.datos_anteriores=public.limpiar_auditoria(NEW.datos_anteriores);
 NEW.datos_nuevos=public.limpiar_auditoria(NEW.datos_nuevos);
 IF NEW.sesion_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.sesiones_usuario s WHERE s.id=NEW.sesion_id AND s.empresa_id=NEW.empresa_id AND (NEW.sucursal_id IS NULL OR s.sucursal_id=NEW.sucursal_id) AND s.usuario_id IS NOT DISTINCT FROM NEW.usuario_id) THEN RAISE EXCEPTION 'Sesión de auditoría incompatible' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_conteo_detalle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_conteo_detalle() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE e public.existencias; c public.conteos_inventario; esperado NUMERIC;
BEGIN
 SELECT * INTO c FROM public.conteos_inventario WHERE id=NEW.conteo_id FOR UPDATE;
 SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id FOR UPDATE;
 IF c.ubicacion_id IS DISTINCT FROM e.ubicacion_id THEN RAISE EXCEPTION 'Conteo fuera de ubicación' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.verificacion='verificado' OR (NEW.conteo_id,NEW.existencia_id,NEW.version_referencia,NEW.cantidad_referencia,NEW.referencia_en) IS DISTINCT FROM (OLD.conteo_id,OLD.existencia_id,OLD.version_referencia,OLD.cantidad_referencia,OLD.referencia_en)) THEN
   RAISE EXCEPTION 'Lectura verificada o referencia inmutable; registrar nueva verificación' USING ERRCODE='23514';
 END IF;
 IF NEW.version_referencia>e.version THEN RAISE EXCEPTION 'Referencia de versión futura' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(cantidad_delta),0) INTO esperado FROM public.movimientos_inventario WHERE existencia_id=e.id AND version_saldo<=NEW.version_referencia;
 IF esperado<>NEW.cantidad_referencia THEN RAISE EXCEPTION 'Referencia incompatible con libro' USING ERRCODE='23514'; END IF;
 IF NEW.verificacion='verificado' THEN
   IF NEW.version_corte IS NULL OR NEW.version_corte<NEW.version_referencia OR NEW.version_corte>e.version OR NEW.conteo_efectivo_en<NEW.referencia_en OR NEW.registrado_en<NEW.conteo_efectivo_en THEN
     RAISE EXCEPTION 'Corte de conteo inválido' USING ERRCODE='23514';
   END IF;
   SELECT coalesce(sum(cantidad_delta),0) INTO esperado FROM public.movimientos_inventario WHERE existencia_id=e.id AND version_saldo<=NEW.version_corte;
   IF NEW.cantidad_esperada_corte IS DISTINCT FROM esperado THEN RAISE EXCEPTION 'Esperado del conteo no concilia' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_detalle_ajuste(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_detalle_ajuste() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE a public.ajustes_inventario; c public.conteos_detalle;
BEGIN
 SELECT * INTO a FROM public.ajustes_inventario WHERE id=coalesce(NEW.ajuste_id,OLD.ajuste_id) FOR UPDATE;
 IF a.estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'Detalle de ajuste sellado' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND NEW.ajuste_id<>OLD.ajuste_id THEN RAISE EXCEPTION 'No reasignar detalle' USING ERRCODE='23514'; END IF;
 IF NEW.conteo_detalle_id IS NOT NULL THEN
   SELECT * INTO c FROM public.conteos_detalle WHERE id=NEW.conteo_detalle_id;
   IF c.verificacion IS DISTINCT FROM 'verificado' OR c.existencia_id<>NEW.existencia_id OR c.diferencia<>NEW.cantidad_delta THEN
     RAISE EXCEPTION 'Conteo no verificado o diferencia incompatible' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_movimiento(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_movimiento() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE e public.existencias; a public.ajustes_inventario; ad public.ajustes_inventario_detalle; x RECORD; esperado NUMERIC; objetivo UUID;
BEGIN
 SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id FOR UPDATE;
 IF NEW.version_saldo IS DISTINCT FROM e.version+1 OR e.cantidad+NEW.cantidad_delta<e.cantidad_reservada THEN
   RAISE EXCEPTION 'Versión obsoleta o saldo insuficiente' USING ERRCODE='23514';
 END IF;
 IF NEW.ajuste_detalle_id IS NOT NULL THEN
   SELECT * INTO ad FROM public.ajustes_inventario_detalle WHERE id=NEW.ajuste_detalle_id;
   SELECT * INTO a FROM public.ajustes_inventario WHERE id=ad.ajuste_id FOR UPDATE;
   IF a.estado IS DISTINCT FROM 'aprobado' OR ad.existencia_id<>e.id OR ad.version_esperada<>e.version OR NEW.cantidad_delta<>ad.cantidad_delta OR
      (a.baja_directa AND (NEW.usuario_id IS DISTINCT FROM a.solicitado_por OR
        NOT public.usuario_tiene_permiso(a.empresa_id,a.sucursal_id,a.solicitado_por,'inventario.bajas.aplicar_directa'))) OR
      (NOT a.baja_directa AND NOT public.usuario_tiene_permiso(a.empresa_id,a.sucursal_id,a.revisado_por,'inventario.ajustes.aprobar')) THEN
      RAISE EXCEPTION 'Ajuste no aprobado, versión cambiada o detalle incompatible' USING ERRCODE='23514';
   END IF;
 ELSIF NEW.recepcion_detalle_id IS NOT NULL THEN
   SELECT rd.existencia_id,rd.cantidad_base,r.estado INTO x FROM public.recepciones_detalle rd JOIN public.recepciones r ON r.id=rd.recepcion_id WHERE rd.id=NEW.recepcion_detalle_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR x.cantidad_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Recepción incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.produccion_detalle_id IS NOT NULL THEN
   SELECT pd.existencia_id,pd.cantidad_consumida_base,p.estado INTO x FROM public.producciones_detalle pd JOIN public.producciones p ON p.id=pd.produccion_id WHERE pd.id=NEW.produccion_detalle_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR -x.cantidad_consumida_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Consumo de producción incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.porcion_preparada_id IS NOT NULL THEN
   SELECT pp.existencia_id,pp.cantidad_producida_base,p.estado INTO x FROM public.porciones_preparadas pp JOIN public.producciones p ON p.id=pp.produccion_id WHERE pp.id=NEW.porcion_preparada_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR x.cantidad_producida_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Entrada preparada incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.consumo_pedido_id IS NOT NULL THEN
   SELECT * INTO x FROM public.consumos_pedidos WHERE id=NEW.consumo_pedido_id;
   IF x.existencia_id IS DISTINCT FROM e.id OR -x.cantidad_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Consumo de preparado incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.traslado_despacho_id IS NOT NULL THEN
   SELECT td.*,s.cantidad_enviada INTO x FROM public.traslados_despachos s JOIN public.traslados_detalle td ON td.id=s.traslado_detalle_id WHERE s.id=NEW.traslado_despacho_id;
   IF NEW.tipo='traslado_salida' THEN objetivo=x.existencia_origen_id; esperado=-x.cantidad_enviada;
   ELSE objetivo=x.existencia_transito_id; esperado=x.cantidad_enviada; END IF;
   IF objetivo IS DISTINCT FROM e.id OR esperado<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Despacho incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.traslado_recepcion_id IS NOT NULL THEN
   SELECT td.*,r.cantidad_recibida INTO x FROM public.traslados_recepciones r JOIN public.traslados_despachos s ON s.id=r.despacho_id JOIN public.traslados_detalle td ON td.id=s.traslado_detalle_id WHERE r.id=NEW.traslado_recepcion_id;
   IF NEW.tipo='traslado_transito_salida' THEN objetivo=x.existencia_transito_id; esperado=-x.cantidad_recibida;
   ELSE objetivo=x.existencia_destino_id; esperado=x.cantidad_recibida; END IF;
   IF objetivo IS DISTINCT FROM e.id OR esperado<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Recepción de traslado incompatible' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_produccion_y_consumo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_produccion_y_consumo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE p public.producciones; d public.pedidos_detalle; e public.existencias; r public.recetas;
BEGIN
 IF TG_TABLE_NAME='producciones' THEN
   IF TG_OP='UPDATE' AND OLD.estado<>'borrador' THEN RAISE EXCEPTION 'Producción sellada' USING ERRCODE='23514'; END IF;
   IF NEW.modalidad='directa' THEN
     SELECT * INTO d FROM public.pedidos_detalle WHERE id=NEW.pedido_detalle_id FOR UPDATE;
     IF d.modalidad IS DISTINCT FROM 'directa' OR d.receta_id<>NEW.receta_id THEN RAISE EXCEPTION 'Preparación directa incompatible con pedido' USING ERRCODE='23514'; END IF;
   ELSE
     SELECT * INTO r FROM public.recetas WHERE id=NEW.receta_id;
     IF r.insumo_resultado_id IS NULL THEN RAISE EXCEPTION 'Producción anticipada requiere insumo de salida' USING ERRCODE='23514'; END IF;
   END IF;
 ELSIF TG_TABLE_NAME='consumos_pedidos' THEN
   SELECT * INTO d FROM public.pedidos_detalle WHERE id=NEW.pedido_detalle_id FOR UPDATE;
   SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id;
   IF d.modalidad IS DISTINCT FROM 'preparado' OR d.insumo_preparado_id<>e.insumo_id THEN
     RAISE EXCEPTION 'Consumo de pedido solo sobre preparado asociado; no repetir ingredientes' USING ERRCODE='23514';
   END IF;
 ELSE
   SELECT * INTO p FROM public.producciones WHERE id=NEW.produccion_id FOR UPDATE;
   IF p.estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'Detalle de producción sellado' USING ERRCODE='23514'; END IF;
   IF TG_TABLE_NAME='porciones_preparadas' THEN
     SELECT * INTO r FROM public.recetas WHERE id=p.receta_id;
     SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id;
     IF p.modalidad<>'anticipada' OR r.insumo_resultado_id IS DISTINCT FROM e.insumo_id OR e.lote_id IS NULL OR
       NOT EXISTS(SELECT 1 FROM public.insumos WHERE id=e.insumo_id AND tipo='preparado') THEN
       RAISE EXCEPTION 'Salida preparada incompatible o sin lote' USING ERRCODE='23514';
     END IF;
   END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_reserva(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_reserva() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE r public.reservas; mesa UUID;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('reservas:'||NEW.empresa_id::text||':'||NEW.sucursal_id::text,0));
 IF TG_TABLE_NAME='reservas_mesas' THEN
   SELECT * INTO r FROM public.reservas WHERE id=NEW.reserva_id;
   IF r.estado='confirmada' AND EXISTS(SELECT 1 FROM public.reservas_mesas rm JOIN public.reservas rr ON rr.id=rm.reserva_id WHERE rm.mesa_id=NEW.mesa_id AND rr.estado='confirmada' AND rr.id<>r.id AND tstzrange(rr.inicio,rr.fin,'[)') && tstzrange(r.inicio,r.fin,'[)')) THEN RAISE EXCEPTION 'Reserva superpuesta' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.estado='confirmada' AND EXISTS(SELECT 1 FROM public.reservas_mesas propia JOIN public.reservas_mesas otra ON otra.mesa_id=propia.mesa_id JOIN public.reservas rr ON rr.id=otra.reserva_id WHERE propia.reserva_id=NEW.id AND rr.id<>NEW.id AND rr.estado='confirmada' AND tstzrange(rr.inicio,rr.fin,'[)') && tstzrange(NEW.inicio,NEW.fin,'[)')) THEN RAISE EXCEPTION 'Reserva superpuesta' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_salida_materia_prima(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_salida_materia_prima() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE doc public.salidas_materia_prima; objetivo UUID;
BEGIN
 objetivo:=(to_jsonb(NEW)->>CASE WHEN TG_TABLE_NAME='salidas_materia_prima' THEN 'id' ELSE 'salida_id' END)::uuid;
 SELECT * INTO doc FROM public.salidas_materia_prima WHERE id=objetivo;
 IF NOT EXISTS(SELECT 1 FROM public.salidas_materia_prima_detalle WHERE salida_id=objetivo) OR EXISTS(
  SELECT 1 FROM public.salidas_materia_prima_detalle d
  JOIN public.movimientos_inventario m ON m.id=d.movimiento_id
  JOIN public.existencias e ON e.id=m.existencia_id
  WHERE d.salida_id=objetivo AND (m.tipo<>'consumo_manual' OR m.cantidad_delta<>-d.cantidad OR e.ubicacion_id<>doc.origen_id OR m.usuario_id<>doc.registrado_por OR m.clave_operacion<>doc.clave_operacion OR m.hash_solicitud<>doc.hash_solicitud)
 ) THEN RAISE EXCEPTION 'Salida sin detalle o movimiento de origen incompatible' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;


--
-- Name: validar_traslado(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_traslado() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE d public.traslados_detalle; s public.traslados_despachos; a public.existencias; b public.existencias; c public.existencias; acumulado NUMERIC;
BEGIN
 IF TG_TABLE_NAME='traslados_detalle' THEN
   SELECT * INTO a FROM public.existencias WHERE id=NEW.existencia_origen_id;
   SELECT * INTO b FROM public.existencias WHERE id=NEW.existencia_transito_id;
   SELECT * INTO c FROM public.existencias WHERE id=NEW.existencia_destino_id;
   IF (a.insumo_id,a.lote_id) IS DISTINCT FROM (b.insumo_id,b.lote_id) OR (a.insumo_id,a.lote_id) IS DISTINCT FROM (c.insumo_id,c.lote_id) OR
     NOT EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE id=b.ubicacion_id AND tipo='transito') THEN
      RAISE EXCEPTION 'Traslado debe conservar artículo y lote y usar custodia en tránsito' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='traslados_despachos' THEN
   SELECT * INTO d FROM public.traslados_detalle WHERE id=NEW.traslado_detalle_id FOR UPDATE;
   SELECT coalesce(sum(cantidad_enviada),0) INTO acumulado FROM public.traslados_despachos WHERE traslado_detalle_id=d.id;
   IF acumulado+NEW.cantidad_enviada>d.cantidad_solicitada THEN RAISE EXCEPTION 'Despacho excede cantidad solicitada' USING ERRCODE='23514'; END IF;
 ELSE
   SELECT * INTO s FROM public.traslados_despachos WHERE id=NEW.despacho_id FOR UPDATE;
   SELECT coalesce(sum(cantidad_recibida),0) INTO acumulado FROM public.traslados_recepciones WHERE despacho_id=s.id;
   IF acumulado+NEW.cantidad_recibida>s.cantidad_enviada THEN RAISE EXCEPTION 'Recepción excede despacho' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: validar_turno_y_pago(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_turno_y_pago() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE t public.turnos_caja; i public.intentos_pago; saldo NUMERIC;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('finanzas:'||NEW.empresa_id::text,0));
 IF TG_TABLE_NAME='turnos_caja' THEN
   IF TG_OP='INSERT' AND NEW.estado<>'abierto' THEN RAISE EXCEPTION 'Turno debe abrirse primero' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' THEN
     IF OLD.estado='cerrado' OR NOT ((OLD.estado='abierto' AND NEW.estado IN ('abierto','cerrando')) OR (OLD.estado='cerrando' AND NEW.estado IN ('cerrando','cerrado'))) THEN RAISE EXCEPTION 'Transición de turno inválida o cierre inmutable' USING ERRCODE='23514'; END IF;
     IF NEW.estado='cerrado' THEN
       IF EXISTS(SELECT 1 FROM public.intentos_pago WHERE turno_id=NEW.id AND estado IN ('admitido','requiere_revision')) THEN RAISE EXCEPTION 'Intentos pendientes impiden cerrar' USING ERRCODE='23514'; END IF;
       SELECT NEW.fondo_inicial+coalesce(sum(importe_delta),0) INTO saldo FROM public.movimientos_caja WHERE turno_id=NEW.id;
       IF NEW.efectivo_esperado IS DISTINCT FROM saldo THEN RAISE EXCEPTION 'Cierre no concilia con libro de caja' USING ERRCODE='23514'; END IF;
       IF NEW.efectivo_contado IS DISTINCT FROM saldo AND NOT EXISTS(SELECT 1 FROM public.autorizaciones_operativas WHERE id=NEW.autorizacion_cierre_id AND estado='aprobada' AND accion='cierre_diferencia') THEN RAISE EXCEPTION 'Diferencia de cierre sin aprobación' USING ERRCODE='23514'; END IF;
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='intentos_pago' THEN
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   IF TG_OP='INSERT' AND (t.estado IS DISTINCT FROM 'abierto' OR NEW.estado<>'admitido') THEN RAISE EXCEPTION 'Admisión solo en turno abierto' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' AND (OLD.estado IN ('confirmado','rechazado') OR (NEW.cuenta_id,NEW.turno_id,NEW.cajero_id,NEW.clave_operacion,NEW.hash_solicitud) IS DISTINCT FROM (OLD.cuenta_id,OLD.turno_id,OLD.cajero_id,OLD.clave_operacion,OLD.hash_solicitud)) THEN RAISE EXCEPTION 'Intento sellado o identidad alterada' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='pagos' THEN
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   SELECT * INTO i FROM public.intentos_pago WHERE id=NEW.intento_id FOR UPDATE;
   IF t.estado NOT IN ('abierto','cerrando') OR i.estado<>'admitido' OR (i.cuenta_id,i.turno_id,i.cajero_id) IS DISTINCT FROM (NEW.cuenta_id,NEW.turno_id,NEW.registrado_por) OR NEW.hash_solicitud<>i.hash_solicitud THEN RAISE EXCEPTION 'Pago incompatible con intento o turno' USING ERRCODE='23514'; END IF;
 ELSE
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   IF t.estado='cerrado' THEN RAISE EXCEPTION 'No registrar efectivo en turno cerrado' USING ERRCODE='23514'; END IF;
   IF t.estado='cerrando' AND (NEW.pago_parte_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.pagos_partes pp JOIN public.pagos p ON p.id=pp.pago_id JOIN public.intentos_pago intento_previo ON intento_previo.id=p.intento_id WHERE pp.id=NEW.pago_parte_id AND intento_previo.creado_en<=t.inicio_cierre_en)) THEN RAISE EXCEPTION 'Cerrando solo termina cobros ya admitidos' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ajustes_cierre; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ajustes_cierre (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    turno_original_id uuid NOT NULL,
    turno_real_id uuid,
    autorizacion_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    motivo text NOT NULL,
    usuario_id uuid NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT ajustes_cierre_motivo_check CHECK ((btrim(motivo) <> ''::text))
);


--
-- Name: TABLE ajustes_cierre; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ajustes_cierre IS 'FastRestaurant v2: ajustes cierre. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: ajustes_inventario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ajustes_inventario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    solicitado_por uuid NOT NULL,
    revisado_por uuid,
    motivo text NOT NULL,
    motivo_rechazo text,
    estado text DEFAULT 'borrador'::text NOT NULL,
    solicitado_en timestamp with time zone,
    revisado_en timestamp with time zone,
    aplicado_en timestamp with time zone,
    clave_operacion uuid NOT NULL,
    corrige_ajuste_id uuid,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    baja_directa boolean DEFAULT false NOT NULL,
    CONSTRAINT ajuste_baja_directa_identificada CHECK (((NOT baja_directa) OR ((codigo = ('BAJA-'::text || (clave_operacion)::text)) AND (corrige_ajuste_id IS NULL)))),
    CONSTRAINT ajuste_responsables_segun_modalidad CHECK (((revisado_por IS NULL) OR (baja_directa AND (revisado_por = solicitado_por)) OR ((NOT baja_directa) AND (revisado_por <> solicitado_por)))),
    CONSTRAINT ajustes_inventario_check1 CHECK (((estado = 'borrador'::text) OR (solicitado_en IS NOT NULL))),
    CONSTRAINT ajustes_inventario_check2 CHECK (((estado = ANY (ARRAY['aprobado'::text, 'rechazado'::text, 'aplicado'::text])) = ((revisado_por IS NOT NULL) AND (revisado_en IS NOT NULL)))),
    CONSTRAINT ajustes_inventario_check3 CHECK (((estado = 'aplicado'::text) = (aplicado_en IS NOT NULL))),
    CONSTRAINT ajustes_inventario_check4 CHECK (((estado <> 'rechazado'::text) OR (COALESCE(btrim(motivo_rechazo), ''::text) <> ''::text))),
    CONSTRAINT ajustes_inventario_check5 CHECK (((revisado_en IS NULL) OR (revisado_en >= solicitado_en))),
    CONSTRAINT ajustes_inventario_check6 CHECK (((aplicado_en IS NULL) OR (aplicado_en >= revisado_en))),
    CONSTRAINT ajustes_inventario_check7 CHECK (((corrige_ajuste_id IS NULL) OR (corrige_ajuste_id <> id))),
    CONSTRAINT ajustes_inventario_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'solicitado'::text, 'aprobado'::text, 'rechazado'::text, 'aplicado'::text]))),
    CONSTRAINT ajustes_inventario_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT ajustes_inventario_version_check CHECK ((version > 0))
);


--
-- Name: TABLE ajustes_inventario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ajustes_inventario IS 'FastRestaurant v2: ajustes inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: ajustes_inventario_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ajustes_inventario_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    ajuste_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    conteo_detalle_id uuid,
    cantidad_delta numeric(20,6) NOT NULL,
    version_esperada bigint NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT ajustes_inventario_detalle_cantidad_delta_check CHECK ((cantidad_delta <> (0)::numeric)),
    CONSTRAINT ajustes_inventario_detalle_version_esperada_check CHECK ((version_esperada > 0))
);


--
-- Name: TABLE ajustes_inventario_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ajustes_inventario_detalle IS 'FastRestaurant v2: ajustes inventario detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: apartados_insumos_pedido; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.apartados_insumos_pedido (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    seleccion_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    vence_en timestamp with time zone NOT NULL,
    cerrado_en timestamp with time zone,
    motivo_cierre text,
    CONSTRAINT apartados_insumos_pedido_cantidad_check CHECK (((cantidad > (0)::numeric) AND (cantidad = trunc(cantidad)))),
    CONSTRAINT apartados_insumos_pedido_check CHECK ((vence_en > creado_en)),
    CONSTRAINT apartados_insumos_pedido_check1 CHECK (((cerrado_en IS NULL) = (motivo_cierre IS NULL))),
    CONSTRAINT apartados_insumos_pedido_motivo_cierre_check CHECK ((motivo_cierre = ANY (ARRAY['reemplazado'::text, 'liberado'::text, 'vencido'::text, 'consumido'::text])))
);


--
-- Name: areas_mesas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.areas_mesas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    nombre text NOT NULL,
    descripcion text,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE areas_mesas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.areas_mesas IS 'FastRestaurant v2: areas mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: auditoria_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auditoria_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid,
    usuario_id uuid,
    sesion_id uuid,
    actor_tipo text NOT NULL,
    modulo text NOT NULL,
    entidad text NOT NULL,
    registro_id uuid,
    accion text NOT NULL,
    datos_anteriores jsonb,
    datos_nuevos jsonb,
    motivo text,
    ocurrido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    ip inet,
    clave_operacion uuid,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT auditoria_eventos_accion_check CHECK ((btrim(accion) <> ''::text)),
    CONSTRAINT auditoria_eventos_actor_tipo_check CHECK ((actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))),
    CONSTRAINT auditoria_eventos_check CHECK (((actor_tipo <> 'usuario'::text) OR (usuario_id IS NOT NULL)))
);


--
-- Name: TABLE auditoria_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.auditoria_eventos IS 'FastRestaurant v2: auditoria eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: autorizaciones_operativas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.autorizaciones_operativas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    accion text NOT NULL,
    solicitado_por uuid NOT NULL,
    revisado_por uuid,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    motivo text NOT NULL,
    payload jsonb NOT NULL,
    hash_payload text NOT NULL,
    version_objetivo bigint NOT NULL,
    revisado_en timestamp with time zone,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT autorizaciones_operativas_accion_check CHECK ((accion = ANY (ARRAY['cancelar_enviado'::text, 'modificar_enviado'::text, 'retiro_efectivo'::text, 'cierre_diferencia'::text, 'corregir_cierre'::text, 'traspaso_efectivo'::text, 'recuperar_inventario'::text]))),
    CONSTRAINT autorizaciones_operativas_check CHECK (((estado = 'pendiente'::text) = ((revisado_por IS NULL) AND (revisado_en IS NULL)))),
    CONSTRAINT autorizaciones_operativas_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text]))),
    CONSTRAINT autorizaciones_operativas_hash_payload_check CHECK ((hash_payload ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT autorizaciones_operativas_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT autorizaciones_operativas_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT autorizaciones_operativas_version_objetivo_check CHECK ((version_objetivo > 0))
);


--
-- Name: TABLE autorizaciones_operativas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.autorizaciones_operativas IS 'FastRestaurant v2: autorizaciones operativas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: borradores_pedido; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.borradores_pedido (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    operacion uuid DEFAULT gen_random_uuid() NOT NULL,
    revision uuid DEFAULT gen_random_uuid() NOT NULL,
    estado text DEFAULT 'activo'::text NOT NULL,
    contenido jsonb,
    resultado jsonb,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    vence_en timestamp with time zone DEFAULT (clock_timestamp() + '02:00:00'::interval) NOT NULL,
    CONSTRAINT borradores_pedido_check CHECK (((estado = 'activo'::text) = (contenido IS NOT NULL))),
    CONSTRAINT borradores_pedido_check1 CHECK ((vence_en > actualizado_en)),
    CONSTRAINT borradores_pedido_contenido_check CHECK (((contenido IS NULL) OR (jsonb_typeof(contenido) = 'object'::text))),
    CONSTRAINT borradores_pedido_estado_check CHECK ((estado = ANY (ARRAY['activo'::text, 'finalizado'::text, 'cancelado'::text, 'vencido'::text]))),
    CONSTRAINT borradores_pedido_resultado_check CHECK (((resultado IS NULL) OR (jsonb_typeof(resultado) = 'object'::text)))
);


--
-- Name: borradores_recepcion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.borradores_recepcion (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    ubicacion_id uuid NOT NULL,
    revision uuid DEFAULT gen_random_uuid() NOT NULL,
    operacion uuid DEFAULT gen_random_uuid() NOT NULL,
    contenido jsonb,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    vence_en timestamp with time zone DEFAULT (clock_timestamp() + '02:00:00'::interval) NOT NULL,
    CONSTRAINT borradores_recepcion_check CHECK ((vence_en > actualizado_en)),
    CONSTRAINT borradores_recepcion_contenido_check CHECK (((contenido IS NULL) OR (jsonb_typeof(contenido) = 'object'::text)))
);


--
-- Name: cajas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cajas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE cajas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cajas IS 'FastRestaurant v2: cajas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cajas_metodos_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cajas_metodos_pago (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    caja_id uuid NOT NULL,
    metodo_pago_id uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE cajas_metodos_pago; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cajas_metodos_pago IS 'FastRestaurant v2: cajas metodos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cajas_usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cajas_usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    caja_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE cajas_usuarios; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cajas_usuarios IS 'FastRestaurant v2: cajas usuarios. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: categorias_insumos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categorias_insumos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    nombre text NOT NULL,
    descripcion text,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE categorias_insumos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.categorias_insumos IS 'FastRestaurant v2: categorias insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: categorias_menu; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categorias_menu (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    nombre text NOT NULL,
    orden integer DEFAULT 0 NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE categorias_menu; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.categorias_menu IS 'FastRestaurant v2: categorias menu. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: catering_planificacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catering_planificacion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    evento_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    unidad_id uuid NOT NULL,
    cantidad_estimada numeric(20,6) NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT catering_planificacion_cantidad_estimada_check CHECK ((cantidad_estimada > (0)::numeric))
);


--
-- Name: TABLE catering_planificacion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.catering_planificacion IS 'FastRestaurant v2: catering planificacion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cocina_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cocina_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    comanda_detalle_id uuid NOT NULL,
    usuario_id uuid,
    actor_tipo text NOT NULL,
    estado_anterior text,
    estado_nuevo text NOT NULL,
    ocurrido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    motivo text,
    clave_evento uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT cocina_eventos_actor_tipo_check CHECK ((actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))),
    CONSTRAINT cocina_eventos_check CHECK (((actor_tipo <> 'usuario'::text) OR (usuario_id IS NOT NULL)))
);


--
-- Name: TABLE cocina_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cocina_eventos IS 'FastRestaurant v2: cocina eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cola_comandas_lan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cola_comandas_lan (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    operacion uuid,
    destino text NOT NULL,
    clave uuid NOT NULL,
    contenido bytea NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    tomado_en timestamp with time zone,
    finalizado_en timestamp with time zone,
    trabajo_windows integer,
    pedido_cuenta_id uuid,
    CONSTRAINT cola_comandas_lan_contenido_check CHECK (((octet_length(contenido) >= 15) AND (octet_length(contenido) <= 65536))),
    CONSTRAINT cola_comandas_lan_destino_check CHECK ((destino = ANY (ARRAY['kitchen'::text, 'reception'::text, 'prebill'::text]))),
    CONSTRAINT cola_comandas_lan_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'enviando'::text, 'enviado'::text, 'fallido'::text, 'incierto'::text]))),
    CONSTRAINT cola_comandas_lan_trabajo_windows_check CHECK ((trabajo_windows > 0)),
    CONSTRAINT cola_comandas_origen CHECK ((((destino = 'prebill'::text) AND (num_nonnulls(pedido_cuenta_id, operacion) = 1)) OR ((destino <> 'prebill'::text) AND (pedido_cuenta_id IS NULL) AND (operacion IS NOT NULL))))
);


--
-- Name: comandas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comandas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    estacion_id uuid NOT NULL,
    enviado_por uuid NOT NULL,
    enviado_en timestamp with time zone NOT NULL,
    revision integer NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT comandas_revision_check CHECK ((revision > 0))
);


--
-- Name: TABLE comandas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.comandas IS 'FastRestaurant v2: comandas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: comandas_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comandas_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    comanda_id uuid NOT NULL,
    pedido_detalle_id uuid NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    cantidad_iniciada numeric(20,6) DEFAULT 0 NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT comandas_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT comandas_detalle_check CHECK (((cantidad_iniciada >= (0)::numeric) AND (cantidad_iniciada <= cantidad))),
    CONSTRAINT comandas_detalle_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'cancelado'::text]))),
    CONSTRAINT comandas_detalle_version_check CHECK ((version > 0))
);


--
-- Name: TABLE comandas_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.comandas_detalle IS 'FastRestaurant v2: comandas detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: compras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.compras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    proveedor_id uuid NOT NULL,
    fecha_compra date NOT NULL,
    estado text DEFAULT 'borrador'::text NOT NULL,
    registrado_por uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT compras_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text])))
);


--
-- Name: TABLE compras; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.compras IS 'FastRestaurant v2: compras. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: compras_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.compras_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    compra_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    unidad_id uuid NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    factor_a_base numeric(24,12) NOT NULL,
    costo_unitario numeric(20,6) NOT NULL,
    descuento numeric(18,2) DEFAULT 0 NOT NULL,
    impuesto numeric(18,2) DEFAULT 0 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT compras_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT compras_detalle_costo_unitario_check CHECK ((costo_unitario >= (0)::numeric)),
    CONSTRAINT compras_detalle_descuento_check CHECK ((descuento >= (0)::numeric)),
    CONSTRAINT compras_detalle_factor_a_base_check CHECK ((factor_a_base > (0)::numeric)),
    CONSTRAINT compras_detalle_impuesto_check CHECK ((impuesto >= (0)::numeric))
);


--
-- Name: TABLE compras_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.compras_detalle IS 'FastRestaurant v2: compras detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: comprobantes_cobro; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comprobantes_cobro (
    empresa_id uuid CONSTRAINT comprobantes_transferencia_empresa_id_not_null NOT NULL,
    sucursal_id uuid CONSTRAINT comprobantes_transferencia_sucursal_id_not_null NOT NULL,
    evento_cobro_id uuid CONSTRAINT comprobantes_transferencia_evento_cobro_id_not_null NOT NULL,
    nombre text CONSTRAINT comprobantes_transferencia_nombre_not_null NOT NULL,
    tipo text CONSTRAINT comprobantes_transferencia_tipo_not_null NOT NULL,
    contenido bytea CONSTRAINT comprobantes_transferencia_contenido_not_null NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT comprobantes_transferencia_creado_en_not_null NOT NULL,
    CONSTRAINT comprobantes_transferencia_contenido_check CHECK (((octet_length(contenido) >= 1) AND (octet_length(contenido) <= 5242880))),
    CONSTRAINT comprobantes_transferencia_nombre_check CHECK (((char_length(nombre) >= 1) AND (char_length(nombre) <= 180))),
    CONSTRAINT comprobantes_transferencia_tipo_check CHECK ((tipo = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'application/pdf'::text])))
);


--
-- Name: configuracion_categorias_insumos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configuracion_categorias_insumos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    categoria_id uuid NOT NULL,
    modalidad_stock text NOT NULL,
    codigo text NOT NULL,
    unidad text NOT NULL,
    tipos_conservacion text[] NOT NULL,
    comentarios text DEFAULT ''::text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT configuracion_categorias_insumos_modalidad_stock_check CHECK ((modalidad_stock = ANY (ARRAY['bruto'::text, 'porcionado'::text]))),
    CONSTRAINT configuracion_categorias_insumos_tipos_conservacion_check CHECK (((array_ndims(tipos_conservacion) = 1) AND (array_lower(tipos_conservacion, 1) = 1) AND ((cardinality(tipos_conservacion) >= 1) AND (cardinality(tipos_conservacion) <= 3)) AND (tipos_conservacion <@ ARRAY['ambiente'::text, 'refrigerado'::text, 'congelado'::text]) AND ((cardinality(tipos_conservacion) < 2) OR (tipos_conservacion[1] <> tipos_conservacion[2])) AND ((cardinality(tipos_conservacion) < 3) OR ((tipos_conservacion[1] <> tipos_conservacion[3]) AND (tipos_conservacion[2] <> tipos_conservacion[3])))))
);


--
-- Name: configuraciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configuraciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid,
    clave text NOT NULL,
    valor jsonb NOT NULL,
    modificado_por uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT configuraciones_clave_check CHECK ((btrim(clave) <> ''::text))
);


--
-- Name: TABLE configuraciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.configuraciones IS 'FastRestaurant v2: configuraciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: consumos_pedidos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consumos_pedidos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_detalle_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    cantidad_base numeric(20,6) NOT NULL,
    registrado_por uuid NOT NULL,
    ocurrido_en timestamp with time zone NOT NULL,
    clave_operacion uuid NOT NULL,
    indice_operacion integer NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT consumos_pedidos_cantidad_base_check CHECK ((cantidad_base > (0)::numeric)),
    CONSTRAINT consumos_pedidos_indice_operacion_check CHECK ((indice_operacion > 0))
);


--
-- Name: TABLE consumos_pedidos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.consumos_pedidos IS 'FastRestaurant v2: consumos pedidos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: conteos_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conteos_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    conteo_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    cantidad_referencia numeric(20,6) NOT NULL,
    version_referencia bigint NOT NULL,
    referencia_en timestamp with time zone NOT NULL,
    cantidad_fisica numeric(20,6),
    contado_por uuid,
    conteo_efectivo_en timestamp with time zone,
    registrado_en timestamp with time zone,
    version_corte bigint,
    cantidad_esperada_corte numeric(20,6),
    diferencia numeric(20,6) GENERATED ALWAYS AS ((cantidad_fisica - cantidad_esperada_corte)) STORED,
    verificacion text DEFAULT 'pendiente'::text NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT conteos_detalle_cantidad_esperada_corte_check CHECK (((cantidad_esperada_corte IS NULL) OR (cantidad_esperada_corte >= (0)::numeric))),
    CONSTRAINT conteos_detalle_cantidad_fisica_check CHECK ((cantidad_fisica >= (0)::numeric)),
    CONSTRAINT conteos_detalle_cantidad_referencia_check CHECK ((cantidad_referencia >= (0)::numeric)),
    CONSTRAINT conteos_detalle_check CHECK (((verificacion <> 'verificado'::text) OR ((cantidad_fisica IS NOT NULL) AND (contado_por IS NOT NULL) AND (conteo_efectivo_en IS NOT NULL) AND (registrado_en IS NOT NULL) AND (version_corte >= version_referencia) AND (cantidad_esperada_corte IS NOT NULL)))),
    CONSTRAINT conteos_detalle_verificacion_check CHECK ((verificacion = ANY (ARRAY['pendiente'::text, 'verificado'::text, 'requiere_verificacion'::text]))),
    CONSTRAINT conteos_detalle_version_referencia_check CHECK ((version_referencia > 0))
);


--
-- Name: TABLE conteos_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.conteos_detalle IS 'FastRestaurant v2: conteos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: conteos_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conteos_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    conteo_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    accion text NOT NULL,
    ocurrido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    datos jsonb DEFAULT '{}'::jsonb NOT NULL,
    motivo text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE conteos_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.conteos_eventos IS 'FastRestaurant v2: conteos eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: conteos_inventario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conteos_inventario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    ubicacion_id uuid NOT NULL,
    responsable_id uuid NOT NULL,
    supervisor_id uuid NOT NULL,
    aprobado_por uuid,
    iniciado_en timestamp with time zone NOT NULL,
    finalizado_en timestamp with time zone,
    aprobado_en timestamp with time zone,
    estado text DEFAULT 'abierto'::text NOT NULL,
    observaciones text,
    motivo_rechazo text,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT conteos_inventario_check CHECK (((finalizado_en IS NULL) OR (finalizado_en >= iniciado_en))),
    CONSTRAINT conteos_inventario_check1 CHECK (((estado <> 'aprobado'::text) OR ((aprobado_por IS NOT NULL) AND (aprobado_en IS NOT NULL) AND (finalizado_en IS NOT NULL)))),
    CONSTRAINT conteos_inventario_check2 CHECK (((estado <> 'rechazado'::text) OR (COALESCE(btrim(motivo_rechazo), ''::text) <> ''::text))),
    CONSTRAINT conteos_inventario_estado_check CHECK ((estado = ANY (ARRAY['abierto'::text, 'en_revision'::text, 'verificacion_requerida'::text, 'aprobado'::text, 'rechazado'::text])))
);


--
-- Name: TABLE conteos_inventario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.conteos_inventario IS 'FastRestaurant v2: conteos inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cuentas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cuentas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    nombre text NOT NULL,
    modalidad_division text DEFAULT 'sin_dividir'::text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT cuentas_modalidad_division_check CHECK ((modalidad_division = ANY (ARRAY['sin_dividir'::text, 'productos'::text, 'personas'::text, 'importes'::text]))),
    CONSTRAINT cuentas_version_check CHECK ((version > 0))
);


--
-- Name: TABLE cuentas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cuentas IS 'FastRestaurant v2: cuentas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cuentas_asignaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cuentas_asignaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    cuenta_id uuid NOT NULL,
    pedido_detalle_id uuid NOT NULL,
    cantidad numeric(20,6),
    importe_original numeric(18,2) NOT NULL,
    secuencia bigint NOT NULL,
    creado_por uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT cuentas_asignaciones_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT cuentas_asignaciones_importe_original_check CHECK ((importe_original >= (0)::numeric)),
    CONSTRAINT cuentas_asignaciones_secuencia_check CHECK ((secuencia > 0))
);


--
-- Name: TABLE cuentas_asignaciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cuentas_asignaciones IS 'FastRestaurant v2: cuentas asignaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: cuentas_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cuentas_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    asignacion_id uuid NOT NULL,
    asignacion_pareja_id uuid,
    autorizacion_id uuid,
    revision_id uuid,
    tipo text NOT NULL,
    importe_delta numeric(18,2) NOT NULL,
    usuario_id uuid NOT NULL,
    motivo text NOT NULL,
    clave_operacion uuid NOT NULL,
    indice_operacion integer NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT cuentas_eventos_importe_delta_check CHECK ((importe_delta <> (0)::numeric)),
    CONSTRAINT cuentas_eventos_indice_operacion_check CHECK ((indice_operacion > 0)),
    CONSTRAINT cuentas_eventos_tipo_check CHECK ((tipo = ANY (ARRAY['redistribucion'::text, 'descuento'::text, 'correccion_autorizada'::text])))
);


--
-- Name: TABLE cuentas_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cuentas_eventos IS 'FastRestaurant v2: cuentas eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: delivery_info; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_info (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    empresa_entrega text,
    conductor text,
    telefono_conductor text,
    receptor text NOT NULL,
    telefono_receptor text NOT NULL,
    direccion text NOT NULL,
    referencia text,
    programado_en timestamp with time zone,
    entregado_en timestamp with time zone,
    entregado_por uuid,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE delivery_info; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.delivery_info IS 'FastRestaurant v2: delivery info. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: descuentos_aplicados; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.descuentos_aplicados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    solicitud_id uuid NOT NULL,
    aplicado_por uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    calculo_snapshot jsonb NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT descuentos_aplicados_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE descuentos_aplicados; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.descuentos_aplicados IS 'FastRestaurant v2: descuentos aplicados. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: descuentos_asignaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.descuentos_asignaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    descuento_id uuid NOT NULL,
    asignacion_id uuid NOT NULL,
    evento_cuenta_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT descuentos_asignaciones_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE descuentos_asignaciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.descuentos_asignaciones IS 'FastRestaurant v2: descuentos asignaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: descuentos_solicitudes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.descuentos_solicitudes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    cuenta_id uuid,
    tipo text NOT NULL,
    valor_solicitado numeric(18,4) NOT NULL,
    valor_aprobado numeric(18,4),
    solicitado_por uuid NOT NULL,
    revisado_por uuid,
    revisado_en timestamp with time zone,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    motivo text NOT NULL,
    version_pedido bigint NOT NULL,
    base_elegible numeric(18,2) NOT NULL,
    excepcion_acumulacion boolean DEFAULT false NOT NULL,
    calculo jsonb NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT descuentos_solicitudes_base_elegible_check CHECK ((base_elegible > (0)::numeric)),
    CONSTRAINT descuentos_solicitudes_check CHECK (((tipo <> 'porcentaje'::text) OR ((valor_solicitado <= (100)::numeric) AND ((valor_aprobado IS NULL) OR (valor_aprobado <= (100)::numeric))))),
    CONSTRAINT descuentos_solicitudes_check1 CHECK (((estado <> 'aprobado'::text) OR ((valor_aprobado IS NOT NULL) AND (revisado_por IS NOT NULL) AND (revisado_en IS NOT NULL)))),
    CONSTRAINT descuentos_solicitudes_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'aprobado'::text, 'rechazado'::text]))),
    CONSTRAINT descuentos_solicitudes_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT descuentos_solicitudes_tipo_check CHECK ((tipo = ANY (ARRAY['porcentaje'::text, 'importe'::text]))),
    CONSTRAINT descuentos_solicitudes_valor_aprobado_check CHECK ((valor_aprobado > (0)::numeric)),
    CONSTRAINT descuentos_solicitudes_valor_solicitado_check CHECK ((valor_solicitado > (0)::numeric)),
    CONSTRAINT descuentos_solicitudes_version_pedido_check CHECK ((version_pedido > 0))
);


--
-- Name: TABLE descuentos_solicitudes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.descuentos_solicitudes IS 'FastRestaurant v2: descuentos solicitudes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: descuentos_solicitudes_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.descuentos_solicitudes_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    solicitud_id uuid NOT NULL,
    asignacion_id uuid NOT NULL,
    base_elegible numeric(18,2) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT descuentos_solicitudes_detalle_base_elegible_check CHECK ((base_elegible > (0)::numeric))
);


--
-- Name: TABLE descuentos_solicitudes_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.descuentos_solicitudes_detalle IS 'FastRestaurant v2: descuentos solicitudes detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: desembolsos_propinas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.desembolsos_propinas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    turno_id uuid NOT NULL,
    beneficiario_id uuid NOT NULL,
    entregado_por uuid NOT NULL,
    autorizacion_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    entregado_en timestamp with time zone NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT desembolsos_propinas_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE desembolsos_propinas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.desembolsos_propinas IS 'FastRestaurant v2: desembolsos propinas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: desembolsos_propinas_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.desembolsos_propinas_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    desembolso_id uuid NOT NULL,
    propina_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT desembolsos_propinas_detalle_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE desembolsos_propinas_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.desembolsos_propinas_detalle IS 'FastRestaurant v2: desembolsos propinas detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: documentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    tipo text NOT NULL,
    codigo text NOT NULL,
    cuenta_id uuid,
    pago_id uuid,
    ajuste_id uuid,
    recepcion_id uuid,
    turno_id uuid,
    emitido_por uuid NOT NULL,
    emitido_en timestamp with time zone NOT NULL,
    snapshot jsonb NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT documentos_check CHECK ((((tipo = 'precuenta'::text) AND (cuenta_id IS NOT NULL) AND (num_nonnulls(pago_id, ajuste_id, recepcion_id, turno_id) = 0)) OR ((tipo = 'comprobante_pago'::text) AND (pago_id IS NOT NULL) AND (num_nonnulls(ajuste_id, recepcion_id, turno_id) = 0)) OR ((tipo = 'diferencia_inventario'::text) AND (ajuste_id IS NOT NULL) AND (num_nonnulls(cuenta_id, pago_id, recepcion_id, turno_id) = 0)) OR ((tipo = 'recepcion'::text) AND (recepcion_id IS NOT NULL) AND (num_nonnulls(cuenta_id, pago_id, ajuste_id, turno_id) = 0)) OR ((tipo = 'cierre_caja'::text) AND (turno_id IS NOT NULL) AND (num_nonnulls(cuenta_id, pago_id, ajuste_id, recepcion_id) = 0)))),
    CONSTRAINT documentos_snapshot_check CHECK ((jsonb_typeof(snapshot) = 'object'::text)),
    CONSTRAINT documentos_tipo_check CHECK ((tipo = ANY (ARRAY['precuenta'::text, 'comprobante_pago'::text, 'diferencia_inventario'::text, 'recepcion'::text, 'cierre_caja'::text])))
);


--
-- Name: TABLE documentos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.documentos IS 'FastRestaurant v2: documentos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: documentos_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documentos_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    documento_id uuid NOT NULL,
    descripcion text NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    precio_unitario numeric(18,2) NOT NULL,
    importe numeric(18,2) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT documentos_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT documentos_detalle_importe_check CHECK ((importe >= (0)::numeric)),
    CONSTRAINT documentos_detalle_precio_unitario_check CHECK ((precio_unitario >= (0)::numeric))
);


--
-- Name: TABLE documentos_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.documentos_detalle IS 'FastRestaurant v2: documentos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: empresas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.empresas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    razon_social text,
    identificacion_fiscal text,
    moneda character(3) DEFAULT 'HNL'::bpchar NOT NULL,
    zona_horaria text DEFAULT 'America/Tegucigalpa'::text NOT NULL,
    direccion text,
    telefono text,
    correo text,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT empresas_moneda_check CHECK ((moneda ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT empresas_nombre_check CHECK ((btrim(nombre) <> ''::text))
);


--
-- Name: TABLE empresas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.empresas IS 'FastRestaurant v2: empresas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: equivalencias_unidad; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equivalencias_unidad (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    unidad_origen_id uuid NOT NULL,
    factor_a_base numeric(24,12) NOT NULL,
    vigente_desde timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    vigente_hasta timestamp with time zone,
    creado_por uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT equivalencias_unidad_check CHECK (((vigente_hasta IS NULL) OR (vigente_hasta > vigente_desde))),
    CONSTRAINT equivalencias_unidad_factor_a_base_check CHECK ((factor_a_base > (0)::numeric))
);


--
-- Name: TABLE equivalencias_unidad; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.equivalencias_unidad IS 'FastRestaurant v2: equivalencias unidad. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: estaciones_cocina; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estaciones_cocina (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    nombre text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE estaciones_cocina; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.estaciones_cocina IS 'FastRestaurant v2: estaciones cocina. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: eventos_catering; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eventos_catering (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    inicio_previsto timestamp with time zone,
    fin_previsto timestamp with time zone,
    personas_previstas integer,
    lugar text,
    creado_por uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT eventos_catering_check CHECK (((fin_previsto IS NULL) OR (inicio_previsto IS NULL) OR (fin_previsto > inicio_previsto))),
    CONSTRAINT eventos_catering_personas_previstas_check CHECK ((personas_previstas > 0))
);


--
-- Name: TABLE eventos_catering; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.eventos_catering IS 'FastRestaurant v2: eventos catering. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: existencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.existencias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    ubicacion_id uuid NOT NULL,
    lote_id uuid,
    cantidad numeric(20,6) DEFAULT 0 NOT NULL,
    cantidad_reservada numeric(20,6) DEFAULT 0 NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT existencias_cantidad_check CHECK ((cantidad >= (0)::numeric)),
    CONSTRAINT existencias_cantidad_reservada_check CHECK ((cantidad_reservada >= (0)::numeric)),
    CONSTRAINT existencias_check CHECK ((cantidad_reservada <= cantidad)),
    CONSTRAINT existencias_version_check CHECK ((version > 0))
);


--
-- Name: TABLE existencias; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.existencias IS 'FastRestaurant v2: existencias. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: folios_diarios_comandas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.folios_diarios_comandas (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    fecha date NOT NULL,
    ultimo integer NOT NULL,
    CONSTRAINT folios_diarios_comandas_ultimo_check CHECK ((ultimo > 0))
);


--
-- Name: importaciones_catalogo_preview; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.importaciones_catalogo_preview (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    huella text NOT NULL,
    contenido jsonb NOT NULL,
    resultado jsonb,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: impresoras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.impresoras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    nombre text NOT NULL,
    conexion text NOT NULL,
    direccion text,
    puerto integer,
    ancho_papel_mm integer,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT impresoras_ancho_papel_mm_check CHECK ((ancho_papel_mm > 0)),
    CONSTRAINT impresoras_conexion_check CHECK ((conexion = ANY (ARRAY['red'::text, 'usb'::text, 'sistema'::text]))),
    CONSTRAINT impresoras_puerto_check CHECK (((puerto >= 1) AND (puerto <= 65535)))
);


--
-- Name: TABLE impresoras; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.impresoras IS 'FastRestaurant v2: impresoras. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: insumos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insumos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    categoria_id uuid NOT NULL,
    unidad_base_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    tipo text NOT NULL,
    descripcion text,
    perecedero boolean DEFAULT false NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    presentacion_tipo text,
    contenido_presentacion numeric(20,6),
    unidad_contenido_id uuid,
    modalidad_stock text,
    tipos_conservacion text[],
    indicaciones_conservacion text DEFAULT ''::text NOT NULL,
    CONSTRAINT insumos_modalidad_stock_check CHECK ((modalidad_stock = ANY (ARRAY['bruto'::text, 'porcionado'::text, 'mixto'::text]))),
    CONSTRAINT insumos_nombre_check CHECK ((btrim(nombre) <> ''::text)),
    CONSTRAINT insumos_presentacion_completa CHECK ((((presentacion_tipo IS NULL) AND (contenido_presentacion IS NULL) AND (unidad_contenido_id IS NULL)) OR ((presentacion_tipo = ANY (ARRAY['granel'::text, 'porcion'::text, 'unidad'::text, 'caja'::text, 'bote'::text, 'saco'::text, 'arroba'::text])) AND (contenido_presentacion > (0)::numeric) AND (unidad_contenido_id IS NOT NULL)))),
    CONSTRAINT insumos_presentacion_todos_campos CHECK ((num_nonnulls(presentacion_tipo, contenido_presentacion, unidad_contenido_id) = ANY (ARRAY[0, 3]))),
    CONSTRAINT insumos_tipo_check CHECK ((tipo = ANY (ARRAY['materia_prima'::text, 'preparado'::text, 'reventa'::text]))),
    CONSTRAINT insumos_tipos_conservacion_validos CHECK (((tipos_conservacion IS NULL) OR ((array_ndims(tipos_conservacion) = 1) AND (array_lower(tipos_conservacion, 1) = 1) AND ((cardinality(tipos_conservacion) >= 1) AND (cardinality(tipos_conservacion) <= 3)) AND (tipos_conservacion <@ ARRAY['ambiente'::text, 'refrigerado'::text, 'congelado'::text]) AND ((cardinality(tipos_conservacion) < 2) OR (tipos_conservacion[1] <> tipos_conservacion[2])) AND ((cardinality(tipos_conservacion) < 3) OR ((tipos_conservacion[1] <> tipos_conservacion[3]) AND (tipos_conservacion[2] <> tipos_conservacion[3]))))))
);


--
-- Name: TABLE insumos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.insumos IS 'FastRestaurant v2: insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: COLUMN insumos.contenido_presentacion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.insumos.contenido_presentacion IS 'Contenido por unidad base de empaque; no convierte ni reexpresa saldos históricos.';


--
-- Name: COLUMN insumos.modalidad_stock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.insumos.modalidad_stock IS 'Clasificación del catálogo: bruto, porcionado o híbrido. No convierte unidades ni existencias. NULL: ficha anterior, revisar según presentación.';


--
-- Name: insumos_proveedores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insumos_proveedores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    proveedor_id uuid NOT NULL,
    codigo_proveedor text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE insumos_proveedores; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.insumos_proveedores IS 'FastRestaurant v2: insumos proveedores. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: intentos_impresion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.intentos_impresion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    trabajo_id uuid NOT NULL,
    numero integer NOT NULL,
    iniciado_en timestamp with time zone NOT NULL,
    finalizado_en timestamp with time zone,
    estado_transporte text NOT NULL,
    estado_fisico text DEFAULT 'desconocido'::text NOT NULL,
    evidencia text,
    error_codigo text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT intentos_impresion_check CHECK (((finalizado_en IS NULL) OR (finalizado_en >= iniciado_en))),
    CONSTRAINT intentos_impresion_check1 CHECK (((estado_fisico <> 'verificado'::text) OR (COALESCE(btrim(evidencia), ''::text) <> ''::text))),
    CONSTRAINT intentos_impresion_estado_fisico_check CHECK ((estado_fisico = ANY (ARRAY['desconocido'::text, 'verificado'::text]))),
    CONSTRAINT intentos_impresion_estado_transporte_check CHECK ((estado_transporte = ANY (ARRAY['pendiente'::text, 'enviado'::text, 'fallido'::text, 'incierto'::text]))),
    CONSTRAINT intentos_impresion_numero_check CHECK ((numero > 0))
);


--
-- Name: TABLE intentos_impresion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.intentos_impresion IS 'FastRestaurant v2: intentos impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: intentos_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.intentos_pago (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    cuenta_id uuid NOT NULL,
    turno_id uuid NOT NULL,
    cajero_id uuid NOT NULL,
    estado text DEFAULT 'admitido'::text NOT NULL,
    efectivo_declarado numeric(18,2),
    clave_operacion uuid NOT NULL,
    hash_solicitud text NOT NULL,
    resuelto_en timestamp with time zone,
    resolucion text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT intentos_pago_efectivo_declarado_check CHECK ((efectivo_declarado >= (0)::numeric)),
    CONSTRAINT intentos_pago_estado_check CHECK ((estado = ANY (ARRAY['admitido'::text, 'confirmado'::text, 'rechazado'::text, 'requiere_revision'::text]))),
    CONSTRAINT intentos_pago_hash_solicitud_check CHECK ((hash_solicitud ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: TABLE intentos_pago; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.intentos_pago IS 'FastRestaurant v2: intentos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: intentos_pago_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.intentos_pago_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    intento_id uuid NOT NULL,
    usuario_id uuid,
    estado text NOT NULL,
    datos jsonb DEFAULT '{}'::jsonb NOT NULL,
    clave_evento uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE intentos_pago_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.intentos_pago_eventos IS 'FastRestaurant v2: intentos pago eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: lotes_insumos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lotes_insumos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    codigo text NOT NULL,
    proveedor_id uuid,
    fecha_produccion date,
    fecha_vencimiento date,
    costo_unitario_base numeric(20,6),
    bloqueado boolean DEFAULT false NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT lotes_insumos_check CHECK (((fecha_produccion IS NULL) OR (fecha_vencimiento IS NULL) OR (fecha_vencimiento >= fecha_produccion))),
    CONSTRAINT lotes_insumos_costo_unitario_base_check CHECK ((costo_unitario_base >= (0)::numeric))
);


--
-- Name: TABLE lotes_insumos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.lotes_insumos IS 'FastRestaurant v2: lotes insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: mesas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mesas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    area_id uuid NOT NULL,
    numero text NOT NULL,
    capacidad integer NOT NULL,
    temporal boolean DEFAULT false NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    numero_area integer NOT NULL,
    CONSTRAINT ck_mesas_numero_area CHECK (((numero_area >= 1) AND (numero_area <= 99999))),
    CONSTRAINT mesas_capacidad_check CHECK ((capacidad > 0)),
    CONSTRAINT mesas_version_check CHECK ((version > 0))
);


--
-- Name: TABLE mesas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.mesas IS 'FastRestaurant v2: mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: metodos_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.metodos_pago (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    es_efectivo boolean DEFAULT false NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT metodos_pago_codigo_check CHECK ((codigo <> 'mixto'::text))
);


--
-- Name: TABLE metodos_pago; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.metodos_pago IS 'FastRestaurant v2: metodos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: minimos_catalogo_insumos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.minimos_catalogo_insumos (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    minimo numeric(20,6) NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT minimos_catalogo_insumos_minimo_check CHECK ((minimo >= (0)::numeric))
);


--
-- Name: movimientos_caja; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.movimientos_caja (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    turno_id uuid NOT NULL,
    tipo text NOT NULL,
    importe_delta numeric(18,2) NOT NULL,
    pago_parte_id uuid,
    desembolso_id uuid,
    ajuste_cierre_id uuid,
    traspaso_id uuid,
    autorizacion_id uuid,
    usuario_id uuid NOT NULL,
    motivo text NOT NULL,
    ocurrido_en timestamp with time zone NOT NULL,
    clave_operacion uuid NOT NULL,
    indice_operacion integer NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT movimientos_caja_check CHECK (((tipo <> ALL (ARRAY['retiro'::text, 'propina_entregada'::text, 'traspaso_salida'::text])) OR (importe_delta < (0)::numeric))),
    CONSTRAINT movimientos_caja_check1 CHECK (((tipo <> ALL (ARRAY['cobro'::text, 'ingreso'::text, 'traspaso_entrada'::text])) OR (importe_delta > (0)::numeric))),
    CONSTRAINT movimientos_caja_check2 CHECK (((tipo <> 'retiro'::text) OR (autorizacion_id IS NOT NULL))),
    CONSTRAINT movimientos_caja_check3 CHECK (((tipo = 'cobro'::text) = (pago_parte_id IS NOT NULL))),
    CONSTRAINT movimientos_caja_check4 CHECK (((tipo = 'propina_entregada'::text) = (desembolso_id IS NOT NULL))),
    CONSTRAINT movimientos_caja_check5 CHECK (((tipo = 'ajuste_cierre'::text) = (ajuste_cierre_id IS NOT NULL))),
    CONSTRAINT movimientos_caja_check6 CHECK (((tipo = ANY (ARRAY['traspaso_salida'::text, 'traspaso_entrada'::text])) = (traspaso_id IS NOT NULL))),
    CONSTRAINT movimientos_caja_importe_delta_check CHECK ((importe_delta <> (0)::numeric)),
    CONSTRAINT movimientos_caja_indice_operacion_check CHECK ((indice_operacion > 0)),
    CONSTRAINT movimientos_caja_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT movimientos_caja_tipo_check CHECK ((tipo = ANY (ARRAY['cobro'::text, 'ingreso'::text, 'retiro'::text, 'propina_entregada'::text, 'ajuste_cierre'::text, 'traspaso_salida'::text, 'traspaso_entrada'::text])))
);


--
-- Name: TABLE movimientos_caja; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.movimientos_caja IS 'FastRestaurant v2: movimientos caja. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: movimientos_inventario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.movimientos_inventario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    tipo text NOT NULL,
    cantidad_delta numeric(20,6) NOT NULL,
    version_saldo bigint NOT NULL,
    usuario_id uuid NOT NULL,
    ocurrido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    fecha_efectiva timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    motivo text NOT NULL,
    recepcion_detalle_id uuid,
    traslado_despacho_id uuid,
    traslado_recepcion_id uuid,
    produccion_detalle_id uuid,
    porcion_preparada_id uuid,
    consumo_pedido_id uuid,
    ajuste_detalle_id uuid,
    corrige_movimiento_id uuid,
    evento_catering_id uuid,
    clave_operacion uuid NOT NULL,
    indice_operacion integer NOT NULL,
    hash_solicitud text NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT movimientos_inventario_cantidad_delta_check CHECK ((cantidad_delta <> (0)::numeric)),
    CONSTRAINT movimientos_inventario_check CHECK ((num_nonnulls(recepcion_detalle_id, traslado_despacho_id, traslado_recepcion_id, produccion_detalle_id, porcion_preparada_id, consumo_pedido_id, ajuste_detalle_id) =
CASE
    WHEN (tipo = ANY (ARRAY['merma'::text, 'consumo_manual'::text, 'apertura'::text, 'recuperacion'::text])) THEN 0
    ELSE 1
END)),
    CONSTRAINT movimientos_inventario_check1 CHECK (((tipo = 'ajuste'::text) = (ajuste_detalle_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check10 CHECK (((corrige_movimiento_id IS NULL) OR (corrige_movimiento_id <> id))),
    CONSTRAINT movimientos_inventario_check2 CHECK (((tipo = 'recepcion'::text) = (recepcion_detalle_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check3 CHECK (((tipo = ANY (ARRAY['traslado_salida'::text, 'traslado_transito_entrada'::text])) = (traslado_despacho_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check4 CHECK (((tipo = ANY (ARRAY['traslado_transito_salida'::text, 'traslado_entrada'::text])) = (traslado_recepcion_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check5 CHECK (((tipo = 'consumo_produccion'::text) = (produccion_detalle_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check6 CHECK (((tipo = 'entrada_produccion'::text) = (porcion_preparada_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check7 CHECK (((tipo = 'consumo_pedido'::text) = (consumo_pedido_id IS NOT NULL))),
    CONSTRAINT movimientos_inventario_check8 CHECK (((tipo <> ALL (ARRAY['recepcion'::text, 'entrada_produccion'::text, 'traslado_entrada'::text, 'traslado_transito_entrada'::text, 'apertura'::text, 'recuperacion'::text])) OR (cantidad_delta > (0)::numeric))),
    CONSTRAINT movimientos_inventario_check9 CHECK (((tipo <> ALL (ARRAY['consumo_produccion'::text, 'consumo_pedido'::text, 'traslado_salida'::text, 'traslado_transito_salida'::text, 'merma'::text, 'consumo_manual'::text])) OR (cantidad_delta < (0)::numeric))),
    CONSTRAINT movimientos_inventario_hash_solicitud_check CHECK ((hash_solicitud ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT movimientos_inventario_indice_operacion_check CHECK ((indice_operacion > 0)),
    CONSTRAINT movimientos_inventario_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT movimientos_inventario_tipo_check CHECK ((tipo = ANY (ARRAY['recepcion'::text, 'traslado_salida'::text, 'traslado_transito_entrada'::text, 'traslado_transito_salida'::text, 'traslado_entrada'::text, 'consumo_produccion'::text, 'entrada_produccion'::text, 'consumo_pedido'::text, 'ajuste'::text, 'merma'::text, 'consumo_manual'::text, 'apertura'::text, 'recuperacion'::text]))),
    CONSTRAINT movimientos_inventario_version_saldo_check CHECK ((version_saldo > 1))
);


--
-- Name: TABLE movimientos_inventario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.movimientos_inventario IS 'FastRestaurant v2: movimientos inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: operaciones_turnos_caja; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operaciones_turnos_caja (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    turno_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    clave uuid NOT NULL,
    accion text NOT NULL,
    hash_solicitud text NOT NULL,
    datos jsonb NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT operaciones_turnos_caja_accion_check CHECK ((accion = ANY (ARRAY['abrir'::text, 'arqueo'::text, 'cerrar'::text]))),
    CONSTRAINT operaciones_turnos_caja_datos_check CHECK ((jsonb_typeof(datos) = 'object'::text)),
    CONSTRAINT operaciones_turnos_caja_hash_solicitud_check CHECK ((hash_solicitud ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: pagos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    cuenta_id uuid NOT NULL,
    turno_id uuid NOT NULL,
    intento_id uuid NOT NULL,
    registrado_por uuid NOT NULL,
    pagado_en timestamp with time zone NOT NULL,
    importe_total numeric(18,2) NOT NULL,
    clave_operacion uuid NOT NULL,
    hash_solicitud text NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pagos_hash_solicitud_check CHECK ((hash_solicitud ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT pagos_importe_total_check CHECK ((importe_total > (0)::numeric))
);


--
-- Name: TABLE pagos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pagos IS 'FastRestaurant v2: pagos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pagos_imputaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos_imputaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pago_parte_id uuid NOT NULL,
    asignacion_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    cantidad numeric(20,6),
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pagos_imputaciones_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT pagos_imputaciones_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE pagos_imputaciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pagos_imputaciones IS 'FastRestaurant v2: pagos imputaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pagos_partes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos_partes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pago_id uuid NOT NULL,
    metodo_id uuid NOT NULL,
    principal numeric(18,2) NOT NULL,
    propina numeric(18,2) DEFAULT 0 NOT NULL,
    recibido numeric(18,2),
    cambio numeric(18,2) DEFAULT 0 NOT NULL,
    referencia text,
    tarjeta_ultimos_cuatro character(4),
    referencia_autorizacion text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pagos_partes_cambio_check CHECK ((cambio >= (0)::numeric)),
    CONSTRAINT pagos_partes_check CHECK (((principal + propina) > (0)::numeric)),
    CONSTRAINT pagos_partes_check1 CHECK (((recibido IS NULL) OR (recibido >= (principal + propina)))),
    CONSTRAINT pagos_partes_principal_check CHECK ((principal >= (0)::numeric)),
    CONSTRAINT pagos_partes_propina_check CHECK ((propina >= (0)::numeric)),
    CONSTRAINT pagos_partes_tarjeta_ultimos_cuatro_check CHECK ((tarjeta_ultimos_cuatro ~ '^[0-9]{4}$'::text))
);


--
-- Name: TABLE pagos_partes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pagos_partes IS 'FastRestaurant v2: pagos partes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pedidos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedidos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    tipo text NOT NULL,
    sesion_mesa_id uuid,
    creado_por uuid NOT NULL,
    tomado_por uuid NOT NULL,
    modificado_por uuid NOT NULL,
    confirmado_por uuid,
    confirmado_en timestamp with time zone,
    cancelado_por uuid,
    cancelado_en timestamp with time zone,
    motivo_cancelacion text,
    cliente_nombre text,
    estado text DEFAULT 'borrador'::text NOT NULL,
    observaciones text,
    clave_operacion uuid NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    pedido_cuenta_id uuid,
    CONSTRAINT pedidos_check CHECK (((tipo = 'local'::text) = (sesion_mesa_id IS NOT NULL))),
    CONSTRAINT pedidos_check1 CHECK (((estado <> 'cancelado'::text) OR ((cancelado_por IS NOT NULL) AND (cancelado_en IS NOT NULL) AND (COALESCE(btrim(motivo_cancelacion), ''::text) <> ''::text)))),
    CONSTRAINT pedidos_check2 CHECK (((confirmado_por IS NULL) = (confirmado_en IS NULL))),
    CONSTRAINT pedidos_cuenta_local CHECK (((pedido_cuenta_id IS NULL) OR ((tipo = 'local'::text) AND (pedido_cuenta_id <> id)))),
    CONSTRAINT pedidos_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'confirmado'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'finalizado'::text, 'cancelado'::text]))),
    CONSTRAINT pedidos_tipo_check CHECK ((tipo = ANY (ARRAY['local'::text, 'delivery'::text, 'pickup'::text]))),
    CONSTRAINT pedidos_version_check CHECK ((version > 0))
);


--
-- Name: TABLE pedidos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pedidos IS 'FastRestaurant v2: pedidos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pedidos_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedidos_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    producto_sucursal_id uuid NOT NULL,
    nombre_producto text NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    precio_unitario numeric(18,2) NOT NULL,
    modalidad text NOT NULL,
    receta_id uuid,
    insumo_preparado_id uuid,
    impuestos_snapshot jsonb DEFAULT '[]'::jsonb NOT NULL,
    importe_impuesto numeric(18,2) DEFAULT 0 NOT NULL,
    importe_original numeric(18,2) NOT NULL,
    secuencia bigint NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pedidos_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT pedidos_detalle_check CHECK ((((modalidad = 'directa'::text) AND (receta_id IS NOT NULL) AND (insumo_preparado_id IS NULL)) OR ((modalidad = 'preparado'::text) AND (insumo_preparado_id IS NOT NULL) AND (receta_id IS NULL)) OR ((modalidad = 'sin_control'::text) AND (receta_id IS NULL) AND (insumo_preparado_id IS NULL)))),
    CONSTRAINT pedidos_detalle_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'cancelado'::text]))),
    CONSTRAINT pedidos_detalle_importe_impuesto_check CHECK ((importe_impuesto >= (0)::numeric)),
    CONSTRAINT pedidos_detalle_importe_original_check CHECK ((importe_original >= (0)::numeric)),
    CONSTRAINT pedidos_detalle_modalidad_check CHECK ((modalidad = ANY (ARRAY['directa'::text, 'preparado'::text, 'sin_control'::text]))),
    CONSTRAINT pedidos_detalle_precio_unitario_check CHECK ((precio_unitario >= (0)::numeric)),
    CONSTRAINT pedidos_detalle_secuencia_check CHECK ((secuencia > 0))
);


--
-- Name: TABLE pedidos_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pedidos_detalle IS 'FastRestaurant v2: pedidos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pedidos_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedidos_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    pedido_detalle_id uuid,
    usuario_id uuid,
    actor_tipo text DEFAULT 'usuario'::text NOT NULL,
    accion text NOT NULL,
    estado_anterior text,
    estado_nuevo text,
    motivo text,
    datos jsonb DEFAULT '{}'::jsonb NOT NULL,
    ocurrido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    clave_evento uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pedidos_eventos_actor_tipo_check CHECK ((actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))),
    CONSTRAINT pedidos_eventos_check CHECK (((actor_tipo <> 'usuario'::text) OR (usuario_id IS NOT NULL)))
);


--
-- Name: TABLE pedidos_eventos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pedidos_eventos IS 'FastRestaurant v2: pedidos eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pedidos_revisiones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedidos_revisiones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_detalle_id uuid NOT NULL,
    autorizacion_id uuid,
    usuario_id uuid NOT NULL,
    version integer NOT NULL,
    anterior jsonb NOT NULL,
    nuevo jsonb NOT NULL,
    motivo text NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT pedidos_revisiones_motivo_check CHECK ((btrim(motivo) <> ''::text)),
    CONSTRAINT pedidos_revisiones_version_check CHECK ((version > 0))
);


--
-- Name: TABLE pedidos_revisiones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pedidos_revisiones IS 'FastRestaurant v2: pedidos revisiones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: permisos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permisos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    descripcion text NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT permisos_codigo_check CHECK ((codigo ~ '^[a-z][a-z0-9_.]+$'::text))
);


--
-- Name: TABLE permisos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.permisos IS 'FastRestaurant v2: permisos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: pickup_info; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pickup_info (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pedido_id uuid NOT NULL,
    solicitante text NOT NULL,
    telefono_solicitante text,
    persona_retira text NOT NULL,
    telefono_retira text,
    programado_en timestamp with time zone,
    retirado_en timestamp with time zone,
    entregado_por uuid,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE pickup_info; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.pickup_info IS 'FastRestaurant v2: pickup info. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: politicas_stock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.politicas_stock (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    ubicacion_id uuid NOT NULL,
    stock_minimo numeric(20,6) NOT NULL,
    stock_objetivo numeric(20,6) NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_por uuid NOT NULL,
    modificado_por uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT politicas_stock_check CHECK ((stock_objetivo >= stock_minimo)),
    CONSTRAINT politicas_stock_stock_minimo_check CHECK ((stock_minimo >= (0)::numeric))
);


--
-- Name: TABLE politicas_stock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.politicas_stock IS 'FastRestaurant v2: politicas stock. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: porciones_preparadas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.porciones_preparadas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    produccion_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    cantidad_producida_base numeric(20,6) NOT NULL,
    numero_porciones integer,
    peso_neto numeric(20,6),
    unidad_peso_id uuid,
    producido_en timestamp with time zone NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT porciones_preparadas_cantidad_producida_base_check CHECK ((cantidad_producida_base > (0)::numeric)),
    CONSTRAINT porciones_preparadas_check CHECK (((peso_neto IS NULL) = (unidad_peso_id IS NULL))),
    CONSTRAINT porciones_preparadas_numero_porciones_check CHECK ((numero_porciones > 0)),
    CONSTRAINT porciones_preparadas_peso_neto_check CHECK ((peso_neto > (0)::numeric))
);


--
-- Name: TABLE porciones_preparadas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.porciones_preparadas IS 'FastRestaurant v2: porciones preparadas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: producciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.producciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    receta_id uuid NOT NULL,
    modalidad text NOT NULL,
    pedido_detalle_id uuid,
    evento_catering_id uuid,
    cantidad_elaborada numeric(20,6) NOT NULL,
    unidad_id uuid NOT NULL,
    receta_snapshot jsonb NOT NULL,
    estado text DEFAULT 'borrador'::text NOT NULL,
    producido_por uuid NOT NULL,
    iniciado_en timestamp with time zone NOT NULL,
    finalizado_en timestamp with time zone,
    clave_operacion uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT producciones_cantidad_elaborada_check CHECK ((cantidad_elaborada > (0)::numeric)),
    CONSTRAINT producciones_check CHECK (((modalidad = 'directa'::text) = (pedido_detalle_id IS NOT NULL))),
    CONSTRAINT producciones_check1 CHECK (((finalizado_en IS NULL) OR (finalizado_en >= iniciado_en))),
    CONSTRAINT producciones_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text]))),
    CONSTRAINT producciones_modalidad_check CHECK ((modalidad = ANY (ARRAY['directa'::text, 'anticipada'::text]))),
    CONSTRAINT producciones_receta_snapshot_check CHECK ((jsonb_typeof(receta_snapshot) = 'object'::text))
);


--
-- Name: TABLE producciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.producciones IS 'FastRestaurant v2: producciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: producciones_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.producciones_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    produccion_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    cantidad_consumida_base numeric(20,6) NOT NULL,
    cantidad_merma_base numeric(20,6) DEFAULT 0 NOT NULL,
    costo_unitario_base numeric(20,6),
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT producciones_detalle_cantidad_consumida_base_check CHECK ((cantidad_consumida_base > (0)::numeric)),
    CONSTRAINT producciones_detalle_check CHECK (((cantidad_merma_base >= (0)::numeric) AND (cantidad_merma_base <= cantidad_consumida_base))),
    CONSTRAINT producciones_detalle_costo_unitario_base_check CHECK ((costo_unitario_base >= (0)::numeric))
);


--
-- Name: TABLE producciones_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.producciones_detalle IS 'FastRestaurant v2: producciones detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: productos_estaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.productos_estaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    producto_sucursal_id uuid NOT NULL,
    estacion_id uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE productos_estaciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.productos_estaciones IS 'FastRestaurant v2: productos estaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: productos_menu; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.productos_menu (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    categoria_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    fotografia jsonb,
    CONSTRAINT ck_producto_menu_fotografia CHECK (((fotografia IS NULL) OR ((jsonb_typeof(fotografia) = 'object'::text) AND (octet_length((fotografia)::text) <= 4200000))))
);


--
-- Name: TABLE productos_menu; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.productos_menu IS 'FastRestaurant v2: productos menu. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: productos_sucursales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.productos_sucursales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    producto_id uuid NOT NULL,
    precio numeric(18,2) NOT NULL,
    impuesto_incluido boolean DEFAULT false NOT NULL,
    configuracion_impuestos jsonb DEFAULT '[]'::jsonb NOT NULL,
    modalidad text NOT NULL,
    receta_id uuid,
    insumo_preparado_id uuid,
    disponible_manual boolean DEFAULT true NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT productos_sucursales_check CHECK ((((modalidad = 'directa'::text) AND (receta_id IS NOT NULL) AND (insumo_preparado_id IS NULL)) OR ((modalidad = 'preparado'::text) AND (insumo_preparado_id IS NOT NULL) AND (receta_id IS NULL)) OR ((modalidad = 'sin_control'::text) AND (receta_id IS NULL) AND (insumo_preparado_id IS NULL)))),
    CONSTRAINT productos_sucursales_configuracion_impuestos_check CHECK ((jsonb_typeof(configuracion_impuestos) = 'array'::text)),
    CONSTRAINT productos_sucursales_modalidad_check CHECK ((modalidad = ANY (ARRAY['directa'::text, 'preparado'::text, 'sin_control'::text]))),
    CONSTRAINT productos_sucursales_precio_check CHECK ((precio >= (0)::numeric)),
    CONSTRAINT productos_sucursales_version_check CHECK ((version > 0))
);


--
-- Name: TABLE productos_sucursales; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.productos_sucursales IS 'FastRestaurant v2: productos sucursales. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: propinas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.propinas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    pago_parte_id uuid NOT NULL,
    beneficiario_id uuid NOT NULL,
    importe numeric(18,2) NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT propinas_importe_check CHECK ((importe > (0)::numeric))
);


--
-- Name: TABLE propinas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.propinas IS 'FastRestaurant v2: propinas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: proveedores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proveedores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    nombre text NOT NULL,
    identificacion_fiscal text,
    contacto text,
    telefono text,
    correo text,
    direccion text,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    numero bigint NOT NULL,
    giro text,
    cargo text,
    ciudad text,
    departamento text
);


--
-- Name: TABLE proveedores; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.proveedores IS 'FastRestaurant v2: proveedores. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: COLUMN proveedores.numero; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.proveedores.numero IS 'Número automático e inmutable para mostrar el código PRV; puede contener saltos.';


--
-- Name: proveedores_numero_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.proveedores ALTER COLUMN numero ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.proveedores_numero_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: recepciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recepciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    recibido_por uuid NOT NULL,
    recibido_en timestamp with time zone NOT NULL,
    estado text DEFAULT 'borrador'::text NOT NULL,
    clave_operacion uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    documento_proveedor text,
    fecha_recepcion date,
    hash_solicitud text,
    factura_adjunto jsonb,
    hora_recepcion time(0) without time zone,
    CONSTRAINT ck_recepcion_factura_adjunto CHECK (((factura_adjunto IS NULL) OR ((jsonb_typeof(factura_adjunto) = 'object'::text) AND (octet_length((factura_adjunto)::text) <= 4200000)))),
    CONSTRAINT recepciones_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text]))),
    CONSTRAINT recepciones_hash_solicitud_check CHECK (((hash_solicitud IS NULL) OR (hash_solicitud ~ '^[a-f0-9]{64}$'::text)))
);


--
-- Name: TABLE recepciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.recepciones IS 'FastRestaurant v2: recepciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: recepciones_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recepciones_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    recepcion_id uuid NOT NULL,
    compra_detalle_id uuid,
    proveedor_id uuid NOT NULL,
    existencia_id uuid NOT NULL,
    unidad_id uuid NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    factor_a_base numeric(24,12) NOT NULL,
    cantidad_base numeric(20,6) GENERATED ALWAYS AS (round((cantidad * factor_a_base), 6)) STORED,
    costo_unitario numeric(20,6) NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    temperatura_recibida numeric(5,2),
    condicion_empaque text,
    motivo_sin_vencimiento text,
    presentacion_snapshot jsonb,
    CONSTRAINT recepciones_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT recepciones_detalle_check CHECK ((round((cantidad * factor_a_base), 6) > (0)::numeric)),
    CONSTRAINT recepciones_detalle_condicion_empaque_check CHECK (((condicion_empaque IS NULL) OR (condicion_empaque = 'integro'::text))),
    CONSTRAINT recepciones_detalle_costo_unitario_check CHECK ((costo_unitario >= (0)::numeric)),
    CONSTRAINT recepciones_detalle_factor_a_base_check CHECK ((factor_a_base > (0)::numeric)),
    CONSTRAINT recepciones_detalle_presentacion_snapshot_check CHECK (((presentacion_snapshot IS NULL) OR (jsonb_typeof(presentacion_snapshot) = 'object'::text)))
);


--
-- Name: TABLE recepciones_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.recepciones_detalle IS 'FastRestaurant v2: recepciones detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: COLUMN recepciones_detalle.presentacion_snapshot; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recepciones_detalle.presentacion_snapshot IS 'Presentación y contenido sellados al recibir; cantidades y costos del detalle son por presentación base.';


--
-- Name: recetas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recetas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    producto_id uuid,
    insumo_resultado_id uuid,
    nombre text NOT NULL,
    version integer NOT NULL,
    rendimiento numeric(20,6) NOT NULL,
    unidad_rendimiento_id uuid NOT NULL,
    instrucciones text,
    activa boolean DEFAULT true NOT NULL,
    creado_por uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT recetas_check CHECK ((num_nonnulls(producto_id, insumo_resultado_id) >= 1)),
    CONSTRAINT recetas_rendimiento_check CHECK ((rendimiento > (0)::numeric)),
    CONSTRAINT recetas_version_check CHECK ((version > 0))
);


--
-- Name: TABLE recetas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.recetas IS 'FastRestaurant v2: recetas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: recetas_ingredientes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recetas_ingredientes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    receta_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    unidad_id uuid NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    factor_a_base numeric(24,12) NOT NULL,
    merma_teorica_porcentaje numeric(7,4) DEFAULT 0 NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT recetas_ingredientes_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT recetas_ingredientes_factor_a_base_check CHECK ((factor_a_base > (0)::numeric)),
    CONSTRAINT recetas_ingredientes_merma_teorica_porcentaje_check CHECK (((merma_teorica_porcentaje >= (0)::numeric) AND (merma_teorica_porcentaje < (100)::numeric)))
);


--
-- Name: TABLE recetas_ingredientes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.recetas_ingredientes IS 'FastRestaurant v2: recetas ingredientes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: reservas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    nombre_cliente text NOT NULL,
    telefono text,
    inicio timestamp with time zone NOT NULL,
    fin timestamp with time zone NOT NULL,
    personas integer NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    creado_por uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT reservas_check CHECK ((fin > inicio)),
    CONSTRAINT reservas_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'atendida'::text, 'cancelada'::text, 'no_asistio'::text]))),
    CONSTRAINT reservas_personas_check CHECK ((personas > 0))
);


--
-- Name: TABLE reservas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.reservas IS 'FastRestaurant v2: reservas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: reservas_mesas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservas_mesas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    reserva_id uuid NOT NULL,
    mesa_id uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE reservas_mesas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.reservas_mesas IS 'FastRestaurant v2: reservas mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: respaldos_cobro; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.respaldos_cobro (
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    evento_cobro_id uuid NOT NULL,
    precuenta jsonb NOT NULL,
    comandas jsonb NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT respaldos_cobro_comandas_check CHECK ((jsonb_typeof(comandas) = 'array'::text)),
    CONSTRAINT respaldos_cobro_precuenta_check CHECK ((jsonb_typeof(precuenta) = 'array'::text))
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE roles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.roles IS 'FastRestaurant v2: roles. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: roles_permisos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles_permisos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    rol_id uuid NOT NULL,
    permiso_id uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE roles_permisos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.roles_permisos IS 'FastRestaurant v2: roles permisos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: rutas_impresion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rutas_impresion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    impresora_id uuid NOT NULL,
    caja_id uuid,
    estacion_id uuid,
    proposito text NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT rutas_impresion_check CHECK ((num_nonnulls(caja_id, estacion_id) = 1))
);


--
-- Name: TABLE rutas_impresion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.rutas_impresion IS 'FastRestaurant v2: rutas impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: salidas_materia_prima; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salidas_materia_prima (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    codigo text NOT NULL,
    origen_id uuid NOT NULL,
    destino_previsto_id uuid NOT NULL,
    registrado_por uuid NOT NULL,
    registrado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    origen_nombre text NOT NULL,
    destino_nombre text NOT NULL,
    responsable_nombre text NOT NULL,
    motivo text NOT NULL,
    clave_operacion uuid NOT NULL,
    hash_solicitud text NOT NULL,
    CONSTRAINT salidas_materia_prima_check CHECK ((origen_id <> destino_previsto_id)),
    CONSTRAINT salidas_materia_prima_hash_solicitud_check CHECK ((hash_solicitud ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT salidas_materia_prima_motivo_check CHECK (((length(btrim(motivo)) >= 1) AND (length(btrim(motivo)) <= 500)))
);


--
-- Name: salidas_materia_prima_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salidas_materia_prima_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    salida_id uuid NOT NULL,
    movimiento_id uuid NOT NULL,
    codigo_insumo text NOT NULL,
    nombre_insumo text NOT NULL,
    unidad text NOT NULL,
    lote text NOT NULL,
    cantidad numeric(20,6) NOT NULL,
    costo_unitario numeric(20,6) NOT NULL,
    CONSTRAINT salidas_materia_prima_detalle_cantidad_check CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT salidas_materia_prima_detalle_costo_unitario_check CHECK ((costo_unitario >= (0)::numeric))
);


--
-- Name: sesiones_mesa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sesiones_mesa (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    abierta_por uuid NOT NULL,
    abierta_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    cerrada_por uuid,
    cerrada_en timestamp with time zone,
    personas integer NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT sesiones_mesa_check CHECK (((cerrada_por IS NULL) = (cerrada_en IS NULL))),
    CONSTRAINT sesiones_mesa_check1 CHECK (((cerrada_en IS NULL) OR (cerrada_en >= abierta_en))),
    CONSTRAINT sesiones_mesa_personas_check CHECK ((personas > 0)),
    CONSTRAINT sesiones_mesa_version_check CHECK ((version > 0))
);


--
-- Name: TABLE sesiones_mesa; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.sesiones_mesa IS 'FastRestaurant v2: sesiones mesa. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: sesiones_mesa_mesas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sesiones_mesa_mesas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    sesion_mesa_id uuid NOT NULL,
    mesa_id uuid NOT NULL,
    desde timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    hasta timestamp with time zone,
    usuario_id uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT sesiones_mesa_mesas_check CHECK (((hasta IS NULL) OR (hasta > desde)))
);


--
-- Name: TABLE sesiones_mesa_mesas; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.sesiones_mesa_mesas IS 'FastRestaurant v2: sesiones mesa mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: sesiones_usuario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sesiones_usuario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    hash_token text NOT NULL,
    iniciada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expira_en timestamp with time zone NOT NULL,
    revocada_en timestamp with time zone,
    ip inet,
    dispositivo text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT sesiones_usuario_check CHECK ((expira_en > iniciada_en)),
    CONSTRAINT sesiones_usuario_check1 CHECK (((revocada_en IS NULL) OR (revocada_en >= iniciada_en))),
    CONSTRAINT sesiones_usuario_hash_token_check CHECK ((hash_token ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: TABLE sesiones_usuario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.sesiones_usuario IS 'FastRestaurant v2: sesiones usuario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: sucursales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sucursales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    direccion text,
    telefono text,
    zona_horaria text DEFAULT 'America/Tegucigalpa'::text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT sucursales_nombre_check CHECK ((btrim(nombre) <> ''::text))
);


--
-- Name: TABLE sucursales; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.sucursales IS 'FastRestaurant v2: sucursales. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: trabajos_impresion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trabajos_impresion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    impresora_id uuid NOT NULL,
    documento_id uuid,
    comanda_id uuid,
    reimpresion_de_id uuid,
    solicitado_por uuid NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT trabajos_impresion_check CHECK ((num_nonnulls(documento_id, comanda_id) = 1)),
    CONSTRAINT trabajos_impresion_check1 CHECK (((reimpresion_de_id IS NULL) OR (reimpresion_de_id <> id))),
    CONSTRAINT trabajos_impresion_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'enviando'::text, 'enviado'::text, 'fallido'::text, 'incierto'::text])))
);


--
-- Name: TABLE trabajos_impresion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.trabajos_impresion IS 'FastRestaurant v2: trabajos impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: traslados; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traslados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    solicitado_por uuid NOT NULL,
    autorizado_por uuid,
    entregado_por uuid,
    recibido_por uuid,
    solicitado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    despachado_en timestamp with time zone,
    recibido_en timestamp with time zone,
    estado text DEFAULT 'solicitado'::text NOT NULL,
    evento_catering_id uuid,
    clave_operacion uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT traslados_estado_check CHECK ((estado = ANY (ARRAY['solicitado'::text, 'autorizado'::text, 'en_transito'::text, 'parcial'::text, 'recibido'::text, 'cancelado'::text])))
);


--
-- Name: TABLE traslados; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.traslados IS 'FastRestaurant v2: traslados. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: traslados_despachos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traslados_despachos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    traslado_detalle_id uuid NOT NULL,
    cantidad_enviada numeric(20,6) NOT NULL,
    entregado_por uuid NOT NULL,
    enviado_en timestamp with time zone NOT NULL,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT traslados_despachos_cantidad_enviada_check CHECK ((cantidad_enviada > (0)::numeric))
);


--
-- Name: TABLE traslados_despachos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.traslados_despachos IS 'FastRestaurant v2: traslados despachos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: traslados_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traslados_detalle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    traslado_id uuid NOT NULL,
    existencia_origen_id uuid NOT NULL,
    existencia_transito_id uuid NOT NULL,
    existencia_destino_id uuid NOT NULL,
    cantidad_solicitada numeric(20,6) NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT traslados_detalle_cantidad_solicitada_check CHECK ((cantidad_solicitada > (0)::numeric)),
    CONSTRAINT traslados_detalle_check CHECK (((existencia_origen_id <> existencia_destino_id) AND (existencia_transito_id <> existencia_origen_id) AND (existencia_transito_id <> existencia_destino_id)))
);


--
-- Name: TABLE traslados_detalle; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.traslados_detalle IS 'FastRestaurant v2: traslados detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: traslados_recepciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traslados_recepciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    despacho_id uuid NOT NULL,
    cantidad_recibida numeric(20,6) NOT NULL,
    recibido_por uuid NOT NULL,
    recibido_en timestamp with time zone NOT NULL,
    clave_operacion uuid NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT traslados_recepciones_cantidad_recibida_check CHECK ((cantidad_recibida > (0)::numeric))
);


--
-- Name: TABLE traslados_recepciones; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.traslados_recepciones IS 'FastRestaurant v2: traslados recepciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: traspasos_efectivo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traspasos_efectivo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    turno_origen_id uuid NOT NULL,
    turno_destino_id uuid,
    modo text NOT NULL,
    importe numeric(18,2) NOT NULL,
    entregado_por uuid NOT NULL,
    recibido_por uuid,
    entregado_en timestamp with time zone NOT NULL,
    recibido_en timestamp with time zone,
    autorizacion_id uuid,
    clave_operacion uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT traspasos_efectivo_check CHECK (((turno_destino_id IS NULL) OR (turno_origen_id <> turno_destino_id))),
    CONSTRAINT traspasos_efectivo_check1 CHECK (((recibido_por IS NULL) = (recibido_en IS NULL))),
    CONSTRAINT traspasos_efectivo_importe_check CHECK ((importe > (0)::numeric)),
    CONSTRAINT traspasos_efectivo_modo_check CHECK ((modo = ANY (ARRAY['custodia_apertura'::text, 'movimientos_activos'::text])))
);


--
-- Name: TABLE traspasos_efectivo; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.traspasos_efectivo IS 'FastRestaurant v2: traspasos efectivo. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: turnos_caja; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.turnos_caja (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    caja_id uuid NOT NULL,
    cajero_id uuid NOT NULL,
    estado text DEFAULT 'abierto'::text NOT NULL,
    abierto_en timestamp with time zone NOT NULL,
    inicio_cierre_en timestamp with time zone,
    cerrado_en timestamp with time zone,
    cerrado_por uuid,
    fondo_inicial numeric(18,2) NOT NULL,
    efectivo_esperado numeric(18,2),
    efectivo_contado numeric(18,2),
    diferencia numeric(18,2) GENERATED ALWAYS AS ((efectivo_contado - efectivo_esperado)) STORED,
    autorizacion_cierre_id uuid,
    version bigint DEFAULT 1 NOT NULL,
    observaciones text,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT turnos_caja_check CHECK (((estado <> 'cerrado'::text) OR ((cerrado_en IS NOT NULL) AND (cerrado_por IS NOT NULL) AND (inicio_cierre_en IS NOT NULL) AND (efectivo_esperado IS NOT NULL) AND (efectivo_contado IS NOT NULL)))),
    CONSTRAINT turnos_caja_check1 CHECK (((estado = 'abierto'::text) OR (inicio_cierre_en IS NOT NULL))),
    CONSTRAINT turnos_caja_check2 CHECK (((cerrado_en IS NULL) OR (cerrado_en >= abierto_en))),
    CONSTRAINT turnos_caja_check3 CHECK (((efectivo_contado IS NULL) OR (efectivo_esperado IS NULL) OR (efectivo_contado = efectivo_esperado) OR (autorizacion_cierre_id IS NOT NULL))),
    CONSTRAINT turnos_caja_efectivo_contado_check CHECK ((efectivo_contado >= (0)::numeric)),
    CONSTRAINT turnos_caja_estado_check CHECK ((estado = ANY (ARRAY['abierto'::text, 'cerrando'::text, 'cerrado'::text]))),
    CONSTRAINT turnos_caja_fondo_inicial_check CHECK ((fondo_inicial >= (0)::numeric)),
    CONSTRAINT turnos_caja_version_check CHECK ((version > 0))
);


--
-- Name: TABLE turnos_caja; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.turnos_caja IS 'FastRestaurant v2: turnos caja. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: ubicaciones_inventario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ubicaciones_inventario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    padre_id uuid,
    codigo text NOT NULL,
    nombre text NOT NULL,
    tipo text NOT NULL,
    direccion_fisica text,
    es_hoja boolean DEFAULT true NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    clase_almacenaje text DEFAULT 'otra'::text NOT NULL,
    modalidad_stock text DEFAULT 'mixto'::text NOT NULL,
    comentarios text DEFAULT ''::text NOT NULL,
    unidad_pesaje_preferida text,
    unidad_porcionado_preferida text,
    tipo_conservacion text,
    CONSTRAINT ubicaciones_inventario_check CHECK (((padre_id IS NULL) OR (padre_id <> id))),
    CONSTRAINT ubicaciones_inventario_clase_almacenaje_check CHECK ((clase_almacenaje = ANY (ARRAY['almacen_seco'::text, 'freezer'::text, 'refrigerador'::text, 'bodega'::text, 'camara_fria'::text, 'cocina'::text, 'estante'::text, 'otra'::text]))),
    CONSTRAINT ubicaciones_inventario_comentarios_check CHECK ((length(comentarios) <= 1000)),
    CONSTRAINT ubicaciones_inventario_modalidad_stock_check CHECK ((modalidad_stock = ANY (ARRAY['bruto'::text, 'porcionado'::text, 'mixto'::text]))),
    CONSTRAINT ubicaciones_inventario_tipo_check CHECK ((tipo = ANY (ARRAY['almacen'::text, 'cocina'::text, 'freezer'::text, 'estante'::text, 'vinera'::text, 'exhibidora'::text, 'externa'::text, 'transito'::text, 'otra'::text]))),
    CONSTRAINT ubicaciones_tipo_conservacion_valido CHECK ((tipo_conservacion = ANY (ARRAY['ambiente'::text, 'refrigerado'::text, 'congelado'::text]))),
    CONSTRAINT ubicaciones_unidad_porcionado CHECK (((unidad_porcionado_preferida IS NULL) OR ((modalidad_stock = 'mixto'::text) AND (unidad_porcionado_preferida = ANY (ARRAY['oz'::text, 'g'::text, 'unidad'::text]))))),
    CONSTRAINT ubicaciones_unidad_segun_modalidad CHECK (((unidad_pesaje_preferida IS NULL) OR ((modalidad_stock = ANY (ARRAY['bruto'::text, 'mixto'::text])) AND (unidad_pesaje_preferida = ANY (ARRAY['lb'::text, 'kg'::text]))) OR ((modalidad_stock = 'porcionado'::text) AND (unidad_pesaje_preferida = ANY (ARRAY['oz'::text, 'g'::text, 'unidad'::text])))))
);


--
-- Name: TABLE ubicaciones_inventario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ubicaciones_inventario IS 'FastRestaurant v2: ubicaciones inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: COLUMN ubicaciones_inventario.modalidad_stock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ubicaciones_inventario.modalidad_stock IS 'Preferencia de captura para nuevos productos: bruto lb, porcionado oz, mixto según presentación. No convierte saldos existentes.';


--
-- Name: COLUMN ubicaciones_inventario.unidad_pesaje_preferida; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ubicaciones_inventario.unidad_pesaje_preferida IS 'Preferencia primaria: lb/kg para bruto o lado bruto de mixto; oz/g/unidad para porcionado. NULL conserva el valor inicial predeterminado.';


--
-- Name: COLUMN ubicaciones_inventario.unidad_porcionado_preferida; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ubicaciones_inventario.unidad_porcionado_preferida IS 'Preferencia del lado porcionado de una ubicación mixta: oz/g/unidad; NULL usa oz. No convierte cantidades ni define equivalencias entre conteo y peso.';


--
-- Name: unidades_medida; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unidades_medida (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    dimension text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT unidades_medida_dimension_check CHECK ((dimension = ANY (ARRAY['masa'::text, 'volumen'::text, 'conteo'::text])))
);


--
-- Name: TABLE unidades_medida; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.unidades_medida IS 'FastRestaurant v2: unidades medida. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    nombre_usuario text NOT NULL,
    nombre_completo text NOT NULL,
    correo text,
    telefono text,
    hash_contrasena text NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT usuarios_hash_contrasena_check CHECK ((length(hash_contrasena) >= 32)),
    CONSTRAINT usuarios_nombre_completo_check CHECK ((btrim(nombre_completo) <> ''::text)),
    CONSTRAINT usuarios_nombre_usuario_check CHECK (((btrim(nombre_usuario) = nombre_usuario) AND (nombre_usuario <> ''::text)))
);


--
-- Name: TABLE usuarios; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.usuarios IS 'FastRestaurant v2: usuarios. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: usuarios_sucursales_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios_sucursales_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    sucursal_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    rol_id uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: TABLE usuarios_sucursales_roles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.usuarios_sucursales_roles IS 'FastRestaurant v2: usuarios sucursales roles. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';


--
-- Name: v_saldos_cuentas; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_saldos_cuentas AS
 SELECT a.empresa_id,
    a.sucursal_id,
    a.cuenta_id,
    sum((a.importe_original + COALESCE(ev.delta, (0)::numeric))) AS exigible,
    sum(COALESCE(pg.pagado, (0)::numeric)) AS pagado,
    sum(((a.importe_original + COALESCE(ev.delta, (0)::numeric)) - COALESCE(pg.pagado, (0)::numeric))) AS pendiente
   FROM ((public.cuentas_asignaciones a
     LEFT JOIN LATERAL ( SELECT sum(cuentas_eventos.importe_delta) AS delta
           FROM public.cuentas_eventos
          WHERE (cuentas_eventos.asignacion_id = a.id)) ev ON (true))
     LEFT JOIN LATERAL ( SELECT sum(pagos_imputaciones.importe) AS pagado
           FROM public.pagos_imputaciones
          WHERE (pagos_imputaciones.asignacion_id = a.id)) pg ON (true))
  GROUP BY a.empresa_id, a.sucursal_id, a.cuenta_id;


--
-- Name: v_stock_bajo; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_stock_bajo AS
 SELECT p.empresa_id,
    p.sucursal_id,
    p.insumo_id,
    p.ubicacion_id,
    p.stock_minimo,
    p.stock_objetivo,
    COALESCE(s.fisico, (0)::numeric) AS cantidad_fisica,
    COALESCE(s.disponible, (0)::numeric) AS disponible,
    GREATEST((p.stock_objetivo - COALESCE(s.disponible, (0)::numeric)), (0)::numeric) AS reposicion_sugerida
   FROM (public.politicas_stock p
     LEFT JOIN LATERAL ( SELECT sum(e.cantidad) AS fisico,
            sum(
                CASE
                    WHEN (l.bloqueado OR public.lote_inventario_vencido(l.fecha_vencimiento, sc.zona_horaria, statement_timestamp())) THEN (0)::numeric
                    ELSE (e.cantidad - e.cantidad_reservada)
                END) AS disponible
           FROM ((public.existencias e
             JOIN public.sucursales sc ON (((sc.empresa_id = e.empresa_id) AND (sc.id = e.sucursal_id))))
             LEFT JOIN public.lotes_insumos l ON (((l.empresa_id = e.empresa_id) AND (l.insumo_id = e.insumo_id) AND (l.id = e.lote_id))))
          WHERE ((e.empresa_id = p.empresa_id) AND (e.sucursal_id = p.sucursal_id) AND (e.insumo_id = p.insumo_id) AND (e.ubicacion_id = p.ubicacion_id))) s ON (true))
  WHERE (p.activa AND (COALESCE(s.disponible, (0)::numeric) <= p.stock_minimo));


--
-- Name: VIEW v_stock_bajo; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON VIEW public.v_stock_bajo IS 'Disponible por ubicación: físico menos reservado, excluyendo lotes bloqueados o vencidos; alerta disponible <= mínimo. No suma padres e hijos.';


--
-- Name: ajustes_cierre ajustes_cierre_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT ajustes_cierre_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: ajustes_cierre ajustes_cierre_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT ajustes_cierre_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: ajustes_cierre ajustes_cierre_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT ajustes_cierre_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: ajustes_cierre ajustes_cierre_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT ajustes_cierre_pkey PRIMARY KEY (id);


--
-- Name: ajustes_inventario_detalle ajustes_inventario_detalle_empresa_id_ajuste_id_existencia__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT ajustes_inventario_detalle_empresa_id_ajuste_id_existencia__key UNIQUE (empresa_id, ajuste_id, existencia_id);


--
-- Name: ajustes_inventario_detalle ajustes_inventario_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT ajustes_inventario_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: ajustes_inventario_detalle ajustes_inventario_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT ajustes_inventario_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: ajustes_inventario_detalle ajustes_inventario_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT ajustes_inventario_detalle_pkey PRIMARY KEY (id);


--
-- Name: ajustes_inventario ajustes_inventario_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT ajustes_inventario_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: ajustes_inventario ajustes_inventario_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT ajustes_inventario_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: ajustes_inventario ajustes_inventario_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT ajustes_inventario_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: ajustes_inventario ajustes_inventario_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT ajustes_inventario_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: ajustes_inventario ajustes_inventario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT ajustes_inventario_pkey PRIMARY KEY (id);


--
-- Name: apartados_insumos_pedido apartados_insumos_pedido_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.apartados_insumos_pedido
    ADD CONSTRAINT apartados_insumos_pedido_pkey PRIMARY KEY (id);


--
-- Name: areas_mesas areas_mesas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT areas_mesas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: areas_mesas areas_mesas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT areas_mesas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: areas_mesas areas_mesas_empresa_id_sucursal_id_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT areas_mesas_empresa_id_sucursal_id_nombre_key UNIQUE (empresa_id, sucursal_id, nombre);


--
-- Name: areas_mesas areas_mesas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT areas_mesas_pkey PRIMARY KEY (id);


--
-- Name: auditoria_eventos auditoria_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT auditoria_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: auditoria_eventos auditoria_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT auditoria_eventos_pkey PRIMARY KEY (id);


--
-- Name: autorizaciones_operativas autorizaciones_operativas_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT autorizaciones_operativas_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: autorizaciones_operativas autorizaciones_operativas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT autorizaciones_operativas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: autorizaciones_operativas autorizaciones_operativas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT autorizaciones_operativas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: autorizaciones_operativas autorizaciones_operativas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT autorizaciones_operativas_pkey PRIMARY KEY (id);


--
-- Name: borradores_pedido borradores_pedido_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_pedido
    ADD CONSTRAINT borradores_pedido_pkey PRIMARY KEY (empresa_id, sucursal_id, usuario_id, operacion);


--
-- Name: borradores_recepcion borradores_recepcion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_recepcion
    ADD CONSTRAINT borradores_recepcion_pkey PRIMARY KEY (empresa_id, sucursal_id, usuario_id, ubicacion_id);


--
-- Name: cajas cajas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT cajas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cajas cajas_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT cajas_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: cajas cajas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT cajas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cajas_metodos_pago cajas_metodos_pago_empresa_id_caja_id_metodo_pago_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT cajas_metodos_pago_empresa_id_caja_id_metodo_pago_id_key UNIQUE (empresa_id, caja_id, metodo_pago_id);


--
-- Name: cajas_metodos_pago cajas_metodos_pago_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT cajas_metodos_pago_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cajas_metodos_pago cajas_metodos_pago_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT cajas_metodos_pago_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cajas_metodos_pago cajas_metodos_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT cajas_metodos_pago_pkey PRIMARY KEY (id);


--
-- Name: cajas cajas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT cajas_pkey PRIMARY KEY (id);


--
-- Name: cajas_usuarios cajas_usuarios_empresa_id_caja_id_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT cajas_usuarios_empresa_id_caja_id_usuario_id_key UNIQUE (empresa_id, caja_id, usuario_id);


--
-- Name: cajas_usuarios cajas_usuarios_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT cajas_usuarios_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cajas_usuarios cajas_usuarios_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT cajas_usuarios_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cajas_usuarios cajas_usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT cajas_usuarios_pkey PRIMARY KEY (id);


--
-- Name: categorias_insumos categorias_insumos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_insumos
    ADD CONSTRAINT categorias_insumos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: categorias_insumos categorias_insumos_empresa_id_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_insumos
    ADD CONSTRAINT categorias_insumos_empresa_id_nombre_key UNIQUE (empresa_id, nombre);


--
-- Name: categorias_insumos categorias_insumos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_insumos
    ADD CONSTRAINT categorias_insumos_pkey PRIMARY KEY (id);


--
-- Name: categorias_menu categorias_menu_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_menu
    ADD CONSTRAINT categorias_menu_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: categorias_menu categorias_menu_empresa_id_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_menu
    ADD CONSTRAINT categorias_menu_empresa_id_nombre_key UNIQUE (empresa_id, nombre);


--
-- Name: categorias_menu categorias_menu_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_menu
    ADD CONSTRAINT categorias_menu_pkey PRIMARY KEY (id);


--
-- Name: catering_planificacion catering_planificacion_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT catering_planificacion_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: catering_planificacion catering_planificacion_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT catering_planificacion_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: catering_planificacion catering_planificacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT catering_planificacion_pkey PRIMARY KEY (id);


--
-- Name: cocina_eventos cocina_eventos_empresa_id_clave_evento_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT cocina_eventos_empresa_id_clave_evento_key UNIQUE (empresa_id, clave_evento);


--
-- Name: cocina_eventos cocina_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT cocina_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cocina_eventos cocina_eventos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT cocina_eventos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cocina_eventos cocina_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT cocina_eventos_pkey PRIMARY KEY (id);


--
-- Name: cola_comandas_lan cola_comandas_lan_empresa_id_sucursal_id_usuario_id_operaci_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cola_comandas_lan
    ADD CONSTRAINT cola_comandas_lan_empresa_id_sucursal_id_usuario_id_operaci_key UNIQUE (empresa_id, sucursal_id, usuario_id, operacion, destino, clave);


--
-- Name: cola_comandas_lan cola_comandas_lan_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cola_comandas_lan
    ADD CONSTRAINT cola_comandas_lan_pkey PRIMARY KEY (id);


--
-- Name: comandas_detalle comandas_detalle_empresa_id_comanda_id_pedido_detalle_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT comandas_detalle_empresa_id_comanda_id_pedido_detalle_id_key UNIQUE (empresa_id, comanda_id, pedido_detalle_id);


--
-- Name: comandas_detalle comandas_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT comandas_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: comandas_detalle comandas_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT comandas_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: comandas_detalle comandas_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT comandas_detalle_pkey PRIMARY KEY (id);


--
-- Name: comandas comandas_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT comandas_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: comandas comandas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT comandas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: comandas comandas_empresa_id_pedido_id_estacion_id_revision_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT comandas_empresa_id_pedido_id_estacion_id_revision_key UNIQUE (empresa_id, pedido_id, estacion_id, revision);


--
-- Name: comandas comandas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT comandas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: comandas comandas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT comandas_pkey PRIMARY KEY (id);


--
-- Name: compras_detalle compras_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT compras_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: compras_detalle compras_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT compras_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: compras_detalle compras_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT compras_detalle_pkey PRIMARY KEY (id);


--
-- Name: compras compras_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: compras compras_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: compras compras_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: compras compras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_pkey PRIMARY KEY (id);


--
-- Name: comprobantes_cobro comprobantes_transferencia_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comprobantes_cobro
    ADD CONSTRAINT comprobantes_transferencia_pkey PRIMARY KEY (empresa_id, sucursal_id, evento_cobro_id);


--
-- Name: configuracion_categorias_insumos configuracion_categorias_insu_empresa_id_categoria_id_modal_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_categorias_insumos
    ADD CONSTRAINT configuracion_categorias_insu_empresa_id_categoria_id_modal_key UNIQUE (empresa_id, categoria_id, modalidad_stock);


--
-- Name: configuracion_categorias_insumos configuracion_categorias_insumos_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_categorias_insumos
    ADD CONSTRAINT configuracion_categorias_insumos_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: configuracion_categorias_insumos configuracion_categorias_insumos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_categorias_insumos
    ADD CONSTRAINT configuracion_categorias_insumos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: configuracion_categorias_insumos configuracion_categorias_insumos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_categorias_insumos
    ADD CONSTRAINT configuracion_categorias_insumos_pkey PRIMARY KEY (id);


--
-- Name: configuraciones configuraciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT configuraciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: configuraciones configuraciones_empresa_id_sucursal_id_clave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT configuraciones_empresa_id_sucursal_id_clave_key UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, clave);


--
-- Name: configuraciones configuraciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT configuraciones_pkey PRIMARY KEY (id);


--
-- Name: consumos_pedidos consumos_pedidos_empresa_id_clave_operacion_indice_operacio_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT consumos_pedidos_empresa_id_clave_operacion_indice_operacio_key UNIQUE (empresa_id, clave_operacion, indice_operacion);


--
-- Name: consumos_pedidos consumos_pedidos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT consumos_pedidos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: consumos_pedidos consumos_pedidos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT consumos_pedidos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: consumos_pedidos consumos_pedidos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT consumos_pedidos_pkey PRIMARY KEY (id);


--
-- Name: conteos_detalle conteos_detalle_empresa_id_conteo_id_existencia_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT conteos_detalle_empresa_id_conteo_id_existencia_id_key UNIQUE (empresa_id, conteo_id, existencia_id);


--
-- Name: conteos_detalle conteos_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT conteos_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: conteos_detalle conteos_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT conteos_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: conteos_detalle conteos_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT conteos_detalle_pkey PRIMARY KEY (id);


--
-- Name: conteos_eventos conteos_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT conteos_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: conteos_eventos conteos_eventos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT conteos_eventos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: conteos_eventos conteos_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT conteos_eventos_pkey PRIMARY KEY (id);


--
-- Name: conteos_inventario conteos_inventario_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT conteos_inventario_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: conteos_inventario conteos_inventario_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT conteos_inventario_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: conteos_inventario conteos_inventario_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT conteos_inventario_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: conteos_inventario conteos_inventario_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT conteos_inventario_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: conteos_inventario conteos_inventario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT conteos_inventario_pkey PRIMARY KEY (id);


--
-- Name: cuentas_asignaciones cuentas_asignaciones_empresa_id_cuenta_id_secuencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT cuentas_asignaciones_empresa_id_cuenta_id_secuencia_key UNIQUE (empresa_id, cuenta_id, secuencia);


--
-- Name: cuentas_asignaciones cuentas_asignaciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT cuentas_asignaciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cuentas_asignaciones cuentas_asignaciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT cuentas_asignaciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cuentas_asignaciones cuentas_asignaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT cuentas_asignaciones_pkey PRIMARY KEY (id);


--
-- Name: cuentas cuentas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT cuentas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cuentas cuentas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT cuentas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cuentas cuentas_empresa_id_sucursal_id_pedido_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT cuentas_empresa_id_sucursal_id_pedido_id_id_key UNIQUE (empresa_id, sucursal_id, pedido_id, id);


--
-- Name: cuentas_eventos cuentas_eventos_empresa_id_clave_operacion_indice_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT cuentas_eventos_empresa_id_clave_operacion_indice_operacion_key UNIQUE (empresa_id, clave_operacion, indice_operacion);


--
-- Name: cuentas_eventos cuentas_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT cuentas_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: cuentas_eventos cuentas_eventos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT cuentas_eventos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: cuentas_eventos cuentas_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT cuentas_eventos_pkey PRIMARY KEY (id);


--
-- Name: cuentas cuentas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT cuentas_pkey PRIMARY KEY (id);


--
-- Name: delivery_info delivery_info_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT delivery_info_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: delivery_info delivery_info_empresa_id_pedido_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT delivery_info_empresa_id_pedido_id_key UNIQUE (empresa_id, pedido_id);


--
-- Name: delivery_info delivery_info_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT delivery_info_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: delivery_info delivery_info_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT delivery_info_pkey PRIMARY KEY (id);


--
-- Name: descuentos_aplicados descuentos_aplicados_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT descuentos_aplicados_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: descuentos_aplicados descuentos_aplicados_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT descuentos_aplicados_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: descuentos_aplicados descuentos_aplicados_empresa_id_solicitud_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT descuentos_aplicados_empresa_id_solicitud_id_key UNIQUE (empresa_id, solicitud_id);


--
-- Name: descuentos_aplicados descuentos_aplicados_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT descuentos_aplicados_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: descuentos_aplicados descuentos_aplicados_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT descuentos_aplicados_pkey PRIMARY KEY (id);


--
-- Name: descuentos_asignaciones descuentos_asignaciones_empresa_id_descuento_id_asignacion__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT descuentos_asignaciones_empresa_id_descuento_id_asignacion__key UNIQUE (empresa_id, descuento_id, asignacion_id);


--
-- Name: descuentos_asignaciones descuentos_asignaciones_empresa_id_evento_cuenta_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT descuentos_asignaciones_empresa_id_evento_cuenta_id_key UNIQUE (empresa_id, evento_cuenta_id);


--
-- Name: descuentos_asignaciones descuentos_asignaciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT descuentos_asignaciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: descuentos_asignaciones descuentos_asignaciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT descuentos_asignaciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: descuentos_asignaciones descuentos_asignaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT descuentos_asignaciones_pkey PRIMARY KEY (id);


--
-- Name: descuentos_solicitudes_detalle descuentos_solicitudes_detall_empresa_id_solicitud_id_asign_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT descuentos_solicitudes_detall_empresa_id_solicitud_id_asign_key UNIQUE (empresa_id, solicitud_id, asignacion_id);


--
-- Name: descuentos_solicitudes_detalle descuentos_solicitudes_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT descuentos_solicitudes_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: descuentos_solicitudes_detalle descuentos_solicitudes_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT descuentos_solicitudes_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: descuentos_solicitudes_detalle descuentos_solicitudes_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT descuentos_solicitudes_detalle_pkey PRIMARY KEY (id);


--
-- Name: descuentos_solicitudes descuentos_solicitudes_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT descuentos_solicitudes_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: descuentos_solicitudes descuentos_solicitudes_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT descuentos_solicitudes_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: descuentos_solicitudes descuentos_solicitudes_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT descuentos_solicitudes_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: descuentos_solicitudes descuentos_solicitudes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT descuentos_solicitudes_pkey PRIMARY KEY (id);


--
-- Name: desembolsos_propinas_detalle desembolsos_propinas_detalle_empresa_id_desembolso_id_propi_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT desembolsos_propinas_detalle_empresa_id_desembolso_id_propi_key UNIQUE (empresa_id, desembolso_id, propina_id);


--
-- Name: desembolsos_propinas_detalle desembolsos_propinas_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT desembolsos_propinas_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: desembolsos_propinas_detalle desembolsos_propinas_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT desembolsos_propinas_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: desembolsos_propinas_detalle desembolsos_propinas_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT desembolsos_propinas_detalle_pkey PRIMARY KEY (id);


--
-- Name: desembolsos_propinas desembolsos_propinas_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT desembolsos_propinas_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: desembolsos_propinas desembolsos_propinas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT desembolsos_propinas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: desembolsos_propinas desembolsos_propinas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT desembolsos_propinas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: desembolsos_propinas desembolsos_propinas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT desembolsos_propinas_pkey PRIMARY KEY (id);


--
-- Name: documentos_detalle documentos_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT documentos_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: documentos_detalle documentos_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT documentos_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: documentos_detalle documentos_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT documentos_detalle_pkey PRIMARY KEY (id);


--
-- Name: documentos documentos_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT documentos_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: documentos documentos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT documentos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: documentos documentos_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT documentos_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: documentos documentos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT documentos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: documentos documentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT documentos_pkey PRIMARY KEY (id);


--
-- Name: empresas empresas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresas
    ADD CONSTRAINT empresas_pkey PRIMARY KEY (id);


--
-- Name: equivalencias_unidad equivalencias_unidad_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT equivalencias_unidad_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: equivalencias_unidad equivalencias_unidad_empresa_id_insumo_id_unidad_origen_id__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT equivalencias_unidad_empresa_id_insumo_id_unidad_origen_id__key UNIQUE (empresa_id, insumo_id, unidad_origen_id, vigente_desde);


--
-- Name: equivalencias_unidad equivalencias_unidad_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT equivalencias_unidad_pkey PRIMARY KEY (id);


--
-- Name: estaciones_cocina estaciones_cocina_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT estaciones_cocina_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: estaciones_cocina estaciones_cocina_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT estaciones_cocina_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: estaciones_cocina estaciones_cocina_empresa_id_sucursal_id_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT estaciones_cocina_empresa_id_sucursal_id_nombre_key UNIQUE (empresa_id, sucursal_id, nombre);


--
-- Name: estaciones_cocina estaciones_cocina_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT estaciones_cocina_pkey PRIMARY KEY (id);


--
-- Name: eventos_catering eventos_catering_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT eventos_catering_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: eventos_catering eventos_catering_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT eventos_catering_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: eventos_catering eventos_catering_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT eventos_catering_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: eventos_catering eventos_catering_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT eventos_catering_pkey PRIMARY KEY (id);


--
-- Name: existencias existencias_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT existencias_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: existencias existencias_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT existencias_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: existencias existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_i_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_i_key UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id, id);


--
-- Name: existencias existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_l_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_l_key UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, insumo_id, ubicacion_id, lote_id);


--
-- Name: existencias existencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT existencias_pkey PRIMARY KEY (id);


--
-- Name: folios_diarios_comandas folios_diarios_comandas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folios_diarios_comandas
    ADD CONSTRAINT folios_diarios_comandas_pkey PRIMARY KEY (empresa_id, sucursal_id, fecha);


--
-- Name: importaciones_catalogo_preview importaciones_catalogo_previe_empresa_id_sucursal_id_usuari_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importaciones_catalogo_preview
    ADD CONSTRAINT importaciones_catalogo_previe_empresa_id_sucursal_id_usuari_key UNIQUE (empresa_id, sucursal_id, usuario_id, huella);


--
-- Name: importaciones_catalogo_preview importaciones_catalogo_preview_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importaciones_catalogo_preview
    ADD CONSTRAINT importaciones_catalogo_preview_pkey PRIMARY KEY (id);


--
-- Name: impresoras impresoras_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT impresoras_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: impresoras impresoras_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT impresoras_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: impresoras impresoras_empresa_id_sucursal_id_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT impresoras_empresa_id_sucursal_id_nombre_key UNIQUE (empresa_id, sucursal_id, nombre);


--
-- Name: impresoras impresoras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT impresoras_pkey PRIMARY KEY (id);


--
-- Name: insumos insumos_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT insumos_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: insumos insumos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT insumos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: insumos insumos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT insumos_pkey PRIMARY KEY (id);


--
-- Name: insumos_proveedores insumos_proveedores_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT insumos_proveedores_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: insumos_proveedores insumos_proveedores_empresa_id_insumo_id_proveedor_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT insumos_proveedores_empresa_id_insumo_id_proveedor_id_key UNIQUE (empresa_id, insumo_id, proveedor_id);


--
-- Name: insumos_proveedores insumos_proveedores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT insumos_proveedores_pkey PRIMARY KEY (id);


--
-- Name: intentos_impresion intentos_impresion_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT intentos_impresion_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: intentos_impresion intentos_impresion_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT intentos_impresion_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: intentos_impresion intentos_impresion_empresa_id_trabajo_id_numero_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT intentos_impresion_empresa_id_trabajo_id_numero_key UNIQUE (empresa_id, trabajo_id, numero);


--
-- Name: intentos_impresion intentos_impresion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT intentos_impresion_pkey PRIMARY KEY (id);


--
-- Name: intentos_pago intentos_pago_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT intentos_pago_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: intentos_pago intentos_pago_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT intentos_pago_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: intentos_pago intentos_pago_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT intentos_pago_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: intentos_pago_eventos intentos_pago_eventos_empresa_id_clave_evento_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT intentos_pago_eventos_empresa_id_clave_evento_key UNIQUE (empresa_id, clave_evento);


--
-- Name: intentos_pago_eventos intentos_pago_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT intentos_pago_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: intentos_pago_eventos intentos_pago_eventos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT intentos_pago_eventos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: intentos_pago_eventos intentos_pago_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT intentos_pago_eventos_pkey PRIMARY KEY (id);


--
-- Name: intentos_pago intentos_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT intentos_pago_pkey PRIMARY KEY (id);


--
-- Name: lotes_insumos lotes_insumos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT lotes_insumos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: lotes_insumos lotes_insumos_empresa_id_insumo_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT lotes_insumos_empresa_id_insumo_id_codigo_key UNIQUE (empresa_id, insumo_id, codigo);


--
-- Name: lotes_insumos lotes_insumos_empresa_id_insumo_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT lotes_insumos_empresa_id_insumo_id_id_key UNIQUE (empresa_id, insumo_id, id);


--
-- Name: lotes_insumos lotes_insumos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT lotes_insumos_pkey PRIMARY KEY (id);


--
-- Name: mesas mesas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT mesas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: mesas mesas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT mesas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: mesas mesas_empresa_id_sucursal_id_numero_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT mesas_empresa_id_sucursal_id_numero_key UNIQUE (empresa_id, sucursal_id, numero);


--
-- Name: mesas mesas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT mesas_pkey PRIMARY KEY (id);


--
-- Name: metodos_pago metodos_pago_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT metodos_pago_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: metodos_pago metodos_pago_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT metodos_pago_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: metodos_pago metodos_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT metodos_pago_pkey PRIMARY KEY (id);


--
-- Name: minimos_catalogo_insumos minimos_catalogo_insumos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.minimos_catalogo_insumos
    ADD CONSTRAINT minimos_catalogo_insumos_pkey PRIMARY KEY (empresa_id, sucursal_id, insumo_id);


--
-- Name: movimientos_caja movimientos_caja_empresa_id_clave_operacion_indice_operacio_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT movimientos_caja_empresa_id_clave_operacion_indice_operacio_key UNIQUE (empresa_id, clave_operacion, indice_operacion);


--
-- Name: movimientos_caja movimientos_caja_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT movimientos_caja_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: movimientos_caja movimientos_caja_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT movimientos_caja_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: movimientos_caja movimientos_caja_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT movimientos_caja_pkey PRIMARY KEY (id);


--
-- Name: movimientos_inventario movimientos_inventario_empresa_id_clave_operacion_indice_op_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_empresa_id_clave_operacion_indice_op_key UNIQUE (empresa_id, clave_operacion, indice_operacion);


--
-- Name: movimientos_inventario movimientos_inventario_empresa_id_existencia_id_version_sal_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_empresa_id_existencia_id_version_sal_key UNIQUE (empresa_id, existencia_id, version_saldo);


--
-- Name: movimientos_inventario movimientos_inventario_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: movimientos_inventario movimientos_inventario_empresa_id_sucursal_id_existencia_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_empresa_id_sucursal_id_existencia_id_key UNIQUE (empresa_id, sucursal_id, existencia_id, id);


--
-- Name: movimientos_inventario movimientos_inventario_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: movimientos_inventario movimientos_inventario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_pkey PRIMARY KEY (id);


--
-- Name: operaciones_turnos_caja operaciones_turnos_caja_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operaciones_turnos_caja
    ADD CONSTRAINT operaciones_turnos_caja_pkey PRIMARY KEY (empresa_id, sucursal_id, clave);


--
-- Name: pagos pagos_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: pagos pagos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pagos pagos_empresa_id_intento_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_empresa_id_intento_id_key UNIQUE (empresa_id, intento_id);


--
-- Name: pagos pagos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pagos_imputaciones pagos_imputaciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT pagos_imputaciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pagos_imputaciones pagos_imputaciones_empresa_id_pago_parte_id_asignacion_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT pagos_imputaciones_empresa_id_pago_parte_id_asignacion_id_key UNIQUE (empresa_id, pago_parte_id, asignacion_id);


--
-- Name: pagos_imputaciones pagos_imputaciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT pagos_imputaciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pagos_imputaciones pagos_imputaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT pagos_imputaciones_pkey PRIMARY KEY (id);


--
-- Name: pagos_partes pagos_partes_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT pagos_partes_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pagos_partes pagos_partes_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT pagos_partes_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pagos_partes pagos_partes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT pagos_partes_pkey PRIMARY KEY (id);


--
-- Name: pagos pagos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_pkey PRIMARY KEY (id);


--
-- Name: pedidos_detalle pedidos_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT pedidos_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pedidos_detalle pedidos_detalle_empresa_id_pedido_id_secuencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT pedidos_detalle_empresa_id_pedido_id_secuencia_key UNIQUE (empresa_id, pedido_id, secuencia);


--
-- Name: pedidos_detalle pedidos_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT pedidos_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pedidos_detalle pedidos_detalle_empresa_id_sucursal_id_pedido_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT pedidos_detalle_empresa_id_sucursal_id_pedido_id_id_key UNIQUE (empresa_id, sucursal_id, pedido_id, id);


--
-- Name: pedidos_detalle pedidos_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT pedidos_detalle_pkey PRIMARY KEY (id);


--
-- Name: pedidos pedidos_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: pedidos pedidos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pedidos pedidos_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: pedidos pedidos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pedidos_eventos pedidos_eventos_empresa_id_clave_evento_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT pedidos_eventos_empresa_id_clave_evento_key UNIQUE (empresa_id, clave_evento);


--
-- Name: pedidos_eventos pedidos_eventos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT pedidos_eventos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pedidos_eventos pedidos_eventos_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT pedidos_eventos_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pedidos_eventos pedidos_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT pedidos_eventos_pkey PRIMARY KEY (id);


--
-- Name: pedidos pedidos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_pkey PRIMARY KEY (id);


--
-- Name: pedidos_revisiones pedidos_revisiones_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT pedidos_revisiones_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: pedidos_revisiones pedidos_revisiones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT pedidos_revisiones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pedidos_revisiones pedidos_revisiones_empresa_id_pedido_detalle_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT pedidos_revisiones_empresa_id_pedido_detalle_id_version_key UNIQUE (empresa_id, pedido_detalle_id, version);


--
-- Name: pedidos_revisiones pedidos_revisiones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT pedidos_revisiones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pedidos_revisiones pedidos_revisiones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT pedidos_revisiones_pkey PRIMARY KEY (id);


--
-- Name: permisos permisos_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permisos
    ADD CONSTRAINT permisos_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: permisos permisos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permisos
    ADD CONSTRAINT permisos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: permisos permisos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permisos
    ADD CONSTRAINT permisos_pkey PRIMARY KEY (id);


--
-- Name: pickup_info pickup_info_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT pickup_info_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: pickup_info pickup_info_empresa_id_pedido_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT pickup_info_empresa_id_pedido_id_key UNIQUE (empresa_id, pedido_id);


--
-- Name: pickup_info pickup_info_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT pickup_info_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: pickup_info pickup_info_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT pickup_info_pkey PRIMARY KEY (id);


--
-- Name: politicas_stock politicas_stock_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT politicas_stock_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: politicas_stock politicas_stock_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT politicas_stock_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: politicas_stock politicas_stock_empresa_id_sucursal_id_insumo_id_ubicacion__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT politicas_stock_empresa_id_sucursal_id_insumo_id_ubicacion__key UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id);


--
-- Name: politicas_stock politicas_stock_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT politicas_stock_pkey PRIMARY KEY (id);


--
-- Name: porciones_preparadas porciones_preparadas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT porciones_preparadas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: porciones_preparadas porciones_preparadas_empresa_id_produccion_id_existencia_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT porciones_preparadas_empresa_id_produccion_id_existencia_id_key UNIQUE (empresa_id, produccion_id, existencia_id);


--
-- Name: porciones_preparadas porciones_preparadas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT porciones_preparadas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: porciones_preparadas porciones_preparadas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT porciones_preparadas_pkey PRIMARY KEY (id);


--
-- Name: producciones_detalle producciones_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT producciones_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: producciones_detalle producciones_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT producciones_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: producciones_detalle producciones_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT producciones_detalle_pkey PRIMARY KEY (id);


--
-- Name: producciones producciones_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT producciones_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: producciones producciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT producciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: producciones producciones_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT producciones_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: producciones producciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT producciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: producciones producciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT producciones_pkey PRIMARY KEY (id);


--
-- Name: productos_estaciones productos_estaciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT productos_estaciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: productos_estaciones productos_estaciones_empresa_id_producto_sucursal_id_estaci_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT productos_estaciones_empresa_id_producto_sucursal_id_estaci_key UNIQUE (empresa_id, producto_sucursal_id, estacion_id);


--
-- Name: productos_estaciones productos_estaciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT productos_estaciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: productos_estaciones productos_estaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT productos_estaciones_pkey PRIMARY KEY (id);


--
-- Name: productos_menu productos_menu_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_menu
    ADD CONSTRAINT productos_menu_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: productos_menu productos_menu_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_menu
    ADD CONSTRAINT productos_menu_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: productos_menu productos_menu_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_menu
    ADD CONSTRAINT productos_menu_pkey PRIMARY KEY (id);


--
-- Name: productos_sucursales productos_sucursales_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT productos_sucursales_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: productos_sucursales productos_sucursales_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT productos_sucursales_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: productos_sucursales productos_sucursales_empresa_id_sucursal_id_producto_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT productos_sucursales_empresa_id_sucursal_id_producto_id_key UNIQUE (empresa_id, sucursal_id, producto_id);


--
-- Name: productos_sucursales productos_sucursales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT productos_sucursales_pkey PRIMARY KEY (id);


--
-- Name: propinas propinas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT propinas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: propinas propinas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT propinas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: propinas propinas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT propinas_pkey PRIMARY KEY (id);


--
-- Name: proveedores proveedores_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proveedores
    ADD CONSTRAINT proveedores_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: proveedores proveedores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proveedores
    ADD CONSTRAINT proveedores_pkey PRIMARY KEY (id);


--
-- Name: recepciones_detalle recepciones_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT recepciones_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: recepciones_detalle recepciones_detalle_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT recepciones_detalle_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: recepciones_detalle recepciones_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT recepciones_detalle_pkey PRIMARY KEY (id);


--
-- Name: recepciones recepciones_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT recepciones_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: recepciones recepciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT recepciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: recepciones recepciones_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT recepciones_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: recepciones recepciones_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT recepciones_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: recepciones recepciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT recepciones_pkey PRIMARY KEY (id);


--
-- Name: recetas recetas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT recetas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: recetas recetas_empresa_id_nombre_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT recetas_empresa_id_nombre_version_key UNIQUE (empresa_id, nombre, version);


--
-- Name: recetas_ingredientes recetas_ingredientes_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT recetas_ingredientes_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: recetas_ingredientes recetas_ingredientes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT recetas_ingredientes_pkey PRIMARY KEY (id);


--
-- Name: recetas recetas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT recetas_pkey PRIMARY KEY (id);


--
-- Name: reservas reservas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: reservas reservas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: reservas_mesas reservas_mesas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT reservas_mesas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: reservas_mesas reservas_mesas_empresa_id_reserva_id_mesa_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT reservas_mesas_empresa_id_reserva_id_mesa_id_key UNIQUE (empresa_id, reserva_id, mesa_id);


--
-- Name: reservas_mesas reservas_mesas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT reservas_mesas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: reservas_mesas reservas_mesas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT reservas_mesas_pkey PRIMARY KEY (id);


--
-- Name: reservas reservas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_pkey PRIMARY KEY (id);


--
-- Name: respaldos_cobro respaldos_cobro_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.respaldos_cobro
    ADD CONSTRAINT respaldos_cobro_pkey PRIMARY KEY (empresa_id, sucursal_id, evento_cobro_id);


--
-- Name: roles roles_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: roles roles_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: roles_permisos roles_permisos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT roles_permisos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: roles_permisos roles_permisos_empresa_id_rol_id_permiso_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT roles_permisos_empresa_id_rol_id_permiso_id_key UNIQUE (empresa_id, rol_id, permiso_id);


--
-- Name: roles_permisos roles_permisos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT roles_permisos_pkey PRIMARY KEY (id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: rutas_impresion rutas_impresion_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT rutas_impresion_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: rutas_impresion rutas_impresion_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT rutas_impresion_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: rutas_impresion rutas_impresion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT rutas_impresion_pkey PRIMARY KEY (id);


--
-- Name: salidas_materia_prima_detalle salidas_materia_prima_detalle_empresa_id_sucursal_id_movimi_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima_detalle
    ADD CONSTRAINT salidas_materia_prima_detalle_empresa_id_sucursal_id_movimi_key UNIQUE (empresa_id, sucursal_id, movimiento_id);


--
-- Name: salidas_materia_prima_detalle salidas_materia_prima_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima_detalle
    ADD CONSTRAINT salidas_materia_prima_detalle_pkey PRIMARY KEY (id);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: salidas_materia_prima salidas_materia_prima_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_pkey PRIMARY KEY (id);


--
-- Name: sesiones_mesa sesiones_mesa_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT sesiones_mesa_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: sesiones_mesa sesiones_mesa_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT sesiones_mesa_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: sesiones_mesa_mesas sesiones_mesa_mesas_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT sesiones_mesa_mesas_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: sesiones_mesa_mesas sesiones_mesa_mesas_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT sesiones_mesa_mesas_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: sesiones_mesa_mesas sesiones_mesa_mesas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT sesiones_mesa_mesas_pkey PRIMARY KEY (id);


--
-- Name: sesiones_mesa sesiones_mesa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT sesiones_mesa_pkey PRIMARY KEY (id);


--
-- Name: sesiones_usuario sesiones_usuario_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: sesiones_usuario sesiones_usuario_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: sesiones_usuario sesiones_usuario_hash_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_hash_token_key UNIQUE (hash_token);


--
-- Name: sesiones_usuario sesiones_usuario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_pkey PRIMARY KEY (id);


--
-- Name: sucursales sucursales_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sucursales
    ADD CONSTRAINT sucursales_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: sucursales sucursales_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sucursales
    ADD CONSTRAINT sucursales_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: sucursales sucursales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sucursales
    ADD CONSTRAINT sucursales_pkey PRIMARY KEY (id);


--
-- Name: trabajos_impresion trabajos_impresion_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT trabajos_impresion_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: trabajos_impresion trabajos_impresion_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT trabajos_impresion_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: trabajos_impresion trabajos_impresion_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT trabajos_impresion_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: trabajos_impresion trabajos_impresion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT trabajos_impresion_pkey PRIMARY KEY (id);


--
-- Name: traslados_despachos traslados_despachos_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT traslados_despachos_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: traslados_despachos traslados_despachos_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT traslados_despachos_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: traslados_despachos traslados_despachos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT traslados_despachos_pkey PRIMARY KEY (id);


--
-- Name: traslados_detalle traslados_detalle_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT traslados_detalle_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: traslados_detalle traslados_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT traslados_detalle_pkey PRIMARY KEY (id);


--
-- Name: traslados traslados_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT traslados_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: traslados traslados_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT traslados_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: traslados traslados_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT traslados_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: traslados traslados_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT traslados_pkey PRIMARY KEY (id);


--
-- Name: traslados_recepciones traslados_recepciones_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT traslados_recepciones_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: traslados_recepciones traslados_recepciones_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT traslados_recepciones_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: traslados_recepciones traslados_recepciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT traslados_recepciones_pkey PRIMARY KEY (id);


--
-- Name: traspasos_efectivo traspasos_efectivo_empresa_id_clave_operacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT traspasos_efectivo_empresa_id_clave_operacion_key UNIQUE (empresa_id, clave_operacion);


--
-- Name: traspasos_efectivo traspasos_efectivo_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT traspasos_efectivo_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: traspasos_efectivo traspasos_efectivo_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT traspasos_efectivo_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: traspasos_efectivo traspasos_efectivo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT traspasos_efectivo_pkey PRIMARY KEY (id);


--
-- Name: turnos_caja turnos_caja_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT turnos_caja_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: turnos_caja turnos_caja_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT turnos_caja_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: turnos_caja turnos_caja_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT turnos_caja_pkey PRIMARY KEY (id);


--
-- Name: ubicaciones_inventario ubicaciones_inventario_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT ubicaciones_inventario_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: ubicaciones_inventario ubicaciones_inventario_empresa_id_sucursal_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT ubicaciones_inventario_empresa_id_sucursal_id_codigo_key UNIQUE (empresa_id, sucursal_id, codigo);


--
-- Name: ubicaciones_inventario ubicaciones_inventario_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT ubicaciones_inventario_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: ubicaciones_inventario ubicaciones_inventario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT ubicaciones_inventario_pkey PRIMARY KEY (id);


--
-- Name: unidades_medida unidades_medida_empresa_id_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unidades_medida
    ADD CONSTRAINT unidades_medida_empresa_id_codigo_key UNIQUE (empresa_id, codigo);


--
-- Name: unidades_medida unidades_medida_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unidades_medida
    ADD CONSTRAINT unidades_medida_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: unidades_medida unidades_medida_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unidades_medida
    ADD CONSTRAINT unidades_medida_pkey PRIMARY KEY (id);


--
-- Name: mesas uq_mesas_numero_area; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT uq_mesas_numero_area UNIQUE (empresa_id, sucursal_id, area_id, numero_area);


--
-- Name: proveedores uq_proveedores_numero; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proveedores
    ADD CONSTRAINT uq_proveedores_numero UNIQUE (numero);


--
-- Name: usuarios usuarios_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: usuarios_sucursales_roles usuarios_sucursales_roles_empresa_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT usuarios_sucursales_roles_empresa_id_id_key UNIQUE (empresa_id, id);


--
-- Name: usuarios_sucursales_roles usuarios_sucursales_roles_empresa_id_sucursal_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT usuarios_sucursales_roles_empresa_id_sucursal_id_id_key UNIQUE (empresa_id, sucursal_id, id);


--
-- Name: usuarios_sucursales_roles usuarios_sucursales_roles_empresa_id_sucursal_id_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT usuarios_sucursales_roles_empresa_id_sucursal_id_usuario_id_key UNIQUE (empresa_id, sucursal_id, usuario_id, rol_id);


--
-- Name: usuarios_sucursales_roles usuarios_sucursales_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT usuarios_sucursales_roles_pkey PRIMARY KEY (id);


--
-- Name: apartados_insumos_pedido_activos; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX apartados_insumos_pedido_activos ON public.apartados_insumos_pedido USING btree (empresa_id, sucursal_id, usuario_id, seleccion_id, existencia_id) WHERE (cerrado_en IS NULL);


--
-- Name: apartados_insumos_pedido_vencimiento; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX apartados_insumos_pedido_vencimiento ON public.apartados_insumos_pedido USING btree (empresa_id, vence_en) WHERE (cerrado_en IS NULL);


--
-- Name: borradores_pedido_un_activo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX borradores_pedido_un_activo ON public.borradores_pedido USING btree (empresa_id, sucursal_id, usuario_id) WHERE (estado = 'activo'::text);


--
-- Name: cola_comandas_lan_pendientes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cola_comandas_lan_pendientes ON public.cola_comandas_lan USING btree (empresa_id, sucursal_id, destino, creado_en, id) WHERE (estado = 'pendiente'::text);


--
-- Name: cola_precuenta_idempotencia; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX cola_precuenta_idempotencia ON public.cola_comandas_lan USING btree (empresa_id, sucursal_id, pedido_cuenta_id, clave) WHERE (destino = 'prebill'::text);


--
-- Name: ix_ajustes_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_ajustes_estado ON public.ajustes_inventario USING btree (empresa_id, sucursal_id, estado, creado_en);


--
-- Name: ix_auditoria_entidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_entidad ON public.auditoria_eventos USING btree (empresa_id, entidad, registro_id, ocurrido_en DESC);


--
-- Name: ix_auditoria_sucursal_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_sucursal_fecha ON public.auditoria_eventos USING btree (empresa_id, sucursal_id, ocurrido_en DESC);


--
-- Name: ix_fk_001_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_001_sucursales ON public.sucursales USING btree (empresa_id);


--
-- Name: ix_fk_002_usuarios; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_002_usuarios ON public.usuarios USING btree (empresa_id);


--
-- Name: ix_fk_003_roles; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_003_roles ON public.roles USING btree (empresa_id);


--
-- Name: ix_fk_004_permisos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_004_permisos ON public.permisos USING btree (empresa_id);


--
-- Name: ix_fk_005_roles_permisos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_005_roles_permisos ON public.roles_permisos USING btree (empresa_id);


--
-- Name: ix_fk_006_roles_permisos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_006_roles_permisos ON public.roles_permisos USING btree (empresa_id, rol_id);


--
-- Name: ix_fk_007_roles_permisos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_007_roles_permisos ON public.roles_permisos USING btree (empresa_id, permiso_id);


--
-- Name: ix_fk_008_usuarios_sucursales_roles; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_008_usuarios_sucursales_roles ON public.usuarios_sucursales_roles USING btree (empresa_id);


--
-- Name: ix_fk_009_usuarios_sucursales_roles; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_009_usuarios_sucursales_roles ON public.usuarios_sucursales_roles USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_010_usuarios_sucursales_roles; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_010_usuarios_sucursales_roles ON public.usuarios_sucursales_roles USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_011_usuarios_sucursales_roles; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_011_usuarios_sucursales_roles ON public.usuarios_sucursales_roles USING btree (empresa_id, rol_id);


--
-- Name: ix_fk_012_sesiones_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_012_sesiones_usuario ON public.sesiones_usuario USING btree (empresa_id);


--
-- Name: ix_fk_013_sesiones_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_013_sesiones_usuario ON public.sesiones_usuario USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_014_sesiones_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_014_sesiones_usuario ON public.sesiones_usuario USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_015_configuraciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_015_configuraciones ON public.configuraciones USING btree (empresa_id);


--
-- Name: ix_fk_016_configuraciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_016_configuraciones ON public.configuraciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_017_configuraciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_017_configuraciones ON public.configuraciones USING btree (empresa_id, modificado_por);


--
-- Name: ix_fk_018_unidades_medida; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_018_unidades_medida ON public.unidades_medida USING btree (empresa_id);


--
-- Name: ix_fk_019_categorias_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_019_categorias_insumos ON public.categorias_insumos USING btree (empresa_id);


--
-- Name: ix_fk_020_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_020_insumos ON public.insumos USING btree (empresa_id);


--
-- Name: ix_fk_021_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_021_insumos ON public.insumos USING btree (empresa_id, categoria_id);


--
-- Name: ix_fk_022_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_022_insumos ON public.insumos USING btree (empresa_id, unidad_base_id);


--
-- Name: ix_fk_023_equivalencias_unidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_023_equivalencias_unidad ON public.equivalencias_unidad USING btree (empresa_id);


--
-- Name: ix_fk_024_equivalencias_unidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_024_equivalencias_unidad ON public.equivalencias_unidad USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_025_equivalencias_unidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_025_equivalencias_unidad ON public.equivalencias_unidad USING btree (empresa_id, unidad_origen_id);


--
-- Name: ix_fk_026_equivalencias_unidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_026_equivalencias_unidad ON public.equivalencias_unidad USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_027_proveedores; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_027_proveedores ON public.proveedores USING btree (empresa_id);


--
-- Name: ix_fk_028_insumos_proveedores; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_028_insumos_proveedores ON public.insumos_proveedores USING btree (empresa_id);


--
-- Name: ix_fk_029_insumos_proveedores; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_029_insumos_proveedores ON public.insumos_proveedores USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_030_insumos_proveedores; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_030_insumos_proveedores ON public.insumos_proveedores USING btree (empresa_id, proveedor_id);


--
-- Name: ix_fk_031_ubicaciones_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_031_ubicaciones_inventario ON public.ubicaciones_inventario USING btree (empresa_id);


--
-- Name: ix_fk_032_ubicaciones_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_032_ubicaciones_inventario ON public.ubicaciones_inventario USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_033_ubicaciones_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_033_ubicaciones_inventario ON public.ubicaciones_inventario USING btree (empresa_id, sucursal_id, padre_id);


--
-- Name: ix_fk_034_lotes_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_034_lotes_insumos ON public.lotes_insumos USING btree (empresa_id);


--
-- Name: ix_fk_035_lotes_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_035_lotes_insumos ON public.lotes_insumos USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_036_lotes_insumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_036_lotes_insumos ON public.lotes_insumos USING btree (empresa_id, proveedor_id);


--
-- Name: ix_fk_037_existencias; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_037_existencias ON public.existencias USING btree (empresa_id);


--
-- Name: ix_fk_038_existencias; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_038_existencias ON public.existencias USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_039_existencias; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_039_existencias ON public.existencias USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_040_existencias; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_040_existencias ON public.existencias USING btree (empresa_id, sucursal_id, ubicacion_id);


--
-- Name: ix_fk_041_existencias; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_041_existencias ON public.existencias USING btree (empresa_id, insumo_id, lote_id);


--
-- Name: ix_fk_042_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_042_politicas_stock ON public.politicas_stock USING btree (empresa_id);


--
-- Name: ix_fk_043_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_043_politicas_stock ON public.politicas_stock USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_044_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_044_politicas_stock ON public.politicas_stock USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_045_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_045_politicas_stock ON public.politicas_stock USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_046_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_046_politicas_stock ON public.politicas_stock USING btree (empresa_id, modificado_por);


--
-- Name: ix_fk_047_politicas_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_047_politicas_stock ON public.politicas_stock USING btree (empresa_id, sucursal_id, ubicacion_id);


--
-- Name: ix_fk_048_compras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_048_compras ON public.compras USING btree (empresa_id);


--
-- Name: ix_fk_049_compras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_049_compras ON public.compras USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_050_compras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_050_compras ON public.compras USING btree (empresa_id, proveedor_id);


--
-- Name: ix_fk_051_compras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_051_compras ON public.compras USING btree (empresa_id, registrado_por);


--
-- Name: ix_fk_052_compras_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_052_compras_detalle ON public.compras_detalle USING btree (empresa_id);


--
-- Name: ix_fk_053_compras_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_053_compras_detalle ON public.compras_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_054_compras_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_054_compras_detalle ON public.compras_detalle USING btree (empresa_id, sucursal_id, compra_id);


--
-- Name: ix_fk_055_compras_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_055_compras_detalle ON public.compras_detalle USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_056_compras_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_056_compras_detalle ON public.compras_detalle USING btree (empresa_id, unidad_id);


--
-- Name: ix_fk_057_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_057_recepciones ON public.recepciones USING btree (empresa_id);


--
-- Name: ix_fk_058_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_058_recepciones ON public.recepciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_059_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_059_recepciones ON public.recepciones USING btree (empresa_id, recibido_por);


--
-- Name: ix_fk_060_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_060_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id);


--
-- Name: ix_fk_061_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_061_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_062_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_062_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, sucursal_id, recepcion_id);


--
-- Name: ix_fk_063_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_063_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, sucursal_id, compra_detalle_id);


--
-- Name: ix_fk_064_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_064_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_065_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_065_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, proveedor_id);


--
-- Name: ix_fk_066_recepciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_066_recepciones_detalle ON public.recepciones_detalle USING btree (empresa_id, unidad_id);


--
-- Name: ix_fk_067_eventos_catering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_067_eventos_catering ON public.eventos_catering USING btree (empresa_id);


--
-- Name: ix_fk_068_eventos_catering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_068_eventos_catering ON public.eventos_catering USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_069_eventos_catering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_069_eventos_catering ON public.eventos_catering USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_070_catering_planificacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_070_catering_planificacion ON public.catering_planificacion USING btree (empresa_id);


--
-- Name: ix_fk_071_catering_planificacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_071_catering_planificacion ON public.catering_planificacion USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_072_catering_planificacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_072_catering_planificacion ON public.catering_planificacion USING btree (empresa_id, sucursal_id, evento_id);


--
-- Name: ix_fk_073_catering_planificacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_073_catering_planificacion ON public.catering_planificacion USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_074_catering_planificacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_074_catering_planificacion ON public.catering_planificacion USING btree (empresa_id, unidad_id);


--
-- Name: ix_fk_075_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_075_traslados ON public.traslados USING btree (empresa_id);


--
-- Name: ix_fk_076_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_076_traslados ON public.traslados USING btree (empresa_id, solicitado_por);


--
-- Name: ix_fk_077_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_077_traslados ON public.traslados USING btree (empresa_id, autorizado_por);


--
-- Name: ix_fk_078_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_078_traslados ON public.traslados USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_079_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_079_traslados ON public.traslados USING btree (empresa_id, recibido_por);


--
-- Name: ix_fk_080_traslados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_080_traslados ON public.traslados USING btree (empresa_id, evento_catering_id);


--
-- Name: ix_fk_081_traslados_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_081_traslados_detalle ON public.traslados_detalle USING btree (empresa_id);


--
-- Name: ix_fk_082_traslados_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_082_traslados_detalle ON public.traslados_detalle USING btree (empresa_id, traslado_id);


--
-- Name: ix_fk_083_traslados_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_083_traslados_detalle ON public.traslados_detalle USING btree (empresa_id, existencia_origen_id);


--
-- Name: ix_fk_084_traslados_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_084_traslados_detalle ON public.traslados_detalle USING btree (empresa_id, existencia_transito_id);


--
-- Name: ix_fk_085_traslados_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_085_traslados_detalle ON public.traslados_detalle USING btree (empresa_id, existencia_destino_id);


--
-- Name: ix_fk_086_traslados_despachos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_086_traslados_despachos ON public.traslados_despachos USING btree (empresa_id);


--
-- Name: ix_fk_087_traslados_despachos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_087_traslados_despachos ON public.traslados_despachos USING btree (empresa_id, traslado_detalle_id);


--
-- Name: ix_fk_088_traslados_despachos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_088_traslados_despachos ON public.traslados_despachos USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_089_traslados_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_089_traslados_recepciones ON public.traslados_recepciones USING btree (empresa_id);


--
-- Name: ix_fk_090_traslados_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_090_traslados_recepciones ON public.traslados_recepciones USING btree (empresa_id, despacho_id);


--
-- Name: ix_fk_091_traslados_recepciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_091_traslados_recepciones ON public.traslados_recepciones USING btree (empresa_id, recibido_por);


--
-- Name: ix_fk_092_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_092_conteos_inventario ON public.conteos_inventario USING btree (empresa_id);


--
-- Name: ix_fk_093_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_093_conteos_inventario ON public.conteos_inventario USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_094_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_094_conteos_inventario ON public.conteos_inventario USING btree (empresa_id, sucursal_id, ubicacion_id);


--
-- Name: ix_fk_095_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_095_conteos_inventario ON public.conteos_inventario USING btree (empresa_id, responsable_id);


--
-- Name: ix_fk_096_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_096_conteos_inventario ON public.conteos_inventario USING btree (empresa_id, supervisor_id);


--
-- Name: ix_fk_097_conteos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_097_conteos_inventario ON public.conteos_inventario USING btree (empresa_id, aprobado_por);


--
-- Name: ix_fk_098_conteos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_098_conteos_detalle ON public.conteos_detalle USING btree (empresa_id);


--
-- Name: ix_fk_099_conteos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_099_conteos_detalle ON public.conteos_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_100_conteos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_100_conteos_detalle ON public.conteos_detalle USING btree (empresa_id, sucursal_id, conteo_id);


--
-- Name: ix_fk_101_conteos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_101_conteos_detalle ON public.conteos_detalle USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_102_conteos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_102_conteos_detalle ON public.conteos_detalle USING btree (empresa_id, contado_por);


--
-- Name: ix_fk_103_conteos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_103_conteos_eventos ON public.conteos_eventos USING btree (empresa_id);


--
-- Name: ix_fk_104_conteos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_104_conteos_eventos ON public.conteos_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_105_conteos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_105_conteos_eventos ON public.conteos_eventos USING btree (empresa_id, sucursal_id, conteo_id);


--
-- Name: ix_fk_106_conteos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_106_conteos_eventos ON public.conteos_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_107_ajustes_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_107_ajustes_inventario ON public.ajustes_inventario USING btree (empresa_id);


--
-- Name: ix_fk_108_ajustes_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_108_ajustes_inventario ON public.ajustes_inventario USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_109_ajustes_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_109_ajustes_inventario ON public.ajustes_inventario USING btree (empresa_id, solicitado_por);


--
-- Name: ix_fk_110_ajustes_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_110_ajustes_inventario ON public.ajustes_inventario USING btree (empresa_id, revisado_por);


--
-- Name: ix_fk_111_ajustes_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_111_ajustes_inventario ON public.ajustes_inventario USING btree (empresa_id, sucursal_id, corrige_ajuste_id);


--
-- Name: ix_fk_112_ajustes_inventario_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_112_ajustes_inventario_detalle ON public.ajustes_inventario_detalle USING btree (empresa_id);


--
-- Name: ix_fk_113_ajustes_inventario_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_113_ajustes_inventario_detalle ON public.ajustes_inventario_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_114_ajustes_inventario_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_114_ajustes_inventario_detalle ON public.ajustes_inventario_detalle USING btree (empresa_id, sucursal_id, ajuste_id);


--
-- Name: ix_fk_115_ajustes_inventario_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_115_ajustes_inventario_detalle ON public.ajustes_inventario_detalle USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_116_ajustes_inventario_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_116_ajustes_inventario_detalle ON public.ajustes_inventario_detalle USING btree (empresa_id, sucursal_id, conteo_detalle_id);


--
-- Name: ix_fk_117_categorias_menu; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_117_categorias_menu ON public.categorias_menu USING btree (empresa_id);


--
-- Name: ix_fk_118_productos_menu; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_118_productos_menu ON public.productos_menu USING btree (empresa_id);


--
-- Name: ix_fk_119_productos_menu; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_119_productos_menu ON public.productos_menu USING btree (empresa_id, categoria_id);


--
-- Name: ix_fk_120_recetas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_120_recetas ON public.recetas USING btree (empresa_id);


--
-- Name: ix_fk_121_recetas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_121_recetas ON public.recetas USING btree (empresa_id, producto_id);


--
-- Name: ix_fk_122_recetas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_122_recetas ON public.recetas USING btree (empresa_id, insumo_resultado_id);


--
-- Name: ix_fk_123_recetas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_123_recetas ON public.recetas USING btree (empresa_id, unidad_rendimiento_id);


--
-- Name: ix_fk_124_recetas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_124_recetas ON public.recetas USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_125_recetas_ingredientes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_125_recetas_ingredientes ON public.recetas_ingredientes USING btree (empresa_id);


--
-- Name: ix_fk_126_recetas_ingredientes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_126_recetas_ingredientes ON public.recetas_ingredientes USING btree (empresa_id, receta_id);


--
-- Name: ix_fk_127_recetas_ingredientes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_127_recetas_ingredientes ON public.recetas_ingredientes USING btree (empresa_id, insumo_id);


--
-- Name: ix_fk_128_recetas_ingredientes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_128_recetas_ingredientes ON public.recetas_ingredientes USING btree (empresa_id, unidad_id);


--
-- Name: ix_fk_129_productos_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_129_productos_sucursales ON public.productos_sucursales USING btree (empresa_id);


--
-- Name: ix_fk_130_productos_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_130_productos_sucursales ON public.productos_sucursales USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_131_productos_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_131_productos_sucursales ON public.productos_sucursales USING btree (empresa_id, producto_id);


--
-- Name: ix_fk_132_productos_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_132_productos_sucursales ON public.productos_sucursales USING btree (empresa_id, receta_id);


--
-- Name: ix_fk_133_productos_sucursales; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_133_productos_sucursales ON public.productos_sucursales USING btree (empresa_id, insumo_preparado_id);


--
-- Name: ix_fk_134_areas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_134_areas_mesas ON public.areas_mesas USING btree (empresa_id);


--
-- Name: ix_fk_135_areas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_135_areas_mesas ON public.areas_mesas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_136_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_136_mesas ON public.mesas USING btree (empresa_id);


--
-- Name: ix_fk_137_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_137_mesas ON public.mesas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_138_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_138_mesas ON public.mesas USING btree (empresa_id, sucursal_id, area_id);


--
-- Name: ix_fk_139_sesiones_mesa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_139_sesiones_mesa ON public.sesiones_mesa USING btree (empresa_id);


--
-- Name: ix_fk_140_sesiones_mesa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_140_sesiones_mesa ON public.sesiones_mesa USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_141_sesiones_mesa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_141_sesiones_mesa ON public.sesiones_mesa USING btree (empresa_id, abierta_por);


--
-- Name: ix_fk_142_sesiones_mesa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_142_sesiones_mesa ON public.sesiones_mesa USING btree (empresa_id, cerrada_por);


--
-- Name: ix_fk_143_sesiones_mesa_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_143_sesiones_mesa_mesas ON public.sesiones_mesa_mesas USING btree (empresa_id);


--
-- Name: ix_fk_144_sesiones_mesa_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_144_sesiones_mesa_mesas ON public.sesiones_mesa_mesas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_145_sesiones_mesa_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_145_sesiones_mesa_mesas ON public.sesiones_mesa_mesas USING btree (empresa_id, sucursal_id, sesion_mesa_id);


--
-- Name: ix_fk_146_sesiones_mesa_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_146_sesiones_mesa_mesas ON public.sesiones_mesa_mesas USING btree (empresa_id, sucursal_id, mesa_id);


--
-- Name: ix_fk_147_sesiones_mesa_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_147_sesiones_mesa_mesas ON public.sesiones_mesa_mesas USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_148_reservas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_148_reservas ON public.reservas USING btree (empresa_id);


--
-- Name: ix_fk_149_reservas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_149_reservas ON public.reservas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_150_reservas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_150_reservas ON public.reservas USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_151_reservas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_151_reservas_mesas ON public.reservas_mesas USING btree (empresa_id);


--
-- Name: ix_fk_152_reservas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_152_reservas_mesas ON public.reservas_mesas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_153_reservas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_153_reservas_mesas ON public.reservas_mesas USING btree (empresa_id, sucursal_id, reserva_id);


--
-- Name: ix_fk_154_reservas_mesas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_154_reservas_mesas ON public.reservas_mesas USING btree (empresa_id, sucursal_id, mesa_id);


--
-- Name: ix_fk_155_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_155_pedidos ON public.pedidos USING btree (empresa_id);


--
-- Name: ix_fk_156_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_156_pedidos ON public.pedidos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_157_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_157_pedidos ON public.pedidos USING btree (empresa_id, sucursal_id, sesion_mesa_id);


--
-- Name: ix_fk_158_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_158_pedidos ON public.pedidos USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_159_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_159_pedidos ON public.pedidos USING btree (empresa_id, tomado_por);


--
-- Name: ix_fk_160_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_160_pedidos ON public.pedidos USING btree (empresa_id, modificado_por);


--
-- Name: ix_fk_161_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_161_pedidos ON public.pedidos USING btree (empresa_id, confirmado_por);


--
-- Name: ix_fk_162_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_162_pedidos ON public.pedidos USING btree (empresa_id, cancelado_por);


--
-- Name: ix_fk_163_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_163_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id);


--
-- Name: ix_fk_164_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_164_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_165_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_165_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_166_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_166_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id, sucursal_id, producto_sucursal_id);


--
-- Name: ix_fk_167_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_167_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id, receta_id);


--
-- Name: ix_fk_168_pedidos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_168_pedidos_detalle ON public.pedidos_detalle USING btree (empresa_id, insumo_preparado_id);


--
-- Name: ix_fk_169_pedidos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_169_pedidos_eventos ON public.pedidos_eventos USING btree (empresa_id);


--
-- Name: ix_fk_170_pedidos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_170_pedidos_eventos ON public.pedidos_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_171_pedidos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_171_pedidos_eventos ON public.pedidos_eventos USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_172_pedidos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_172_pedidos_eventos ON public.pedidos_eventos USING btree (empresa_id, sucursal_id, pedido_id, pedido_detalle_id);


--
-- Name: ix_fk_173_pedidos_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_173_pedidos_eventos ON public.pedidos_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_174_delivery_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_174_delivery_info ON public.delivery_info USING btree (empresa_id);


--
-- Name: ix_fk_175_delivery_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_175_delivery_info ON public.delivery_info USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_176_delivery_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_176_delivery_info ON public.delivery_info USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_177_delivery_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_177_delivery_info ON public.delivery_info USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_178_pickup_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_178_pickup_info ON public.pickup_info USING btree (empresa_id);


--
-- Name: ix_fk_179_pickup_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_179_pickup_info ON public.pickup_info USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_180_pickup_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_180_pickup_info ON public.pickup_info USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_181_pickup_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_181_pickup_info ON public.pickup_info USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_182_estaciones_cocina; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_182_estaciones_cocina ON public.estaciones_cocina USING btree (empresa_id);


--
-- Name: ix_fk_183_estaciones_cocina; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_183_estaciones_cocina ON public.estaciones_cocina USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_184_productos_estaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_184_productos_estaciones ON public.productos_estaciones USING btree (empresa_id);


--
-- Name: ix_fk_185_productos_estaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_185_productos_estaciones ON public.productos_estaciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_186_productos_estaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_186_productos_estaciones ON public.productos_estaciones USING btree (empresa_id, sucursal_id, producto_sucursal_id);


--
-- Name: ix_fk_187_productos_estaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_187_productos_estaciones ON public.productos_estaciones USING btree (empresa_id, sucursal_id, estacion_id);


--
-- Name: ix_fk_188_comandas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_188_comandas ON public.comandas USING btree (empresa_id);


--
-- Name: ix_fk_189_comandas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_189_comandas ON public.comandas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_190_comandas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_190_comandas ON public.comandas USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_191_comandas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_191_comandas ON public.comandas USING btree (empresa_id, sucursal_id, estacion_id);


--
-- Name: ix_fk_192_comandas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_192_comandas ON public.comandas USING btree (empresa_id, enviado_por);


--
-- Name: ix_fk_193_comandas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_193_comandas_detalle ON public.comandas_detalle USING btree (empresa_id);


--
-- Name: ix_fk_194_comandas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_194_comandas_detalle ON public.comandas_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_195_comandas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_195_comandas_detalle ON public.comandas_detalle USING btree (empresa_id, sucursal_id, comanda_id);


--
-- Name: ix_fk_196_comandas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_196_comandas_detalle ON public.comandas_detalle USING btree (empresa_id, sucursal_id, pedido_detalle_id);


--
-- Name: ix_fk_197_cocina_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_197_cocina_eventos ON public.cocina_eventos USING btree (empresa_id);


--
-- Name: ix_fk_198_cocina_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_198_cocina_eventos ON public.cocina_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_199_cocina_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_199_cocina_eventos ON public.cocina_eventos USING btree (empresa_id, sucursal_id, comanda_detalle_id);


--
-- Name: ix_fk_200_cocina_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_200_cocina_eventos ON public.cocina_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_201_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_201_producciones ON public.producciones USING btree (empresa_id);


--
-- Name: ix_fk_202_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_202_producciones ON public.producciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_203_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_203_producciones ON public.producciones USING btree (empresa_id, receta_id);


--
-- Name: ix_fk_204_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_204_producciones ON public.producciones USING btree (empresa_id, unidad_id);


--
-- Name: ix_fk_205_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_205_producciones ON public.producciones USING btree (empresa_id, producido_por);


--
-- Name: ix_fk_206_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_206_producciones ON public.producciones USING btree (empresa_id, sucursal_id, pedido_detalle_id);


--
-- Name: ix_fk_207_producciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_207_producciones ON public.producciones USING btree (empresa_id, sucursal_id, evento_catering_id);


--
-- Name: ix_fk_208_producciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_208_producciones_detalle ON public.producciones_detalle USING btree (empresa_id);


--
-- Name: ix_fk_209_producciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_209_producciones_detalle ON public.producciones_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_210_producciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_210_producciones_detalle ON public.producciones_detalle USING btree (empresa_id, sucursal_id, produccion_id);


--
-- Name: ix_fk_211_producciones_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_211_producciones_detalle ON public.producciones_detalle USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_212_porciones_preparadas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_212_porciones_preparadas ON public.porciones_preparadas USING btree (empresa_id);


--
-- Name: ix_fk_213_porciones_preparadas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_213_porciones_preparadas ON public.porciones_preparadas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_214_porciones_preparadas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_214_porciones_preparadas ON public.porciones_preparadas USING btree (empresa_id, sucursal_id, produccion_id);


--
-- Name: ix_fk_215_porciones_preparadas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_215_porciones_preparadas ON public.porciones_preparadas USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_216_porciones_preparadas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_216_porciones_preparadas ON public.porciones_preparadas USING btree (empresa_id, unidad_peso_id);


--
-- Name: ix_fk_217_consumos_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_217_consumos_pedidos ON public.consumos_pedidos USING btree (empresa_id);


--
-- Name: ix_fk_218_consumos_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_218_consumos_pedidos ON public.consumos_pedidos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_219_consumos_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_219_consumos_pedidos ON public.consumos_pedidos USING btree (empresa_id, sucursal_id, pedido_detalle_id);


--
-- Name: ix_fk_220_consumos_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_220_consumos_pedidos ON public.consumos_pedidos USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_221_consumos_pedidos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_221_consumos_pedidos ON public.consumos_pedidos USING btree (empresa_id, registrado_por);


--
-- Name: ix_fk_222_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_222_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id);


--
-- Name: ix_fk_223_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_223_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_224_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_224_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, existencia_id);


--
-- Name: ix_fk_225_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_225_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, recepcion_detalle_id);


--
-- Name: ix_fk_226_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_226_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, produccion_detalle_id);


--
-- Name: ix_fk_227_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_227_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, porcion_preparada_id);


--
-- Name: ix_fk_228_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_228_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, consumo_pedido_id);


--
-- Name: ix_fk_229_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_229_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, ajuste_detalle_id);


--
-- Name: ix_fk_230_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_230_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, evento_catering_id);


--
-- Name: ix_fk_231_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_231_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_232_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_232_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, traslado_despacho_id);


--
-- Name: ix_fk_233_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_233_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, traslado_recepcion_id);


--
-- Name: ix_fk_234_movimientos_inventario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_234_movimientos_inventario ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, existencia_id, corrige_movimiento_id);


--
-- Name: ix_fk_235_autorizaciones_operativas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_235_autorizaciones_operativas ON public.autorizaciones_operativas USING btree (empresa_id);


--
-- Name: ix_fk_236_autorizaciones_operativas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_236_autorizaciones_operativas ON public.autorizaciones_operativas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_237_autorizaciones_operativas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_237_autorizaciones_operativas ON public.autorizaciones_operativas USING btree (empresa_id, solicitado_por);


--
-- Name: ix_fk_238_autorizaciones_operativas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_238_autorizaciones_operativas ON public.autorizaciones_operativas USING btree (empresa_id, revisado_por);


--
-- Name: ix_fk_239_pedidos_revisiones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_239_pedidos_revisiones ON public.pedidos_revisiones USING btree (empresa_id);


--
-- Name: ix_fk_240_pedidos_revisiones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_240_pedidos_revisiones ON public.pedidos_revisiones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_241_pedidos_revisiones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_241_pedidos_revisiones ON public.pedidos_revisiones USING btree (empresa_id, sucursal_id, pedido_detalle_id);


--
-- Name: ix_fk_242_pedidos_revisiones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_242_pedidos_revisiones ON public.pedidos_revisiones USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_243_pedidos_revisiones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_243_pedidos_revisiones ON public.pedidos_revisiones USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_244_cuentas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_244_cuentas ON public.cuentas USING btree (empresa_id);


--
-- Name: ix_fk_245_cuentas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_245_cuentas ON public.cuentas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_246_cuentas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_246_cuentas ON public.cuentas USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_247_cuentas_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_247_cuentas_asignaciones ON public.cuentas_asignaciones USING btree (empresa_id);


--
-- Name: ix_fk_248_cuentas_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_248_cuentas_asignaciones ON public.cuentas_asignaciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_249_cuentas_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_249_cuentas_asignaciones ON public.cuentas_asignaciones USING btree (empresa_id, sucursal_id, pedido_id, cuenta_id);


--
-- Name: ix_fk_250_cuentas_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_250_cuentas_asignaciones ON public.cuentas_asignaciones USING btree (empresa_id, sucursal_id, pedido_id, pedido_detalle_id);


--
-- Name: ix_fk_251_cuentas_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_251_cuentas_asignaciones ON public.cuentas_asignaciones USING btree (empresa_id, creado_por);


--
-- Name: ix_fk_252_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_252_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id);


--
-- Name: ix_fk_253_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_253_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_254_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_254_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, sucursal_id, asignacion_id);


--
-- Name: ix_fk_255_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_255_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, sucursal_id, asignacion_pareja_id);


--
-- Name: ix_fk_256_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_256_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_257_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_257_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, sucursal_id, revision_id);


--
-- Name: ix_fk_258_cuentas_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_258_cuentas_eventos ON public.cuentas_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_259_metodos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_259_metodos_pago ON public.metodos_pago USING btree (empresa_id);


--
-- Name: ix_fk_260_cajas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_260_cajas ON public.cajas USING btree (empresa_id);


--
-- Name: ix_fk_261_cajas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_261_cajas ON public.cajas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_262_cajas_usuarios; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_262_cajas_usuarios ON public.cajas_usuarios USING btree (empresa_id);


--
-- Name: ix_fk_263_cajas_usuarios; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_263_cajas_usuarios ON public.cajas_usuarios USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_264_cajas_usuarios; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_264_cajas_usuarios ON public.cajas_usuarios USING btree (empresa_id, sucursal_id, caja_id);


--
-- Name: ix_fk_265_cajas_usuarios; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_265_cajas_usuarios ON public.cajas_usuarios USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_266_cajas_metodos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_266_cajas_metodos_pago ON public.cajas_metodos_pago USING btree (empresa_id);


--
-- Name: ix_fk_267_cajas_metodos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_267_cajas_metodos_pago ON public.cajas_metodos_pago USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_268_cajas_metodos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_268_cajas_metodos_pago ON public.cajas_metodos_pago USING btree (empresa_id, sucursal_id, caja_id);


--
-- Name: ix_fk_269_cajas_metodos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_269_cajas_metodos_pago ON public.cajas_metodos_pago USING btree (empresa_id, metodo_pago_id);


--
-- Name: ix_fk_270_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_270_turnos_caja ON public.turnos_caja USING btree (empresa_id);


--
-- Name: ix_fk_271_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_271_turnos_caja ON public.turnos_caja USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_272_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_272_turnos_caja ON public.turnos_caja USING btree (empresa_id, sucursal_id, caja_id);


--
-- Name: ix_fk_273_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_273_turnos_caja ON public.turnos_caja USING btree (empresa_id, sucursal_id, autorizacion_cierre_id);


--
-- Name: ix_fk_274_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_274_turnos_caja ON public.turnos_caja USING btree (empresa_id, cajero_id);


--
-- Name: ix_fk_275_turnos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_275_turnos_caja ON public.turnos_caja USING btree (empresa_id, cerrado_por);


--
-- Name: ix_fk_276_intentos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_276_intentos_pago ON public.intentos_pago USING btree (empresa_id);


--
-- Name: ix_fk_277_intentos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_277_intentos_pago ON public.intentos_pago USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_278_intentos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_278_intentos_pago ON public.intentos_pago USING btree (empresa_id, sucursal_id, cuenta_id);


--
-- Name: ix_fk_279_intentos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_279_intentos_pago ON public.intentos_pago USING btree (empresa_id, sucursal_id, turno_id);


--
-- Name: ix_fk_280_intentos_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_280_intentos_pago ON public.intentos_pago USING btree (empresa_id, cajero_id);


--
-- Name: ix_fk_281_intentos_pago_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_281_intentos_pago_eventos ON public.intentos_pago_eventos USING btree (empresa_id);


--
-- Name: ix_fk_282_intentos_pago_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_282_intentos_pago_eventos ON public.intentos_pago_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_283_intentos_pago_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_283_intentos_pago_eventos ON public.intentos_pago_eventos USING btree (empresa_id, sucursal_id, intento_id);


--
-- Name: ix_fk_284_intentos_pago_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_284_intentos_pago_eventos ON public.intentos_pago_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_285_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_285_pagos ON public.pagos USING btree (empresa_id);


--
-- Name: ix_fk_286_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_286_pagos ON public.pagos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_287_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_287_pagos ON public.pagos USING btree (empresa_id, sucursal_id, cuenta_id);


--
-- Name: ix_fk_288_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_288_pagos ON public.pagos USING btree (empresa_id, sucursal_id, turno_id);


--
-- Name: ix_fk_289_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_289_pagos ON public.pagos USING btree (empresa_id, sucursal_id, intento_id);


--
-- Name: ix_fk_290_pagos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_290_pagos ON public.pagos USING btree (empresa_id, registrado_por);


--
-- Name: ix_fk_291_pagos_partes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_291_pagos_partes ON public.pagos_partes USING btree (empresa_id);


--
-- Name: ix_fk_292_pagos_partes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_292_pagos_partes ON public.pagos_partes USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_293_pagos_partes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_293_pagos_partes ON public.pagos_partes USING btree (empresa_id, sucursal_id, pago_id);


--
-- Name: ix_fk_294_pagos_partes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_294_pagos_partes ON public.pagos_partes USING btree (empresa_id, metodo_id);


--
-- Name: ix_fk_295_pagos_imputaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_295_pagos_imputaciones ON public.pagos_imputaciones USING btree (empresa_id);


--
-- Name: ix_fk_296_pagos_imputaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_296_pagos_imputaciones ON public.pagos_imputaciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_297_pagos_imputaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_297_pagos_imputaciones ON public.pagos_imputaciones USING btree (empresa_id, sucursal_id, pago_parte_id);


--
-- Name: ix_fk_298_pagos_imputaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_298_pagos_imputaciones ON public.pagos_imputaciones USING btree (empresa_id, sucursal_id, asignacion_id);


--
-- Name: ix_fk_299_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_299_propinas ON public.propinas USING btree (empresa_id);


--
-- Name: ix_fk_300_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_300_propinas ON public.propinas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_301_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_301_propinas ON public.propinas USING btree (empresa_id, sucursal_id, pago_parte_id);


--
-- Name: ix_fk_302_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_302_propinas ON public.propinas USING btree (empresa_id, beneficiario_id);


--
-- Name: ix_fk_303_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_303_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id);


--
-- Name: ix_fk_304_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_304_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_305_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_305_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id, sucursal_id, turno_id);


--
-- Name: ix_fk_306_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_306_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_307_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_307_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id, beneficiario_id);


--
-- Name: ix_fk_308_desembolsos_propinas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_308_desembolsos_propinas ON public.desembolsos_propinas USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_309_desembolsos_propinas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_309_desembolsos_propinas_detalle ON public.desembolsos_propinas_detalle USING btree (empresa_id);


--
-- Name: ix_fk_310_desembolsos_propinas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_310_desembolsos_propinas_detalle ON public.desembolsos_propinas_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_311_desembolsos_propinas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_311_desembolsos_propinas_detalle ON public.desembolsos_propinas_detalle USING btree (empresa_id, sucursal_id, desembolso_id);


--
-- Name: ix_fk_312_desembolsos_propinas_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_312_desembolsos_propinas_detalle ON public.desembolsos_propinas_detalle USING btree (empresa_id, sucursal_id, propina_id);


--
-- Name: ix_fk_313_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_313_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id);


--
-- Name: ix_fk_314_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_314_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_315_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_315_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id, sucursal_id, turno_original_id);


--
-- Name: ix_fk_316_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_316_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id, sucursal_id, turno_real_id);


--
-- Name: ix_fk_317_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_317_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_318_ajustes_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_318_ajustes_cierre ON public.ajustes_cierre USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_319_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_319_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id);


--
-- Name: ix_fk_320_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_320_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_321_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_321_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, sucursal_id, turno_origen_id);


--
-- Name: ix_fk_322_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_322_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, sucursal_id, turno_destino_id);


--
-- Name: ix_fk_323_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_323_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_324_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_324_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, entregado_por);


--
-- Name: ix_fk_325_traspasos_efectivo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_325_traspasos_efectivo ON public.traspasos_efectivo USING btree (empresa_id, recibido_por);


--
-- Name: ix_fk_326_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_326_movimientos_caja ON public.movimientos_caja USING btree (empresa_id);


--
-- Name: ix_fk_327_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_327_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_328_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_328_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, turno_id);


--
-- Name: ix_fk_329_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_329_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, pago_parte_id);


--
-- Name: ix_fk_330_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_330_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, desembolso_id);


--
-- Name: ix_fk_331_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_331_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, ajuste_cierre_id);


--
-- Name: ix_fk_332_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_332_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, traspaso_id);


--
-- Name: ix_fk_333_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_333_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, sucursal_id, autorizacion_id);


--
-- Name: ix_fk_334_movimientos_caja; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_334_movimientos_caja ON public.movimientos_caja USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_335_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_335_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id);


--
-- Name: ix_fk_336_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_336_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_337_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_337_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id, sucursal_id, pedido_id);


--
-- Name: ix_fk_338_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_338_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id, sucursal_id, cuenta_id);


--
-- Name: ix_fk_339_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_339_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id, solicitado_por);


--
-- Name: ix_fk_340_descuentos_solicitudes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_340_descuentos_solicitudes ON public.descuentos_solicitudes USING btree (empresa_id, revisado_por);


--
-- Name: ix_fk_341_descuentos_solicitudes_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_341_descuentos_solicitudes_detalle ON public.descuentos_solicitudes_detalle USING btree (empresa_id);


--
-- Name: ix_fk_342_descuentos_solicitudes_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_342_descuentos_solicitudes_detalle ON public.descuentos_solicitudes_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_343_descuentos_solicitudes_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_343_descuentos_solicitudes_detalle ON public.descuentos_solicitudes_detalle USING btree (empresa_id, sucursal_id, solicitud_id);


--
-- Name: ix_fk_344_descuentos_solicitudes_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_344_descuentos_solicitudes_detalle ON public.descuentos_solicitudes_detalle USING btree (empresa_id, sucursal_id, asignacion_id);


--
-- Name: ix_fk_345_descuentos_aplicados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_345_descuentos_aplicados ON public.descuentos_aplicados USING btree (empresa_id);


--
-- Name: ix_fk_346_descuentos_aplicados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_346_descuentos_aplicados ON public.descuentos_aplicados USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_347_descuentos_aplicados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_347_descuentos_aplicados ON public.descuentos_aplicados USING btree (empresa_id, sucursal_id, solicitud_id);


--
-- Name: ix_fk_348_descuentos_aplicados; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_348_descuentos_aplicados ON public.descuentos_aplicados USING btree (empresa_id, aplicado_por);


--
-- Name: ix_fk_349_descuentos_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_349_descuentos_asignaciones ON public.descuentos_asignaciones USING btree (empresa_id);


--
-- Name: ix_fk_350_descuentos_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_350_descuentos_asignaciones ON public.descuentos_asignaciones USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_351_descuentos_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_351_descuentos_asignaciones ON public.descuentos_asignaciones USING btree (empresa_id, sucursal_id, descuento_id);


--
-- Name: ix_fk_352_descuentos_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_352_descuentos_asignaciones ON public.descuentos_asignaciones USING btree (empresa_id, sucursal_id, asignacion_id);


--
-- Name: ix_fk_353_descuentos_asignaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_353_descuentos_asignaciones ON public.descuentos_asignaciones USING btree (empresa_id, sucursal_id, evento_cuenta_id);


--
-- Name: ix_fk_354_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_354_documentos ON public.documentos USING btree (empresa_id);


--
-- Name: ix_fk_355_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_355_documentos ON public.documentos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_356_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_356_documentos ON public.documentos USING btree (empresa_id, sucursal_id, cuenta_id);


--
-- Name: ix_fk_357_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_357_documentos ON public.documentos USING btree (empresa_id, sucursal_id, pago_id);


--
-- Name: ix_fk_358_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_358_documentos ON public.documentos USING btree (empresa_id, sucursal_id, ajuste_id);


--
-- Name: ix_fk_359_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_359_documentos ON public.documentos USING btree (empresa_id, sucursal_id, recepcion_id);


--
-- Name: ix_fk_360_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_360_documentos ON public.documentos USING btree (empresa_id, sucursal_id, turno_id);


--
-- Name: ix_fk_361_documentos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_361_documentos ON public.documentos USING btree (empresa_id, emitido_por);


--
-- Name: ix_fk_362_documentos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_362_documentos_detalle ON public.documentos_detalle USING btree (empresa_id);


--
-- Name: ix_fk_363_documentos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_363_documentos_detalle ON public.documentos_detalle USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_364_documentos_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_364_documentos_detalle ON public.documentos_detalle USING btree (empresa_id, sucursal_id, documento_id);


--
-- Name: ix_fk_365_impresoras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_365_impresoras ON public.impresoras USING btree (empresa_id);


--
-- Name: ix_fk_366_impresoras; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_366_impresoras ON public.impresoras USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_367_rutas_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_367_rutas_impresion ON public.rutas_impresion USING btree (empresa_id);


--
-- Name: ix_fk_368_rutas_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_368_rutas_impresion ON public.rutas_impresion USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_369_rutas_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_369_rutas_impresion ON public.rutas_impresion USING btree (empresa_id, sucursal_id, impresora_id);


--
-- Name: ix_fk_370_rutas_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_370_rutas_impresion ON public.rutas_impresion USING btree (empresa_id, sucursal_id, caja_id);


--
-- Name: ix_fk_371_rutas_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_371_rutas_impresion ON public.rutas_impresion USING btree (empresa_id, sucursal_id, estacion_id);


--
-- Name: ix_fk_372_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_372_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id);


--
-- Name: ix_fk_373_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_373_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_374_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_374_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, sucursal_id, impresora_id);


--
-- Name: ix_fk_375_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_375_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, sucursal_id, documento_id);


--
-- Name: ix_fk_376_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_376_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, sucursal_id, comanda_id);


--
-- Name: ix_fk_377_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_377_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, sucursal_id, reimpresion_de_id);


--
-- Name: ix_fk_378_trabajos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_378_trabajos_impresion ON public.trabajos_impresion USING btree (empresa_id, solicitado_por);


--
-- Name: ix_fk_379_intentos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_379_intentos_impresion ON public.intentos_impresion USING btree (empresa_id);


--
-- Name: ix_fk_380_intentos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_380_intentos_impresion ON public.intentos_impresion USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_381_intentos_impresion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_381_intentos_impresion ON public.intentos_impresion USING btree (empresa_id, sucursal_id, trabajo_id);


--
-- Name: ix_fk_382_auditoria_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_382_auditoria_eventos ON public.auditoria_eventos USING btree (empresa_id);


--
-- Name: ix_fk_383_auditoria_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_383_auditoria_eventos ON public.auditoria_eventos USING btree (empresa_id, sucursal_id);


--
-- Name: ix_fk_384_auditoria_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_384_auditoria_eventos ON public.auditoria_eventos USING btree (empresa_id, usuario_id);


--
-- Name: ix_fk_385_auditoria_eventos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fk_385_auditoria_eventos ON public.auditoria_eventos USING btree (empresa_id, sesion_id);


--
-- Name: ix_insumos_unidad_contenido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_insumos_unidad_contenido ON public.insumos USING btree (empresa_id, unidad_contenido_id);


--
-- Name: ix_lotes_vencimiento; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lotes_vencimiento ON public.lotes_insumos USING btree (empresa_id, fecha_vencimiento) WHERE (fecha_vencimiento IS NOT NULL);


--
-- Name: ix_movimientos_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_movimientos_fecha ON public.movimientos_inventario USING btree (empresa_id, sucursal_id, ocurrido_en DESC);


--
-- Name: ix_operaciones_turnos_caja_turno; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_operaciones_turnos_caja_turno ON public.operaciones_turnos_caja USING btree (empresa_id, sucursal_id, turno_id, accion, creado_en DESC);


--
-- Name: ix_pedidos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pedidos_estado ON public.pedidos USING btree (empresa_id, sucursal_id, estado, creado_en DESC);


--
-- Name: ix_reservas_intervalo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_reservas_intervalo ON public.reservas USING btree (empresa_id, sucursal_id, inicio, fin);


--
-- Name: pedidos_cuenta_consumos; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pedidos_cuenta_consumos ON public.pedidos USING btree (empresa_id, sucursal_id, pedido_cuenta_id) WHERE (pedido_cuenta_id IS NOT NULL);


--
-- Name: salidas_mp_detalle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX salidas_mp_detalle ON public.salidas_materia_prima_detalle USING btree (empresa_id, sucursal_id, salida_id);


--
-- Name: salidas_mp_historial; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX salidas_mp_historial ON public.salidas_materia_prima USING btree (empresa_id, sucursal_id, registrado_en DESC);


--
-- Name: uq_caja_desembolso; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_caja_desembolso ON public.movimientos_caja USING btree (empresa_id, desembolso_id) WHERE (desembolso_id IS NOT NULL);


--
-- Name: uq_caja_parte; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_caja_parte ON public.movimientos_caja USING btree (empresa_id, pago_parte_id) WHERE (pago_parte_id IS NOT NULL);


--
-- Name: uq_caja_traspaso_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_caja_traspaso_tipo ON public.movimientos_caja USING btree (empresa_id, traspaso_id, tipo) WHERE (traspaso_id IS NOT NULL);


--
-- Name: uq_caja_turno_activo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_caja_turno_activo ON public.turnos_caja USING btree (empresa_id, sucursal_id, caja_id) WHERE (estado = ANY (ARRAY['abierto'::text, 'cerrando'::text]));


--
-- Name: uq_documento_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_documento_pago ON public.documentos USING btree (empresa_id, pago_id) WHERE (pago_id IS NOT NULL);


--
-- Name: uq_mesa_ocupada; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mesa_ocupada ON public.sesiones_mesa_mesas USING btree (empresa_id, sucursal_id, mesa_id) WHERE (hasta IS NULL);


--
-- Name: uq_mov_ajuste_detalle_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_ajuste_detalle_id ON public.movimientos_inventario USING btree (empresa_id, ajuste_detalle_id) WHERE (ajuste_detalle_id IS NOT NULL);


--
-- Name: uq_mov_consumo_pedido_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_consumo_pedido_id ON public.movimientos_inventario USING btree (empresa_id, consumo_pedido_id) WHERE (consumo_pedido_id IS NOT NULL);


--
-- Name: uq_mov_despacho_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_despacho_tipo ON public.movimientos_inventario USING btree (empresa_id, traslado_despacho_id, tipo) WHERE (traslado_despacho_id IS NOT NULL);


--
-- Name: uq_mov_porcion_preparada_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_porcion_preparada_id ON public.movimientos_inventario USING btree (empresa_id, porcion_preparada_id) WHERE (porcion_preparada_id IS NOT NULL);


--
-- Name: uq_mov_produccion_detalle_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_produccion_detalle_id ON public.movimientos_inventario USING btree (empresa_id, produccion_detalle_id) WHERE (produccion_detalle_id IS NOT NULL);


--
-- Name: uq_mov_recepcion_detalle_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_recepcion_detalle_id ON public.movimientos_inventario USING btree (empresa_id, recepcion_detalle_id) WHERE (recepcion_detalle_id IS NOT NULL);


--
-- Name: uq_mov_recepcion_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mov_recepcion_tipo ON public.movimientos_inventario USING btree (empresa_id, traslado_recepcion_id, tipo) WHERE (traslado_recepcion_id IS NOT NULL);


--
-- Name: uq_operaciones_turnos_caja_cierre; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_operaciones_turnos_caja_cierre ON public.operaciones_turnos_caja USING btree (empresa_id, sucursal_id, turno_id) WHERE (accion = 'cerrar'::text);


--
-- Name: uq_produccion_directa; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_produccion_directa ON public.producciones USING btree (empresa_id, pedido_detalle_id) WHERE (pedido_detalle_id IS NOT NULL);


--
-- Name: uq_un_equivalente_vigente; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_un_equivalente_vigente ON public.equivalencias_unidad USING btree (empresa_id, insumo_id, unidad_origen_id) WHERE (vigente_hasta IS NULL);


--
-- Name: uq_usuarios_nombre; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_usuarios_nombre ON public.usuarios USING btree (empresa_id, lower(nombre_usuario));


--
-- Name: ajustes_cierre a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.ajustes_cierre FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: cuentas a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.cuentas FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: cuentas_asignaciones a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: cuentas_eventos a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.cuentas_eventos FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: descuentos_aplicados a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: descuentos_asignaciones a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: descuentos_solicitudes a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: desembolsos_propinas a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: desembolsos_propinas_detalle a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: intentos_pago a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.intentos_pago FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: movimientos_caja a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.movimientos_caja FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: pagos a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: pagos_imputaciones a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: pagos_partes a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.pagos_partes FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: propinas a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.propinas FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: traspasos_efectivo a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: turnos_caja a_bloquear_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON public.turnos_caja FOR EACH ROW EXECUTE FUNCTION public.bloquear_finanzas();


--
-- Name: mesas asignar_numero_area; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER asignar_numero_area BEFORE INSERT OR UPDATE OF area_id ON public.mesas FOR EACH ROW EXECUTE FUNCTION public.asignar_numero_area_mesa();


--
-- Name: ajustes_cierre auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.ajustes_cierre FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: ajustes_inventario auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.ajustes_inventario FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: ajustes_inventario_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: areas_mesas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.areas_mesas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: autorizaciones_operativas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: cajas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cajas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: cajas_metodos_pago auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: cajas_usuarios auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cajas_usuarios FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: categorias_insumos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.categorias_insumos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: categorias_menu auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.categorias_menu FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: catering_planificacion auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.catering_planificacion FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: cocina_eventos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cocina_eventos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: comandas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.comandas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: comandas_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.comandas_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: compras auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.compras FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: compras_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.compras_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: configuracion_categorias_insumos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.configuracion_categorias_insumos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: configuraciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.configuraciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: consumos_pedidos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.consumos_pedidos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: conteos_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.conteos_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: conteos_eventos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.conteos_eventos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: conteos_inventario auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.conteos_inventario FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: cuentas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cuentas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: cuentas_asignaciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: cuentas_eventos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.cuentas_eventos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: delivery_info auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.delivery_info FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: descuentos_aplicados auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: descuentos_asignaciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: descuentos_solicitudes auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: descuentos_solicitudes_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: desembolsos_propinas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: desembolsos_propinas_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: documentos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.documentos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: documentos_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.documentos_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: empresas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.empresas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: equivalencias_unidad auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: estaciones_cocina auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.estaciones_cocina FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: eventos_catering auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.eventos_catering FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: existencias auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.existencias FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: impresoras auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.impresoras FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: insumos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.insumos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: insumos_proveedores auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.insumos_proveedores FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: intentos_impresion auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.intentos_impresion FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: intentos_pago auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.intentos_pago FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: intentos_pago_eventos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: lotes_insumos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.lotes_insumos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: mesas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.mesas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: metodos_pago auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.metodos_pago FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: minimos_catalogo_insumos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.minimos_catalogo_insumos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: movimientos_caja auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.movimientos_caja FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: movimientos_inventario auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.movimientos_inventario FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: pagos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: pagos_imputaciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: pagos_partes auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pagos_partes FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: pedidos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: pedidos_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pedidos_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: pedidos_eventos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pedidos_eventos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: pedidos_revisiones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: permisos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.permisos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: pickup_info auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.pickup_info FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: politicas_stock auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.politicas_stock FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: porciones_preparadas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.porciones_preparadas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: producciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.producciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: producciones_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.producciones_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: productos_estaciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.productos_estaciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: productos_menu auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.productos_menu FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: productos_sucursales auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.productos_sucursales FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: propinas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.propinas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: proveedores auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.proveedores FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: recepciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.recepciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: recepciones_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.recepciones_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: recetas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.recetas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: recetas_ingredientes auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: reservas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: reservas_mesas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.reservas_mesas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: roles auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: roles_permisos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.roles_permisos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: rutas_impresion auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.rutas_impresion FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: salidas_materia_prima auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT ON public.salidas_materia_prima FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: salidas_materia_prima_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT ON public.salidas_materia_prima_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: sesiones_mesa auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.sesiones_mesa FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: sesiones_mesa_mesas auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: sesiones_usuario auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.sesiones_usuario FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: sucursales auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.sucursales FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: trabajos_impresion auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.trabajos_impresion FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: traslados auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.traslados FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: traslados_despachos auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.traslados_despachos FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: traslados_detalle auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.traslados_detalle FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: traslados_recepciones auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.traslados_recepciones FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: traspasos_efectivo auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: turnos_caja auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.turnos_caja FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('finanzas');


--
-- Name: ubicaciones_inventario auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: unidades_medida auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.unidades_medida FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('inventario');


--
-- Name: usuarios auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: usuarios_sucursales_roles auditar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditar AFTER INSERT OR DELETE OR UPDATE ON public.usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION public.auditar_cambio('operacion');


--
-- Name: existencias conciliar_existencia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_existencia AFTER INSERT OR UPDATE ON public.existencias DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_existencia();


--
-- Name: ajustes_cierre conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.ajustes_cierre DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: cuentas conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.cuentas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: cuentas_asignaciones conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.cuentas_asignaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: cuentas_eventos conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.cuentas_eventos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: descuentos_aplicados conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.descuentos_aplicados DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: descuentos_asignaciones conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.descuentos_asignaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: descuentos_solicitudes conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.descuentos_solicitudes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: desembolsos_propinas conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.desembolsos_propinas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: desembolsos_propinas_detalle conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.desembolsos_propinas_detalle DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: intentos_pago conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.intentos_pago DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: movimientos_caja conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.movimientos_caja DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: pagos conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.pagos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: pagos_imputaciones conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.pagos_imputaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: pagos_partes conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.pagos_partes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: propinas conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.propinas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: traspasos_efectivo conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.traspasos_efectivo DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: turnos_caja conciliar_finanzas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON public.turnos_caja DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_finanzas();


--
-- Name: movimientos_inventario conciliar_movimiento; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_movimiento AFTER INSERT ON public.movimientos_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_existencia();


--
-- Name: ajustes_inventario conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.ajustes_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: consumos_pedidos conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.consumos_pedidos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: movimientos_inventario conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.movimientos_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: producciones conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.producciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: recepciones conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.recepciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: traslados_despachos conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.traslados_despachos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: traslados_recepciones conciliar_origen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON public.traslados_recepciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conciliar_origen_inventario();


--
-- Name: ajustes_cierre historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.ajustes_cierre FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: auditoria_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.auditoria_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cocina_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.cocina_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comprobantes_cobro historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.comprobantes_cobro FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: consumos_pedidos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.consumos_pedidos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.conteos_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas_asignaciones historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.cuentas_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_aplicados historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_asignaciones historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: desembolsos_propinas historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: desembolsos_propinas_detalle historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: documentos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.documentos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: documentos_detalle historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.documentos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_impresion historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.intentos_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_pago_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: movimientos_caja historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.movimientos_caja FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: movimientos_inventario historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.movimientos_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: operaciones_turnos_caja historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.operaciones_turnos_caja FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos_imputaciones historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos_partes historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.pagos_partes FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_eventos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.pedidos_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_revisiones historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: propinas historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.propinas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: respaldos_cobro historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.respaldos_cobro FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: salidas_materia_prima historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.salidas_materia_prima FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: salidas_materia_prima_detalle historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.salidas_materia_prima_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_despachos historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.traslados_despachos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_detalle historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.traslados_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_recepciones historia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER historia BEFORE DELETE OR UPDATE ON public.traslados_recepciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ajustes_cierre identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.ajustes_cierre FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: ajustes_inventario identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.ajustes_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: ajustes_inventario_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: areas_mesas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.areas_mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: auditoria_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.auditoria_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: autorizaciones_operativas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cajas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cajas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cajas_metodos_pago identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cajas_usuarios identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cajas_usuarios FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: categorias_insumos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.categorias_insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: categorias_menu identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.categorias_menu FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: catering_planificacion identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.catering_planificacion FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cocina_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cocina_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: comandas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.comandas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: comandas_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.comandas_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: compras identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.compras FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: compras_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.compras_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: configuraciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.configuraciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: consumos_pedidos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.consumos_pedidos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: conteos_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.conteos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: conteos_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.conteos_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: conteos_inventario identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.conteos_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cuentas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cuentas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cuentas_asignaciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: cuentas_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.cuentas_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: delivery_info identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.delivery_info FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: descuentos_aplicados identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: descuentos_asignaciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: descuentos_solicitudes identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: descuentos_solicitudes_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: desembolsos_propinas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: desembolsos_propinas_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: documentos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.documentos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: documentos_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.documentos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: empresas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.empresas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: equivalencias_unidad identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: estaciones_cocina identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.estaciones_cocina FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: eventos_catering identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.eventos_catering FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: existencias identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.existencias FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: impresoras identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.impresoras FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: insumos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: insumos_proveedores identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.insumos_proveedores FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: intentos_impresion identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.intentos_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: intentos_pago identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.intentos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: intentos_pago_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: lotes_insumos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.lotes_insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: mesas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: metodos_pago identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.metodos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: movimientos_caja identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.movimientos_caja FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: movimientos_inventario identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.movimientos_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pagos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pagos_imputaciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pagos_partes identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pagos_partes FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pedidos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pedidos_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pedidos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pedidos_eventos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pedidos_eventos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pedidos_revisiones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: permisos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.permisos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: pickup_info identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.pickup_info FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: politicas_stock identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.politicas_stock FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: porciones_preparadas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.porciones_preparadas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: producciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.producciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: producciones_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.producciones_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: productos_estaciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.productos_estaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: productos_menu identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.productos_menu FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: productos_sucursales identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.productos_sucursales FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: propinas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.propinas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: proveedores identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.proveedores FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: recepciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.recepciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: recepciones_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.recepciones_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: recetas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.recetas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: recetas_ingredientes identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: reservas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: reservas_mesas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.reservas_mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: roles identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: roles_permisos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.roles_permisos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: rutas_impresion identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.rutas_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: sesiones_mesa identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.sesiones_mesa FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: sesiones_mesa_mesas identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: sesiones_usuario identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.sesiones_usuario FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: sucursales identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.sucursales FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: trabajos_impresion identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.trabajos_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: traslados identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.traslados FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: traslados_despachos identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.traslados_despachos FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: traslados_detalle identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.traslados_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: traslados_recepciones identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.traslados_recepciones FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: traspasos_efectivo identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: turnos_caja identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.turnos_caja FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: ubicaciones_inventario identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: unidades_medida identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.unidades_medida FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: usuarios identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: usuarios_sucursales_roles identidad; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identidad BEFORE UPDATE ON public.usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION public.proteger_identidad();


--
-- Name: apartados_insumos_pedido impedir_apartado_lote_vencido; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER impedir_apartado_lote_vencido BEFORE INSERT ON public.apartados_insumos_pedido FOR EACH ROW EXECUTE FUNCTION public.impedir_uso_lote_vencido();


--
-- Name: movimientos_inventario impedir_consumo_lote_vencido; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER impedir_consumo_lote_vencido BEFORE INSERT ON public.movimientos_inventario FOR EACH ROW WHEN ((new.tipo = ANY (ARRAY['consumo_manual'::text, 'consumo_pedido'::text, 'consumo_produccion'::text]))) EXECUTE FUNCTION public.impedir_uso_lote_vencido();


--
-- Name: auditoria_eventos limpiar_auditoria; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER limpiar_auditoria BEFORE INSERT ON public.auditoria_eventos FOR EACH ROW EXECUTE FUNCTION public.validar_auditoria();


--
-- Name: apartados_insumos_pedido mantener_saldo_apartado_pedido; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mantener_saldo_apartado_pedido AFTER INSERT OR UPDATE ON public.apartados_insumos_pedido FOR EACH ROW EXECUTE FUNCTION public.sincronizar_saldo_apartado_pedido();


--
-- Name: ajustes_inventario_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: apartados_insumos_pedido no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.apartados_insumos_pedido FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: areas_mesas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.areas_mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: autorizaciones_operativas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.cajas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas_metodos_pago no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas_usuarios no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.cajas_usuarios FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: categorias_insumos no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.categorias_insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: categorias_menu no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.categorias_menu FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: catering_planificacion no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.catering_planificacion FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comandas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.comandas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comandas_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.comandas_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: compras no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.compras FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: compras_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.compras_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: configuraciones no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.configuraciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.conteos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_inventario no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.conteos_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.cuentas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: delivery_info no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.delivery_info FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_solicitudes no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_solicitudes_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: empresas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.empresas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: equivalencias_unidad no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: estaciones_cocina no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.estaciones_cocina FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: eventos_catering no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.eventos_catering FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: existencias no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.existencias FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: impresoras no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.impresoras FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: insumos no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: insumos_proveedores no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.insumos_proveedores FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_pago no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.intentos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: lotes_insumos no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.lotes_insumos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: mesas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: metodos_pago no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.metodos_pago FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.pedidos_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: permisos no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.permisos FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pickup_info no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.pickup_info FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: politicas_stock no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.politicas_stock FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: porciones_preparadas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.porciones_preparadas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: producciones no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.producciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: producciones_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.producciones_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_estaciones no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.productos_estaciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_menu no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.productos_menu FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_sucursales no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.productos_sucursales FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: proveedores no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.proveedores FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recepciones no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.recepciones FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recepciones_detalle no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.recepciones_detalle FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recetas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.recetas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recetas_ingredientes no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: reservas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: roles no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: rutas_impresion no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.rutas_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_mesa no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.sesiones_mesa FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_mesa_mesas no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_usuario no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.sesiones_usuario FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sucursales no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.sucursales FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: trabajos_impresion no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.trabajos_impresion FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.traslados FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traspasos_efectivo no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: turnos_caja no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.turnos_caja FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ubicaciones_inventario no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: unidades_medida no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.unidades_medida FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: usuarios no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: usuarios_sucursales_roles no_borrar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar BEFORE DELETE ON public.usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ajustes_inventario no_borrar_ajustes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_borrar_ajustes BEFORE DELETE ON public.ajustes_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ajustes_cierre no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.ajustes_cierre FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ajustes_inventario no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.ajustes_inventario FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ajustes_inventario_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.ajustes_inventario_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: apartados_insumos_pedido no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.apartados_insumos_pedido FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: areas_mesas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.areas_mesas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: auditoria_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.auditoria_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: autorizaciones_operativas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.autorizaciones_operativas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cajas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas_metodos_pago no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cajas_metodos_pago FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cajas_usuarios no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cajas_usuarios FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: categorias_insumos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.categorias_insumos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: categorias_menu no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.categorias_menu FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: catering_planificacion no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.catering_planificacion FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cocina_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cocina_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comandas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.comandas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comandas_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.comandas_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: compras no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.compras FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: compras_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.compras_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: comprobantes_cobro no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.comprobantes_cobro FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: configuraciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.configuraciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: consumos_pedidos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.consumos_pedidos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.conteos_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.conteos_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: conteos_inventario no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.conteos_inventario FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cuentas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas_asignaciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cuentas_asignaciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: cuentas_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.cuentas_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: delivery_info no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.delivery_info FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_aplicados no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.descuentos_aplicados FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_asignaciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.descuentos_asignaciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_solicitudes no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.descuentos_solicitudes FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: descuentos_solicitudes_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.descuentos_solicitudes_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: desembolsos_propinas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.desembolsos_propinas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: desembolsos_propinas_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.desembolsos_propinas_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: documentos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.documentos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: documentos_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.documentos_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: empresas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.empresas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: equivalencias_unidad no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.equivalencias_unidad FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: estaciones_cocina no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.estaciones_cocina FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: eventos_catering no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.eventos_catering FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: existencias no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.existencias FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: impresoras no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.impresoras FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: insumos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.insumos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: insumos_proveedores no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.insumos_proveedores FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_impresion no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.intentos_impresion FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_pago no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.intentos_pago FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: intentos_pago_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.intentos_pago_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: lotes_insumos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.lotes_insumos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: mesas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.mesas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: metodos_pago no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.metodos_pago FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: movimientos_caja no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.movimientos_caja FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: movimientos_inventario no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.movimientos_inventario FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: operaciones_turnos_caja no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.operaciones_turnos_caja FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pagos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos_imputaciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pagos_imputaciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pagos_partes no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pagos_partes FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pedidos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pedidos_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_eventos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pedidos_eventos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pedidos_revisiones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pedidos_revisiones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: permisos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.permisos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: pickup_info no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.pickup_info FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: politicas_stock no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.politicas_stock FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: porciones_preparadas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.porciones_preparadas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: producciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.producciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: producciones_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.producciones_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_estaciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.productos_estaciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_menu no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.productos_menu FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: productos_sucursales no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.productos_sucursales FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: propinas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.propinas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: proveedores no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.proveedores FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recepciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.recepciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recepciones_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.recepciones_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recetas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.recetas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recetas_ingredientes no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.recetas_ingredientes FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: reservas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.reservas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: reservas_mesas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.reservas_mesas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: respaldos_cobro no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.respaldos_cobro FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: roles no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.roles FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: roles_permisos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.roles_permisos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: rutas_impresion no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.rutas_impresion FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: salidas_materia_prima no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.salidas_materia_prima FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: salidas_materia_prima_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.salidas_materia_prima_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_mesa no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.sesiones_mesa FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_mesa_mesas no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.sesiones_mesa_mesas FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sesiones_usuario no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.sesiones_usuario FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: sucursales no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.sucursales FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: trabajos_impresion no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.trabajos_impresion FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.traslados FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_despachos no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.traslados_despachos FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_detalle no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.traslados_detalle FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traslados_recepciones no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.traslados_recepciones FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: traspasos_efectivo no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.traspasos_efectivo FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: turnos_caja no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.turnos_caja FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: ubicaciones_inventario no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.ubicaciones_inventario FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: unidades_medida no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.unidades_medida FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: usuarios no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.usuarios FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: usuarios_sucursales_roles no_truncar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON public.usuarios_sucursales_roles FOR EACH STATEMENT EXECUTE FUNCTION public.proteger_historia();


--
-- Name: recepciones_detalle sellar_detalle_recepcion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sellar_detalle_recepcion BEFORE INSERT OR UPDATE ON public.recepciones_detalle FOR EACH ROW EXECUTE FUNCTION public.sellar_detalle_recepcion();


--
-- Name: recepciones sellar_recepcion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sellar_recepcion BEFORE UPDATE ON public.recepciones FOR EACH ROW EXECUTE FUNCTION public.sellar_recepcion();


--
-- Name: ajustes_inventario validar_ajuste; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_ajuste BEFORE INSERT OR UPDATE ON public.ajustes_inventario FOR EACH ROW EXECUTE FUNCTION public.validar_ajuste();


--
-- Name: consumos_pedidos validar_consumo_pedido; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_consumo_pedido BEFORE INSERT ON public.consumos_pedidos FOR EACH ROW EXECUTE FUNCTION public.validar_produccion_y_consumo();


--
-- Name: conteos_detalle validar_conteo_detalle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_conteo_detalle BEFORE INSERT OR UPDATE ON public.conteos_detalle FOR EACH ROW EXECUTE FUNCTION public.validar_conteo_detalle();


--
-- Name: traslados_despachos validar_despacho; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_despacho BEFORE INSERT ON public.traslados_despachos FOR EACH ROW EXECUTE FUNCTION public.validar_traslado();


--
-- Name: ajustes_inventario_detalle validar_detalle_ajuste; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_detalle_ajuste BEFORE INSERT OR DELETE OR UPDATE ON public.ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION public.validar_detalle_ajuste();


--
-- Name: existencias validar_existencia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_existencia BEFORE INSERT OR UPDATE ON public.existencias FOR EACH ROW EXECUTE FUNCTION public.proteger_existencia();


--
-- Name: producciones_detalle validar_insumo_produccion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_insumo_produccion BEFORE INSERT OR UPDATE ON public.producciones_detalle FOR EACH ROW EXECUTE FUNCTION public.validar_produccion_y_consumo();


--
-- Name: intentos_pago validar_intento; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_intento BEFORE INSERT OR UPDATE ON public.intentos_pago FOR EACH ROW EXECUTE FUNCTION public.validar_turno_y_pago();


--
-- Name: movimientos_inventario validar_movimiento; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_movimiento BEFORE INSERT ON public.movimientos_inventario FOR EACH ROW EXECUTE FUNCTION public.validar_movimiento();


--
-- Name: movimientos_caja validar_movimiento_caja; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_movimiento_caja BEFORE INSERT ON public.movimientos_caja FOR EACH ROW EXECUTE FUNCTION public.validar_turno_y_pago();


--
-- Name: pagos validar_pago; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_pago BEFORE INSERT ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.validar_turno_y_pago();


--
-- Name: porciones_preparadas validar_porcion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_porcion BEFORE INSERT OR UPDATE ON public.porciones_preparadas FOR EACH ROW EXECUTE FUNCTION public.validar_produccion_y_consumo();


--
-- Name: producciones validar_produccion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_produccion BEFORE INSERT OR UPDATE ON public.producciones FOR EACH ROW EXECUTE FUNCTION public.validar_produccion_y_consumo();


--
-- Name: traslados_recepciones validar_recepcion_traslado; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_recepcion_traslado BEFORE INSERT ON public.traslados_recepciones FOR EACH ROW EXECUTE FUNCTION public.validar_traslado();


--
-- Name: reservas validar_reserva; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_reserva BEFORE INSERT OR UPDATE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.validar_reserva();


--
-- Name: reservas_mesas validar_reserva_mesa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_reserva_mesa BEFORE INSERT OR UPDATE ON public.reservas_mesas FOR EACH ROW EXECUTE FUNCTION public.validar_reserva();


--
-- Name: salidas_materia_prima validar_salida; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER validar_salida AFTER INSERT ON public.salidas_materia_prima DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validar_salida_materia_prima();


--
-- Name: salidas_materia_prima_detalle validar_salida; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER validar_salida AFTER INSERT ON public.salidas_materia_prima_detalle DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validar_salida_materia_prima();


--
-- Name: traslados_detalle validar_traslado_detalle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_traslado_detalle BEFORE INSERT ON public.traslados_detalle FOR EACH ROW EXECUTE FUNCTION public.validar_traslado();


--
-- Name: turnos_caja validar_turno; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_turno BEFORE INSERT OR UPDATE ON public.turnos_caja FOR EACH ROW EXECUTE FUNCTION public.validar_turno_y_pago();


--
-- Name: ubicaciones_inventario validar_ubicacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validar_ubicacion BEFORE INSERT OR UPDATE ON public.ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION public.proteger_ubicacion();


--
-- Name: apartados_insumos_pedido apartados_insumos_pedido_empresa_id_sucursal_id_existencia_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.apartados_insumos_pedido
    ADD CONSTRAINT apartados_insumos_pedido_empresa_id_sucursal_id_existencia_fkey FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id);


--
-- Name: apartados_insumos_pedido apartados_insumos_pedido_empresa_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.apartados_insumos_pedido
    ADD CONSTRAINT apartados_insumos_pedido_empresa_id_usuario_id_fkey FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: borradores_pedido borradores_pedido_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_pedido
    ADD CONSTRAINT borradores_pedido_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: borradores_pedido borradores_pedido_empresa_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_pedido
    ADD CONSTRAINT borradores_pedido_empresa_id_usuario_id_fkey FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: borradores_recepcion borradores_recepcion_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_recepcion
    ADD CONSTRAINT borradores_recepcion_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: borradores_recepcion borradores_recepcion_empresa_id_sucursal_id_ubicacion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_recepcion
    ADD CONSTRAINT borradores_recepcion_empresa_id_sucursal_id_ubicacion_id_fkey FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id);


--
-- Name: borradores_recepcion borradores_recepcion_empresa_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.borradores_recepcion
    ADD CONSTRAINT borradores_recepcion_empresa_id_usuario_id_fkey FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: cola_comandas_lan cola_comandas_lan_empresa_id_sucursal_id_usuario_id_operac_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cola_comandas_lan
    ADD CONSTRAINT cola_comandas_lan_empresa_id_sucursal_id_usuario_id_operac_fkey FOREIGN KEY (empresa_id, sucursal_id, usuario_id, operacion) REFERENCES public.borradores_pedido(empresa_id, sucursal_id, usuario_id, operacion);


--
-- Name: cola_comandas_lan cola_precuenta_pedido; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cola_comandas_lan
    ADD CONSTRAINT cola_precuenta_pedido FOREIGN KEY (empresa_id, sucursal_id, pedido_cuenta_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id);


--
-- Name: comprobantes_cobro comprobantes_transferencia_empresa_id_sucursal_id_evento_c_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comprobantes_cobro
    ADD CONSTRAINT comprobantes_transferencia_empresa_id_sucursal_id_evento_c_fkey FOREIGN KEY (empresa_id, sucursal_id, evento_cobro_id) REFERENCES public.pedidos_eventos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: configuracion_categorias_insumos configuracion_categorias_insumos_empresa_id_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_categorias_insumos
    ADD CONSTRAINT configuracion_categorias_insumos_empresa_id_categoria_id_fkey FOREIGN KEY (empresa_id, categoria_id) REFERENCES public.categorias_insumos(empresa_id, id);


--
-- Name: sucursales fk_001_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sucursales
    ADD CONSTRAINT fk_001_sucursales FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: usuarios fk_002_usuarios; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT fk_002_usuarios FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: roles fk_003_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT fk_003_roles FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: permisos fk_004_permisos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permisos
    ADD CONSTRAINT fk_004_permisos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: roles_permisos fk_005_roles_permisos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT fk_005_roles_permisos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: roles_permisos fk_006_roles_permisos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT fk_006_roles_permisos FOREIGN KEY (empresa_id, rol_id) REFERENCES public.roles(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: roles_permisos fk_007_roles_permisos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permisos
    ADD CONSTRAINT fk_007_roles_permisos FOREIGN KEY (empresa_id, permiso_id) REFERENCES public.permisos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: usuarios_sucursales_roles fk_008_usuarios_sucursales_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT fk_008_usuarios_sucursales_roles FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: usuarios_sucursales_roles fk_009_usuarios_sucursales_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT fk_009_usuarios_sucursales_roles FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: usuarios_sucursales_roles fk_010_usuarios_sucursales_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT fk_010_usuarios_sucursales_roles FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: usuarios_sucursales_roles fk_011_usuarios_sucursales_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios_sucursales_roles
    ADD CONSTRAINT fk_011_usuarios_sucursales_roles FOREIGN KEY (empresa_id, rol_id) REFERENCES public.roles(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_usuario fk_012_sesiones_usuario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT fk_012_sesiones_usuario FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: sesiones_usuario fk_013_sesiones_usuario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT fk_013_sesiones_usuario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_usuario fk_014_sesiones_usuario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_usuario
    ADD CONSTRAINT fk_014_sesiones_usuario FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: configuraciones fk_015_configuraciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT fk_015_configuraciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: configuraciones fk_016_configuraciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT fk_016_configuraciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: configuraciones fk_017_configuraciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuraciones
    ADD CONSTRAINT fk_017_configuraciones FOREIGN KEY (empresa_id, modificado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: unidades_medida fk_018_unidades_medida; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unidades_medida
    ADD CONSTRAINT fk_018_unidades_medida FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: categorias_insumos fk_019_categorias_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_insumos
    ADD CONSTRAINT fk_019_categorias_insumos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: insumos fk_020_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT fk_020_insumos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: insumos fk_021_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT fk_021_insumos FOREIGN KEY (empresa_id, categoria_id) REFERENCES public.categorias_insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: insumos fk_022_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT fk_022_insumos FOREIGN KEY (empresa_id, unidad_base_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: equivalencias_unidad fk_023_equivalencias_unidad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT fk_023_equivalencias_unidad FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: equivalencias_unidad fk_024_equivalencias_unidad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT fk_024_equivalencias_unidad FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: equivalencias_unidad fk_025_equivalencias_unidad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT fk_025_equivalencias_unidad FOREIGN KEY (empresa_id, unidad_origen_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: equivalencias_unidad fk_026_equivalencias_unidad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equivalencias_unidad
    ADD CONSTRAINT fk_026_equivalencias_unidad FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: proveedores fk_027_proveedores; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proveedores
    ADD CONSTRAINT fk_027_proveedores FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: insumos_proveedores fk_028_insumos_proveedores; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT fk_028_insumos_proveedores FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: insumos_proveedores fk_029_insumos_proveedores; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT fk_029_insumos_proveedores FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: insumos_proveedores fk_030_insumos_proveedores; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos_proveedores
    ADD CONSTRAINT fk_030_insumos_proveedores FOREIGN KEY (empresa_id, proveedor_id) REFERENCES public.proveedores(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ubicaciones_inventario fk_031_ubicaciones_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT fk_031_ubicaciones_inventario FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: ubicaciones_inventario fk_032_ubicaciones_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT fk_032_ubicaciones_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ubicaciones_inventario fk_033_ubicaciones_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones_inventario
    ADD CONSTRAINT fk_033_ubicaciones_inventario FOREIGN KEY (empresa_id, sucursal_id, padre_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: lotes_insumos fk_034_lotes_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT fk_034_lotes_insumos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: lotes_insumos fk_035_lotes_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT fk_035_lotes_insumos FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: lotes_insumos fk_036_lotes_insumos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lotes_insumos
    ADD CONSTRAINT fk_036_lotes_insumos FOREIGN KEY (empresa_id, proveedor_id) REFERENCES public.proveedores(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: existencias fk_037_existencias; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT fk_037_existencias FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: existencias fk_038_existencias; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT fk_038_existencias FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: existencias fk_039_existencias; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT fk_039_existencias FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: existencias fk_040_existencias; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT fk_040_existencias FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: existencias fk_041_existencias; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.existencias
    ADD CONSTRAINT fk_041_existencias FOREIGN KEY (empresa_id, insumo_id, lote_id) REFERENCES public.lotes_insumos(empresa_id, insumo_id, id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_042_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_042_politicas_stock FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_043_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_043_politicas_stock FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_044_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_044_politicas_stock FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_045_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_045_politicas_stock FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_046_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_046_politicas_stock FOREIGN KEY (empresa_id, modificado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: politicas_stock fk_047_politicas_stock; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.politicas_stock
    ADD CONSTRAINT fk_047_politicas_stock FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: compras fk_048_compras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT fk_048_compras FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: compras fk_049_compras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT fk_049_compras FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: compras fk_050_compras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT fk_050_compras FOREIGN KEY (empresa_id, proveedor_id) REFERENCES public.proveedores(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: compras fk_051_compras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT fk_051_compras FOREIGN KEY (empresa_id, registrado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: compras_detalle fk_052_compras_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT fk_052_compras_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: compras_detalle fk_053_compras_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT fk_053_compras_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: compras_detalle fk_054_compras_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT fk_054_compras_detalle FOREIGN KEY (empresa_id, sucursal_id, compra_id) REFERENCES public.compras(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: compras_detalle fk_055_compras_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT fk_055_compras_detalle FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: compras_detalle fk_056_compras_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras_detalle
    ADD CONSTRAINT fk_056_compras_detalle FOREIGN KEY (empresa_id, unidad_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones fk_057_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT fk_057_recepciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: recepciones fk_058_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT fk_058_recepciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones fk_059_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones
    ADD CONSTRAINT fk_059_recepciones FOREIGN KEY (empresa_id, recibido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_060_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_060_recepciones_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_061_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_061_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_062_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_062_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES public.recepciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_063_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_063_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, compra_detalle_id) REFERENCES public.compras_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_064_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_064_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_065_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_065_recepciones_detalle FOREIGN KEY (empresa_id, proveedor_id) REFERENCES public.proveedores(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recepciones_detalle fk_066_recepciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recepciones_detalle
    ADD CONSTRAINT fk_066_recepciones_detalle FOREIGN KEY (empresa_id, unidad_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: eventos_catering fk_067_eventos_catering; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT fk_067_eventos_catering FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: eventos_catering fk_068_eventos_catering; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT fk_068_eventos_catering FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: eventos_catering fk_069_eventos_catering; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eventos_catering
    ADD CONSTRAINT fk_069_eventos_catering FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: catering_planificacion fk_070_catering_planificacion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT fk_070_catering_planificacion FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: catering_planificacion fk_071_catering_planificacion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT fk_071_catering_planificacion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: catering_planificacion fk_072_catering_planificacion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT fk_072_catering_planificacion FOREIGN KEY (empresa_id, sucursal_id, evento_id) REFERENCES public.eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: catering_planificacion fk_073_catering_planificacion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT fk_073_catering_planificacion FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: catering_planificacion fk_074_catering_planificacion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catering_planificacion
    ADD CONSTRAINT fk_074_catering_planificacion FOREIGN KEY (empresa_id, unidad_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados fk_075_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_075_traslados FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: traslados fk_076_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_076_traslados FOREIGN KEY (empresa_id, solicitado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados fk_077_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_077_traslados FOREIGN KEY (empresa_id, autorizado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados fk_078_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_078_traslados FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados fk_079_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_079_traslados FOREIGN KEY (empresa_id, recibido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados fk_080_traslados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados
    ADD CONSTRAINT fk_080_traslados FOREIGN KEY (empresa_id, evento_catering_id) REFERENCES public.eventos_catering(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_detalle fk_081_traslados_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT fk_081_traslados_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: traslados_detalle fk_082_traslados_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT fk_082_traslados_detalle FOREIGN KEY (empresa_id, traslado_id) REFERENCES public.traslados(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_detalle fk_083_traslados_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT fk_083_traslados_detalle FOREIGN KEY (empresa_id, existencia_origen_id) REFERENCES public.existencias(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_detalle fk_084_traslados_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT fk_084_traslados_detalle FOREIGN KEY (empresa_id, existencia_transito_id) REFERENCES public.existencias(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_detalle fk_085_traslados_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_detalle
    ADD CONSTRAINT fk_085_traslados_detalle FOREIGN KEY (empresa_id, existencia_destino_id) REFERENCES public.existencias(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_despachos fk_086_traslados_despachos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT fk_086_traslados_despachos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: traslados_despachos fk_087_traslados_despachos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT fk_087_traslados_despachos FOREIGN KEY (empresa_id, traslado_detalle_id) REFERENCES public.traslados_detalle(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_despachos fk_088_traslados_despachos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_despachos
    ADD CONSTRAINT fk_088_traslados_despachos FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_recepciones fk_089_traslados_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT fk_089_traslados_recepciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: traslados_recepciones fk_090_traslados_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT fk_090_traslados_recepciones FOREIGN KEY (empresa_id, despacho_id) REFERENCES public.traslados_despachos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traslados_recepciones fk_091_traslados_recepciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traslados_recepciones
    ADD CONSTRAINT fk_091_traslados_recepciones FOREIGN KEY (empresa_id, recibido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_092_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_092_conteos_inventario FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_093_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_093_conteos_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_094_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_094_conteos_inventario FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_095_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_095_conteos_inventario FOREIGN KEY (empresa_id, responsable_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_096_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_096_conteos_inventario FOREIGN KEY (empresa_id, supervisor_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_inventario fk_097_conteos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_inventario
    ADD CONSTRAINT fk_097_conteos_inventario FOREIGN KEY (empresa_id, aprobado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_detalle fk_098_conteos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT fk_098_conteos_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: conteos_detalle fk_099_conteos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT fk_099_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_detalle fk_100_conteos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT fk_100_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES public.conteos_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_detalle fk_101_conteos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT fk_101_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_detalle fk_102_conteos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_detalle
    ADD CONSTRAINT fk_102_conteos_detalle FOREIGN KEY (empresa_id, contado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_eventos fk_103_conteos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT fk_103_conteos_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: conteos_eventos fk_104_conteos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT fk_104_conteos_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_eventos fk_105_conteos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT fk_105_conteos_eventos FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES public.conteos_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: conteos_eventos fk_106_conteos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conteos_eventos
    ADD CONSTRAINT fk_106_conteos_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario fk_107_ajustes_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT fk_107_ajustes_inventario FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario fk_108_ajustes_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT fk_108_ajustes_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario fk_109_ajustes_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT fk_109_ajustes_inventario FOREIGN KEY (empresa_id, solicitado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario fk_110_ajustes_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT fk_110_ajustes_inventario FOREIGN KEY (empresa_id, revisado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario fk_111_ajustes_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario
    ADD CONSTRAINT fk_111_ajustes_inventario FOREIGN KEY (empresa_id, sucursal_id, corrige_ajuste_id) REFERENCES public.ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario_detalle fk_112_ajustes_inventario_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT fk_112_ajustes_inventario_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario_detalle fk_113_ajustes_inventario_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT fk_113_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario_detalle fk_114_ajustes_inventario_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT fk_114_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES public.ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario_detalle fk_115_ajustes_inventario_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT fk_115_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_inventario_detalle fk_116_ajustes_inventario_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_inventario_detalle
    ADD CONSTRAINT fk_116_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, conteo_detalle_id) REFERENCES public.conteos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: categorias_menu fk_117_categorias_menu; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias_menu
    ADD CONSTRAINT fk_117_categorias_menu FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: productos_menu fk_118_productos_menu; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_menu
    ADD CONSTRAINT fk_118_productos_menu FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: productos_menu fk_119_productos_menu; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_menu
    ADD CONSTRAINT fk_119_productos_menu FOREIGN KEY (empresa_id, categoria_id) REFERENCES public.categorias_menu(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas fk_120_recetas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT fk_120_recetas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: recetas fk_121_recetas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT fk_121_recetas FOREIGN KEY (empresa_id, producto_id) REFERENCES public.productos_menu(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas fk_122_recetas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT fk_122_recetas FOREIGN KEY (empresa_id, insumo_resultado_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas fk_123_recetas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT fk_123_recetas FOREIGN KEY (empresa_id, unidad_rendimiento_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas fk_124_recetas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas
    ADD CONSTRAINT fk_124_recetas FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas_ingredientes fk_125_recetas_ingredientes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT fk_125_recetas_ingredientes FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: recetas_ingredientes fk_126_recetas_ingredientes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT fk_126_recetas_ingredientes FOREIGN KEY (empresa_id, receta_id) REFERENCES public.recetas(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas_ingredientes fk_127_recetas_ingredientes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT fk_127_recetas_ingredientes FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: recetas_ingredientes fk_128_recetas_ingredientes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recetas_ingredientes
    ADD CONSTRAINT fk_128_recetas_ingredientes FOREIGN KEY (empresa_id, unidad_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_sucursales fk_129_productos_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT fk_129_productos_sucursales FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: productos_sucursales fk_130_productos_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT fk_130_productos_sucursales FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_sucursales fk_131_productos_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT fk_131_productos_sucursales FOREIGN KEY (empresa_id, producto_id) REFERENCES public.productos_menu(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_sucursales fk_132_productos_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT fk_132_productos_sucursales FOREIGN KEY (empresa_id, receta_id) REFERENCES public.recetas(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_sucursales fk_133_productos_sucursales; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_sucursales
    ADD CONSTRAINT fk_133_productos_sucursales FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: areas_mesas fk_134_areas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT fk_134_areas_mesas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: areas_mesas fk_135_areas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas_mesas
    ADD CONSTRAINT fk_135_areas_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: mesas fk_136_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT fk_136_mesas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: mesas fk_137_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT fk_137_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: mesas fk_138_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mesas
    ADD CONSTRAINT fk_138_mesas FOREIGN KEY (empresa_id, sucursal_id, area_id) REFERENCES public.areas_mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa fk_139_sesiones_mesa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT fk_139_sesiones_mesa FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa fk_140_sesiones_mesa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT fk_140_sesiones_mesa FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa fk_141_sesiones_mesa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT fk_141_sesiones_mesa FOREIGN KEY (empresa_id, abierta_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa fk_142_sesiones_mesa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa
    ADD CONSTRAINT fk_142_sesiones_mesa FOREIGN KEY (empresa_id, cerrada_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa_mesas fk_143_sesiones_mesa_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT fk_143_sesiones_mesa_mesas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa_mesas fk_144_sesiones_mesa_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT fk_144_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa_mesas fk_145_sesiones_mesa_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT fk_145_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES public.sesiones_mesa(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa_mesas fk_146_sesiones_mesa_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT fk_146_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES public.mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: sesiones_mesa_mesas fk_147_sesiones_mesa_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones_mesa_mesas
    ADD CONSTRAINT fk_147_sesiones_mesa_mesas FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: reservas fk_148_reservas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT fk_148_reservas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: reservas fk_149_reservas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT fk_149_reservas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: reservas fk_150_reservas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT fk_150_reservas FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: reservas_mesas fk_151_reservas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT fk_151_reservas_mesas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: reservas_mesas fk_152_reservas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT fk_152_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: reservas_mesas fk_153_reservas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT fk_153_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id, reserva_id) REFERENCES public.reservas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: reservas_mesas fk_154_reservas_mesas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas_mesas
    ADD CONSTRAINT fk_154_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES public.mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_155_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_155_pedidos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_156_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_156_pedidos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_157_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_157_pedidos FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES public.sesiones_mesa(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_158_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_158_pedidos FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_159_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_159_pedidos FOREIGN KEY (empresa_id, tomado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_160_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_160_pedidos FOREIGN KEY (empresa_id, modificado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_161_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_161_pedidos FOREIGN KEY (empresa_id, confirmado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos fk_162_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_162_pedidos FOREIGN KEY (empresa_id, cancelado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_163_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_163_pedidos_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_164_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_164_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_165_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_165_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_166_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_166_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES public.productos_sucursales(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_167_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_167_pedidos_detalle FOREIGN KEY (empresa_id, receta_id) REFERENCES public.recetas(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_detalle fk_168_pedidos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_detalle
    ADD CONSTRAINT fk_168_pedidos_detalle FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES public.insumos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_eventos fk_169_pedidos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT fk_169_pedidos_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pedidos_eventos fk_170_pedidos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT fk_170_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_eventos fk_171_pedidos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT fk_171_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_eventos fk_172_pedidos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT fk_172_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_eventos fk_173_pedidos_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_eventos
    ADD CONSTRAINT fk_173_pedidos_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: delivery_info fk_174_delivery_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT fk_174_delivery_info FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: delivery_info fk_175_delivery_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT fk_175_delivery_info FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: delivery_info fk_176_delivery_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT fk_176_delivery_info FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: delivery_info fk_177_delivery_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_info
    ADD CONSTRAINT fk_177_delivery_info FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pickup_info fk_178_pickup_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT fk_178_pickup_info FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pickup_info fk_179_pickup_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT fk_179_pickup_info FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pickup_info fk_180_pickup_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT fk_180_pickup_info FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pickup_info fk_181_pickup_info; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pickup_info
    ADD CONSTRAINT fk_181_pickup_info FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: estaciones_cocina fk_182_estaciones_cocina; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT fk_182_estaciones_cocina FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: estaciones_cocina fk_183_estaciones_cocina; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estaciones_cocina
    ADD CONSTRAINT fk_183_estaciones_cocina FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_estaciones fk_184_productos_estaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT fk_184_productos_estaciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: productos_estaciones fk_185_productos_estaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT fk_185_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: productos_estaciones fk_186_productos_estaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT fk_186_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES public.productos_sucursales(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: productos_estaciones fk_187_productos_estaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_estaciones
    ADD CONSTRAINT fk_187_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES public.estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: comandas fk_188_comandas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT fk_188_comandas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: comandas fk_189_comandas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT fk_189_comandas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: comandas fk_190_comandas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT fk_190_comandas FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: comandas fk_191_comandas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT fk_191_comandas FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES public.estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: comandas fk_192_comandas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas
    ADD CONSTRAINT fk_192_comandas FOREIGN KEY (empresa_id, enviado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: comandas_detalle fk_193_comandas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT fk_193_comandas_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: comandas_detalle fk_194_comandas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT fk_194_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: comandas_detalle fk_195_comandas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT fk_195_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES public.comandas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: comandas_detalle fk_196_comandas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comandas_detalle
    ADD CONSTRAINT fk_196_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cocina_eventos fk_197_cocina_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT fk_197_cocina_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cocina_eventos fk_198_cocina_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT fk_198_cocina_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cocina_eventos fk_199_cocina_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT fk_199_cocina_eventos FOREIGN KEY (empresa_id, sucursal_id, comanda_detalle_id) REFERENCES public.comandas_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cocina_eventos fk_200_cocina_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cocina_eventos
    ADD CONSTRAINT fk_200_cocina_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_201_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_201_producciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: producciones fk_202_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_202_producciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_203_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_203_producciones FOREIGN KEY (empresa_id, receta_id) REFERENCES public.recetas(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_204_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_204_producciones FOREIGN KEY (empresa_id, unidad_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_205_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_205_producciones FOREIGN KEY (empresa_id, producido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_206_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_206_producciones FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: producciones fk_207_producciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones
    ADD CONSTRAINT fk_207_producciones FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES public.eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: producciones_detalle fk_208_producciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT fk_208_producciones_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: producciones_detalle fk_209_producciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT fk_209_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: producciones_detalle fk_210_producciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT fk_210_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES public.producciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: producciones_detalle fk_211_producciones_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.producciones_detalle
    ADD CONSTRAINT fk_211_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: porciones_preparadas fk_212_porciones_preparadas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT fk_212_porciones_preparadas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: porciones_preparadas fk_213_porciones_preparadas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT fk_213_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: porciones_preparadas fk_214_porciones_preparadas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT fk_214_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES public.producciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: porciones_preparadas fk_215_porciones_preparadas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT fk_215_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: porciones_preparadas fk_216_porciones_preparadas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.porciones_preparadas
    ADD CONSTRAINT fk_216_porciones_preparadas FOREIGN KEY (empresa_id, unidad_peso_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: consumos_pedidos fk_217_consumos_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT fk_217_consumos_pedidos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: consumos_pedidos fk_218_consumos_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT fk_218_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: consumos_pedidos fk_219_consumos_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT fk_219_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: consumos_pedidos fk_220_consumos_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT fk_220_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: consumos_pedidos fk_221_consumos_pedidos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumos_pedidos
    ADD CONSTRAINT fk_221_consumos_pedidos FOREIGN KEY (empresa_id, registrado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_222_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_222_movimientos_inventario FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_223_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_223_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_224_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_224_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES public.existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_225_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_225_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, recepcion_detalle_id) REFERENCES public.recepciones_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_226_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_226_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, produccion_detalle_id) REFERENCES public.producciones_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_227_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_227_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, porcion_preparada_id) REFERENCES public.porciones_preparadas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_228_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_228_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, consumo_pedido_id) REFERENCES public.consumos_pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_229_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_229_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, ajuste_detalle_id) REFERENCES public.ajustes_inventario_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_230_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_230_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES public.eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_231_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_231_movimientos_inventario FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_232_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_232_movimientos_inventario FOREIGN KEY (empresa_id, traslado_despacho_id) REFERENCES public.traslados_despachos(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_233_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_233_movimientos_inventario FOREIGN KEY (empresa_id, traslado_recepcion_id) REFERENCES public.traslados_recepciones(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario fk_234_movimientos_inventario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT fk_234_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, existencia_id, corrige_movimiento_id) REFERENCES public.movimientos_inventario(empresa_id, sucursal_id, existencia_id, id) ON DELETE RESTRICT;


--
-- Name: autorizaciones_operativas fk_235_autorizaciones_operativas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT fk_235_autorizaciones_operativas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: autorizaciones_operativas fk_236_autorizaciones_operativas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT fk_236_autorizaciones_operativas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: autorizaciones_operativas fk_237_autorizaciones_operativas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT fk_237_autorizaciones_operativas FOREIGN KEY (empresa_id, solicitado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: autorizaciones_operativas fk_238_autorizaciones_operativas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.autorizaciones_operativas
    ADD CONSTRAINT fk_238_autorizaciones_operativas FOREIGN KEY (empresa_id, revisado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_revisiones fk_239_pedidos_revisiones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT fk_239_pedidos_revisiones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pedidos_revisiones fk_240_pedidos_revisiones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT fk_240_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_revisiones fk_241_pedidos_revisiones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT fk_241_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_revisiones fk_242_pedidos_revisiones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT fk_242_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pedidos_revisiones fk_243_pedidos_revisiones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos_revisiones
    ADD CONSTRAINT fk_243_pedidos_revisiones FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas fk_244_cuentas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT fk_244_cuentas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cuentas fk_245_cuentas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT fk_245_cuentas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas fk_246_cuentas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas
    ADD CONSTRAINT fk_246_cuentas FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_asignaciones fk_247_cuentas_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT fk_247_cuentas_asignaciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cuentas_asignaciones fk_248_cuentas_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT fk_248_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_asignaciones fk_249_cuentas_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT fk_249_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id, pedido_id, cuenta_id) REFERENCES public.cuentas(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_asignaciones fk_250_cuentas_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT fk_250_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES public.pedidos_detalle(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_asignaciones fk_251_cuentas_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_asignaciones
    ADD CONSTRAINT fk_251_cuentas_asignaciones FOREIGN KEY (empresa_id, creado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_252_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_252_cuentas_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_253_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_253_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_254_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_254_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES public.cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_255_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_255_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, asignacion_pareja_id) REFERENCES public.cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_256_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_256_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_257_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_257_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, revision_id) REFERENCES public.pedidos_revisiones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cuentas_eventos fk_258_cuentas_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_eventos
    ADD CONSTRAINT fk_258_cuentas_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: metodos_pago fk_259_metodos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT fk_259_metodos_pago FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cajas fk_260_cajas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT fk_260_cajas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cajas fk_261_cajas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas
    ADD CONSTRAINT fk_261_cajas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_usuarios fk_262_cajas_usuarios; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT fk_262_cajas_usuarios FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cajas_usuarios fk_263_cajas_usuarios; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT fk_263_cajas_usuarios FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_usuarios fk_264_cajas_usuarios; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT fk_264_cajas_usuarios FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES public.cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_usuarios fk_265_cajas_usuarios; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_usuarios
    ADD CONSTRAINT fk_265_cajas_usuarios FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_metodos_pago fk_266_cajas_metodos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT fk_266_cajas_metodos_pago FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: cajas_metodos_pago fk_267_cajas_metodos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT fk_267_cajas_metodos_pago FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_metodos_pago fk_268_cajas_metodos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT fk_268_cajas_metodos_pago FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES public.cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: cajas_metodos_pago fk_269_cajas_metodos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cajas_metodos_pago
    ADD CONSTRAINT fk_269_cajas_metodos_pago FOREIGN KEY (empresa_id, metodo_pago_id) REFERENCES public.metodos_pago(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_270_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_270_turnos_caja FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_271_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_271_turnos_caja FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_272_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_272_turnos_caja FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES public.cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_273_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_273_turnos_caja FOREIGN KEY (empresa_id, sucursal_id, autorizacion_cierre_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_274_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_274_turnos_caja FOREIGN KEY (empresa_id, cajero_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: turnos_caja fk_275_turnos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.turnos_caja
    ADD CONSTRAINT fk_275_turnos_caja FOREIGN KEY (empresa_id, cerrado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago fk_276_intentos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT fk_276_intentos_pago FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: intentos_pago fk_277_intentos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT fk_277_intentos_pago FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago fk_278_intentos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT fk_278_intentos_pago FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES public.cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago fk_279_intentos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT fk_279_intentos_pago FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago fk_280_intentos_pago; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago
    ADD CONSTRAINT fk_280_intentos_pago FOREIGN KEY (empresa_id, cajero_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago_eventos fk_281_intentos_pago_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT fk_281_intentos_pago_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: intentos_pago_eventos fk_282_intentos_pago_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT fk_282_intentos_pago_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago_eventos fk_283_intentos_pago_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT fk_283_intentos_pago_eventos FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES public.intentos_pago(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_pago_eventos fk_284_intentos_pago_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_pago_eventos
    ADD CONSTRAINT fk_284_intentos_pago_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos fk_285_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_285_pagos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pagos fk_286_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_286_pagos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos fk_287_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_287_pagos FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES public.cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pagos fk_288_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_288_pagos FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pagos fk_289_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_289_pagos FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES public.intentos_pago(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pagos fk_290_pagos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT fk_290_pagos FOREIGN KEY (empresa_id, registrado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_partes fk_291_pagos_partes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT fk_291_pagos_partes FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pagos_partes fk_292_pagos_partes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT fk_292_pagos_partes FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_partes fk_293_pagos_partes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT fk_293_pagos_partes FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES public.pagos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_partes fk_294_pagos_partes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_partes
    ADD CONSTRAINT fk_294_pagos_partes FOREIGN KEY (empresa_id, metodo_id) REFERENCES public.metodos_pago(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_imputaciones fk_295_pagos_imputaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT fk_295_pagos_imputaciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: pagos_imputaciones fk_296_pagos_imputaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT fk_296_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_imputaciones fk_297_pagos_imputaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT fk_297_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES public.pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: pagos_imputaciones fk_298_pagos_imputaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos_imputaciones
    ADD CONSTRAINT fk_298_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES public.cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: propinas fk_299_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT fk_299_propinas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: propinas fk_300_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT fk_300_propinas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: propinas fk_301_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT fk_301_propinas FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES public.pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: propinas fk_302_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propinas
    ADD CONSTRAINT fk_302_propinas FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_303_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_303_desembolsos_propinas FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_304_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_304_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_305_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_305_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_306_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_306_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_307_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_307_desembolsos_propinas FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas fk_308_desembolsos_propinas; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas
    ADD CONSTRAINT fk_308_desembolsos_propinas FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas_detalle fk_309_desembolsos_propinas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT fk_309_desembolsos_propinas_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas_detalle fk_310_desembolsos_propinas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT fk_310_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas_detalle fk_311_desembolsos_propinas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT fk_311_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES public.desembolsos_propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: desembolsos_propinas_detalle fk_312_desembolsos_propinas_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.desembolsos_propinas_detalle
    ADD CONSTRAINT fk_312_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id, propina_id) REFERENCES public.propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_313_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_313_ajustes_cierre FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_314_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_314_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_315_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_315_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, turno_original_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_316_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_316_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, turno_real_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_317_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_317_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: ajustes_cierre fk_318_ajustes_cierre; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ajustes_cierre
    ADD CONSTRAINT fk_318_ajustes_cierre FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_319_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_319_traspasos_efectivo FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_320_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_320_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_321_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_321_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, turno_origen_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_322_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_322_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, turno_destino_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_323_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_323_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_324_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_324_traspasos_efectivo FOREIGN KEY (empresa_id, entregado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: traspasos_efectivo fk_325_traspasos_efectivo; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traspasos_efectivo
    ADD CONSTRAINT fk_325_traspasos_efectivo FOREIGN KEY (empresa_id, recibido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_326_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_326_movimientos_caja FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_327_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_327_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_328_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_328_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_329_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_329_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES public.pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_330_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_330_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES public.desembolsos_propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_331_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_331_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, ajuste_cierre_id) REFERENCES public.ajustes_cierre(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_332_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_332_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, traspaso_id) REFERENCES public.traspasos_efectivo(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_333_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_333_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES public.autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: movimientos_caja fk_334_movimientos_caja; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_caja
    ADD CONSTRAINT fk_334_movimientos_caja FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_335_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_335_descuentos_solicitudes FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_336_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_336_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_337_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_337_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_338_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_338_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES public.cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_339_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_339_descuentos_solicitudes FOREIGN KEY (empresa_id, solicitado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes fk_340_descuentos_solicitudes; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes
    ADD CONSTRAINT fk_340_descuentos_solicitudes FOREIGN KEY (empresa_id, revisado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes_detalle fk_341_descuentos_solicitudes_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT fk_341_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes_detalle fk_342_descuentos_solicitudes_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT fk_342_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes_detalle fk_343_descuentos_solicitudes_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT fk_343_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES public.descuentos_solicitudes(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_solicitudes_detalle fk_344_descuentos_solicitudes_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_solicitudes_detalle
    ADD CONSTRAINT fk_344_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES public.cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_aplicados fk_345_descuentos_aplicados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT fk_345_descuentos_aplicados FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: descuentos_aplicados fk_346_descuentos_aplicados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT fk_346_descuentos_aplicados FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_aplicados fk_347_descuentos_aplicados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT fk_347_descuentos_aplicados FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES public.descuentos_solicitudes(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_aplicados fk_348_descuentos_aplicados; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_aplicados
    ADD CONSTRAINT fk_348_descuentos_aplicados FOREIGN KEY (empresa_id, aplicado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_asignaciones fk_349_descuentos_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT fk_349_descuentos_asignaciones FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: descuentos_asignaciones fk_350_descuentos_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT fk_350_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_asignaciones fk_351_descuentos_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT fk_351_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, descuento_id) REFERENCES public.descuentos_aplicados(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_asignaciones fk_352_descuentos_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT fk_352_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES public.cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: descuentos_asignaciones fk_353_descuentos_asignaciones; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.descuentos_asignaciones
    ADD CONSTRAINT fk_353_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, evento_cuenta_id) REFERENCES public.cuentas_eventos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_354_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_354_documentos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: documentos fk_355_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_355_documentos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_356_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_356_documentos FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES public.cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_357_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_357_documentos FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES public.pagos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_358_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_358_documentos FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES public.ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_359_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_359_documentos FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES public.recepciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_360_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_360_documentos FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: documentos fk_361_documentos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos
    ADD CONSTRAINT fk_361_documentos FOREIGN KEY (empresa_id, emitido_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: documentos_detalle fk_362_documentos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT fk_362_documentos_detalle FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: documentos_detalle fk_363_documentos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT fk_363_documentos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: documentos_detalle fk_364_documentos_detalle; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documentos_detalle
    ADD CONSTRAINT fk_364_documentos_detalle FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES public.documentos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: impresoras fk_365_impresoras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT fk_365_impresoras FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: impresoras fk_366_impresoras; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impresoras
    ADD CONSTRAINT fk_366_impresoras FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: rutas_impresion fk_367_rutas_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT fk_367_rutas_impresion FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: rutas_impresion fk_368_rutas_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT fk_368_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: rutas_impresion fk_369_rutas_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT fk_369_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES public.impresoras(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: rutas_impresion fk_370_rutas_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT fk_370_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES public.cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: rutas_impresion fk_371_rutas_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas_impresion
    ADD CONSTRAINT fk_371_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES public.estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_372_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_372_trabajos_impresion FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_373_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_373_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_374_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_374_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES public.impresoras(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_375_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_375_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES public.documentos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_376_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_376_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES public.comandas(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_377_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_377_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, reimpresion_de_id) REFERENCES public.trabajos_impresion(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: trabajos_impresion fk_378_trabajos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trabajos_impresion
    ADD CONSTRAINT fk_378_trabajos_impresion FOREIGN KEY (empresa_id, solicitado_por) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_impresion fk_379_intentos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT fk_379_intentos_impresion FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: intentos_impresion fk_380_intentos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT fk_380_intentos_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: intentos_impresion fk_381_intentos_impresion; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.intentos_impresion
    ADD CONSTRAINT fk_381_intentos_impresion FOREIGN KEY (empresa_id, sucursal_id, trabajo_id) REFERENCES public.trabajos_impresion(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: auditoria_eventos fk_382_auditoria_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT fk_382_auditoria_eventos FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE RESTRICT;


--
-- Name: auditoria_eventos fk_383_auditoria_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT fk_383_auditoria_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: auditoria_eventos fk_384_auditoria_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT fk_384_auditoria_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: auditoria_eventos fk_385_auditoria_eventos; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_eventos
    ADD CONSTRAINT fk_385_auditoria_eventos FOREIGN KEY (empresa_id, sesion_id) REFERENCES public.sesiones_usuario(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: insumos fk_insumos_unidad_contenido; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insumos
    ADD CONSTRAINT fk_insumos_unidad_contenido FOREIGN KEY (empresa_id, unidad_contenido_id) REFERENCES public.unidades_medida(empresa_id, id) ON DELETE RESTRICT;


--
-- Name: folios_diarios_comandas folios_diarios_comandas_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folios_diarios_comandas
    ADD CONSTRAINT folios_diarios_comandas_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: importaciones_catalogo_preview importaciones_catalogo_preview_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importaciones_catalogo_preview
    ADD CONSTRAINT importaciones_catalogo_preview_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: importaciones_catalogo_preview importaciones_catalogo_preview_empresa_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importaciones_catalogo_preview
    ADD CONSTRAINT importaciones_catalogo_preview_empresa_id_usuario_id_fkey FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: minimos_catalogo_insumos minimos_catalogo_insumos_empresa_id_insumo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.minimos_catalogo_insumos
    ADD CONSTRAINT minimos_catalogo_insumos_empresa_id_insumo_id_fkey FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumos(empresa_id, id);


--
-- Name: minimos_catalogo_insumos minimos_catalogo_insumos_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.minimos_catalogo_insumos
    ADD CONSTRAINT minimos_catalogo_insumos_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: operaciones_turnos_caja operaciones_turnos_caja_empresa_id_sucursal_id_turno_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operaciones_turnos_caja
    ADD CONSTRAINT operaciones_turnos_caja_empresa_id_sucursal_id_turno_id_fkey FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES public.turnos_caja(empresa_id, sucursal_id, id);


--
-- Name: operaciones_turnos_caja operaciones_turnos_caja_empresa_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operaciones_turnos_caja
    ADD CONSTRAINT operaciones_turnos_caja_empresa_id_usuario_id_fkey FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: pedidos pedidos_cuenta_misma_sucursal; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_cuenta_misma_sucursal FOREIGN KEY (empresa_id, sucursal_id, pedido_cuenta_id) REFERENCES public.pedidos(empresa_id, sucursal_id, id);


--
-- Name: respaldos_cobro respaldos_cobro_empresa_id_sucursal_id_evento_cobro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.respaldos_cobro
    ADD CONSTRAINT respaldos_cobro_empresa_id_sucursal_id_evento_cobro_id_fkey FOREIGN KEY (empresa_id, sucursal_id, evento_cobro_id) REFERENCES public.pedidos_eventos(empresa_id, sucursal_id, id) ON DELETE RESTRICT;


--
-- Name: salidas_materia_prima_detalle salidas_materia_prima_detalle_empresa_id_sucursal_id_movim_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima_detalle
    ADD CONSTRAINT salidas_materia_prima_detalle_empresa_id_sucursal_id_movim_fkey FOREIGN KEY (empresa_id, sucursal_id, movimiento_id) REFERENCES public.movimientos_inventario(empresa_id, sucursal_id, id);


--
-- Name: salidas_materia_prima_detalle salidas_materia_prima_detalle_empresa_id_sucursal_id_salid_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima_detalle
    ADD CONSTRAINT salidas_materia_prima_detalle_empresa_id_sucursal_id_salid_fkey FOREIGN KEY (empresa_id, sucursal_id, salida_id) REFERENCES public.salidas_materia_prima(empresa_id, sucursal_id, id);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_registrado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_registrado_por_fkey FOREIGN KEY (empresa_id, registrado_por) REFERENCES public.usuarios(empresa_id, id);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_sucursal_id_destino_previ_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_sucursal_id_destino_previ_fkey FOREIGN KEY (empresa_id, sucursal_id, destino_previsto_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_sucursal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_sucursal_id_fkey FOREIGN KEY (empresa_id, sucursal_id) REFERENCES public.sucursales(empresa_id, id);


--
-- Name: salidas_materia_prima salidas_materia_prima_empresa_id_sucursal_id_origen_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salidas_materia_prima
    ADD CONSTRAINT salidas_materia_prima_empresa_id_sucursal_id_origen_id_fkey FOREIGN KEY (empresa_id, sucursal_id, origen_id) REFERENCES public.ubicaciones_inventario(empresa_id, sucursal_id, id);


--
-- PostgreSQL database dump complete
--


