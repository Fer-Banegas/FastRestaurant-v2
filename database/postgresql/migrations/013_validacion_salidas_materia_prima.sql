-- Acceso seguro a la clave de cada tabla del trigger compartido. No altera datos.
CREATE OR REPLACE FUNCTION validar_salida_materia_prima() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
