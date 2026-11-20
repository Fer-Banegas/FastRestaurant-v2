-- Amplía las selecciones admitidas; no actualiza ningún registro existente.
ALTER TABLE insumos DROP CONSTRAINT insumos_tipos_conservacion_validos;
ALTER TABLE insumos ADD CONSTRAINT insumos_tipos_conservacion_validos CHECK (
 tipos_conservacion IS NULL OR (
  array_ndims(tipos_conservacion)=1 AND array_lower(tipos_conservacion,1)=1
  AND cardinality(tipos_conservacion) BETWEEN 1 AND 3
  AND tipos_conservacion <@ ARRAY['ambiente','refrigerado','congelado']
  AND (cardinality(tipos_conservacion)<2 OR tipos_conservacion[1]<>tipos_conservacion[2])
  AND (cardinality(tipos_conservacion)<3 OR (tipos_conservacion[1]<>tipos_conservacion[3] AND tipos_conservacion[2]<>tipos_conservacion[3]))
 )
);
ALTER TABLE configuracion_categorias_insumos DROP CONSTRAINT configuracion_categorias_insumos_tipos_conservacion_check;
ALTER TABLE configuracion_categorias_insumos ADD CONSTRAINT configuracion_categorias_insumos_tipos_conservacion_check CHECK (
 array_ndims(tipos_conservacion)=1 AND array_lower(tipos_conservacion,1)=1
 AND cardinality(tipos_conservacion) BETWEEN 1 AND 3
 AND tipos_conservacion <@ ARRAY['ambiente','refrigerado','congelado']
 AND (cardinality(tipos_conservacion)<2 OR tipos_conservacion[1]<>tipos_conservacion[2])
 AND (cardinality(tipos_conservacion)<3 OR (tipos_conservacion[1]<>tipos_conservacion[3] AND tipos_conservacion[2]<>tipos_conservacion[3]))
);
