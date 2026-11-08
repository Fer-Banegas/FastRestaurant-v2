-- Configuración aditiva: no convierte unidades, cantidades ni costos históricos.
ALTER TABLE ubicaciones_inventario
 ADD COLUMN clase_almacenaje TEXT NOT NULL DEFAULT 'otra'
 CHECK (clase_almacenaje IN ('almacen_seco','freezer','refrigerador','bodega','camara_fria','cocina','estante','otra')),
 ADD COLUMN modalidad_stock TEXT NOT NULL DEFAULT 'mixto'
 CHECK (modalidad_stock IN ('bruto','porcionado','mixto')),
 ADD COLUMN comentarios TEXT NOT NULL DEFAULT '' CHECK (length(comentarios)<=1000);
COMMENT ON COLUMN ubicaciones_inventario.modalidad_stock IS 'Preferencia de captura para nuevos productos: bruto lb, porcionado oz, mixto según presentación. No convierte saldos existentes.';
