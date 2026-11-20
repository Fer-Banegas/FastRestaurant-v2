# Catálogo de insumos: interfaz de vista previa

Entrega autorizada el 01/11/2026: navegación Inventario desplegable con Inventario, Insumos y Proveedores. Inventario conserva su flujo operativo existente; `/inventario/insumos` es una pantalla nueva en revisión; Proveedores permanece deshabilitado y pendiente.

El catálogo presenta tarjetas ilustradas de carnes, mariscos, pescados, lácteos, verduras, frutas, enlatados, bebidas, granos básicos, abarrotería, condimentos, panificación y limpieza. Son agrupaciones de interfaz, no altas de categorías en PostgreSQL. Perecederos y materias primas se ofrecen como vistas separadas, pues no son categorías excluyentes. La clasificación definitiva se validará al integrar el catálogo operativo.

Cada tarjeta abre un listado con búsqueda, estado vacío y paginación de 20 filas. Registrar nuevo insumo abre una ficha local con nombre, categoría, proveedor de referencia, unidad, perecedero y observaciones. Añadir a vista previa incorpora únicamente una fila en memoria durante la permanencia en la pantalla. No crea códigos definitivos, productos, proveedores, movimientos o existencias, no consulta catálogos reales y no se conserva al recargar. No se cargaron datos de ejemplo.

Acceso a la ruta con sesión y `inventario.ver`; el formulario local se muestra solo si ya existe `inventario.recibir`. No se concedieron permisos ni se añadieron APIs. Una implementación real del catálogo requiere autorización e integración propias. Los productos de limpieza deben mantenerse separados de los alimentos; la tarjeta no implementa reglas nuevas de compatibilidad.

En el formulario operativo de recepción, Perecedero determina la visualización: marcado muestra el selector de fecha; desmarcado muestra un campo deshabilitado «No aplica / no declarado», sin el comentario redundante debajo. Se conservan las validaciones y la ficha de productos existentes.

Verificación: compilación, navegación, categorías vacías, formulario y filtros locales, modo claro/oscuro y anchos 360/768/1280/1920; APIs interceptadas durante la revisión visual, sin escrituras reales.

## Alta compartida con recepción

El alta de fichas desde Insumos se habilita exclusivamente en `fastrestaurant_v2_test` con los permisos efectivos `inventario.ver` e `inventario.recibir`. La ficha queda en el catálogo de la empresa y se puede seleccionar al cargar inventario. El código se asigna en el servidor por categoría, por ejemplo `VMAR-001` para Mariscos. Una recepción confirmada que crea un producto también lo incorpora a este mismo catálogo. El alta de ficha conserva la auditoría y deja la captura de lotes y cantidades para la recepción.

Las ediciones e inactivaciones de la pantalla siguen siendo de vista previa. Las altas de la versión anterior que solo existían en memoria deben registrarse desde el formulario.

## Edición auditada

En test, editar nombre y observaciones exige `inventario.ver` e `inventario.insumos.editar` en la sucursal de la sesión. El segundo permiso se reservará para las cuentas individuales de Don Marco, Sebastián y Judit cuando estén identificadas. La edición conserva la categoría, unidad, proveedor y condición perecedera. El servidor rechaza una ficha modificada desde que se abrió el formulario. Los cambios confirmados quedan en `auditoria_eventos`; la inactivación continúa en vista previa.

El 05/11/2026 se autorizó la excepción de edición para `admin.prueba` exclusivamente en test. La semilla manual `010_permiso_edicion_insumos_test.mjs` verifica el destino y que el rol no esté compartido, y concede `inventario.insumos.editar`. Las cuentas de Don Marco, Sebastián y Judit siguen pendientes de identificación. Esta asignación se ejecuta manualmente.

## Stock mínimo desde la ficha

El 05/11/2026 se autorizó definir el mínimo al crear o editar un insumo y aplicar la misma cantidad a todas las ubicaciones activas de la sucursal actual (ubicaciones finales, excepto tránsito). Se expresa en la unidad base del producto. Utiliza `politicas_stock` existente, sin migraciones ni cambios de existencias; conserva el actor y los valores anteriores/nuevos en auditoría.

El campo es opcional: vacío conserva los mínimos existentes; cero es un mínimo explícito. Si hay mínimos distintos o ubicaciones sin política, se muestra «Sin mínimo uniforme» y solo se unifican al introducir una cantidad. Las ubicaciones que se creen posteriormente requieren definir su política; no se introduce una regla automática para nuevas ubicaciones. El objetivo existente se conserva, elevándolo al mínimo cuando sea necesario para cumplir `stock_objetivo >= stock_minimo`; las políticas nuevas comienzan con objetivo igual al mínimo. Se comprueban versiones de ficha y políticas/ubicaciones para evitar sobrescrituras concurrentes. Se conservan los permisos vigentes de alta y edición, exclusivamente en test.

Las tarjetas de categoría conservan su acción accesible y muestran «Ver Insumos» en rojo y centrado. Verificación: compilación Nuxt y prueba transaccional reversible de altas, edición, cero, precisión decimal, reintentos, permisos, concurrencia, auditoría y saldos sin cambios.

## Modalidades del catálogo y administración exclusiva del mínimo

El stock mínimo es obligatorio al crear o editar una ficha que permite configurarlo. Cero es un valor explícito. Las fichas históricas con modalidad porcionada y saldo controlado en peso mantienen el campo bloqueado hasta que exista una ficha con la unidad base correspondiente.

El propietario amplió el catálogo el 05/11/2026 con modalidad en bruto, porcionada o híbrida, seleccionable antes de la unidad al crear y editar. La migración aditiva `010_modalidad_insumos.sql` añade `insumos.modalidad_stock` y fue aplicada primero en test, después en dev, con equivalencia verificada. La clasificación no modifica presentación, unidades, lotes, cantidades ni costos. Las fichas históricas conservan NULL: la API sugiere porcionado para presentación/ unidad de porción y bruto para las restantes, señala que requieren revisión y persiste la clasificación solo al guardar su ficha. Las altas desde recepción se clasifican inicialmente según la presentación y pueden reclasificarse en Insumos.

La pantalla presenta secciones por modalidad y tarjetas de sus categorías con productos, con acceso rojo «Ver Insumos», búsqueda y listado de 15 filas. El listado incluye modalidad y mínimo descriptivo. Los apartados vacíos permiten registrar un insumo para esa modalidad.

Stock mínimo se administra exclusivamente desde Insumos: la recepción ya no crea ni modifica `politicas_stock`, ni siquiera al dar de alta un producto. La API rechaza cualquier mínimo no vacío enviado en una recepción. La carga muestra el mínimo vigente de la ubicación y su unidad base, solo de lectura; el formulario histórico de vista previa tampoco lo captura. Los mínimos existentes no se borran. Las pruebas transaccionales comprueban el rechazo de cambios de mínimo desde recepción, alta/edición de modalidad, auditoría y conservación de saldos.

Las unidades del alta dependen de la modalidad: bruto ofrece lb, kg, L, caja, cartón y unidad; porcionado ofrece oz, g, mg, ml y unidad; híbrido reúne ambas listas sin duplicados. Al cambiar modalidad durante el alta se conserva la unidad si sigue siendo válida o se selecciona la primera compatible. El backend verifica unidad, dimensión y modalidad. La edición conserva la unidad histórica, aunque se reclasifique la modalidad.

Caja y cartón se registran como conteo de empaques completos, sin inventar equivalencias de contenido. MG es masa y ML volumen. La recepción de fichas existentes conserva estas unidades y sus dimensiones; las pruebas reversibles verifican caja, cartón y mg desde alta hasta recepción. No requiere migración ni reclasifica unidades existentes.

## Porciones listas para preparación

Aclaración del propietario: porcionado representa unidades previamente separadas, por ejemplo res de 8 oz, arroz de 150 g o camarones de 6 oz. El catálogo exige contenido por porción y su unidad; el saldo, precio, movimientos y mínimo se expresan por porción completa (`PORCION`, dimensión conteo), con `presentacion_tipo='porcion'` y contenido físico independiente. Un mínimo 20 para la ficha de 8 oz significa 20 porciones, sin convertirlo a 160 oz. Cada tamaño se registra como ficha distinta. El mínimo de una ficha cuya base es PORCION debe ser entero, incluso si se reclasifica a híbrida.

Se reutilizan los campos existentes, sin migración ni conversión de datos. Las fichas anteriores clasificadas porcionadas con unidad base de peso conservan sus saldos: la pantalla informa que requieren una ficha nueva de porciones y no permite redefinir su mínimo como si ya fueran conteos. El contenido y la unidad de las fichas existentes se conservan para proteger historia y saldos.

La recepción permite ingresar cantidades enteras de porciones recibidas ya separadas, con costo por porción y mínimo descriptivo. Crear una ficha no produce inventario. El fraccionado realizado dentro del restaurante requiere el flujo de producción que consuma materia prima y genere porciones trazables; esta entrega no implementa ni simula esa operación. Verificación reversible: ficha de8oz/mínimo20, recepción21/costo12 deja21 porciones y costo12 por porción; rechaza cantidades o mínimos fraccionados.

## Bebidas: volumen y cajas con saldo individual

El propietario restringió litros y mililitros a Bebidas para las altas nuevas; se filtran en la interfaz y se validan en backend, también al dar de alta desde recepción. Se preservan las fichas históricas sin cambiar sus unidades.

En Bebidas, caja/cartón exige unidades por empaque, sin asumir 12,24 u otra equivalencia. La ficha nueva utiliza base UNIDAD, presentación caja y contenido N unidades, reutilizando el modelo existente sin migración. También se permite la opción desde la sección porcionada de Bebidas; su mínimo es entero en unidades individuales, no porciones ni cajas. Por ejemplo: mínimo50, caja24, recibir2 cajas suma48 unidades. El formulario de recepción muestra cajas/cartones en A ingresar, unidades en saldo actual/nuevo y costo por caja/cartón. El backend usa aritmética numeric para multiplicar cantidades y dividir costo por el contenido; conserva el empaque y cantidad originales en el snapshot auditado. Historial y reportes muestran las unidades reales recibidas. Una ficha histórica con base CAJA/CARTON conserva su lógica anterior; esta regla no reinterpreta sus existencias.

Pruebas reversibles: rechazo de volumen fuera de Bebidas y empaques sin contenido entero; caja24/mínimo50, recepción2 a L60/caja confirma48 unidades a L2.50/unidad, sin duplicar en reintento ni modificar el mínimo. Presentación de saldos y mínimos verificada en unidades.

## Refrescos por presentación

El propietario solicitó separar Refrescos de Bebidas. La categoría nueva aparece en el catálogo y el formulario ofrece «Volumen» con las presentaciones marcadas en su imagen: lata354ml, personal500ml, 1litro, 2litros y3litros. Se usan 354,500,1000,2000,3000ml como valores exactos autorizados; no se añaden marcas ni existencias. La categoría se registra en PostgreSQL junto con la primera ficha confirmada, sin semillas ni cambios estructurales.

Cada botella/lata es una UNIDAD; su volumen se guarda separado en contenido_presentacion/ML y el mínimo es entero en unidades individuales en cualquier modalidad. El servidor valida la lista de volúmenes y rechaza otras unidades o mínimos fraccionados. La recepción selecciona la ficha existente; para crear una presentación nueva de Refrescos remite a Insumos. Las fichas existentes de Bebidas no se trasladan, renombran ni convierten automáticamente. Se mantiene la configuración anterior de Bebidas en caja.

Verificación: compilación y nueve pruebas específicas, incluyendo los cinco volúmenes y recepción12 unidades de500ml que conserva12 unidades a costo unitario25, sin interpretarlas como6000ml ni porciones. Pruebas transaccionales con rollback.

## Envases de refrescos y bebidas alcohólicas (07/11/2026)

Ambas categorías fijan automáticamente la modalidad Porcionado, bloqueada y en gris, tanto al crear como al editar. El volumen del envase se selecciona aparte: la base de inventario y el mínimo son unidades individuales enteras. El servidor impone esta regla aunque el cliente envíe otra modalidad. La categoría Bebidas conserva su lógica de granel y empaques.

En el detalle, Peso / presentación muestra «500 ml / unidad»; inventario actual y mínimo muestran unidades, y el costo corresponde a cada unidad. No se sustituye el contenido físico por la palabra Unidades. Bebidas alcohólicas dispone de su categoría y selección de volúmenes por envase.

Se permite corregir el volumen de una ficha sin lotes; una ficha con historial exige registrar otra presentación, preservando el significado de sus recepciones anteriores. Las bases históricas de litros no se reinterpretan. El propietario aclaró que B0001 representa físicamente 200 botellas de 3 litros; la corrección de ese registro queda pendiente del flujo de ajuste vinculado y aprobación de un supervisor distinto del solicitante. Esta entrega no modifica sus saldos ni costos.

Validación: diez pruebas frontend de presentación/unidades, siete pruebas backend transaccionales con rollback y compilación Nuxt. Incluyen modalidad forzada, edición de volumen antes de recibir, rechazo de cambios después de recibir y recepción de 12 envases como 12 unidades. Sin migraciones nuevas ni concesiones de permisos.

## Acceso al mínimo desde el detalle de ubicación

El detalle centra cantidades, valoración y mínimo; presenta costo e indicación «por unidad» en línea. Los avisos de mínimo pendiente y stock bajo conservan su cierre y ofrecen un enlace que limpia los demás filtros y muestra el estado indicado en la tabla. «Sin definir», para usuarios con permiso efectivo de edición, abre Insumos con la ficha seleccionada y desplaza/enfoca el campo mínimo resaltado. La ruta solo identifica el producto: no concede permisos ni guarda automáticamente.

Crear una ficha desde Insumos requiere mínimo explícito tanto en el formulario como en el servidor; cero es válido. Editar conserva el comportamiento de dejar vacío para mantener políticas existentes. Pruebas backend comprueban rechazo de mínimo vacío, nulo u omitido; no se cambian mínimos ni saldos de fichas anteriores.
