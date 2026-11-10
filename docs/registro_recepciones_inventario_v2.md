# Ingreso real de inventario en test

Autorizado expresamente por el propietario el 28/10/2026. Web: `/inventario/ingresar` y `/inventario/cargar-zona?ubicacion=…`. Una fila inicial; añadir/quitar filas (hasta 30 por recepción). Tabla blanca con desplazamiento horizontal accesible dentro del panel, sin desbordar la página. El formulario clásico `/inventario/cargar` conserva su alcance de vista previa y sus descargas anteriores.

## Captura y confirmación

Datos de recepción: fecha comercial en la zona de Honduras, documento/factura y observaciones. Responsable, empresa, sucursal y momento de registro proceden del servidor/sesión, no de campos editables del cliente.

Por fila: código interno, nombre, categoría, tipo (materia prima/preparado recibido/reventa), presentación, contenido por presentación y unidad (lb, oz de masa, kg, g, L, ml, unidades), cantidad recibida, costo por presentación, subtotal, mínimo opcional en unidades del contenido, ubicación hoja, proveedor, lote, perecedero, fabricación, vencimiento o justificación de ausencia, temperatura recibida opcional, condición del empaque y observaciones/alérgenos declarados. Las presentaciones de caja/bote/saco/arroba se reciben como empaques completos; granel lleva contenido 1. Arroba definida por el propietario: 25 lb. No inferir igual contenido para todas las cajas o botes.

Revisar muestra una instantánea. Solo **Confirmar y registrar inventario** ejecuta el POST; no guarda al escribir. El formulario conserva datos en memoria mientras está abierto, no almacena un borrador en el navegador. Al recibir confirmación se muestra el folio real del servidor; ante pérdida de respuesta se reutiliza la clave de operación para consultar/repetir el resultado sin duplicarlo. Después de confirmar, iniciar otra recepción crea una operación distinta.

## Seguridad y transacción

`POST /api/inventario/recepciones`: cookie de sesión vigente, intención de navegador, `inventario.ver` y permiso específico `inventario.recibir`, validado otra vez dentro de la transacción. Semilla manual 007 concede este último solo al administrador de pruebas en test; no se asigna automáticamente al arrancar ni a mesero/cajero ni a dev. La operación comprueba base y usuario; rechaza destinos diferentes de `fastrestaurant_v2_test` / `fastrestaurant_v2_app` aunque exista sesión.

Validación duplicada en servidor: ámbito, cantidades decimales, presentación, fechas, condición y códigos. Máximo 30 filas y 128 KiB. No se aceptan empaques dañados por este flujo ni fechas vencidas en la recepción; no hay tolerancias de temperatura inventadas. La ausencia de vencimiento exige justificación y no equivale a certificación de inocuidad.

Una transacción corta crea los catálogos que falten, enlaza proveedor/producto, crea lotes y existencias, recepción/detalles, movimientos y saldo/versión, y confirma restricciones diferibles. Auditoría en la misma transacción. Clave UUID y hash de solicitud protegen idempotencia; datos distintos con la misma clave se rechazan. Bloqueo transaccional por empresa serializa las recepciones concurrentes de este endpoint. Un fallo revierte la operación completa.

No sobrescribe fichas existentes con otro contenido/unidad ni cambia mínimos existentes distintos. Un lote ya registrado para ese producto se rechaza: ampliar/reutilizar lotes existentes requiere un flujo posterior explícito. Los productos históricos sin presentación configurada se reabastecen seleccionando su ID y manteniendo su unidad base original; no se infiere un nuevo contenido ni se reinterpreta su saldo porcionado. La nueva ficha usa como unidad base el empaque (o la unidad física para granel); el costo por presentación coincide con esa base. El mínimo capturado en contenido se convierte a empaques con NUMERIC. La cantidad recibida de paquetes no es el total de su contenido.

No implementa traslados a cocina, apertura de empaques, producción interna, descuentos/ajustes, impuestos de compra, fiscalidad ni valoración FIFO/FEFO. No hay dependencia de impresión. Las operaciones existentes de rebaja siguen en vista previa y requieren supervisor distinto cuando se implementen.

## Persistencia y estructura

| Información | Tabla |
|---|---|
| Producto, categoría, unidad base y presentación/contenido | `insumos`, `categorias_insumos`, `unidades_medida` |
| Proveedor y vinculación de producto | `proveedores`, `insumos_proveedores` |
| Lote, fabricación, vencimiento y costo base | `lotes_insumos` |
| Encabezado, fecha comercial, documento, clave/hash | `recepciones` |
| Cantidad, costo, temperatura, condición, excepción de vencimiento y presentación sellada | `recepciones_detalle` |
| Cantidad por ubicación/lote y versión | `existencias` |
| Mínimo por producto/ubicación | `politicas_stock` |
| Entrada trazable, responsable y fechas | `movimientos_inventario`, `auditoria_eventos` |

Migraciones aditivas 004 y 005 aplicadas primero en test y después en dev. Sin borrar ni cambiar saldos previos: 93 tablas, 386 FK y cinco migraciones equivalentes al finalizar. Nuevos campos de presentación opcionales conservan compatibilidad histórica. Datos de prueba, permiso y recepciones no se promueven a dev.

## Referencias de buenas prácticas

- [Codex FAO/OMS, Principios generales de higiene de los alimentos, CXC 1-1969, sección 13.2.8](https://www.fao.org/fao-who-codexalimentarius/sh-proxy/it/?lnk=1&url=https%3A%2F%2Fworkspace.fao.org%2Fsites%2Fcodex%2FStandards%2FCXC+1-1969%2FCXC_001e.pdf): documentar proveedor, recepción y cantidades; revisar empaque, fechas y temperatura cuando corresponda. Se aplican como criterios de captura, sin inventar límites sanitarios.
- [FDA, Traceability Lot Code](https://www.fda.gov/food/food-safety-modernization-act-fsma/traceability-lot-code): conservar vínculo entre el lote y los registros que permiten identificar su procedencia. Referencia técnica de trazabilidad; no se presenta como legislación automáticamente aplicable a Honduras ni como certificación de cumplimiento.

## Verificación

Pruebas transaccionales en test con ROLLBACK: ingreso de dos arrobas, costo, vencimiento, mínimo, un movimiento por detalle, repetición idempotente, conflicto de clave, rechazo sin permiso/fuera de ámbito y reversión completa tras fallo en una fila posterior. Pruebas de lectura conservan aislamiento por empresa/sucursal. Prueba de interfaz con respuestas interceptadas: fila inicial vacía, filas adicionales, eliminación, revisión/confirmación, validaciones, 2 arrobas = 50 lb, tema oscuro y tabla blanca, scroll contenido en 320/390/768/1440. Compilación Nuxt.

El validador histórico `validate.mjs` exige tablas vacías de negocio y se detiene por la auditoría existente (408 registros al intentarlo); no se borraron datos para ejecutarlo. Esta entrega usa pruebas dirigidas con rollback y `migrate.mjs verify`. Las pruebas no dejaron recepciones ni artículos artificiales persistidos; sí permanecen las migraciones y el permiso autorizado. El administrador puede registrar sus datos reales de prueba desde el formulario.

## Captura compacta y reabastecimiento

Trece columnas principales: código, nombre/selección, categoría, presentación, ubicación, inventario actual, a ingresar, inventario nuevo, costo unitario, subtotal, proveedor, vencimiento y detalles. Los encabezados son rojos con texto blanco. Código y nombre permanecen fijos durante el scroll; en escritorio amplio caben las trece columnas. Detalles abre en la misma fila los campos adicionales, con identidad visible y observaciones de al menos 120 px. Ningún campo de lote/inspección se elimina.

La fila inicial permite buscar un insumo existente por nombre/código. `GET /api/inventario/catalogo-recepcion` exige permisos de lectura/recepción: devuelve el catálogo de la empresa y saldos físicos por ubicación de la sucursal activa. Al elegir, se completan código/nombre/categoría/presentación y el foco pasa a cantidad. Los saldos se recalculan al cambiar ubicación. La proyección incluye las filas del mismo producto/ubicación de la recepción, y es orientativa hasta confirmar. No se envía el saldo mostrado como autoridad al backend.

Ingresar nuevo insumo añade una fila vacía en modo alta; Reabastecer otro insumo añade una fila de selección. Las fichas existentes quedan bloqueadas para edición y el backend resuelve de nuevo producto/unidad/categoría/presentación por ID y empresa dentro de la transacción, ignorando alteraciones de esos campos enviadas por el cliente. Conserva mínimos existentes. Cada recepción crea un lote nuevo y su existencia/movimiento, sumándose al saldo total del producto sin duplicar su ficha; lotes ya registrados se siguen rechazando.

Validación adicional con rollback: reabastecimiento sobre un artículo existente, sin incremento del número de fichas, misma unidad/código/presentación y saldo agregado correcto. Navegador con respuestas interceptadas: autocompletado, foco, 180 + 20 = 200, fila nueva vacía, trece encabezados y sin scroll de tabla a 1920 px; tamaños 320–1920 sin desbordamiento de página. No se requirieron nuevas migraciones ni se modificaron saldos persistentes en las pruebas.

## Compactación y precio por libra

Filas principales y controles compactos de escritorio (fila verificada menor a 68 px; controles de 30 px), sin afectar los paneles de detalle ni las observaciones amplias. En táctiles se conservan controles de 44 px. Unidades junto a las cantidades/precios. Se retira el aviso superior «Registro en test», conservando la restricción efectiva de destino en el backend, la auditoría y la confirmación explícita. No se elimina historial de auditoría ni chats.

Botones: Ingresar nuevo producto añade una fila para reabastecer; Registrar nuevo insumo añade una ficha nueva vacía. Para granel de masa el precio introducido es por libra. La cantidad sigue en la unidad base original visible: kg, g, oz o lb. Backend convierte el precio por libra a costo base usando NUMERIC y la libra de 453.59237 g; redondea a seis decimales y conserva precio/unidad introducidos en `presentacion_snapshot`. Subtotales de interfaz usan BigInt con el mismo redondeo. Ejemplo: L 100/lb equivale a L 220.462262/kg, y 2 kg estiman L 440.92. Para cajas, botes, sacos, arrobas y porciones el costo permanece por presentación; no se mezclan costos por empaque con costos por libra. Clientes anteriores sin `costoUnidad` mantienen precio por unidad base.

Pruebas con rollback: entrada en unidad histórica KG con precio por lb, conservación de cantidad/unidad, costo base correcto y precio original en snapshot. Verificación visual adicional de altura de fila, encabezados y unidades inline. Sin migraciones ni cambios de saldos persistentes por estas pruebas.

### Ajuste de controles de captura

Selección de insumo mediante combobox nativo con código/nombre; conserva autocompletado y foco en cantidad. Acciones inferiores apiladas: botón rojo de 44 px con símbolo + blanco (nombre accesible Ingresar nuevo producto), seguido de Registrar nuevo insumo. Total estimado a la derecha de esa misma sección, separado del botón de revisión. Fecha y documento de 48 px de altura y mitad del ancho anterior en escritorio; adaptación a ancho completo en teléfono. Prueba de navegador valida selección, foco, geometría sin superposición, posición del total y anchos 320–1920; compilación correcta. Sin cambios de backend ni datos.

## Inicio de inventario: historial y captura emergente

La página `/inventario` muestra las 20 recepciones más recientes de la sucursal activa mediante `GET /api/inventario/recepciones`, protegido por sesión y `inventario.ver`. Consulta de solo lectura: folio/documento, fecha/hora de registro, responsable, ubicaciones, productos distintos, total recibido calculado con NUMERIC y estado. Orden por recepción descendente con desempate por ID; búsqueda local sobre ese conjunto. No se mezclan cantidades de unidades incompatibles. El total representa cantidad recibida por costo base, no el valor actual del almacén.

Ingresar inventario abre un dialog de casi todo el viewport, independiente del ancho ocupado por el sidebar. La misma captura reutilizable se incrusta sin crear otro layout/sidebar, conserva datos al cerrar/reabrir en la misma visita y bloquea el cierre exterior durante envío. El diálogo de confirmación permanece por encima. Confirmar refresca historial y estadísticas. Las rutas directas existentes se conservan. Los botones de ingreso de las tarjetas abren la misma ventana con ubicación preseleccionada.

En escritorio amplio las 13 columnas se distribuyen en todo el modal. Por decisión posterior del propietario, en anchos menores se conserva cada producto en una sola fila con encabezados visibles: anchos compactos y desplazamiento horizontal exclusivamente dentro de la tabla. Código y nombre permanecen fijos. El desplazamiento vertical permanece disponible para registros extensos y teclado móvil. Detalles conserva campos secundarios de la fila sin convertir el registro en tarjetas.

Dar de baja inventario abre una selección de ubicación hacia la solicitud de vista previa existente. No implementa bajas reales ni omite la aprobación de supervisor distinto del solicitante. No se modificó el esquema ni se crearon recepciones de relleno. Pruebas con rollback verifican importes de historial y aislamiento de empresa/sucursal; navegador con respuestas interceptadas verifica modal, flujo de confirmación/refresco, borrador al reabrir, baja de vista previa y ausencia de desbordamiento horizontal de 320 a 1920 px.

### Fila continua en pantallas pequeñas

Se retiró la conversión del modal a una cuadrícula de tarjetas. La tabla adapta su ancho mínimo a 1160/1080 px y reduce las columnas de identidad en teléfonos. El scroll horizontal solo aparece cuando el espacio no permite mantener los controles utilizables; no se encoge la tipografía táctil ni se recortan campos. Código/nombre quedan fijos con offsets coherentes y encabezados rojos visibles. Verificado en navegador entre 320 y 1920 px: todos los campos principales comparten la misma fila, sin desbordamiento del modal/página; pruebas de registro/refresco y compilación conservadas. Sin cambios de backend, esquema o datos.

### Escala responsive del inicio de inventario

La pantalla principal utiliza un contenedor de ancho real para ajustar tipografía, iconos, espaciado y tarjetas. Indicadores en cuatro/dos columnas y ubicaciones en tres/dos/una según el espacio disponible; barras conservan su porcentaje real. La cabecera permite varias líneas de acciones y evita estrechar el título o recortar botones. Sidebar de escritorio adapta su ancho entre 190 y 236 px en esta pantalla, conservando ocultación/animación; no se utiliza zoom ni transform para encoger controles.

Historial mantiene filas y encabezados, tamaño de texto legible y estados/importes sin fragmentación. En espacios inferiores a su ancho mínimo, el desplazamiento queda dentro del historial. Se evita dividir nombres/categorías letra por letra. Verificación de navegador en 320, 390, 600, 768, 820, 1024, 1280, 1440, 1920 y 2560 px: sin desbordamiento de página, acciones dentro de la ventana, tarjetas legibles, estados de una sola línea y proporción de barras conservada. Compilación correcta. Sin cambios de API, PostgreSQL ni datos.

## Borrador y captura compacta — 30/10/2026

El formulario conserva en localStorage un borrador por empresa, sucursal e identificador del usuario durante dos horas desde la última edición. Recupera cabecera, filas y clave de operación al volver a abrir o recargar; salir no renueva el vencimiento. Se elimina al confirmar correctamente, iniciar otra recepción o cerrar sesión. Al vencer con el formulario abierto se descarta; si el navegador estaba cerrado se descarta en la siguiente lectura. No se sincroniza entre dispositivos ni constituye una recepción registrada. No contiene contraseñas ni tokens; los datos comerciales quedan en ese navegador y origen. Si cambia la URL/IP, localStorage no se comparte con la dirección anterior. El servidor sigue validando permisos, saldos y transacción al confirmar.

La captura usa superficies oscuras con cuadrícula tenue, controles compactos, metadatos distribuidos y transición breve al añadir filas. Las tabletas aprovechan el modal ancho; cuando el espacio resulta insuficiente se mantiene scroll contenido para conservar legibilidad. Controles táctiles y preferencia de movimiento reducido tienen adaptación propia. Esta entrega no modifica la persistencia del carrito de pedidos.


### Captura simplificada por ubicación (01/11/2026)

La tabla principal muestra código, nombre, ubicación fija, inventario actual, cantidad a ingresar, inventario nuevo, costo unitario, total del ingreso, valor total proyectado del inventario y acceso a detalles. El valor proyectado suma la valoración de los lotes actuales y los ingresos en captura, sin revalorizar el stock anterior al precio nuevo; si faltan costos se muestra sin estimación. Registrar nuevo insumo reutiliza una fila sin datos antes de añadir otra. La categoría de un producto existente se completa desde el catálogo; para productos nuevos se selecciona en Detalles y propone un código de los grupos C/S/B/V/F/L, no editable. El servidor conserva la comprobación de disponibilidad e integridad al confirmar. Presentación, categoría, proveedor, vencimiento y controles de recepción permanecen en Detalles y conservan sus validaciones. Mientras se edita un insumo nuevo se ocultan los botones inferiores. Registrar nuevo insumo valida su ficha y cierra los detalles localmente; Cancelar cierra el panel conservando lo escrito. Ninguno de esos botones registra existencias: continúa siendo necesaria la revisión y confirmación de toda la recepción. Un borrador de otra ubicación no se reasigna automáticamente a la ubicación abierta. No se registran existencias al editar.


### Simplificación de la ficha de captura

La ficha inicia con nombre, categoría, proveedor y fecha de vencimiento. Se oculta el selector del tipo de producto, conservando el valor de la ficha existente y materia prima para nuevas altas. Unidad de pesaje unifica las opciones físicas; los empaques y porciones conservan contenido y unidad propios cuando corresponde, para no perder cajas, botes, sacos o arrobas. Solo se muestra Perecedero: al desmarcarlo se registra la ausencia de vencimiento con el motivo explícito de producto no perecedero; no modifica la ficha de productos existentes. Se retira la captura de temperatura. Estado del producto ofrece íntegro, dañado e inservible; solo íntegro puede confirmarse. La validación del servidor y las restricciones de aceptación permanecen. Ambos campos de Observaciones usan el mismo fondo.


### Captura secuencial por recepción

Ubicación se muestra fija en la cabecera, debajo de fecha y documento, y se retira de las columnas. La acción Ingresar valida una fila completa antes de prepararla y ofrecer una siguiente fila vacía; no persiste existencias ni confirma la recepción por sí sola. Se retiran la X y Añadir fila. La revisión excluye filas totalmente vacías; las filas parcialmente completas siguen sujetas a validación y no se descartan. El límite operativo existente de 30 filas por recepción se conserva. Registrar nuevo insumo continúa disponible para configurar una ficha en la fila actual. El total permanece alineado a la derecha independientemente de los controles visibles. El desplazamiento horizontal se limita a pantallas con ancho insuficiente; los formularios expandidos no tienen desplazamiento lateral propio en escritorio.

### Captura secuencial y vencimiento (01/11/2026)

El calendario de vencimiento permanece habilitado incluso para productos no perecederos. En un perecedero se exige vencimiento y se despliega un campo opcional de indicaciones de conservación, incorporado a las observaciones de la recepción (máximo combinado de 500 caracteres). No se inventan condiciones ni temperaturas de conservación.

La última columna no muestra título visible. Ingresar se habilita con los datos completos y, para nuevos insumos, después de terminar su ficha local. Al preparar una fila desaparece su botón y se abre la siguiente fila vacía; editar sus datos invalida esa preparación. Esto no registra existencias: la escritura continúa ocurriendo únicamente al confirmar la recepción. La cabecera compacta alinea ubicación y observaciones en escritorio y conserva adaptación para tabletas/teléfonos.

Verificado con APIs simuladas, sin escrituras: calendario, conservación condicional, bloqueo durante edición, preparación de una fila y apertura de la siguiente, revisión sin filas vacías y tamaños 768/1280/1920 px. Compilación Nuxt satisfactoria.

### Reabastecimiento sin repetir la ficha (02/11/2026)

Seleccionar un insumo existente completa su ficha sin desplegar el formulario de alta y sitúa el foco en la cantidad. Stock mínimo se consulta por producto/ubicación y aparece antes del inventario actual; si no hay política, se indica Sin mínimo. El catálogo de recepción devuelve estas políticas dentro del ámbito autorizado de empresa/sucursal.

Proveedor, lote, vencimiento y condición corresponden a la nueva entrega y no se reutilizan de lotes anteriores: si faltan, Ingresar abre una ventana breve para completarlos, sin volver a registrar el insumo. La ficha desplegada queda reservada a nuevos insumos.

Borrar fila pide confirmación y elimina únicamente la fila del borrador; vaciar un campo previamente informado también pide confirmación al terminar la edición. Se conserva la confirmación final como única operación de registro en PostgreSQL. Verificado con respuestas simuladas: selección sin desplegar ficha, captura del lote, siguiente fila, cancelación/aceptación del borrado y adaptación 768/1280/1920 px, sin escrituras.

### Datos de entrega en columnas y confirmación directa (02/11/2026)

Proveedor, lote, vencimiento y estado se capturan en la tabla; se retira la ventana intermedia de datos de entrega. Los requerimientos de lote, proveedor, vencimiento en perecederos y condición íntegra siguen validados antes de registrar. Nombre del producto ofrece escritura con sugerencias del catálogo real por código/nombre, sin crear productos por texto libre.

Acciones por fila apiladas: Borrar fila arriba, conservando confirmación; Ingresar rojo debajo. Cantidad y costo usan controles compactos. Stock mínimo se presenta sin decimales (solo presentación, no altera la política almacenada). El ancho de la tabla mantiene desplazamiento contenido cuando sus columnas no caben legiblemente.

Confirmar ingreso (antes Revisar ingreso) recoge todas las filas informadas, estén preparadas o no, valida e inicia la revisión final; las completamente vacías se omiten. No se escribe hasta Confirmar y registrar inventario. Verificado con API simulada: búsqueda/selección, captura en columnas, revisión directa sin Ingresar, preparación secuencial y confirmación de borrado; compilación satisfactoria.

### Captura simplificada y lote opcional (02/11/2026)

Se retiran de la tabla Stock mínimo, Total inventario y Lote; el total de la recepción sigue al pie. La búsqueda muestra solo el nombre seleccionado, conserva el código en su columna y permite buscarlo mediante las sugerencias. Valores numéricos centrados, celdas blanco suave con cuadrícula incluso en tema oscuro; el panel conserva su tema. Inventario actual muestra Stock bajo debajo de la cantidad cuando es igual o inferior al mínimo configurado.

El lote del proveedor ya no es obligatorio. Si no se declara, el backend crea un código interno INT-UUID y deja constancia de que no es un lote informado por el proveedor. No reutiliza lotes anteriores ni omite trazabilidad de recepción/existencias/movimientos. La clave de idempotencia conserva su efecto ante reintentos. No requiere migración ni modifica datos históricos.

Validación: ocho pruebas de recepción satisfactorias en test con rollback, incluyendo lote omitido e idempotencia; captura y revisión con API simulada, nombres sin código y columnas retiradas; compilación Nuxt satisfactoria.

### Numeración, proveedores y resumen (02/11/2026)

La tabla incorpora número de fila inicial, Observaciones en lugar de la columna Estado y basurero accesible en Acciones, con confirmación antes de borrar. Se conserva Ingresar para preparar filas. La condición íntegra se confirma explícitamente mediante casilla dentro de Observaciones; no se presume aceptación de productos dañados. El vencimiento tiene ancho compacto.

Proveedor ofrece sugerencias de proveedores activos de la empresa desde el catálogo autorizado de recepción, sin cargar datos de otras empresas. Se conserva la captura escrita vigente. Insumos a cargar usa el icono de listado; se elimina el rótulo superior redundante y se conserva Cerrar. El resumen inferior muestra número de filas informadas y total estimado, con adaptación móvil. Compilación y comprobación del flujo con API simulada satisfactorias, sin escrituras.

### Contraste de captura en modo oscuro (02/11/2026)

Se eliminan los desplazamientos heredados de columnas congeladas que dejaban una franja entre numeración y código. En modo oscuro las celdas usan azul grisáceo más claro que el panel, controles oscuros y divisiones tenues; el modo claro conserva sus colores. Productos y Total estimado incluyen iconos de caja y monedas. Verificados estilos calculados, continuidad de columnas, captura visual, flujo de revisión y compilación, sin modificar datos.

### Revisión y salida del formulario — 02/11/2026

La revisión presenta la recepción en una tabla desplazable con ubicación, responsable, sucursal, moneda y fecha de revisión. La fecha definitiva del registro corresponde al servidor. Los botones de edición y confirmación están separados. Responsable, sucursal y moneda se muestran como campos deshabilitados.

La tabla elimina la casilla de integridad; la confirmación declara explícitamente que los productos recibidos están íntegros, conservando la validación del backend. Los errores muestran el mensaje disponible del servidor y conservan la misma clave de idempotencia para reintentar.

Al cerrar el formulario con datos se avisa de la conservación local del borrador durante dos horas desde la última edición. Al cerrar o recargar la pestaña se solicita la advertencia nativa del navegador, cuyo texto no es personalizable; el borrador no registra existencias.

Validación: compilación Nuxt y prueba de interfaz con API simulada, revisión, respuesta de error, ingreso secuencial y tamaños adaptables. Sin escrituras de inventario durante estas comprobaciones.

### Fecha acotada, factura y buscador — 02/11/2026

La fecha de recepción admite hoy y los tres días anteriores según el día de la sucursal; el backend rechaza fechas fuera de ese rango. El calendario incluye límites min/max y se solicita su apertura al pulsar el campo cuando el navegador soporta showPicker.

El número de factura sigue siendo opcional. Se permite un adjunto PDF, JPG, PNG o HEIC de hasta 3 MB, validando tamaño y firma de contenido en backend. La migración aditiva 009 añade factura_adjunto a recepciones; se guarda atómicamente con el ingreso y entra en la huella idempotente. PDF e imágenes compatibles se previsualizan; HEIC depende del soporte nativo del navegador, sin conversión externa. El borrador intenta conservar el adjunto localmente; si la cuota del navegador no alcanza muestra un aviso y no promete recuperación.

El buscador de productos incluye primero Registrar nuevo insumo y abre el panel sin un botón adicional debajo de la tabla. La ficha del producto existente se conserva. Comprobaciones de interfaz con API simulada, compilación y nueve pruebas de recepción con rollback satisfactorias. Migración 009 aplicada primero en test y luego dev con equivalencia verificada; no se copiaron datos.

La selección de insumos en recepción se ordena alfabéticamente en español y respeta la modalidad de la ubicación: bruto admite únicamente insumos en bruto; porcionado, únicamente porcionados; mixto admite todas las modalidades, incluidos híbridos. La confirmación valida nuevamente la ficha vigente del insumo y la ubicación en el servidor, también para borradores recuperados y productos nuevos. No convierte cantidades, presentaciones ni existencias.

### Captura por fichas en teléfonos — 09/11/2026

En anchos de hasta 600 px, o hasta 900 px con altura máxima de 500 px (teléfono horizontal), el ingreso sustituye la tabla de captura por `CapturaRecepcionMovil.vue`: buscar insumo por nombre/código, completar cantidad/costo/proveedor/vencimiento/estado y los campos adicionales en vertical, agregar al borrador y listar tarjetas con subtotal, Editar y Quitar. Se conserva la ficha de nuevo insumo dentro de la recepción, sin registrarla antes de la confirmación final. Quitar utiliza un diálogo nativo HTML y solo modifica el borrador, incluso para el último producto.

Los datos comunes de recepción y proveedor siguen compartidos con la tabla. Ambos modos usan las mismas filas, precisión decimal, validación, política de stock mínimo, borrador con caducidad, revisión e idempotencia existentes. La revisión también utiliza tarjetas en teléfono. En los demás tamaños a partir de 601 px se mantiene la tabla y su desplazamiento contenido, sin reducir tipografía ni áreas táctiles.

Verificado en navegador con sesión de prueba: agregar producto, editar cantidad, subtotal actualizado, revisión sin confirmar, cancelación y aceptación de Quitar, último producto eliminado y bloqueo por campos incompletos. Comprobados anchos 320, 390, 600, 768 y 1024 px, sin desbordamiento horizontal del documento y con tabla conservada en los tamaños amplios. No se enviaron recepciones ni se modificaron existencias durante la validación. La app Android integrada recibe esta adaptación desde el servidor web; no requiere nueva APK para este cambio.
