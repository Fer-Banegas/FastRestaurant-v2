-- Campos aditivos; conserva catálogo, lotes y movimientos existentes.
ALTER TABLE insumos ADD COLUMN presentacion_tipo TEXT,
 ADD COLUMN contenido_presentacion NUMERIC(20,6),
 ADD COLUMN unidad_contenido_id UUID,
 ADD CONSTRAINT insumos_presentacion_completa CHECK (
 (presentacion_tipo IS NULL AND contenido_presentacion IS NULL AND unidad_contenido_id IS NULL) OR
 (presentacion_tipo IN ('granel','porcion','unidad','caja','bote','saco','arroba') AND contenido_presentacion>0 AND unidad_contenido_id IS NOT NULL)),
 ADD CONSTRAINT fk_insumos_unidad_contenido FOREIGN KEY(empresa_id,unidad_contenido_id) REFERENCES unidades_medida(empresa_id,id) ON DELETE RESTRICT;
CREATE INDEX ix_insumos_unidad_contenido ON insumos(empresa_id,unidad_contenido_id);
ALTER TABLE recepciones ADD COLUMN documento_proveedor TEXT,
 ADD COLUMN fecha_recepcion DATE,
 ADD COLUMN hash_solicitud TEXT CHECK(hash_solicitud IS NULL OR hash_solicitud ~ '^[a-f0-9]{64}$');
ALTER TABLE recepciones_detalle ADD COLUMN temperatura_recibida NUMERIC(5,2),
 ADD COLUMN condicion_empaque TEXT CHECK(condicion_empaque IS NULL OR condicion_empaque='integro'),
 ADD COLUMN motivo_sin_vencimiento TEXT,
 ADD COLUMN presentacion_snapshot JSONB CHECK(presentacion_snapshot IS NULL OR jsonb_typeof(presentacion_snapshot)='object');
COMMENT ON COLUMN insumos.contenido_presentacion IS 'Contenido por unidad base de empaque; no convierte ni reexpresa saldos históricos.';
COMMENT ON COLUMN recepciones_detalle.presentacion_snapshot IS 'Presentación y contenido sellados al recibir; cantidades y costos del detalle son por presentación base.';
