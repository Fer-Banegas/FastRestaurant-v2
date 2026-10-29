# Inventario: resumen y detalle leídos de PostgreSQL

## Alcance autorizado

El propietario solicitó que estadísticas, tarjetas y detalle muestren los productos cargados en la base activa, y confirmó acceso **solo al administrador**. Se implementó una API de lectura y se conectaron `/inventario` y `/inventario/ubicaciones/[id]`. La configuración actual del backend apunta a `fastrestaurant_v2_test`. No se modificaron tablas/migraciones ni datos de dev.

La semilla manual `004_permiso_lectura_inventario_test.mjs` agrega `inventario.ver` únicamente al rol de la cuenta `admin.prueba` en test, con auditoría. No concede permisos por nombre de rol durante las consultas: la API comprueba los permisos efectivos actuales de la sesión en cada solicitud. Mesero y cajero no recibieron este acceso. La semilla rechaza un rol compartido con otros usuarios y se puede repetir sin duplicar filas. No se ejecuta al arrancar. Es una autorización de datos específica para pruebas, no una migración de estructura o una promoción de permisos a dev.

## API y seguridad

- `GET /api/inventario`: estadísticas y ubicaciones hoja activas de la sucursal.
- `GET /api/inventario/ubicaciones/:id`: ubicación y sus insumos con cantidades físicas, reservadas/disponibles y políticas de stock.

Sesión HttpOnly existente y permiso `inventario.ver` obligatorios. Empresa y sucursal proceden del contexto autenticado, nunca de parámetros del cliente. Se verifica empresa/sucursal activa, ubicación hoja activa e insumo activo. UUID inválido → 400; ubicación inexistente o de otro ámbito → 404; sesión ausente → 401; permiso ausente → 403. No se envían costos, credenciales, hashes ni información de otras sucursales. Respuestas privadas `no-store`.

Separación: rutas → controladores → servicio → repositorio con `pg`. Consultas parametrizadas, transacción READ ONLY REPEATABLE READ por respuesta. No endpoints de escritura ni fallback a datos de demostración en caso de error. La interfaz ofrece carga, error/reintento, vacío y Actualizar. Los datos viven únicamente en la pantalla actual, se cancelan solicitudes anteriores y se descartan al cambiar sesión/sucursal o abandonar la pantalla.

## Cálculos

Una posición representa un insumo en una ubicación, agrupando sus lotes. Se consideran posiciones con existencias o política de stock activa, incluso si el saldo es cero. El total general suma esas posiciones; un insumo en dos zonas cuenta una vez en cada zona. No se suman cantidades entre kg y porciones.

Físico = suma de cantidades. Disponible = físico menos reservado de los lotes utilizables; lotes bloqueados o vencidos según fecha local de la sucursal aportan cero al disponible. Se utiliza precisión NUMERIC en PostgreSQL y cantidades como texto en JSON, sin convertir saldos a Number en la interfaz.

Estados excluyentes:
- Sin stock: disponible cero.
- Bajo: disponible positivo menor o igual al mínimo.
- Normal: disponible mayor al mínimo.
- Sin mínimo: disponible positivo sin política activa; no se inventa un umbral ni se clasifica como normal/bajo.

El gráfico de cada tarjeta es **porcentaje de posiciones con stock normal**, no ocupación física. Se retiraron capacidades/porcentajes ficticios porque las ubicaciones actuales no tienen una capacidad física definida con unidad compatible. No se agregaron campos de capacidad.

Resultado de la carga actual: 36 posiciones, 24 normales, 12 bajas, 0 sin stock; tres ubicaciones con 12 posiciones, 8 normales y 4 bajas cada una. El detalle de Freezer usa KG; Refrigerador y Almacén/Secos usan PORCION con el gramaje en el nombre de cada insumo.

## Flujos que siguen siendo vista previa

Los tres botones de las tarjetas conservan su distribución y pasan el UUID real de la ubicación. Carga y descuento por zona consultan los insumos disponibles de esa zona, pero sus formularios/revisiones siguen en memoria, sin movimientos, aprobaciones o envíos. Costos y proveedores de los formularios no se obtienen de esta API y se identifican como datos de ejemplo; el costo inicial queda vacío, no se inventa un costo real cero. Descuento requiere motivo y muestra la necesidad de supervisor distinto del solicitante.

Carga general, alta de insumo, reportes y demás maquetas conservan sus límites previos. Agregar un producto local no aumenta las estadísticas consultadas en PostgreSQL. La implementación de operaciones de inventario requiere un alcance posterior con permisos, transacciones, idempotencia, aprobaciones y auditoría.

## Verificación

`backend/tests/inventory-read.test.js`: sesión obligatoria, tokens falsos, administrador permitido/mesero-cajero rechazados, UUID inválido, inexistente, respuestas sin costos, aislamiento de empresa/sucursal y cálculos con reservas, bloqueo, vencimiento, saldo cero y límite de mínimo. Fixtures en una transacción que se revierte; prueba exclusivamente test. Credenciales de prueba mediante variables `TEST_ADMIN_PASSWORD`, `TEST_MESERO_PASSWORD`, `TEST_CAJERO_PASSWORD`.

Navegador: 36/24/12/0, tres tarjetas y doce productos por zona, filtros normal/bajo/sin stock, búsqueda, lectura en formularios de zona, acceso rechazado a mesero y siete tamaños/orientaciones de 320 a 1698 px. Sin errores JavaScript, desbordamiento horizontal o solicitudes de escritura de inventario. Compilación Nuxt satisfactoria.

## Presentación de nombres, pesos y conteos (27/10/2026)

El propietario confirmó: Unidad muestra el peso individual de productos fraccionados (p. ej. 180 g → 6.35 oz en carnes), mientras saldo físico/disponible/mínimo muestran el conteo original sin sufijo. Para materia prima a granel, las cantidades y mínimos se convierten para visualización: KG → oz en Carnes y camarones, KG → g en los demás productos. Las unidades LB/OZ existentes se conservan. No se utilizan onzas fluidas: la onza avoirdupois equivale exactamente a 28.349523125 g.

`utils/inventoryProductPresentation.js` usa BigInt y conversiones decimales; redondea onzas a dos decimales únicamente al presentar. No se modifica la unidad base, el libro, las políticas, las cantidades o los nombres almacenados en PostgreSQL. El estado sigue calculándose con precisión original en el servidor, antes del redondeo visual.

Los nombres visibles retiran el gramaje final y las indicaciones de bruto/crudo/porcionado/congelado/a granel del catálogo actual. El peso de los porcionados procede del gramaje explícito en el nombre que tiene la semilla; si no existe, muestra Peso no definido en vez de inventarlo. Para el futuro formulario operativo se deberá capturar presentación/peso unitario en campos propios y validar su equivalencia, sin depender de textos libres de nombres.

El encabezado de tabla es Nombre. Cuadrícula con bordes por celda, filas alternadas y números alineados, solo lectura: sin inputs ni celdas contenteditable. Los filtros siguen editables y no modifican datos. En móviles se conserva una cuadrícula de fichas para evitar desplazamiento horizontal; modo claro/oscuro disponible.

Pruebas de presentación: `node --test frontend/tests/inventoryProductPresentation.test.mjs`; cubren porciones, gramajes faltantes, saldos de granel a oz/g, decimales y conservación de datos originales. Navegador: ejemplos de las tres zonas, cantidades sin sufijo, filtros, ausencia de edición, bordes y siete tamaños/orientaciones en ambos temas.

## Detalle descriptivo y valoración estimada — 28/10/2026

La consulta por ubicación presenta código, nombre, categoría, inventario físico con unidad, costo unitario, valor en inventario, disponible, mínimo, próximo vencimiento y estado. El peso individual se conserva como información secundaria para porcionados. La tabla es de solo lectura y mantiene el permiso `inventario.ver` existente, sin ampliar accesos.

El costo unitario es el promedio ponderado por cantidad física de los costos base de los lotes con saldo. El valor estimado suma cantidad física por costo base, calculado en PostgreSQL con NUMERIC y redondeado a dos decimales. Si algún saldo positivo no tiene costo de lote, se devuelve NULL para costo y valor, sin sustituirlo por cero. El costo se etiqueta por unidad base (kg, porción, etc.); las cantidades mantienen las conversiones visuales previamente aprobadas. No es una implementación de FIFO/FEFO ni un cambio de política contable. Incluye existencias reservadas, bloqueadas y vencidas; disponible conserva sus exclusiones vigentes.

Próximo vencimiento muestra la menor fecha registrada entre lotes con saldo físico positivo, incluso si ya venció. No modifica existencias ni aplica movimientos. Verificación: consulta READ ONLY en test para tres ubicaciones y 36 productos; tres pruebas de conversión satisfactorias y compilación de Nuxt correcta. No se ejecutaron migraciones.

### Presentación de consulta por ubicación

Tabla blanca tipo hoja de cálculo en ambos temas; el panel conserva su tema. Columnas: Código, Nombre, Peso / porción, Categoría, Inventario actual, Costo unitario, Valor en inventario, Stock mínimo y Estado. Disponible y vencimiento ya no se muestran en esta tabla. Se mantiene la regla de disponibilidad para calcular el estado.

Buscador local sobre los campos visibles, sin distinguir mayúsculas/acentos, combinado con categoría/estado. Procesamiento por bloques con cesión al navegador e indicador accesible durante filtrado/carga; no agrega esperas simuladas. Ingresar y Rebajar abren los formularios existentes con la ubicación seleccionada; siguen en vista previa. No se modifican saldos ni se habilita una rebaja operativa sin aprobación. Validación de navegador con respuestas de prueba interceptadas: búsqueda por código, nombre, peso, valor y estado, sin coincidencias, tabla blanca en tema oscuro, sin desbordamiento horizontal en anchos 320, 390, 768, 1024 y 1440; sin errores JavaScript. Compilación Nuxt satisfactoria.

### Resumen y última edición del artículo

Ingresar/Rebajar se ubican en el resumen superior de la zona. Stock bajo tiene resaltado ámbar y texto de prioridad de reposición. La tabla blanca conserva separación exterior y esquinas redondeadas. Última edición usa `insumos.actualizado_en`, no la fecha de movimientos; se presenta con hora de Honduras y participa en la búsqueda. Sin nuevas columnas físicas ni modificaciones de existencias.

La navegación compartida anima la pista del sidebar y su desplazamiento durante 260 ms; el panel oculto queda inerte para teclado. Se respeta movimiento reducido. Pruebas de navegador: interpolación de ancho, ocultar/desplegar, acciones en resumen, fecha y tamaños 320–1440 sin desbordamiento. Consulta READ ONLY en test verificó fechas de 12 artículos; compilación Nuxt correcta.

### Orden y filtros de consulta

Encabezados interactivos alternan ascendente/descendente con `aria-sort`; controles alternativos de orden disponibles también en móviles. Orden numérico decimal para cantidades/costos/valor/mínimos, texto con comparación española y fechas ISO; valores ausentes al final. Filtros combinados de búsqueda, categoría, estado, unidad base y límites de costo. Limpiar filtros restablece todos los controles y orden por nombre ascendente. Stock bajo conserva únicamente texto coloreado, sin fondo destacado.

Una ubicación admite artículos con unidades base distintas; no se suman ni equiparan esas unidades. La adaptación de los datos porcionados de Almacén a sacos/botes/cajas queda pendiente de confirmar contenido, cantidad/costo y conservación de los registros existentes. Saco de arroz de 25 lb indicado por el propietario; no convertir saldos existentes sin correspondencia verificada. No se escribieron datos ni se modificó el esquema por esta interfaz.
