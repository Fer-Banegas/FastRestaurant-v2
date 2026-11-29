CREATE TABLE operaciones_turnos_caja (
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  turno_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  clave UUID NOT NULL,
  accion TEXT NOT NULL CHECK (accion IN ('abrir','arqueo','cerrar')),
  hash_solicitud TEXT NOT NULL CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'),
  datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (empresa_id, sucursal_id, clave),
  FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id),
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id)
);
CREATE INDEX ix_operaciones_turnos_caja_turno ON operaciones_turnos_caja (empresa_id, sucursal_id, turno_id, accion, creado_en DESC);
CREATE UNIQUE INDEX uq_operaciones_turnos_caja_cierre ON operaciones_turnos_caja (empresa_id, sucursal_id, turno_id) WHERE accion='cerrar';
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON operaciones_turnos_caja FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON operaciones_turnos_caja FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
