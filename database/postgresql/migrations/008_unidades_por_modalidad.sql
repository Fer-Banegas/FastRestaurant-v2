-- Dos preferencias independientes para mixto. No transforma existencias históricas.
ALTER TABLE ubicaciones_inventario
 ADD COLUMN unidad_porcionado_preferida TEXT,
 DROP CONSTRAINT ubicaciones_inventario_unidad_pesaje_preferida_check,
 ADD CONSTRAINT ubicaciones_unidad_segun_modalidad CHECK (
  unidad_pesaje_preferida IS NULL OR
  (modalidad_stock IN ('bruto','mixto') AND unidad_pesaje_preferida IN ('lb','kg')) OR
  (modalidad_stock='porcionado' AND unidad_pesaje_preferida IN ('oz','g','unidad'))),
 ADD CONSTRAINT ubicaciones_unidad_porcionado CHECK (
  unidad_porcionado_preferida IS NULL OR
  (modalidad_stock='mixto' AND unidad_porcionado_preferida IN ('oz','g','unidad')));
COMMENT ON COLUMN ubicaciones_inventario.unidad_pesaje_preferida IS 'Preferencia primaria: lb/kg para bruto o lado bruto de mixto; oz/g/unidad para porcionado. NULL conserva el valor inicial predeterminado.';
COMMENT ON COLUMN ubicaciones_inventario.unidad_porcionado_preferida IS 'Preferencia del lado porcionado de una ubicación mixta: oz/g/unidad; NULL usa oz. No convierte cantidades ni define equivalencias entre conteo y peso.';
