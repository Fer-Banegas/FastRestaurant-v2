-- Preferencia para captura; no convierte existencias ni cambia unidades base de productos.
ALTER TABLE ubicaciones_inventario
 ADD COLUMN unidad_pesaje_preferida TEXT
 CHECK (unidad_pesaje_preferida IS NULL OR unidad_pesaje_preferida IN ('lb','oz','kg','g'));
COMMENT ON COLUMN ubicaciones_inventario.unidad_pesaje_preferida IS 'Unidad de masa inicial para productos nuevos. NULL usa lb para bruto, oz para porcionado o la presentación del producto para mixto. No reexpresa saldos ni costos.';
