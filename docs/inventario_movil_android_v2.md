# Inventario móvil Android

## Implementación del 09/11/2026

La app Flutter incorpora un módulo **integrado con la web mediante Android WebView**, no un conjunto de formularios nuevos en widgets Flutter. Reutiliza las pantallas Nuxt adaptables y sus llamadas a la misma API. Esta elección evita duplicar reglas, formularios, concurrencia, idempotencia y distinciones entre operaciones reales y vistas previas mientras se incorpora el módulo completo al móvil.

No se modificaron backend, base de datos, permisos, dependencias o versiones. La instalación de desarrollo necesita web, backend y PostgreSQL encendidos. No es un cliente independiente del servidor web. Funciona por LAN sin WAN cuando esos servicios y los recursos locales están disponibles; sin LAN no permite confirmar operaciones. iOS requiere su propia integración posterior y no se declara soportado por este visor.

## Entradas y pantallas incluidas

Desde el menú Flutter: Inventario, Insumos y Proveedores, sujetos a `inventario.ver` vigente.

Las pantallas y formularios proceden de `frontend/app/pages/inventario/` y `frontend/app/components/inventario/`:

- Resumen, estados de stock, vencimientos, ubicaciones agrupadas por modalidad.
- Detalle por ubicación, productos, filtros y disponibilidad real.
- Gestión de ubicaciones: listado, nueva ficha, edición, cierre y traslado de cierre con las confirmaciones/bloqueos existentes.
- Catálogo de insumos: categorías/modalidades, búsqueda, ficha, alta y edición.
- Proveedores y contactos: filtros, alta, detalle, edición e inactivación.
- Ingreso por ubicación/general: formulario, revisión, confirmación real, resultado, adjuntos y comprobante, según permiso de recepción.
- Historial de ingresos, detalle y reportes.
- Salidas/traslados disponibles en la web actual, con su permiso y confirmaciones existentes. Las acciones que allí siguen siendo vista previa conservan esa condición.
- Rutas históricas de carga, nuevo insumo de maqueta, presentaciones, descuento y resultado: conservan los mismos límites de la web; no se convierten en operaciones reales por estar dentro del visor.

No se añaden operaciones ni permisos por la imagen. Los cambios web en curso del propietario se consumen tal como están, sin sobrescribirlos ni certificar su lógica como parte de esta entrega.

## Archivos y organización

- `mobile/lib/modulos/inventario/inventario_integrado.dart`: verifica sesión/permiso e invoca el visor Android.
- `mobile/lib/compartido/conexion/cliente_api.dart`: entrega la cookie únicamente a esta integración del mismo origen, sin URL ni logs.
- `mobile/android/app/src/main/kotlin/com/example/mobile/InventarioActivity.kt`: contenedor, navegación, seguridad de origen, adjuntos, descargas y diálogo de impresión.
- `MainActivity.kt`: canal de apertura y retorno a Flutter.
- `pantalla_dashboard.dart`: entradas habilitadas y actualización al regresar.

## Sesión, red y navegación

Usar `API_BASE_URL` con el proxy web existente (por ejemplo, el archivo de emulador apunta al origen del servidor Nuxt). Si se proporciona `WEB_BASE_URL`, debe coincidir exactamente con ese origen; no se comparte la cookie con otro servidor/puerto. Se verifica `/api/auth/me` antes de abrir. La API continúa autorizando cada consulta/escritura y el backend determina empresa/sucursal.

El visor no exportado recibe una cookie HttpOnly de sesión, la instala en el origen validado, elimina el token de los extras y limpia la cookie al cerrar. No guarda contraseñas. No permite recursos HTTP de otros orígenes, certificados inválidos, contenido mixto ni acceso `file://`. Los enlaces de otros módulos devuelven al usuario a la app o informan del límite. El gesto o botón Atrás de Android conserva el aviso de salida; las operaciones solo están confirmadas si el servidor responde. No se recarga automáticamente un formulario.

Los borradores de recepción siguen el almacenamiento por usuario/sucursal y caducidad de la web. No se duplica el borrador en Dart ni se sincronizan escrituras desconectadas.

## Adjuntos, reportes e impresión

El selector de documentos de Android permite elegir adjuntos; el backend mantiene las validaciones de tipo, firma y tamaño. Los PDF/XLSX generados en el navegador se entregan al selector de destino de Android para que el usuario elija dónde guardar. No se usan permisos amplios de almacenamiento. La impresión requiere confirmación y abre el diálogo del sistema en A4 vertical; no configura impresoras, drivers ni envío directo. Compartir un archivo puede conservar el fallback web de descargarlo y adjuntarlo manualmente; no se afirma integración nativa con WhatsApp.

## Validación y límites

- Identidad de PostgreSQL verificada en lectura: `fastrestaurant_v2_test`, `fastrestaurant_v2_app`.
- APK debug compilada e instalada en Android 16.
- Navegación autenticada comprobada en resumen, historial de ingresos, gestión/nueva ubicación, catálogo/nuevo insumo y proveedores.
- PDF de historial guardado mediante selector Android y cabecera `%PDF-` comprobada.
- Confirmación de impresión abierta sin enviar a una impresora.
- Pruebas de Flutter cubren permiso vigente y rutas de entrada permitidas, además de las verificaciones existentes de sesión, dashboard y login.
- No se confirmaron altas, ediciones, recepciones, salidas ni movimientos durante las pruebas. La equivalencia de estos flujos procede de reutilizar la implementación web, no de repetir escrituras de inventario.
- Pendientes: teléfono físico, prueba sin WAN, validación final de impresora/PDF del sistema y etapa iOS. No es una migración completa de Inventario a widgets nativos Flutter.

### Aviso de salida con la estética de FastRestaurant

La confirmación de salida conserva texto y acciones. Usa un diálogo nativo con panel redondeado, borde discreto, tipografía sans-serif, botón rojo y acción secundaria delineada. Consulta el tema actual del módulo para aplicar modo claro/oscuro y permite desplazar el contenido cuando la altura disponible es reducida. Implementación visual en `DialogoConfirmacion.kt`, invocada desde `InventarioActivity.kt`; no cambia registros, borradores ni navegación.


### Navegación del teléfono

Se elimina la barra nativa adicional «‹ App / Inventario / actualizar». El módulo conserva su cabecera y controles propios; la navegación hacia atrás usa el gesto o botón de Android, con confirmación al salir. Se conservan los márgenes de las barras del sistema. Si falla la carga, tocar el aviso de error permite reintentar.

### Ingreso móvil por producto

El ingreso de recepción ahora usa fichas verticales y tarjetas hasta 600 px, incluida su revisión. Comparte filas, validaciones y confirmación real con la tabla de escritorio, sin otro endpoint ni almacenamiento móvil independiente. Detalle en `registro_recepciones_inventario_v2.md`, sección «Captura por fichas en teléfonos».
