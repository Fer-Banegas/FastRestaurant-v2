-- La fecha impresa sigue vigente durante ese día en la sucursal.
CREATE FUNCTION lote_inventario_vencido(fecha date, zona_horaria text, instante timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(fecha < (instante AT TIME ZONE zona_horaria)::date, false);
$$;

CREATE FUNCTION impedir_uso_lote_vencido() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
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

CREATE TRIGGER impedir_apartado_lote_vencido
BEFORE INSERT ON apartados_insumos_pedido
FOR EACH ROW EXECUTE FUNCTION impedir_uso_lote_vencido();

CREATE TRIGGER impedir_consumo_lote_vencido
BEFORE INSERT ON movimientos_inventario
FOR EACH ROW WHEN (NEW.tipo IN ('consumo_manual','consumo_pedido','consumo_produccion'))
EXECUTE FUNCTION impedir_uso_lote_vencido();

CREATE OR REPLACE VIEW v_stock_bajo AS
 SELECT p.empresa_id,p.sucursal_id,p.insumo_id,p.ubicacion_id,p.stock_minimo,p.stock_objetivo,
 coalesce(s.fisico,0) AS cantidad_fisica,coalesce(s.disponible,0) AS disponible,
 greatest(p.stock_objetivo-coalesce(s.disponible,0),0) AS reposicion_sugerida
 FROM politicas_stock p LEFT JOIN LATERAL (
  SELECT sum(e.cantidad) AS fisico,
   sum(CASE WHEN l.bloqueado OR lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())
       THEN 0 ELSE e.cantidad-e.cantidad_reservada END) AS disponible
  FROM existencias e JOIN sucursales sc ON (sc.empresa_id,sc.id)=(e.empresa_id,e.sucursal_id)
  LEFT JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
  WHERE e.empresa_id=p.empresa_id AND e.sucursal_id=p.sucursal_id AND e.insumo_id=p.insumo_id AND e.ubicacion_id=p.ubicacion_id
 ) s ON true WHERE p.activa AND coalesce(s.disponible,0)<=p.stock_minimo;
