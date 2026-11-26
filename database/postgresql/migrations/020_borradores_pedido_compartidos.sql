-- Estado privado del formulario, separado del registro operativo de pedidos.
CREATE TABLE borradores_pedido (
 empresa_id UUID NOT NULL,
 sucursal_id UUID NOT NULL,
 usuario_id UUID NOT NULL,
 operacion UUID NOT NULL DEFAULT gen_random_uuid(),
 revision UUID NOT NULL DEFAULT gen_random_uuid(),
 estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','finalizado','cancelado','vencido')),
 contenido JSONB,
 resultado JSONB,
 actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 vence_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()+interval '2 hours',
 PRIMARY KEY (empresa_id,sucursal_id,usuario_id,operacion),
 FOREIGN KEY (empresa_id,sucursal_id) REFERENCES sucursales(empresa_id,id),
 FOREIGN KEY (empresa_id,usuario_id) REFERENCES usuarios(empresa_id,id),
 CHECK (contenido IS NULL OR jsonb_typeof(contenido)='object'),
 CHECK (resultado IS NULL OR jsonb_typeof(resultado)='object'),
 CHECK ((estado='activo')=(contenido IS NOT NULL)),
 CHECK (vence_en>actualizado_en)
);
CREATE UNIQUE INDEX borradores_pedido_un_activo ON borradores_pedido(empresa_id,sucursal_id,usuario_id) WHERE estado='activo';
