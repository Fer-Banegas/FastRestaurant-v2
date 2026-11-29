ALTER TABLE mesas ADD COLUMN numero_area integer;

SELECT set_config('app.motivo', 'Asignar numeración visible por ubicación de mesas', true);

WITH numeradas AS (
  SELECT id, row_number() OVER (
    PARTITION BY empresa_id, sucursal_id, area_id
    ORDER BY CASE WHEN numero ~ '^[0-9]+$' THEN length(ltrim(numero, '0')) END,
             CASE WHEN numero ~ '^[0-9]+$' THEN ltrim(numero, '0') END,
             numero, id
  )::integer AS numero_area
  FROM mesas
)
UPDATE mesas m SET numero_area=n.numero_area FROM numeradas n WHERE m.id=n.id;

ALTER TABLE mesas
  ALTER COLUMN numero_area SET NOT NULL,
  ADD CONSTRAINT ck_mesas_numero_area CHECK (numero_area BETWEEN 1 AND 99999),
  ADD CONSTRAINT uq_mesas_numero_area UNIQUE (empresa_id, sucursal_id, area_id, numero_area);

CREATE FUNCTION asignar_numero_area_mesa() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.area_id IS DISTINCT FROM OLD.area_id THEN
    NEW.numero_area := NULL;
  END IF;
  IF NEW.numero_area IS NULL THEN
    SELECT coalesce(max(m.numero_area),0)+1 INTO NEW.numero_area FROM public.mesas m
    WHERE (m.empresa_id,m.sucursal_id,m.area_id)=(NEW.empresa_id,NEW.sucursal_id,NEW.area_id);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER asignar_numero_area BEFORE INSERT OR UPDATE OF area_id ON mesas
FOR EACH ROW EXECUTE FUNCTION asignar_numero_area_mesa();
