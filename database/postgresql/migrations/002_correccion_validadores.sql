-- Corrección posterior a la validación de 001: referencias polimórficas
-- de triggers y alias PL/pgSQL. No elimina objetos ni modifica datos.
DO $guard$ BEGIN
 IF current_database() NOT IN ('fastrestaurant_v2_test','fastrestaurant_v2_dev') OR current_user <> 'fastrestaurant_v2_app' THEN
  RAISE EXCEPTION 'Destino o usuario no autorizado';
 END IF;
END $guard$;

CREATE OR REPLACE FUNCTION conciliar_existencia() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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

CREATE OR REPLACE FUNCTION conciliar_origen_inventario() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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

CREATE OR REPLACE FUNCTION validar_turno_y_pago() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
