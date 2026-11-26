-- El propietario mantiene dos horas para datos temporales, sin afectar negocios confirmados.
-- No borra contenidos ni modifica inventario/catálogos/pedidos confirmados.
UPDATE borradores_recepcion SET vence_en=greatest(actualizado_en,clock_timestamp())+interval '2 hours' WHERE vence_en IS NULL;
UPDATE borradores_pedido SET vence_en=greatest(actualizado_en,clock_timestamp())+interval '2 hours' WHERE vence_en IS NULL;
ALTER TABLE borradores_recepcion ALTER COLUMN vence_en SET DEFAULT clock_timestamp()+interval '2 hours';
ALTER TABLE borradores_recepcion ALTER COLUMN vence_en SET NOT NULL;
ALTER TABLE borradores_pedido ALTER COLUMN vence_en SET DEFAULT clock_timestamp()+interval '2 hours';
ALTER TABLE borradores_pedido ALTER COLUMN vence_en SET NOT NULL;
