CREATE TABLE configuracion_categorias_insumos (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 empresa_id UUID NOT NULL,
 categoria_id UUID NOT NULL,
 modalidad_stock TEXT NOT NULL CHECK (modalidad_stock IN ('bruto','porcionado')),
 codigo TEXT NOT NULL,
 unidad TEXT NOT NULL,
 tipos_conservacion TEXT[] NOT NULL,
 comentarios TEXT NOT NULL DEFAULT '',
 activa BOOLEAN NOT NULL DEFAULT true,
 creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(empresa_id,id), UNIQUE(empresa_id,categoria_id,modalidad_stock), UNIQUE(empresa_id,codigo),
 FOREIGN KEY(empresa_id,categoria_id) REFERENCES categorias_insumos(empresa_id,id),
 CHECK(cardinality(tipos_conservacion) BETWEEN 1 AND 2 AND tipos_conservacion <@ ARRAY['ambiente','refrigerado','congelado'])
);
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON configuracion_categorias_insumos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE TABLE minimos_catalogo_insumos (
 empresa_id UUID NOT NULL, sucursal_id UUID NOT NULL, insumo_id UUID NOT NULL,
 minimo NUMERIC(20,6) NOT NULL CHECK(minimo>=0),
 actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(empresa_id,sucursal_id,insumo_id),
 FOREIGN KEY(empresa_id,sucursal_id) REFERENCES sucursales(empresa_id,id),
 FOREIGN KEY(empresa_id,insumo_id) REFERENCES insumos(empresa_id,id)
);
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON minimos_catalogo_insumos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE TABLE importaciones_catalogo_preview (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), empresa_id UUID NOT NULL,
 sucursal_id UUID NOT NULL, usuario_id UUID NOT NULL,
 huella TEXT NOT NULL, contenido JSONB NOT NULL, resultado JSONB,
 creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(empresa_id,sucursal_id,usuario_id,huella),
 FOREIGN KEY(empresa_id,sucursal_id) REFERENCES sucursales(empresa_id,id),
 FOREIGN KEY(empresa_id,usuario_id) REFERENCES usuarios(empresa_id,id)
);
