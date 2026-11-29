CREATE TABLE respaldos_cobro (
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  evento_cobro_id UUID NOT NULL,
  precuenta JSONB NOT NULL CHECK (jsonb_typeof(precuenta) = 'array'),
  comandas JSONB NOT NULL CHECK (jsonb_typeof(comandas) = 'array'),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (empresa_id, sucursal_id, evento_cobro_id),
  FOREIGN KEY (empresa_id, sucursal_id, evento_cobro_id)
    REFERENCES pedidos_eventos (empresa_id, sucursal_id, id) ON DELETE RESTRICT
);

CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON respaldos_cobro
  FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON respaldos_cobro
  FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();

ALTER TABLE comprobantes_transferencia RENAME TO comprobantes_cobro;
