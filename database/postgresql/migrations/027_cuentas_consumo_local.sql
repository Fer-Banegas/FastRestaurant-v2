ALTER TABLE pedidos ADD COLUMN pedido_cuenta_id uuid;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_cuenta_misma_sucursal
  FOREIGN KEY (empresa_id,sucursal_id,pedido_cuenta_id) REFERENCES pedidos (empresa_id,sucursal_id,id);
ALTER TABLE pedidos ADD CONSTRAINT pedidos_cuenta_local
  CHECK (pedido_cuenta_id IS NULL OR (tipo='local' AND pedido_cuenta_id<>id));
CREATE INDEX pedidos_cuenta_consumos ON pedidos (empresa_id,sucursal_id,pedido_cuenta_id)
  WHERE pedido_cuenta_id IS NOT NULL;

ALTER TABLE cola_comandas_lan DROP CONSTRAINT cola_comandas_lan_destino_check;
ALTER TABLE cola_comandas_lan ADD CONSTRAINT cola_comandas_lan_destino_check
  CHECK (destino IN ('kitchen','reception','prebill'));
ALTER TABLE cola_comandas_lan ALTER COLUMN operacion DROP NOT NULL;
ALTER TABLE cola_comandas_lan ADD COLUMN pedido_cuenta_id uuid;
ALTER TABLE cola_comandas_lan ADD CONSTRAINT cola_precuenta_pedido
  FOREIGN KEY (empresa_id,sucursal_id,pedido_cuenta_id) REFERENCES pedidos (empresa_id,sucursal_id,id);
ALTER TABLE cola_comandas_lan ADD CONSTRAINT cola_comandas_origen
  CHECK ((destino='prebill' AND pedido_cuenta_id IS NOT NULL AND operacion IS NULL)
    OR (destino<>'prebill' AND pedido_cuenta_id IS NULL AND operacion IS NOT NULL));
CREATE UNIQUE INDEX cola_precuenta_idempotencia
  ON cola_comandas_lan (empresa_id,sucursal_id,pedido_cuenta_id,clave)
  WHERE destino='prebill';
