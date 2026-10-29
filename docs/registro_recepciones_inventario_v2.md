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
