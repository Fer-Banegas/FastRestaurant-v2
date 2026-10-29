-- Mantener redacción de PIN sin omitir campos legítimos como propina.
-- No modifica registros históricos ni elimina datos.
DO $guard$ BEGIN
 IF current_database() NOT IN ('fastrestaurant_v2_test','fastrestaurant_v2_dev') OR current_user <> 'fastrestaurant_v2_app' THEN
  RAISE EXCEPTION 'Destino o usuario no autorizado';
 END IF;
END $guard$;

CREATE OR REPLACE FUNCTION limpiar_auditoria(v JSONB) RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE result JSONB; k TEXT; item JSONB;
BEGIN
 IF v IS NULL THEN RETURN NULL; END IF;
 IF jsonb_typeof(v)='object' THEN
   result='{}'::jsonb;
   FOR k,item IN SELECT * FROM jsonb_each(v) LOOP
     IF k !~* '(password|contrasena|contraseña|token|secret|credential|credencial|(^|_)pin($|_)|cvv|pan_tarjeta)' THEN result=result||jsonb_build_object(k,limpiar_auditoria(item)); END IF;
   END LOOP;
   RETURN result;
 ELSIF jsonb_typeof(v)='array' THEN
   SELECT coalesce(jsonb_agg(limpiar_auditoria(value)),'[]'::jsonb) INTO result FROM jsonb_array_elements(v);
   RETURN result;
 END IF;
 RETURN v;
END $$;
