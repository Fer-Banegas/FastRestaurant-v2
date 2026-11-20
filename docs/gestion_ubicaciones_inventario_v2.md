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

## Ficha y configuración de almacenaje — 30/10/2026

La gestión presenta cuadrícula con cabecera roja, búsqueda, ocho registros por página y vista de detalles dentro del modal. Cada ficha muestra ilustración SVG local del espacio, código, nombre, clase, referencia física, comentarios y modalidad. Las ilustraciones son representaciones del tipo, no fotografías del equipo del cliente. Tema oscuro y adaptación de formulario para tabletas y teléfonos; movimiento reducido respetado por los estilos generales.

Nomenclatura automática por sucursal y clase: AS (almacén seco), FR (freezer), RF (refrigerador), BD (bodega), CF (cámara fría), CO (cocina), ES (estante) y OT (otra). Secuencia desde 01, sin reutilizar códigos de ubicaciones inactivas; el número crece sin límite de dos dígitos. La vista previa orienta; el backend asigna el definitivo bajo bloqueo transaccional y restricción única. Cambiar clase actualiza el prefijo/código, conserva el UUID y los vínculos históricos y registra auditoría. No se editan manualmente códigos ni se eliminan ubicaciones.

Modalidades: bruto prioriza lb; porcionado prioriza oz para el peso individual y mantiene conteos de porciones; mixto conserva cajas, botes, sacos, unidades o peso según cada producto. Son valores iniciales de captura de **productos nuevos**, no conversiones de existencias ni producción automática. Los productos existentes mantienen ficha, presentación, unidad base y costos incluso al cambiar de ubicación. No se prohíben empaques o productos históricos por una preferencia nueva; no se confunde porción con onza. Cambiar la modalidad no repesa ni ajusta inventario.

Migración aditiva 006 añade `clase_almacenaje`, `modalidad_stock` y `comentarios` a `ubicaciones_inventario`; el tipo operativo anterior se conserva y las clases específicas se relacionan con él. Estructura promovida a test/dev, sin copiar datos. El valor predeterminado mixto preserva instalaciones anteriores.

Semilla manual 009, ejecutada solo en test: Almacén / Secos AS 01 (mixto), Cocina Principal CO 01 (mixto), Freezer 1 FR 01 (bruto), Refrigerador 1 RF 01 (porcionado). Se conserva el inventario porcionado preexistente del almacén, las cajas/sacos futuros se registran como productos/presentaciones correspondientes. No ejecutar la semilla al arrancar ni en dev. Verifica igualdad exacta de saldos/reservas antes y después y usa la operación auditada del repositorio.

El mismo permiso `inventario.ubicaciones.gestionar` autoriza alta, edición de configuración e inactivación exclusivamente en test. La edición exige fecha de actualización esperada y rechaza cambios concurrentes. El cierre conserva sus bloqueos y exige traslado físico confirmado cuando corresponda; no se alteró esa regla. Pruebas de backend con rollback cubren códigos secuenciales, edición/reintento, concurrencia y conservación de saldos, además de los controles anteriores de cierre/recepción.

### Selector visual y autoría de creación

Las flechas laterales y «Cambiar tipo» recorren las ocho clases en ambos sentidos y actualizan el mismo valor del combobox. Elegir desde el combobox actualiza la ilustración y descripción. La transición de giro dura aproximadamente 360 ms entre salida/entrada y respeta `prefers-reduced-motion`; no hay avance automático. Cambiar el tipo no guarda hasta confirmar el formulario.

Debajo de Uso del inventario se explica bruto (lb y materias primas a granel), porcionado (peso individual en oz y conteo por porciones) o mixto (presentaciones diversas). Cada clase incluye una explicación orientativa de su uso; no acredita condiciones de conservación del equipo.

La ficha muestra `creado_en` de la ubicación y el nombre del usuario vinculado al primer evento INSERT de `auditoria_eventos`, filtrado por empresa/sucursal. Las cargas de sistema se identifican como tales y la falta de autoría se muestra como «No registrado»; no se inventa un creador histórico. Durante un alta se muestra el usuario de la sesión y «Se registrará al guardar»; la hora definitiva la asigna PostgreSQL al confirmar, no el navegador. Editar la ficha no modifica su creación. No se añaden columnas ni se ejecutan migraciones para esta mejora.

Ajuste posterior de la ficha: se retira «Cambiar tipo» y el combobox de clase. Las flechas son el selector visual; el campo de texto de solo lectura «Tipo de almacenaje» refleja la clase seleccionada. «Uso del inventario» se renombra «Tipo de inventario». Código, tipo de almacenaje y tipo de inventario comparten altura de 44 px. Se compactan espacios de la ficha y del bloque ilustrado, conservando descripciones, autoría, temas y adaptación móvil. Sin cambios de datos ni backend.

### Unidad preferida y ayudas de captura — 01/11/2026

El ejemplo de nombre cambia según la clase elegida desde el carrusel (Freezer 2, Bodega patio, Almacén seco 1, etc.), sin sustituir un nombre ya escrito. Código es un campo deshabilitado y matizado: se calcula para vista previa y se asigna definitivamente en backend bajo bloqueo y restricción única. Los nombres vacíos o con solo espacios se rechazan en interfaz y servidor; este último también rechaza caracteres de control y unidades no admitidas.

La ficha añade «Unidad de pesaje preferida»: automática, lb, oz, kg o g. Migración aditiva 007 añade `unidad_pesaje_preferida` nullable con CHECK a `ubicaciones_inventario`; aplicada en test y promovida a dev sin copiar datos. NULL conserva el comportamiento previo: lb para bruto, oz para porcionado, según producto para mixto. La opción explícita se guarda mediante el mismo permiso y control de concurrencia, se audita y participa en la comparación de reintentos.

La preferencia se propone al capturar nuevos productos a granel o porcionados, también al definir su presentación. No convierte productos existentes ni cantidades/costos, ni define el tamaño de una porción, ni transforma una caja en libras. El contenido y la presentación concretos se completan al recibir. En modalidad mixta los empaques conservan su unidad de presentación y el contenido declarado.

### Unidades según modalidad y configuración mixta

La selección ocupa una columna del formulario, del mismo ancho que Tipo de almacenaje. En bruto ofrece lb/kg; en porcionado oz/g/unidad. «Unidad» significa conteo, nunca una equivalencia de masa. En mixto hay dos selectores contiguos: «Unidades preferidas · bruto» (lb/kg) y «Unidades preferidas · porcionado» (oz/g/unidad). En teléfonos se apilan para conservar legibilidad. Al cambiar modalidad se descartan de la captura las selecciones incompatibles; la configuración solo se guarda al confirmar. La opción predeterminada conserva lb u oz según el lado correspondiente.

Se elimina el aviso inferior redundante. Migración 008 añade `unidad_porcionado_preferida` y reemplaza la restricción de la preferencia primaria por reglas coherentes con la modalidad; no elimina datos ni columnas. Las preferencias persistidas se inspeccionaron antes de aplicar: ninguna selección explícita incompatible. Ambas bases tienen la misma estructura e historial. La API valida las dos unidades, las compara para reintentos y las audita con la configuración. Los ingresos nuevos en zonas mixtas proponen la primera unidad para granel y la segunda para el peso de porciones; cajas, sacos y productos existentes mantienen su presentación. No se generan movimientos ni conversiones por configurar la ubicación.

El carrusel incorpora ocho indicadores de posición debajo del nombre del tipo: el activo se alarga y se colorea de rojo. Las flechas y la selección directa de un indicador actualizan la misma clase y conservan las transiciones. Los indicadores admiten teclado y exponen `aria-current`; se respeta movimiento reducido. Las flechas de los selectores del formulario se dibujan con margen interior de 14 px sin cambiar sus opciones ni funcionamiento nativo.


### Protección de configuración después de la primera carga

Desde el 19/11/2026, una ubicación sin registros de existencias conserva la edición completa. Cuando ya tiene posiciones de inventario, incluso si después llegan a saldo cero, solo se permite modificar su nombre. Se conservan clase/código, conservación, modalidad, preferencias de unidad, referencia física y comentarios. La ficha mantiene su ilustración y campos, con los controles protegidos deshabilitados. Un borrador local de recepción todavía no confirmado no constituye una carga registrada.

La API comunica `configuration_locked` desde las posiciones persistidas y vuelve a comprobarlas bajo el bloqueo transaccional compartido con recepciones al guardar. Rechaza cambios de configuración con 409, preserva concurrencia, auditoría e idempotencia y no modifica existencias ni permisos. Aplica por igual a bruto, porcionado y mixto, sin migraciones ni escrituras de datos históricos.
