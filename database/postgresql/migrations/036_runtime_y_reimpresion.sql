DO $runtime$
DECLARE
  catalog text;
BEGIN
 IF NOT (
   (current_database() IN ('fastrestaurant_v2_test','fastrestaurant_v2_dev') AND current_user='fastrestaurant_v2_app')
   OR (current_database()='fastrestaurant_v2_prod' AND current_user='fastrestaurant_v2_owner'
       AND session_user='fastrestaurant_v2_migrator')
 ) THEN
   RAISE EXCEPTION 'Destino o ejecutor no autorizado' USING ERRCODE='42501';
 END IF;

 ALTER TABLE public.cola_comandas_lan
   ADD COLUMN comanda_historica_id uuid,
   ADD CONSTRAINT cola_comanda_historica FOREIGN KEY (empresa_id,sucursal_id,comanda_historica_id)
     REFERENCES public.comandas (empresa_id,sucursal_id,id),
   DROP CONSTRAINT cola_comandas_origen,
   ADD CONSTRAINT cola_comandas_origen CHECK (
     num_nonnulls(pedido_cuenta_id,operacion,comanda_historica_id)=1
     AND (pedido_cuenta_id IS NULL OR destino='prebill')
     AND (comanda_historica_id IS NULL OR destino='kitchen')
   );
 CREATE UNIQUE INDEX cola_comanda_historica_clave
   ON public.cola_comandas_lan (empresa_id,sucursal_id,comanda_historica_id,clave)
   WHERE comanda_historica_id IS NOT NULL;

 IF current_database()<>'fastrestaurant_v2_prod' THEN RETURN; END IF;

 CREATE FUNCTION public.fastrestaurant_runtime_ready() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $ready$
   SELECT current_database()='fastrestaurant_v2_prod'
     AND session_user='fastrestaurant_v2_app'
     AND current_setting('server_version_num')::integer / 10000=18
     AND EXISTS (SELECT FROM pg_roles WHERE rolname=session_user
       AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
       AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=oid))
     AND EXISTS (SELECT FROM public.schema_baseline WHERE version='034'
       AND manifest_sha256='8aa0411a045e673af029fbcd9abf8156bba01644aab9edef12f284476cd33fe4')
     AND EXISTS (SELECT FROM public.schema_migrations WHERE version='035' AND seguridad_sha256 IS NOT NULL)
     AND EXISTS (SELECT FROM public.schema_migrations WHERE version='036' AND seguridad_sha256 IS NOT NULL);
 $ready$;
 REVOKE ALL ON FUNCTION public.fastrestaurant_runtime_ready() FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION public.fastrestaurant_runtime_ready() TO fastrestaurant_v2_app;

 -- PostgreSQL requiere UPDATE sobre alguna columna incluso para un bloqueo de fila.
 CREATE FUNCTION public.fastrestaurant_catalog_lock_only() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
 BEGIN
   IF current_user='fastrestaurant_v2_app' THEN
     RAISE EXCEPTION 'El rol operativo solo puede bloquear filas de este catálogo' USING ERRCODE='42501';
   END IF;
   RETURN NULL;
 END;
 $guard$;
 FOREACH catalog IN ARRAY ARRAY['cajas','cajas_usuarios','cajas_metodos_pago','metodos_pago',
                                'estaciones_cocina','lotes_insumos'] LOOP
   EXECUTE format('GRANT UPDATE (%I) ON public.%I TO fastrestaurant_v2_app',
     CASE catalog WHEN 'cajas_usuarios' THEN 'caja_id' WHEN 'cajas_metodos_pago' THEN 'caja_id' ELSE 'id' END, catalog);
   EXECUTE format('CREATE TRIGGER runtime_solo_bloqueo BEFORE UPDATE ON public.%I
     FOR EACH STATEMENT EXECUTE FUNCTION public.fastrestaurant_catalog_lock_only()',catalog);
 END LOOP;
 GRANT SELECT ON public.delivery_info, public.pickup_info TO fastrestaurant_v2_app;
END
$runtime$;
