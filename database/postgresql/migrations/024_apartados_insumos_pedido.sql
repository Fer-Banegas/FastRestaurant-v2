CREATE TABLE apartados_insumos_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  seleccion_id uuid NOT NULL,
  existencia_id uuid NOT NULL,
  cantidad numeric(20,6) NOT NULL CHECK (cantidad > 0 AND cantidad = trunc(cantidad)),
  creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  vence_en timestamptz NOT NULL,
  cerrado_en timestamptz,
  motivo_cierre text CHECK (motivo_cierre IN ('reemplazado','liberado','vencido','consumido')),
  CHECK (vence_en > creado_en),
  CHECK ((cerrado_en IS NULL) = (motivo_cierre IS NULL)),
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id),
  FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id)
);

CREATE UNIQUE INDEX apartados_insumos_pedido_activos
ON apartados_insumos_pedido (empresa_id, sucursal_id, usuario_id, seleccion_id, existencia_id)
WHERE cerrado_en IS NULL;

CREATE INDEX apartados_insumos_pedido_vencimiento
ON apartados_insumos_pedido (empresa_id, vence_en)
WHERE cerrado_en IS NULL;

CREATE FUNCTION sincronizar_saldo_apartado_pedido() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.cerrado_en IS NOT NULL THEN
      RAISE EXCEPTION 'Un apartado nuevo debe estar activo' USING ERRCODE = '23514';
    END IF;
    UPDATE public.existencias SET cantidad_reservada = cantidad_reservada + NEW.cantidad
    WHERE (empresa_id,sucursal_id,id) = (NEW.empresa_id,NEW.sucursal_id,NEW.existencia_id)
      AND cantidad - cantidad_reservada >= NEW.cantidad;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La existencia ya no tiene porciones libres para apartar' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.cerrado_en IS NOT NULL OR
      (NEW.id,NEW.empresa_id,NEW.sucursal_id,NEW.usuario_id,NEW.seleccion_id,NEW.existencia_id,NEW.cantidad,NEW.creado_en)
      IS DISTINCT FROM
      (OLD.id,OLD.empresa_id,OLD.sucursal_id,OLD.usuario_id,OLD.seleccion_id,OLD.existencia_id,OLD.cantidad,OLD.creado_en) THEN
      RAISE EXCEPTION 'No se puede reescribir un apartado de inventario' USING ERRCODE = '23514';
    END IF;
    IF NEW.cerrado_en IS NOT NULL THEN
      UPDATE public.existencias SET cantidad_reservada = cantidad_reservada - OLD.cantidad
      WHERE (empresa_id,sucursal_id,id) = (OLD.empresa_id,OLD.sucursal_id,OLD.existencia_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER mantener_saldo_apartado_pedido
AFTER INSERT OR UPDATE ON apartados_insumos_pedido
FOR EACH ROW EXECUTE FUNCTION sincronizar_saldo_apartado_pedido();

CREATE TRIGGER no_borrar BEFORE DELETE ON apartados_insumos_pedido
FOR EACH ROW EXECUTE FUNCTION proteger_historia();

CREATE TRIGGER no_truncar BEFORE TRUNCATE ON apartados_insumos_pedido
FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
