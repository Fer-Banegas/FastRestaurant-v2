-- Impide presentaciones parcialmente definidas, incluyendo NULL en CHECK compuestos.
ALTER TABLE insumos ADD CONSTRAINT insumos_presentacion_todos_campos
 CHECK(num_nonnulls(presentacion_tipo,contenido_presentacion,unidad_contenido_id) IN (0,3));
