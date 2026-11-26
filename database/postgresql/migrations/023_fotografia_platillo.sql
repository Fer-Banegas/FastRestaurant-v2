-- Fotografía opcional del catálogo; no modifica precios, recetas ni existencias.
ALTER TABLE productos_menu ADD COLUMN fotografia JSONB;
ALTER TABLE productos_menu ADD CONSTRAINT ck_producto_menu_fotografia CHECK (
 fotografia IS NULL OR (jsonb_typeof(fotografia)='object' AND octet_length(fotografia::text)<=4200000)
);
