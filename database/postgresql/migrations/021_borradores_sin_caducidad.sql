-- Decisión del propietario 22/11/2026: no perder formularios por inactividad.
-- No modifica recepciones, pedidos confirmados, cantidades ni movimientos.
ALTER TABLE borradores_recepcion ALTER COLUMN vence_en DROP NOT NULL;
ALTER TABLE borradores_recepcion ALTER COLUMN vence_en DROP DEFAULT;
ALTER TABLE borradores_pedido ALTER COLUMN vence_en DROP NOT NULL;
ALTER TABLE borradores_pedido ALTER COLUMN vence_en DROP DEFAULT;
UPDATE borradores_recepcion SET vence_en=NULL WHERE contenido IS NOT NULL;
UPDATE borradores_pedido SET vence_en=NULL WHERE estado='activo';
