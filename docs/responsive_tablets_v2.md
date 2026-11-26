# Adaptación de pantallas a tabletas

La capa compartida `frontend/app/assets/css/responsive.css`, cargada después del tema oscuro, adapta navegación, dashboard, pedidos, mesas, inventario, reportes, usuarios y configuración. No cambia datos, permisos ni operaciones.

En tabletas conserva columnas y filas de escritorio donde existe espacio útil, con tamaños y separaciones fluidos según el ancho del área de trabajo. No aplica zoom global. Los teléfonos mantienen una composición específica. Las tablas que requieren más ancho desplazan solo su contenido; no se fuerza texto ilegible para eliminar todo desplazamiento.

La ventana de ingreso aprovecha el viewport, mantiene accesible el cierre y compacta los espacios en pantallas de poca altura. Fecha y factura quedan alineadas. La tabla de recepción conserva filas continuas y sus campos adicionales.

Los controles en dispositivos táctiles conservan una altura mínima de 44 px. Se respeta la preferencia de movimiento reducido y se mantienen los colores del tema existente.

Validación: compilación Nuxt; comprobaciones automatizadas de desbordamiento en rutas principales a 390, 768, 1024, 1280 y 1920 px; revisión visual de capturas de tableta; prueba del ingreso emergente entre 320 y 1920 px, conservación del borrador y desplazamiento contenido. Los datos y respuestas de API de las pruebas de interfaz se interceptan: no registran inventario. La validación de navegador se realizó en Chromium; queda pendiente comprobar los equipos físicos y Safari de las tabletas del comercio.

### Legibilidad del sidebar en tabletas (21/11/2026)

En pantallas táctiles con ambos ejes de al menos 600 px, el sidebar fijo y el menú desplegable usan títulos de 17 px y subopciones de 16 px; textos secundarios de 14 px e iconos proporcionados. Los controles conservan al menos 44 px de altura y el menú mantiene desplazamiento vertical. La regla contempla ambas orientaciones y no modifica teléfonos con lado corto menor de 600 px ni el escritorio con puntero fino.

### Nuevo platillo en tablet

Por corrección posterior del propietario, el diálogo conserva una columna también en tablet, con el mismo orden de campos que móvil y todos los insumos visibles sin paginación. Tablet mantiene controles de 44 px y texto de 15–16 px. Los colores corregidos de los campos en modo oscuro se comparten ahora con móvil y escritorio. Se conserva el desplazamiento del diálogo para acceder a todo el contenido, sin recortes.
