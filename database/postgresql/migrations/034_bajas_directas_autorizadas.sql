ALTER TABLE ajustes_inventario ADD COLUMN baja_directa boolean NOT NULL DEFAULT false;

-- Sustituye únicamente la restricción anónima que separaba a los dos responsables.
DO $$
DECLARE nombre text;
BEGIN
 SELECT conname INTO STRICT nombre FROM pg_constraint
 WHERE conrelid='public.ajustes_inventario'::regclass AND contype='c'
   AND pg_get_expr(conbin,conrelid)='((revisado_por IS NULL) OR (revisado_por <> solicitado_por))';
 EXECUTE format('ALTER TABLE public.ajustes_inventario DROP CONSTRAINT %I',nombre);
END $$;

ALTER TABLE ajustes_inventario
 ADD CONSTRAINT ajuste_responsables_segun_modalidad CHECK (
   revisado_por IS NULL OR (baja_directa AND revisado_por=solicitado_por) OR
   (NOT baja_directa AND revisado_por<>solicitado_por)
 ),
 ADD CONSTRAINT ajuste_baja_directa_identificada CHECK (
   NOT baja_directa OR (codigo='BAJA-'||clave_operacion::text AND corrige_ajuste_id IS NULL)
 );

CREATE OR REPLACE FUNCTION validar_ajuste() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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

CREATE OR REPLACE FUNCTION validar_movimiento() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
