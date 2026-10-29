# Relaciones fisicas de inventario

40 tablas; 163 FK dentro de este alcance. Todos los campos de cada tabla estan en los SVG y en el archivo draw.io.

| Tabla hija | Campos FK | Tabla padre | Campos referenciados | Admite FK opcional |
|---|---|---|---|---|
| ajustes_inventario | empresa_id | empresas | id | No |
| ajustes_inventario | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| ajustes_inventario | empresa_id, solicitado_por | usuarios | empresa_id, id | No |
| ajustes_inventario | empresa_id, revisado_por | usuarios | empresa_id, id | Sí |
| ajustes_inventario | empresa_id, sucursal_id, corrige_ajuste_id | ajustes_inventario | empresa_id, sucursal_id, id | Sí |
| ajustes_inventario_detalle | empresa_id | empresas | id | No |
| ajustes_inventario_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| ajustes_inventario_detalle | empresa_id, sucursal_id, ajuste_id | ajustes_inventario | empresa_id, sucursal_id, id | No |
| ajustes_inventario_detalle | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| ajustes_inventario_detalle | empresa_id, sucursal_id, conteo_detalle_id | conteos_detalle | empresa_id, sucursal_id, id | Sí |
| categorias_insumos | empresa_id | empresas | id | No |
| catering_planificacion | empresa_id | empresas | id | No |
| catering_planificacion | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| catering_planificacion | empresa_id, sucursal_id, evento_id | eventos_catering | empresa_id, sucursal_id, id | No |
| catering_planificacion | empresa_id, insumo_id | insumos | empresa_id, id | No |
| catering_planificacion | empresa_id, unidad_id | unidades_medida | empresa_id, id | No |
| compras | empresa_id | empresas | id | No |
| compras | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| compras | empresa_id, proveedor_id | proveedores | empresa_id, id | No |
| compras | empresa_id, registrado_por | usuarios | empresa_id, id | No |
| compras_detalle | empresa_id | empresas | id | No |
| compras_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| compras_detalle | empresa_id, sucursal_id, compra_id | compras | empresa_id, sucursal_id, id | No |
| compras_detalle | empresa_id, insumo_id | insumos | empresa_id, id | No |
| compras_detalle | empresa_id, unidad_id | unidades_medida | empresa_id, id | No |
| consumos_pedidos | empresa_id | empresas | id | No |
| consumos_pedidos | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| consumos_pedidos | empresa_id, sucursal_id, pedido_detalle_id | pedidos_detalle | empresa_id, sucursal_id, id | No |
| consumos_pedidos | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| consumos_pedidos | empresa_id, registrado_por | usuarios | empresa_id, id | No |
| conteos_detalle | empresa_id | empresas | id | No |
| conteos_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| conteos_detalle | empresa_id, sucursal_id, conteo_id | conteos_inventario | empresa_id, sucursal_id, id | No |
| conteos_detalle | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| conteos_detalle | empresa_id, contado_por | usuarios | empresa_id, id | Sí |
| conteos_eventos | empresa_id | empresas | id | No |
| conteos_eventos | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| conteos_eventos | empresa_id, sucursal_id, conteo_id | conteos_inventario | empresa_id, sucursal_id, id | No |
| conteos_eventos | empresa_id, usuario_id | usuarios | empresa_id, id | No |
| conteos_inventario | empresa_id | empresas | id | No |
| conteos_inventario | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| conteos_inventario | empresa_id, sucursal_id, ubicacion_id | ubicaciones_inventario | empresa_id, sucursal_id, id | No |
| conteos_inventario | empresa_id, responsable_id | usuarios | empresa_id, id | No |
| conteos_inventario | empresa_id, supervisor_id | usuarios | empresa_id, id | No |
| conteos_inventario | empresa_id, aprobado_por | usuarios | empresa_id, id | Sí |
| documentos | empresa_id | empresas | id | No |
| documentos | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| documentos | empresa_id, sucursal_id, ajuste_id | ajustes_inventario | empresa_id, sucursal_id, id | Sí |
| documentos | empresa_id, sucursal_id, recepcion_id | recepciones | empresa_id, sucursal_id, id | Sí |
| documentos | empresa_id, emitido_por | usuarios | empresa_id, id | No |
| equivalencias_unidad | empresa_id | empresas | id | No |
| equivalencias_unidad | empresa_id, insumo_id | insumos | empresa_id, id | No |
| equivalencias_unidad | empresa_id, unidad_origen_id | unidades_medida | empresa_id, id | No |
| equivalencias_unidad | empresa_id, creado_por | usuarios | empresa_id, id | No |
| eventos_catering | empresa_id | empresas | id | No |
| eventos_catering | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| eventos_catering | empresa_id, creado_por | usuarios | empresa_id, id | No |
| existencias | empresa_id | empresas | id | No |
| existencias | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| existencias | empresa_id, insumo_id | insumos | empresa_id, id | No |
| existencias | empresa_id, sucursal_id, ubicacion_id | ubicaciones_inventario | empresa_id, sucursal_id, id | No |
| existencias | empresa_id, insumo_id, lote_id | lotes_insumos | empresa_id, insumo_id, id | Sí |
| insumos | empresa_id | empresas | id | No |
| insumos | empresa_id, categoria_id | categorias_insumos | empresa_id, id | No |
| insumos | empresa_id, unidad_base_id | unidades_medida | empresa_id, id | No |
| insumos_proveedores | empresa_id | empresas | id | No |
| insumos_proveedores | empresa_id, insumo_id | insumos | empresa_id, id | No |
| insumos_proveedores | empresa_id, proveedor_id | proveedores | empresa_id, id | No |
| lotes_insumos | empresa_id | empresas | id | No |
| lotes_insumos | empresa_id, insumo_id | insumos | empresa_id, id | No |
| lotes_insumos | empresa_id, proveedor_id | proveedores | empresa_id, id | Sí |
| movimientos_inventario | empresa_id | empresas | id | No |
| movimientos_inventario | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| movimientos_inventario | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| movimientos_inventario | empresa_id, sucursal_id, recepcion_detalle_id | recepciones_detalle | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, produccion_detalle_id | producciones_detalle | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, porcion_preparada_id | porciones_preparadas | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, consumo_pedido_id | consumos_pedidos | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, ajuste_detalle_id | ajustes_inventario_detalle | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, evento_catering_id | eventos_catering | empresa_id, sucursal_id, id | Sí |
| movimientos_inventario | empresa_id, usuario_id | usuarios | empresa_id, id | No |
| movimientos_inventario | empresa_id, traslado_despacho_id | traslados_despachos | empresa_id, id | Sí |
| movimientos_inventario | empresa_id, traslado_recepcion_id | traslados_recepciones | empresa_id, id | Sí |
| movimientos_inventario | empresa_id, sucursal_id, existencia_id, corrige_movimiento_id | movimientos_inventario | empresa_id, sucursal_id, existencia_id, id | Sí |
| pedidos_detalle | empresa_id | empresas | id | No |
| pedidos_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| pedidos_detalle | empresa_id, sucursal_id, producto_sucursal_id | productos_sucursales | empresa_id, sucursal_id, id | No |
| pedidos_detalle | empresa_id, receta_id | recetas | empresa_id, id | Sí |
| pedidos_detalle | empresa_id, insumo_preparado_id | insumos | empresa_id, id | Sí |
| politicas_stock | empresa_id | empresas | id | No |
| politicas_stock | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| politicas_stock | empresa_id, insumo_id | insumos | empresa_id, id | No |
| politicas_stock | empresa_id, creado_por | usuarios | empresa_id, id | No |
| politicas_stock | empresa_id, modificado_por | usuarios | empresa_id, id | No |
| politicas_stock | empresa_id, sucursal_id, ubicacion_id | ubicaciones_inventario | empresa_id, sucursal_id, id | No |
| porciones_preparadas | empresa_id | empresas | id | No |
| porciones_preparadas | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| porciones_preparadas | empresa_id, sucursal_id, produccion_id | producciones | empresa_id, sucursal_id, id | No |
| porciones_preparadas | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| porciones_preparadas | empresa_id, unidad_peso_id | unidades_medida | empresa_id, id | Sí |
| producciones | empresa_id | empresas | id | No |
| producciones | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| producciones | empresa_id, receta_id | recetas | empresa_id, id | No |
| producciones | empresa_id, unidad_id | unidades_medida | empresa_id, id | No |
| producciones | empresa_id, producido_por | usuarios | empresa_id, id | No |
| producciones | empresa_id, sucursal_id, pedido_detalle_id | pedidos_detalle | empresa_id, sucursal_id, id | Sí |
| producciones | empresa_id, sucursal_id, evento_catering_id | eventos_catering | empresa_id, sucursal_id, id | Sí |
| producciones_detalle | empresa_id | empresas | id | No |
| producciones_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| producciones_detalle | empresa_id, sucursal_id, produccion_id | producciones | empresa_id, sucursal_id, id | No |
| producciones_detalle | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| productos_estaciones | empresa_id | empresas | id | No |
| productos_estaciones | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| productos_estaciones | empresa_id, sucursal_id, producto_sucursal_id | productos_sucursales | empresa_id, sucursal_id, id | No |
| productos_menu | empresa_id | empresas | id | No |
| productos_sucursales | empresa_id | empresas | id | No |
| productos_sucursales | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| productos_sucursales | empresa_id, producto_id | productos_menu | empresa_id, id | No |
| productos_sucursales | empresa_id, receta_id | recetas | empresa_id, id | Sí |
| productos_sucursales | empresa_id, insumo_preparado_id | insumos | empresa_id, id | Sí |
| proveedores | empresa_id | empresas | id | No |
| recepciones | empresa_id | empresas | id | No |
| recepciones | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| recepciones | empresa_id, recibido_por | usuarios | empresa_id, id | No |
| recepciones_detalle | empresa_id | empresas | id | No |
| recepciones_detalle | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| recepciones_detalle | empresa_id, sucursal_id, recepcion_id | recepciones | empresa_id, sucursal_id, id | No |
| recepciones_detalle | empresa_id, sucursal_id, compra_detalle_id | compras_detalle | empresa_id, sucursal_id, id | Sí |
| recepciones_detalle | empresa_id, sucursal_id, existencia_id | existencias | empresa_id, sucursal_id, id | No |
| recepciones_detalle | empresa_id, proveedor_id | proveedores | empresa_id, id | No |
| recepciones_detalle | empresa_id, unidad_id | unidades_medida | empresa_id, id | No |
| recetas | empresa_id | empresas | id | No |
| recetas | empresa_id, producto_id | productos_menu | empresa_id, id | Sí |
| recetas | empresa_id, insumo_resultado_id | insumos | empresa_id, id | Sí |
| recetas | empresa_id, unidad_rendimiento_id | unidades_medida | empresa_id, id | No |
| recetas | empresa_id, creado_por | usuarios | empresa_id, id | No |
| recetas_ingredientes | empresa_id | empresas | id | No |
| recetas_ingredientes | empresa_id, receta_id | recetas | empresa_id, id | No |
| recetas_ingredientes | empresa_id, insumo_id | insumos | empresa_id, id | No |
| recetas_ingredientes | empresa_id, unidad_id | unidades_medida | empresa_id, id | No |
| sucursales | empresa_id | empresas | id | No |
| traslados | empresa_id | empresas | id | No |
| traslados | empresa_id, solicitado_por | usuarios | empresa_id, id | No |
| traslados | empresa_id, autorizado_por | usuarios | empresa_id, id | Sí |
| traslados | empresa_id, entregado_por | usuarios | empresa_id, id | Sí |
| traslados | empresa_id, recibido_por | usuarios | empresa_id, id | Sí |
| traslados | empresa_id, evento_catering_id | eventos_catering | empresa_id, id | Sí |
| traslados_despachos | empresa_id | empresas | id | No |
| traslados_despachos | empresa_id, traslado_detalle_id | traslados_detalle | empresa_id, id | No |
| traslados_despachos | empresa_id, entregado_por | usuarios | empresa_id, id | No |
| traslados_detalle | empresa_id | empresas | id | No |
| traslados_detalle | empresa_id, traslado_id | traslados | empresa_id, id | No |
| traslados_detalle | empresa_id, existencia_origen_id | existencias | empresa_id, id | No |
| traslados_detalle | empresa_id, existencia_transito_id | existencias | empresa_id, id | No |
| traslados_detalle | empresa_id, existencia_destino_id | existencias | empresa_id, id | No |
| traslados_recepciones | empresa_id | empresas | id | No |
| traslados_recepciones | empresa_id, despacho_id | traslados_despachos | empresa_id, id | No |
| traslados_recepciones | empresa_id, recibido_por | usuarios | empresa_id, id | No |
| ubicaciones_inventario | empresa_id | empresas | id | No |
| ubicaciones_inventario | empresa_id, sucursal_id | sucursales | empresa_id, id | No |
| ubicaciones_inventario | empresa_id, sucursal_id, padre_id | ubicaciones_inventario | empresa_id, sucursal_id, id | Sí |
| unidades_medida | empresa_id | empresas | id | No |
| usuarios | empresa_id | empresas | id | No |
