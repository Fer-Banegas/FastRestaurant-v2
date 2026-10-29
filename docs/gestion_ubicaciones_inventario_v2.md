# Gestión de ubicaciones e indicadores de inventario

## Alcance autorizado

Gestión real exclusivamente en `fastrestaurant_v2_test`, por el administrador de pruebas con permiso efectivo `inventario.ubicaciones.gestionar`. Alta de ubicaciones hoja e inactivación; sin eliminación de registros, cambios de credenciales ni modificaciones de esquema. La semilla manual `008_permiso_ubicaciones_test.mjs` habilita el permiso solo para ese administrador. Dev conserva su estructura y datos.

## Interfaz

Los indicadores muestran título destacado arriba y cantidad debajo. Cada indicador abre un listado real de productos por estado; los números de cada ubicación abren el mismo listado limitado a esa zona. Se conserva la definición vigente de disponible y clasificación. Cada fila representa producto/ubicación, por lo que el mismo producto en varias zonas aparece varias veces. Los listados permiten buscar y no editar saldos.

Gestionar ubicaciones permite crear nombre, código único por sucursal, tipo y descripción física, y consultar activas/inactivas. Se mantienen seis tarjetas por página y tres por fila donde existe espacio suficiente.

## Inactivación segura

La revisión muestra las existencias físicas por producto y lote y exige motivo. Si hay saldo, el usuario selecciona otro destino activo de la misma sucursal y confirma explícitamente que el inventario fue movido y recibido físicamente. No confirma recepción por defecto ni aplica mermas, ajustes o diferencias. Se traslada todo el saldo, conservando unidad, presentación, lote y costo. No se modifica la ficha del producto ni se convierten porciones o empaques.

El backend vuelve a comprobar permiso, ámbito, destino y huella de id/versión/cantidad/reservado. Bloquea reservas positivas, conteos abiertos, ajustes pendientes, sububicaciones y traslados pendientes. Los cambios concurrentes requieren actualizar y revisar. La recepción de compras y el cierre comparten bloqueo transaccional por empresa.

Traslado completo e inactivación se confirman en una transacción corta. Se registran `traslados`, detalles, despachos y recepciones, cuatro movimientos por existencia y versiones de saldo. La custodia técnica de tránsito se crea solo si hace falta; queda con saldo cero al finalizar y no aparece como almacén operativo. Se conservan responsables, fechas y auditoría existente. El traslado es interno y completo, no un ajuste; no implementa excepciones de faltantes ni flujos entre sucursales.

Reintentos de altas conservan el mismo identificador de operación. Traslados confirmados rechazan reutilización de la clave con datos diferentes y devuelven el resultado previo al repetirla. La inactivación vacía repetida informa que ya está inactiva, sin nuevos movimientos. Ningún cierre elimina existencias históricas ni políticas de mínimo; las políticas del destino son independientes y no se copian automáticamente.

## Validación

Pruebas PostgreSQL con rollback: alta idempotente, permiso, cierre vacío, conservación de cantidades por producto/lote, cuatro movimientos, reintento, huella obsoleta, confirmación física, reservas y destino ajeno. Regresión de recepciones. Compilación Nuxt y prueba de navegador con API interceptada para listados, formularios, confirmación explícita y distintos anchos. Verificación real de login, permiso y GET de gestión. No se dejan altas ni traslados de prueba: solo persiste la asignación autorizada del permiso.

## Listados por estado y documentos

El modal muestra 20 registros por página, cuadrícula blanca con encabezados rojos, stock mínimo y cantidades con unidad correcta (conteos porcionados se identifican como porciones, separados del peso unitario). La búsqueda afecta a toda la selección. PDF, XLSX, impresión y compartir usan todos los registros filtrados, independientemente de la página visible. No generan órdenes de compra ni cambian saldos.

PDF e impresión incluyen logotipo local, título, descripción del criterio, empresa/sucursal, fecha de consulta y generación, usuario autenticado y filtros. El PDF repite cabeceras y numera páginas. XLSX usa texto literal para datos externos y evita fórmulas interpretadas desde nombres/códigos. La consulta tiene su propio momento de corte: puede cambiar el inventario después de generarse.

Compartir prepara un PDF completo. La hoja nativa de compartir archivos se ofrece solo si el navegador la soporta; en conexiones LAN por HTTP puede no estar disponible. WhatsApp abre la selección/envío del usuario, nunca envía automáticamente. El enlace permite texto prellenado; no adjunta archivos automáticamente. Se descarga el PDF completo para adjuntarlo manualmente cuando sea necesario. En listados largos se usa un mensaje breve y el documento completo, sin intentar meter todo en una URL. WhatsApp necesita internet; generar PDF/XLSX e imprimir no requieren salida a internet.

Referencia oficial para enlaces de WhatsApp: https://faq.whatsapp.com/5913398998672934/ . No se integra WhatsApp Business API ni se almacenan destinatarios.

El aviso `mod.default` corresponde a carga de módulos JavaScript, no a integridad PostgreSQL. Se hicieron explícitas las importaciones de los modales y se separó la caché de validación de producción (`NUXT_BUILD_DIR=.nuxt-validation`) de `.nuxt`, utilizada por el servidor de desarrollo activo. La captura por sí sola no identifica el origen exacto en Safari; si persiste tras recargar, se requiere la traza de consola. Las pruebas de navegador de apertura/exportación terminaron sin errores de módulos.

### Ajuste de presentación y compartir PDF (29/10/2026)

El listado adapta sus filas y cuadrícula al tema oscuro sin afectar los documentos imprimibles. Compartir abre un menú anclado debajo del botón, con transición breve y respeto a movimiento reducido, cierre con Escape y clic exterior. No mueve la tabla.

Se retira el enlace `wa.me` que prellenaba el listado en texto. La acción WhatsApp usa compartir archivos nativo cuando está disponible: entrega el PDF completo y únicamente `FastRestaurant — <título>` seguido de la descripción visible. El usuario elige WhatsApp y destinatario en la hoja del dispositivo; el sitio no puede forzar una aplicación concreta. En conexiones HTTP o navegadores sin esa capacidad, la acción descarga el PDF y explica que debe adjuntarse manualmente. El menú también ofrece Descargar PDF y Copiar texto breve. No se sustituye el documento por un envío solo de texto ni se simula que WhatsApp lo adjuntó. No se realizan envíos durante las pruebas.

Validación con capacidad nativa simulada: payload contiene archivo PDF no vacío y texto breve exacto; alternativa sin capacidad descarga PDF; menú no desplaza la tabla y no sale del viewport entre 390 y 1440 px; Escape cierra solo el menú. Revisión visual en modo oscuro y compilación Nuxt. La integración de envío final se verifica en el dispositivo del usuario.

Corrección posterior de Compartir: WhatsApp ya no descarga el PDF como sustituto. La opción se deshabilita con explicación si `navigator.canShare({files})` no acepta el documento; Descargar PDF es una acción separada y explícita. Con soporte, se entrega archivo y texto breve a la hoja nativa, donde el usuario elige WhatsApp. HTTPS de confianza es necesario para compartir desde una IP LAN y no garantiza por sí solo soporte del navegador ni presencia de WhatsApp como destino. No se configuró HTTPS ni se instalaron certificados en esta entrega.
