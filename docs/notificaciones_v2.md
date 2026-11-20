# Notificaciones de inventario

El centro `/notificaciones`, la campana y la opción del sidebar presentan alertas actuales de stock bajo. Requieren el permiso efectivo `inventario.ver`; la API `/api/inventario/notificaciones` exige sesión y filtra empresa/sucursal exclusivamente desde ella.

Se reutiliza la consulta de saldos del resumen/detalle: disponible positivo menor o igual al mínimo se clasifica como bajo. Solo se incluyen insumos con posición de inventario en ubicaciones activas finales. Una alerta por insumo/ubicación, sin duplicar lotes ni mezclar cantidades de unidades diferentes. No se escriben movimientos, permisos ni registros de notificación. Son alertas vigentes, sin historial ni marcado de lectura; al recuperar el stock dejan de aparecer.

La campana muestra el número total de alertas y abre una lista desplegable de hasta cinco, con cierre al pulsar fuera o Escape. Cada elemento abre el producto en su ubicación y el pie «Ver todas las notificaciones» lleva al centro completo. El panel flota sin alterar la disposición de la pantalla, se ajusta al ancho disponible y tiene estilos claros/oscuros. La pantalla permite buscar por insumo/código/ubicación, actualizar y abrir el detalle con el insumo y estado filtrados, conservando la modalidad. Se consulta al navegar, recuperar el foco y cada minuto con la pantalla visible. Los errores se muestran en el centro, sin presentar una consulta fallida como confirmación de inventario sano. Se conserva la interfaz clara/oscura y la adaptación móvil.

Verificación: build de Nuxt y prueba de solo lectura `backend/tests/inventory-notifications.test.js`, que compara alertas con resumen/detalle y comprueba aislamiento de empresa/sucursal en test.
