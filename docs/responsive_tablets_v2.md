# Adaptación de pantallas a tabletas

La capa compartida `frontend/app/assets/css/responsive.css`, cargada después del tema oscuro, adapta navegación, dashboard, pedidos, mesas, inventario, reportes, usuarios y configuración. No cambia datos, permisos ni operaciones.

En tabletas conserva columnas y filas de escritorio donde existe espacio útil, con tamaños y separaciones fluidos según el ancho del área de trabajo. No aplica zoom global. Los teléfonos mantienen una composición específica. Las tablas que requieren más ancho desplazan solo su contenido; no se fuerza texto ilegible para eliminar todo desplazamiento.

La ventana de ingreso aprovecha el viewport, mantiene accesible el cierre y compacta los espacios en pantallas de poca altura. Fecha y factura quedan alineadas. La tabla de recepción conserva filas continuas y sus campos adicionales.

Los controles en dispositivos táctiles conservan una altura mínima de 44 px. Se respeta la preferencia de movimiento reducido y se mantienen los colores del tema existente.

Validación: compilación Nuxt; comprobaciones automatizadas de desbordamiento en rutas principales a 390, 768, 1024, 1280 y 1920 px; revisión visual de capturas de tableta; prueba del ingreso emergente entre 320 y 1920 px, conservación del borrador y desplazamiento contenido. Los datos y respuestas de API de las pruebas de interfaz se interceptan: no registran inventario. La validación de navegador se realizó en Chromium; queda pendiente comprobar los equipos físicos y Safari de las tabletas del comercio.
