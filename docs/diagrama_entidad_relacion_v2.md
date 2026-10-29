# Relaciones físicas de FastRestaurant v2

Generado a partir de las 386 FK reales de la estructura 001–005. Cada bloque agrupa tablas hijas por módulo; los destinos externos se muestran como referencia. Las aristas representan FK, no toda la cardinalidad comercial: las unicidades parciales y claves compuestas se detallan en [modelo físico](modelo_fisico_v2.md). Se omiten en los gráficos las aristas repetitivas hacia empresa y sucursal; continúan presentes en el diccionario y en PostgreSQL.

## Organización y seguridad

```mermaid
flowchart LR
  configuraciones -->|modificado_por| usuarios
  roles_permisos -->|rol_id| roles
  roles_permisos -->|permiso_id| permisos
  sesiones_usuario -->|usuario_id| usuarios
  usuarios_sucursales_roles -->|usuario_id| usuarios
  usuarios_sucursales_roles -->|rol_id| roles
```

## Catálogos compras y lotes

```mermaid
flowchart LR
  compras -->|proveedor_id| proveedores
  compras -->|registrado_por| usuarios
  compras_detalle -->|compra_id| compras
  compras_detalle -->|insumo_id| insumos
  compras_detalle -->|unidad_id| unidades_medida
  equivalencias_unidad -->|insumo_id| insumos
  equivalencias_unidad -->|unidad_origen_id| unidades_medida
  equivalencias_unidad -->|creado_por| usuarios
  insumos -->|categoria_id| categorias_insumos
  insumos -->|unidad_base_id| unidades_medida
  insumos -->|unidad_contenido_id| unidades_medida
  insumos_proveedores -->|insumo_id| insumos
  insumos_proveedores -->|proveedor_id| proveedores
  lotes_insumos -->|insumo_id| insumos
  lotes_insumos -->|proveedor_id| proveedores
  recepciones -->|recibido_por| usuarios
  recepciones_detalle -->|recepcion_id| recepciones
  recepciones_detalle -->|compra_detalle_id| compras_detalle
  recepciones_detalle -->|existencia_id| existencias
  recepciones_detalle -->|proveedor_id| proveedores
  recepciones_detalle -->|unidad_id| unidades_medida
```

## Inventario y traslados

```mermaid
flowchart LR
  existencias -->|insumo_id| insumos
  existencias -->|ubicacion_id| ubicaciones_inventario
  existencias -->|insumo_id, lote_id| lotes_insumos
  movimientos_inventario -->|existencia_id| existencias
  movimientos_inventario -->|recepcion_detalle_id| recepciones_detalle
  movimientos_inventario -->|produccion_detalle_id| producciones_detalle
  movimientos_inventario -->|porcion_preparada_id| porciones_preparadas
  movimientos_inventario -->|consumo_pedido_id| consumos_pedidos
  movimientos_inventario -->|ajuste_detalle_id| ajustes_inventario_detalle
  movimientos_inventario -->|evento_catering_id| eventos_catering
  movimientos_inventario -->|usuario_id| usuarios
  movimientos_inventario -->|traslado_despacho_id| traslados_despachos
  movimientos_inventario -->|traslado_recepcion_id| traslados_recepciones
  movimientos_inventario -->|existencia_id, corrige_movimiento_id| movimientos_inventario
  politicas_stock -->|insumo_id| insumos
  politicas_stock -->|creado_por| usuarios
  politicas_stock -->|modificado_por| usuarios
  politicas_stock -->|ubicacion_id| ubicaciones_inventario
  traslados -->|solicitado_por| usuarios
  traslados -->|autorizado_por| usuarios
  traslados -->|entregado_por| usuarios
  traslados -->|recibido_por| usuarios
  traslados -->|evento_catering_id| eventos_catering
  traslados_despachos -->|traslado_detalle_id| traslados_detalle
  traslados_despachos -->|entregado_por| usuarios
  traslados_detalle -->|traslado_id| traslados
  traslados_detalle -->|existencia_origen_id| existencias
  traslados_detalle -->|existencia_transito_id| existencias
  traslados_detalle -->|existencia_destino_id| existencias
  traslados_recepciones -->|despacho_id| traslados_despachos
  traslados_recepciones -->|recibido_por| usuarios
  ubicaciones_inventario -->|padre_id| ubicaciones_inventario
```

## Conteos y ajustes

```mermaid
flowchart LR
  ajustes_inventario -->|solicitado_por| usuarios
  ajustes_inventario -->|revisado_por| usuarios
  ajustes_inventario -->|corrige_ajuste_id| ajustes_inventario
  ajustes_inventario_detalle -->|ajuste_id| ajustes_inventario
  ajustes_inventario_detalle -->|existencia_id| existencias
  ajustes_inventario_detalle -->|conteo_detalle_id| conteos_detalle
  conteos_detalle -->|conteo_id| conteos_inventario
  conteos_detalle -->|existencia_id| existencias
  conteos_detalle -->|contado_por| usuarios
  conteos_eventos -->|conteo_id| conteos_inventario
  conteos_eventos -->|usuario_id| usuarios
  conteos_inventario -->|ubicacion_id| ubicaciones_inventario
  conteos_inventario -->|responsable_id| usuarios
  conteos_inventario -->|supervisor_id| usuarios
  conteos_inventario -->|aprobado_por| usuarios
```

## Menú recetas y producción

```mermaid
flowchart LR
  consumos_pedidos -->|pedido_detalle_id| pedidos_detalle
  consumos_pedidos -->|existencia_id| existencias
  consumos_pedidos -->|registrado_por| usuarios
  porciones_preparadas -->|produccion_id| producciones
  porciones_preparadas -->|existencia_id| existencias
  porciones_preparadas -->|unidad_peso_id| unidades_medida
  producciones -->|receta_id| recetas
  producciones -->|unidad_id| unidades_medida
  producciones -->|producido_por| usuarios
  producciones -->|pedido_detalle_id| pedidos_detalle
  producciones -->|evento_catering_id| eventos_catering
  producciones_detalle -->|produccion_id| producciones
  producciones_detalle -->|existencia_id| existencias
  productos_menu -->|categoria_id| categorias_menu
  productos_sucursales -->|producto_id| productos_menu
  productos_sucursales -->|receta_id| recetas
  productos_sucursales -->|insumo_preparado_id| insumos
  recetas -->|producto_id| productos_menu
  recetas -->|insumo_resultado_id| insumos
  recetas -->|unidad_rendimiento_id| unidades_medida
  recetas -->|creado_por| usuarios
  recetas_ingredientes -->|receta_id| recetas
  recetas_ingredientes -->|insumo_id| insumos
  recetas_ingredientes -->|unidad_id| unidades_medida
```

## Mesas y reservas

```mermaid
flowchart LR
  mesas -->|area_id| areas_mesas
  reservas -->|creado_por| usuarios
  reservas_mesas -->|reserva_id| reservas
  reservas_mesas -->|mesa_id| mesas
  sesiones_mesa -->|abierta_por| usuarios
  sesiones_mesa -->|cerrada_por| usuarios
  sesiones_mesa_mesas -->|sesion_mesa_id| sesiones_mesa
  sesiones_mesa_mesas -->|mesa_id| mesas
  sesiones_mesa_mesas -->|usuario_id| usuarios
```

## Pedidos y cocina

```mermaid
flowchart LR
  cocina_eventos -->|comanda_detalle_id| comandas_detalle
  cocina_eventos -->|usuario_id| usuarios
  comandas -->|pedido_id| pedidos
  comandas -->|estacion_id| estaciones_cocina
  comandas -->|enviado_por| usuarios
  comandas_detalle -->|comanda_id| comandas
  comandas_detalle -->|pedido_detalle_id| pedidos_detalle
  delivery_info -->|pedido_id| pedidos
  delivery_info -->|entregado_por| usuarios
  pedidos -->|sesion_mesa_id| sesiones_mesa
  pedidos -->|creado_por| usuarios
  pedidos -->|tomado_por| usuarios
  pedidos -->|modificado_por| usuarios
  pedidos -->|confirmado_por| usuarios
  pedidos -->|cancelado_por| usuarios
  pedidos_detalle -->|pedido_id| pedidos
  pedidos_detalle -->|producto_sucursal_id| productos_sucursales
  pedidos_detalle -->|receta_id| recetas
  pedidos_detalle -->|insumo_preparado_id| insumos
  pedidos_eventos -->|pedido_id| pedidos
  pedidos_eventos -->|pedido_id, pedido_detalle_id| pedidos_detalle
  pedidos_eventos -->|usuario_id| usuarios
  pedidos_revisiones -->|pedido_detalle_id| pedidos_detalle
  pedidos_revisiones -->|autorizacion_id| autorizaciones_operativas
  pedidos_revisiones -->|usuario_id| usuarios
  pickup_info -->|pedido_id| pedidos
  pickup_info -->|entregado_por| usuarios
  productos_estaciones -->|producto_sucursal_id| productos_sucursales
  productos_estaciones -->|estacion_id| estaciones_cocina
```

## Catering definido

```mermaid
flowchart LR
  catering_planificacion -->|evento_id| eventos_catering
  catering_planificacion -->|insumo_id| insumos
  catering_planificacion -->|unidad_id| unidades_medida
  eventos_catering -->|creado_por| usuarios
```

## Autorizaciones y descuentos

```mermaid
flowchart LR
  autorizaciones_operativas -->|solicitado_por| usuarios
  autorizaciones_operativas -->|revisado_por| usuarios
  descuentos_aplicados -->|solicitud_id| descuentos_solicitudes
  descuentos_aplicados -->|aplicado_por| usuarios
  descuentos_asignaciones -->|descuento_id| descuentos_aplicados
  descuentos_asignaciones -->|asignacion_id| cuentas_asignaciones
  descuentos_asignaciones -->|evento_cuenta_id| cuentas_eventos
  descuentos_solicitudes -->|pedido_id| pedidos
  descuentos_solicitudes -->|cuenta_id| cuentas
  descuentos_solicitudes -->|solicitado_por| usuarios
  descuentos_solicitudes -->|revisado_por| usuarios
  descuentos_solicitudes_detalle -->|solicitud_id| descuentos_solicitudes
  descuentos_solicitudes_detalle -->|asignacion_id| cuentas_asignaciones
```

## Cuentas caja pagos y propinas

```mermaid
flowchart LR
  ajustes_cierre -->|turno_original_id| turnos_caja
  ajustes_cierre -->|turno_real_id| turnos_caja
  ajustes_cierre -->|autorizacion_id| autorizaciones_operativas
  ajustes_cierre -->|usuario_id| usuarios
  cajas_metodos_pago -->|caja_id| cajas
  cajas_metodos_pago -->|metodo_pago_id| metodos_pago
  cajas_usuarios -->|caja_id| cajas
  cajas_usuarios -->|usuario_id| usuarios
  cuentas -->|pedido_id| pedidos
  cuentas_asignaciones -->|pedido_id, cuenta_id| cuentas
  cuentas_asignaciones -->|pedido_id, pedido_detalle_id| pedidos_detalle
  cuentas_asignaciones -->|creado_por| usuarios
  cuentas_eventos -->|asignacion_id| cuentas_asignaciones
  cuentas_eventos -->|asignacion_pareja_id| cuentas_asignaciones
  cuentas_eventos -->|autorizacion_id| autorizaciones_operativas
  cuentas_eventos -->|revision_id| pedidos_revisiones
  cuentas_eventos -->|usuario_id| usuarios
  desembolsos_propinas -->|turno_id| turnos_caja
  desembolsos_propinas -->|autorizacion_id| autorizaciones_operativas
  desembolsos_propinas -->|beneficiario_id| usuarios
  desembolsos_propinas -->|entregado_por| usuarios
  desembolsos_propinas_detalle -->|desembolso_id| desembolsos_propinas
  desembolsos_propinas_detalle -->|propina_id| propinas
  intentos_pago -->|cuenta_id| cuentas
  intentos_pago -->|turno_id| turnos_caja
  intentos_pago -->|cajero_id| usuarios
  intentos_pago_eventos -->|intento_id| intentos_pago
  intentos_pago_eventos -->|usuario_id| usuarios
  movimientos_caja -->|turno_id| turnos_caja
  movimientos_caja -->|pago_parte_id| pagos_partes
  movimientos_caja -->|desembolso_id| desembolsos_propinas
  movimientos_caja -->|ajuste_cierre_id| ajustes_cierre
  movimientos_caja -->|traspaso_id| traspasos_efectivo
  movimientos_caja -->|autorizacion_id| autorizaciones_operativas
  movimientos_caja -->|usuario_id| usuarios
  pagos -->|cuenta_id| cuentas
  pagos -->|turno_id| turnos_caja
  pagos -->|intento_id| intentos_pago
  pagos -->|registrado_por| usuarios
  pagos_imputaciones -->|pago_parte_id| pagos_partes
  pagos_imputaciones -->|asignacion_id| cuentas_asignaciones
  pagos_partes -->|pago_id| pagos
  pagos_partes -->|metodo_id| metodos_pago
  propinas -->|pago_parte_id| pagos_partes
  propinas -->|beneficiario_id| usuarios
  traspasos_efectivo -->|turno_origen_id| turnos_caja
  traspasos_efectivo -->|turno_destino_id| turnos_caja
  traspasos_efectivo -->|autorizacion_id| autorizaciones_operativas
  traspasos_efectivo -->|entregado_por| usuarios
  traspasos_efectivo -->|recibido_por| usuarios
  turnos_caja -->|caja_id| cajas
  turnos_caja -->|autorizacion_cierre_id| autorizaciones_operativas
  turnos_caja -->|cajero_id| usuarios
  turnos_caja -->|cerrado_por| usuarios
```

## Documentos e impresión

```mermaid
flowchart LR
  documentos -->|cuenta_id| cuentas
  documentos -->|pago_id| pagos
  documentos -->|ajuste_id| ajustes_inventario
  documentos -->|recepcion_id| recepciones
  documentos -->|turno_id| turnos_caja
  documentos -->|emitido_por| usuarios
  documentos_detalle -->|documento_id| documentos
  intentos_impresion -->|trabajo_id| trabajos_impresion
  rutas_impresion -->|impresora_id| impresoras
  rutas_impresion -->|caja_id| cajas
  rutas_impresion -->|estacion_id| estaciones_cocina
  trabajos_impresion -->|impresora_id| impresoras
  trabajos_impresion -->|documento_id| documentos
  trabajos_impresion -->|comanda_id| comandas
  trabajos_impresion -->|reimpresion_de_id| trabajos_impresion
  trabajos_impresion -->|solicitado_por| usuarios
```

## Auditoría

```mermaid
flowchart LR
  auditoria_eventos -->|usuario_id| usuarios
  auditoria_eventos -->|sesion_id| sesiones_usuario
```
