ALTER TABLE cola_comandas_lan DROP CONSTRAINT cola_comandas_origen;
ALTER TABLE cola_comandas_lan ADD CONSTRAINT cola_comandas_origen CHECK (
  (destino='prebill' AND num_nonnulls(pedido_cuenta_id,operacion)=1)
  OR (destino<>'prebill' AND pedido_cuenta_id IS NULL AND operacion IS NOT NULL)
);
