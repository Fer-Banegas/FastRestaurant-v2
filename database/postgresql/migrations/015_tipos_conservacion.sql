ALTER TABLE insumos
  ADD COLUMN tipos_conservacion text[],
  ADD CONSTRAINT insumos_tipos_conservacion_validos CHECK (
    tipos_conservacion IS NULL OR (
      array_ndims(tipos_conservacion) = 1
      AND array_lower(tipos_conservacion, 1) = 1
      AND cardinality(tipos_conservacion) BETWEEN 1 AND 2
      AND tipos_conservacion <@ ARRAY['ambiente', 'refrigerado', 'congelado']
      AND (cardinality(tipos_conservacion) = 1 OR tipos_conservacion[1] <> tipos_conservacion[2])
    )
  );

ALTER TABLE ubicaciones_inventario
  ADD COLUMN tipo_conservacion text,
  ADD CONSTRAINT ubicaciones_tipo_conservacion_valido CHECK (
    tipo_conservacion IN ('ambiente', 'refrigerado', 'congelado')
  );
