ALTER TABLE recepciones ADD COLUMN factura_adjunto JSONB;
ALTER TABLE recepciones ADD CONSTRAINT ck_recepcion_factura_adjunto CHECK (factura_adjunto IS NULL OR (jsonb_typeof(factura_adjunto) = 'object' AND octet_length(factura_adjunto::text) <= 4200000));
