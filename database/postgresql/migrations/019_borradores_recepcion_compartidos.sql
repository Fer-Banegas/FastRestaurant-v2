-- Borradores privados en línea. No generan recepciones ni movimientos.
CREATE TABLE borradores_recepcion (
 empresa_id UUID NOT NULL,
 sucursal_id UUID NOT NULL,
 usuario_id UUID NOT NULL,
 ubicacion_id UUID NOT NULL,
 revision UUID NOT NULL DEFAULT gen_random_uuid(),
 operacion UUID NOT NULL DEFAULT gen_random_uuid(),
 contenido JSONB,
 actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 vence_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp() + interval '2 hours',
 PRIMARY KEY (empresa_id,sucursal_id,usuario_id,ubicacion_id),
 FOREIGN KEY (empresa_id,sucursal_id) REFERENCES sucursales(empresa_id,id),
 FOREIGN KEY (empresa_id,usuario_id) REFERENCES usuarios(empresa_id,id),
 FOREIGN KEY (empresa_id,sucursal_id,ubicacion_id) REFERENCES ubicaciones_inventario(empresa_id,sucursal_id,id),
 CHECK (contenido IS NULL OR jsonb_typeof(contenido)='object'),
 CHECK (vence_en>actualizado_en)
);
