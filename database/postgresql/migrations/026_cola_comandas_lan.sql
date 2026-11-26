CREATE TABLE cola_comandas_lan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  operacion uuid NOT NULL,
  destino text NOT NULL CHECK (destino IN ('kitchen','reception')),
  clave uuid NOT NULL,
  contenido bytea NOT NULL CHECK (octet_length(contenido) BETWEEN 15 AND 65536),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','enviando','enviado','fallido','incierto')),
  creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  tomado_en timestamptz,
  finalizado_en timestamptz,
  trabajo_windows integer CHECK (trabajo_windows > 0),
  FOREIGN KEY (empresa_id,sucursal_id,usuario_id,operacion)
    REFERENCES borradores_pedido (empresa_id,sucursal_id,usuario_id,operacion),
  UNIQUE (empresa_id,sucursal_id,usuario_id,operacion,destino,clave)
);

CREATE INDEX cola_comandas_lan_pendientes
  ON cola_comandas_lan (empresa_id,sucursal_id,destino,creado_en,id)
  WHERE estado = 'pendiente';
