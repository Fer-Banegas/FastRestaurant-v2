-- Perfil de seguridad de producción. La cadena histórica no cambia en DEV/TEST.
DO $security$
BEGIN
 IF current_database() IN ('fastrestaurant_v2_test','fastrestaurant_v2_dev')
    AND current_user = 'fastrestaurant_v2_app' THEN
   RETURN;
 END IF;
 IF current_database() <> 'fastrestaurant_v2_prod' OR current_user <> 'fastrestaurant_v2_owner'
    OR session_user <> 'fastrestaurant_v2_migrator' THEN
   RAISE EXCEPTION 'Destino o ejecutor de seguridad no autorizado' USING ERRCODE='42501';
 END IF;

 REVOKE ALL ON SCHEMA public FROM PUBLIC;
 REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
 REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
 REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
 ALTER DEFAULT PRIVILEGES FOR ROLE fastrestaurant_v2_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
 GRANT USAGE ON SCHEMA public TO fastrestaurant_v2_app, fastrestaurant_v2_backup, fastrestaurant_v2_audit;
 -- El respaldo requiere todas las tablas presentes y futuras, incluso las protegidas.
 GRANT SELECT ON ALL TABLES IN SCHEMA public TO fastrestaurant_v2_backup;
 GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO fastrestaurant_v2_backup;
 ALTER DEFAULT PRIVILEGES FOR ROLE fastrestaurant_v2_owner IN SCHEMA public
   GRANT SELECT ON TABLES TO fastrestaurant_v2_backup;
 ALTER DEFAULT PRIVILEGES FOR ROLE fastrestaurant_v2_owner IN SCHEMA public
   GRANT SELECT ON SEQUENCES TO fastrestaurant_v2_backup;

 -- Consultas directas y lecturas internas de validadores invoker.
 GRANT SELECT ON
   ajustes_inventario, ajustes_inventario_detalle, apartados_insumos_pedido, areas_mesas,
   borradores_pedido, borradores_recepcion, cajas, cajas_metodos_pago, cajas_usuarios,
   categorias_insumos, categorias_menu, cola_comandas_lan, comandas, comandas_detalle,
   comprobantes_cobro, configuracion_categorias_insumos, consumos_pedidos, conteos_inventario,
   cuentas, cuentas_asignaciones, cuentas_eventos, descuentos_aplicados, descuentos_asignaciones,
   descuentos_solicitudes, desembolsos_propinas, desembolsos_propinas_detalle, empresas,
   estaciones_cocina, existencias, folios_diarios_comandas, insumos, insumos_proveedores,
   intentos_pago, lotes_insumos, mesas, metodos_pago, minimos_catalogo_insumos,
   movimientos_caja, movimientos_inventario, operaciones_turnos_caja, pagos, pagos_imputaciones,
   pagos_partes, pedidos, pedidos_detalle, pedidos_eventos, permisos, politicas_stock,
   porciones_preparadas, producciones, producciones_detalle, productos_menu, productos_sucursales,
   propinas, proveedores, recepciones, recepciones_detalle, recetas, recetas_ingredientes,
   reservas, reservas_mesas, respaldos_cobro, roles, roles_permisos, salidas_materia_prima,
   salidas_materia_prima_detalle, sesiones_mesa, sesiones_mesa_mesas, sucursales, traslados,
   traslados_detalle, traslados_despachos, traslados_recepciones, turnos_caja, ubicaciones_inventario, unidades_medida,
   usuarios_sucursales_roles, v_saldos_cuentas
 TO fastrestaurant_v2_app;

 GRANT SELECT (id,empresa_id,nombre_usuario,nombre_completo,correo,hash_contrasena,activo)
   ON usuarios TO fastrestaurant_v2_app;
 GRANT SELECT (id,empresa_id,sucursal_id,usuario_id,hash_token,revocada_en,expira_en),
   INSERT (empresa_id,sucursal_id,usuario_id,hash_token,expira_en,ip,dispositivo), UPDATE (revocada_en)
   ON sesiones_usuario TO fastrestaurant_v2_app;
 GRANT SELECT (id,empresa_id,sucursal_id,usuario_id,actor_tipo,entidad,registro_id,accion,ocurrido_en)
   ON auditoria_eventos TO fastrestaurant_v2_app;

 GRANT INSERT ON ajustes_inventario, ajustes_inventario_detalle, apartados_insumos_pedido, areas_mesas,
   borradores_pedido, borradores_recepcion, categorias_insumos, categorias_menu, cola_comandas_lan,
   comandas, comandas_detalle, comprobantes_cobro, configuracion_categorias_insumos,
   consumos_pedidos, cuentas, cuentas_asignaciones, cuentas_eventos, delivery_info,
   existencias, folios_diarios_comandas, insumos, insumos_proveedores,
   intentos_pago, lotes_insumos, mesas, minimos_catalogo_insumos, movimientos_caja,
   movimientos_inventario, operaciones_turnos_caja, pagos, pagos_imputaciones, pagos_partes,
   pedidos, pedidos_detalle, pedidos_eventos, pickup_info, producciones, producciones_detalle,
   productos_menu, productos_sucursales, propinas, proveedores,
   recepciones, recepciones_detalle, recetas, recetas_ingredientes, reservas, reservas_mesas,
   respaldos_cobro, salidas_materia_prima, salidas_materia_prima_detalle, sesiones_mesa,
   sesiones_mesa_mesas, traslados, traslados_detalle, traslados_despachos, traslados_recepciones,
   turnos_caja, ubicaciones_inventario, unidades_medida
 TO fastrestaurant_v2_app;
 GRANT UPDATE ON ajustes_inventario, apartados_insumos_pedido, areas_mesas, borradores_pedido,
   borradores_recepcion, cola_comandas_lan, configuracion_categorias_insumos, folios_diarios_comandas,
   insumos, intentos_pago, mesas, minimos_catalogo_insumos, pedidos, politicas_stock, producciones,
   productos_menu, productos_sucursales, proveedores, recepciones, recetas, reservas,
   sesiones_mesa, sesiones_mesa_mesas, turnos_caja, ubicaciones_inventario
 TO fastrestaurant_v2_app;
 GRANT UPDATE (cantidad,cantidad_reservada,version) ON existencias TO fastrestaurant_v2_app;
 GRANT DELETE ON insumos_proveedores TO fastrestaurant_v2_app;

 GRANT EXECUTE ON FUNCTION usuario_tiene_permiso(uuid,uuid,uuid,text),
   lote_inventario_vencido(date,text,timestamptz) TO fastrestaurant_v2_app;
 GRANT INSERT ON auditoria_eventos TO fastrestaurant_v2_audit;
 GRANT SELECT (id,empresa_id,activo) ON usuarios TO fastrestaurant_v2_audit;
 GRANT SELECT (empresa_id,sucursal_id,usuario_id,activo) ON usuarios_sucursales_roles TO fastrestaurant_v2_audit;
 GRANT SELECT (id,empresa_id,sucursal_id,usuario_id,revocada_en,expira_en)
   ON sesiones_usuario TO fastrestaurant_v2_audit;
 GRANT EXECUTE ON FUNCTION limpiar_auditoria(jsonb) TO fastrestaurant_v2_audit;

 CREATE OR REPLACE FUNCTION public.auditar_cambio() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $audit$
 DECLARE anterior jsonb; nuevo jsonb; fila jsonb; empresa uuid; actor uuid;
         sesion uuid; sucursal uuid;
 BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_LEVEL <> 'ROW' OR TG_WHEN <> 'AFTER' OR TG_NARGS <> 1 THEN
   RAISE EXCEPTION 'Origen de auditoría inválido' USING ERRCODE='42501';
  END IF;
  IF TG_OP <> 'INSERT' THEN anterior := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN nuevo := to_jsonb(NEW); END IF;
  fila := coalesce(nuevo,anterior);
  empresa := CASE WHEN TG_TABLE_NAME='empresas' THEN (fila->>'id')::uuid ELSE (fila->>'empresa_id')::uuid END;
  actor := nullif(current_setting('app.usuario_id',true),'')::uuid;
  sesion := nullif(current_setting('app.sesion_id',true),'')::uuid;
  sucursal := (fila->>'sucursal_id')::uuid;
  IF session_user = 'fastrestaurant_v2_app' THEN
   IF actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.usuarios u WHERE u.id=actor AND u.empresa_id=empresa AND u.activo
   ) OR NOT EXISTS (
    SELECT 1 FROM public.usuarios_sucursales_roles a
      WHERE a.usuario_id=actor AND a.empresa_id=empresa AND a.activo
        AND (sucursal IS NULL OR a.sucursal_id=sucursal)
   ) THEN
    RAISE EXCEPTION 'Actor de auditoría incompatible' USING ERRCODE='42501';
   END IF;
   IF TG_TABLE_NAME='sesiones_usuario' AND (fila->>'usuario_id')::uuid IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Usuario de sesión incompatible' USING ERRCODE='42501';
   END IF;
   IF sesion IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sesiones_usuario s
     WHERE s.id=sesion AND s.empresa_id=empresa AND s.usuario_id=actor
       AND (sucursal IS NULL OR s.sucursal_id=sucursal)
       AND s.expira_en>statement_timestamp()
       AND (s.revocada_en IS NULL OR (TG_TABLE_NAME='sesiones_usuario' AND TG_OP='UPDATE'
         AND (fila->>'id')::uuid=sesion AND anterior->>'revocada_en' IS NULL))
   ) THEN
    RAISE EXCEPTION 'Sesión de auditoría incompatible' USING ERRCODE='42501';
   END IF;
  END IF;
  INSERT INTO public.auditoria_eventos
   (empresa_id,sucursal_id,usuario_id,sesion_id,actor_tipo,modulo,entidad,registro_id,accion,
    datos_anteriores,datos_nuevos,motivo,ip,clave_operacion)
  VALUES (empresa,sucursal,actor,sesion,CASE WHEN actor IS NULL THEN 'sistema' ELSE 'usuario' END,
   TG_ARGV[0],TG_TABLE_NAME,(fila->>'id')::uuid,TG_OP,anterior,nuevo,
   nullif(current_setting('app.motivo',true),''),
   nullif(current_setting('app.ip',true),'')::inet,
   nullif(current_setting('app.clave_operacion',true),'')::uuid);
  RETURN NULL;
 END $audit$;

 REVOKE ALL ON FUNCTION public.auditar_cambio() FROM PUBLIC, fastrestaurant_v2_app;
 GRANT CREATE ON SCHEMA public TO fastrestaurant_v2_audit;
 ALTER FUNCTION public.auditar_cambio() OWNER TO fastrestaurant_v2_audit;
 REVOKE CREATE ON SCHEMA public FROM fastrestaurant_v2_audit;
 ALTER TABLE public.schema_migrations ADD COLUMN seguridad_sha256 text
   CHECK (seguridad_sha256 ~ '^[a-f0-9]{64}$');
END $security$;
