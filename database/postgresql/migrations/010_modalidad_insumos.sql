-- Clasificación de catálogo independiente de la presentación física y de los saldos.
-- NULL conserva las fichas anteriores: la API usa su presentación como referencia inicial.
ALTER TABLE insumos ADD COLUMN modalidad_stock TEXT
 CHECK (modalidad_stock IN ('bruto','porcionado','mixto'));
COMMENT ON COLUMN insumos.modalidad_stock IS 'Clasificación del catálogo: bruto, porcionado o híbrido. No convierte unidades ni existencias. NULL: ficha anterior, revisar según presentación.';
