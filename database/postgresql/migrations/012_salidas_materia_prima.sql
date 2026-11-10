-- Salida documentada sin recepción ni conversión automática en el destino.
CREATE TABLE salidas_materia_prima (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 empresa_id UUID NOT NULL,
 sucursal_id UUID NOT NULL,
 codigo TEXT NOT NULL,
 origen_id UUID NOT NULL,
 destino_previsto_id UUID NOT NULL,
 registrado_por UUID NOT NULL,
 registrado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 origen_nombre TEXT NOT NULL,
 destino_nombre TEXT NOT NULL,
 responsable_nombre TEXT NOT NULL,
 motivo TEXT NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 500),
 clave_operacion UUID NOT NULL,
 hash_solicitud TEXT NOT NULL CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'),
 UNIQUE(empresa_id,sucursal_id,id),
 UNIQUE(empresa_id,clave_operacion),
 UNIQUE(empresa_id,codigo),
 CHECK(origen_id<>destino_previsto_id),
 FOREIGN KEY(empresa_id,sucursal_id) REFERENCES sucursales(empresa_id,id),
 FOREIGN KEY(empresa_id,sucursal_id,origen_id) REFERENCES ubicaciones_inventario(empresa_id,sucursal_id,id),
 FOREIGN KEY(empresa_id,sucursal_id,destino_previsto_id) REFERENCES ubicaciones_inventario(empresa_id,sucursal_id,id),
 FOREIGN KEY(empresa_id,registrado_por) REFERENCES usuarios(empresa_id,id)
);
CREATE TABLE salidas_materia_prima_detalle (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 empresa_id UUID NOT NULL,
 sucursal_id UUID NOT NULL,
 salida_id UUID NOT NULL,
 movimiento_id UUID NOT NULL,
 codigo_insumo TEXT NOT NULL,
 nombre_insumo TEXT NOT NULL,
 unidad TEXT NOT NULL,
 lote TEXT NOT NULL,
 cantidad NUMERIC(20,6) NOT NULL CHECK(cantidad>0),
 costo_unitario NUMERIC(20,6) NOT NULL CHECK(costo_unitario>=0),
 UNIQUE(empresa_id,sucursal_id,movimiento_id),
 FOREIGN KEY(empresa_id,sucursal_id,salida_id) REFERENCES salidas_materia_prima(empresa_id,sucursal_id,id),
 FOREIGN KEY(empresa_id,sucursal_id,movimiento_id) REFERENCES movimientos_inventario(empresa_id,sucursal_id,id)
);
CREATE INDEX salidas_mp_historial ON salidas_materia_prima(empresa_id,sucursal_id,registrado_en DESC);
CREATE INDEX salidas_mp_detalle ON salidas_materia_prima_detalle(empresa_id,sucursal_id,salida_id);
CREATE FUNCTION validar_salida_materia_prima() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE doc public.salidas_materia_prima; objetivo UUID;
BEGIN
 objetivo:=CASE WHEN TG_TABLE_NAME='salidas_materia_prima' THEN NEW.id ELSE NEW.salida_id END;
 SELECT * INTO doc FROM public.salidas_materia_prima WHERE id=objetivo;
 IF NOT EXISTS(SELECT 1 FROM public.salidas_materia_prima_detalle WHERE salida_id=objetivo) OR EXISTS(
  SELECT 1 FROM public.salidas_materia_prima_detalle d
  JOIN public.movimientos_inventario m ON m.id=d.movimiento_id
  JOIN public.existencias e ON e.id=m.existencia_id
  WHERE d.salida_id=objetivo AND (m.tipo<>'consumo_manual' OR m.cantidad_delta<>-d.cantidad OR e.ubicacion_id<>doc.origen_id OR m.usuario_id<>doc.registrado_por OR m.clave_operacion<>doc.clave_operacion OR m.hash_solicitud<>doc.hash_solicitud)
 ) THEN RAISE EXCEPTION 'Salida sin detalle o movimiento de origen incompatible' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validar_salida AFTER INSERT ON salidas_materia_prima DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_salida_materia_prima();
CREATE CONSTRAINT TRIGGER validar_salida AFTER INSERT ON salidas_materia_prima_detalle DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validar_salida_materia_prima();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON salidas_materia_prima FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON salidas_materia_prima_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON salidas_materia_prima FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON salidas_materia_prima_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT ON salidas_materia_prima FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
CREATE TRIGGER auditar AFTER INSERT ON salidas_materia_prima_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
REVOKE ALL ON salidas_materia_prima,salidas_materia_prima_detalle FROM PUBLIC;
