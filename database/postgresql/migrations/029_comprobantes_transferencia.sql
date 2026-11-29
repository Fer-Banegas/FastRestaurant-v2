CREATE TABLE comprobantes_transferencia (
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  evento_cobro_id UUID NOT NULL,
  nombre TEXT NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 180),
  tipo TEXT NOT NULL CHECK (tipo IN ('image/png','image/jpeg','application/pdf')),
  contenido BYTEA NOT NULL CHECK (octet_length(contenido) BETWEEN 1 AND 5242880),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (empresa_id, sucursal_id, evento_cobro_id),
  FOREIGN KEY (empresa_id, sucursal_id, evento_cobro_id)
    REFERENCES pedidos_eventos (empresa_id, sucursal_id, id) ON DELETE RESTRICT
);

CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON comprobantes_transferencia
  FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON comprobantes_transferencia
  FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
