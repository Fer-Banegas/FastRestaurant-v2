# Inventario: interfaz y formularios de vista previa

Actualización vigente: el resumen y los detalles por ubicación ahora consultan PostgreSQL con autorización específica. Véase [lectura real](inventario_lectura_postgresql_v2.md). Las descripciones de indicadores/catálogo locales de esta entrega inicial son antecedentes; carga, descuento y demás escrituras continúan como vista previa.

Entrega visual del 24/10/2026 basada en cuatro referencias: resumen/almacenamiento, carga, confirmación de revisión y resultado. El propietario confirmó: «Primero interfaz y formularios, sin modificar existencias». Se mantienen [reglas v2](reglas_negocio_v2.md), aprobaciones de ajustes, integridad y separación de permisos.

## Rutas y acceso

- `/inventario`: indicadores ilustrativos, ubicaciones y búsqueda.
- `/inventario/nuevo`: formulario completo de insumo y diálogos de categoría/proveedor, todos locales.
- `/inventario/cargar`: preparación de filas de una carga de ejemplo y revisión.
- `/inventario/resultado`: resultado de la revisión local; sin borrador redirige a Cargar.

Se reutilizan sesión, EstructuraSistema, perfil y navegación, sin pantallas por rol. Para revisar esta maqueta se exige el permiso existente `dashboard.ver`; solo se exponen ejemplos de prototipo, no inventario privado consultado al servidor. Este acceso no concede permisos para leer o modificar inventario real. Antes de integrar la API deberán configurarse permisos específicos y sus ámbitos; no se deducen privilegios del nombre Gerente en una imagen. No se modificaron roles, credenciales o bases.

## Resumen y ubicaciones

Se reproducen los indicadores de ejemplo 120/85/20/15 y tres tarjetas: Freezer 1, Refrigerador 1, Almacén/Secos. Capacidades/porcentajes y desgloses son ilustraciones independientes del prototipo, no agregaciones del catálogo local de ocho productos ni reportes de PostgreSQL. Crear una selección local no altera esos indicadores.

No se suman libras, litros y unidades para obtener una capacidad física. Las barras conservan los valores visuales de la referencia, identificados como ilustrativos. La ocupación real necesita dimensión/unidad de capacidad y un modelo aprobado; queda pendiente. Gestionar ubicaciones permite revisar los ejemplos y explica que no hay edición operativa implementada.

La búsqueda reconoce nombre/código/categoría/ubicación, filtra las tarjetas y muestra insumos de ejemplo coincidentes. Agregar insumo abre un formulario local, sin generar stock inicial real.

## Carga y validación

El borrador inicia vacío. «Usar los 8 insumos del prototipo» permite reproducir las filas de referencia y reemplaza la selección anterior. No precarga productos en PostgreSQL. Los productos de ejemplo incluyen tomate, lechuga, pechuga de pollo, leche, harina, huevos, cebolla y aceite; la estimación original suma L 2,380.00.

Usuario de la sesión y fecha de la sucursal se muestran de solo lectura. La fecha es de la maqueta; en el flujo real el backend deberá fijar su fecha/hora de registro y distinguir la fecha efectiva autorizada.

Cada fila incluye insumo/código, categoría, ubicación, saldo ilustrativo, cantidad, saldo estimado, unidad base, costo, subtotal, proveedor, vencimiento y observaciones. Categoría y unidad dependen del producto: no se convierten libras a litros ni unidades arbitrariamente. Si se cambia a otra ubicación se utiliza cero únicamente como saldo de ese nuevo ejemplo, sin afirmar que esa sea una existencia real.

Agregar producto existente selecciona desde un catálogo local. Crear nuevo insumo abre un formulario completo: nombre, código sugerido DEMO editable/único, categoría, unidad, ubicación, proveedor, costo estimado, stock mínimo ilustrativo por ubicación, descripción y foto opcional. Categorías/proveedores nuevos se agregan a los selectores locales, con validación de duplicados, correo/teléfono opcionales y límites de texto. La foto JPG/PNG/WEBP se comprueba por tipo, firma y decodificación, hasta 2 MB y 25 megapíxeles; vive como URL de objeto en memoria y se libera al cancelar, reemplazar o cerrar sesión. No se sube al servidor. Guardar añade una fila al borrador; no crea catálogo ni existencias operativas. El ingreso de código admite lector en modo teclado o escritura manual (ej. INS-001), sin activar cámara o prometer compatibilidad física no probada.

La revisión exige filas, cantidad positiva, costo no negativo, formato decimal con punto, ubicación/producto válidos y proveedor por línea. Vencimiento es opcional; cuando se indica no puede ser anterior a la fecha mostrada. Los límites de formato de la maqueta son hasta nueve dígitos enteros y seis decimales; no fijan una política comercial definitiva. Borrado individual y Limpiar permiten corregir la selección; Limpiar requiere confirmación.

Las cantidades/costos se procesan con BigInt escalado a seis decimales. Los subtotales estimados se redondean a centavos por línea para presentación y se suman como enteros. Es una estimación de interfaz, no una política contable aprobada para publicar movimientos; el backend futuro tendrá que fijar precisión y redondeo de recepciones.

## Revisión y resultado

Revisar carga valida y abre el resumen: usuario, fecha de vista previa, filas, ubicaciones, cantidades y total. Cancelar conserva la edición. Finalizar vista previa termina solo la revisión local.

La pantalla final dice «Vista previa completada» y «Sin entrada registrada», con insumos revisados/ubicaciones incluidas. No utiliza «Inventario registrado correctamente», no inventa folio ENT y no afirma que cambió stock. La ampliación expresamente autorizada habilita PDF y Excel de prueba y la vista del comprobante. Ambos archivos llevan «VISTA PREVIA — SIN REGISTRO REAL», sin folio ENT ni estado Registrado. Imprimir entradas reales permanece deshabilitado. Volver al inicio y Realizar otra carga funcionan.

El borrador y el catálogo local solo viven en memoria, asociados al usuario/sucursal de la sesión. No se guardan en localStorage/sessionStorage. Recargar o cerrar sesión los descarta; otro usuario comienza sin los productos creados en la maqueta. El resultado no convierte estos borradores en persistencia offline.

## Diseño y archivos

Se conservan colores claros/rojo y componentes del sistema; íconos SVG locales, sin nuevas dependencias. La tabla de escritorio se transforma en fichas por fila en pantallas menores, también en el diálogo de confirmación; no se usa desplazamiento horizontal de la página.

Páginas bajo `frontend/app/pages/inventario/`; componentes `FormularioInsumo.vue`, `ComprobanteInventario.vue` e `TablaCargaInventario.vue`; datos `inventoryPreview.js`, estado `useInventoryPreview.js`, validación de acceso `inventory-preview.js`, decimales `inventoryDecimal.js` y estilos `inventory.css`. Se actualizan navegación, cierre de sesión y configuración Nuxt.

## Validación

- Compilación de producción Nuxt correcta.
- Navegador: cuatro vistas por diez tamaños/orientaciones de 320–1698 px; sin overflow horizontal ni errores JavaScript.
- Búsqueda, diálogo de ubicaciones, carga de ejemplos, cantidades decimales, inválidos/vencimiento, revisión, resultado, nuevo insumo/código, eliminación y confirmación de limpieza.
- Usuario de registro bloqueado y resultado claramente sin entrada real; PDF/XLSX de prueba descargables, impresión operativa pendiente.
- Cambio de cuenta sin datos del borrador anterior y sin contenido del borrador en almacenamiento web.
- Sin solicitudes de escritura salvo autenticación. Backend, PostgreSQL, migraciones y credenciales no modificados.
- Pruebas decimales reproducibles con `node --test frontend/tests/inventory*.test.mjs`, sin instalar dependencias.

## Pendientes operativos

Integrar permisos y filtros por empresa/sucursal, catálogo real, ubicaciones hoja/lotes, conversiones y recepciones con orígenes tipados. La confirmación real deberá generar recepción, movimientos, saldo y auditoría en una transacción idempotente y verificable por el servidor. Una carga no debe convertirse en ajuste libre de aprobación ni permitir negativos para evadir el procedimiento del supervisor. Los comprobantes operativos, impresión física y folios dependen de una operación registrada; las descargas actuales son solo prueba visual. No se implementa nada de ello en esta entrega visual.

## Descargas de prueba

Desde el resultado se generan en el navegador archivos `.pdf` y `.xlsx` reales con los datos de la selección revisada, usuario/sucursal de la sesión, fecha de revisión, fecha de generación, cantidades, costos, notas y vencimientos. El stock anterior es ilustrativo y el nuevo saldo se identifica como estimado. No se inventa una fecha de compra. No hay llamadas nuevas al backend, fuentes remotas ni dependencias añadidas.

El PDF en A4 horizontal se pagina automáticamente y repite la marca de vista previa en cada página. Su contenido es rasterizado mediante Canvas, por lo que el texto del PDF no es seleccionable ni buscable; la vista HTML conserva el contenido accesible. El XLSX utiliza Open XML con estilos, celdas, encabezados y formato de importes. El texto del usuario se exporta literalmente como texto, sin ejecutarlo como fórmula. Excel conserva numéricamente hasta 15 dígitos significativos: valores que excedan esa precisión se mantienen como texto para no alterarlos. Los cálculos siguen usando los importes decimales de la maqueta. Se admiten hasta 250 filas por exportación; no es un límite comercial aprobado.

Ambos formatos son demostrativos, no comprobantes fiscales ni evidencia de movimientos. Los datos del prototipo no fijan reglas contables, mínimos, unidades o permisos operativos nuevos.

Validación de la ampliación: cinco vistas nuevas (insumo, categoría, proveedor, resultado y comprobante) en nueve tamaños/orientaciones de 320 a 1698 px, sin overflow horizontal. Descargas verificadas: PDF abierto/renderizado y XLSX abierto con lector Open XML, ocho filas y total L 2,380.00. Cinco pruebas automatizadas de decimales y exportación pasan; se verifican textos literales contra fórmulas, precisión y límites.

## Detalle de inventario por zona

Cada tarjeta de almacenamiento incluye «Ver detalles», un enlace accesible a `/inventario/ubicaciones/[id]`: `freezer`, `fridge` y `dry`. Las tarjetas son artículos, sin botones anidados. Se mantiene Gestionar ubicaciones como diálogo separado.

La ficha filtra exclusivamente el catálogo local de esa zona, con búsqueda por insumo/código/categoría, filtros de categoría y saldo disponible/sin saldo, conteos de productos y estado vacío. Cada saldo conserva su unidad: no se suman libras, litros y unidades. Se muestran los saldos ilustrativos `current` del catálogo; las cargas en revisión no incrementan existencias. Los productos creados localmente empiezan con saldo cero. El catálogo reducido de la ficha no se confunde con las cifras independientes del prototipo de las tarjetas.

No se consulta inventario de PostgreSQL ni se cambia el alcance/permisos de la maqueta. Rutas desconocidas muestran un mensaje y retorno. Tabla adaptable a fichas, modo claro/oscuro y fotos locales sin filtros. Backend operativo, lotes/sububicaciones y saldos reales siguen pendientes de implementación autorizada.

## Acciones por ubicación: carga y descuento de ejemplo

Cada tarjeta conserva Ver detalles y añade Cargar inventario / Descontar inventario. Abren `/inventario/cargar-zona?ubicacion=...` y `/inventario/descontar?ubicacion=...`, con Freezer, Refrigerador o Almacén/Secos seleccionados. Cada formulario es nuevo e independiente en memoria, sin borrar o reutilizar el borrador de la carga general. Al abandonar la página se descarta; no es persistencia offline.

Se reutiliza `components/inventario/FormularioMovimientoZona.vue`: selección de insumos del catálogo local de esa zona, cantidades, saldo anterior ilustrativo/estimado, notas; carga con costo y proveedor, descuento con motivo obligatorio. No se mezclan ni suman unidades incompatibles. Validación de cantidades positivas, hasta seis decimales, productos distintos, costo/proveedor de carga y descuento no superior al saldo de ejemplo. El saldo no se actualiza al revisar. Búsqueda limita los insumos que se pueden agregar/seleccionar.

Revisar muestra un diálogo sin botones para aplicar/aprobar o fingir envío. Todo descuento/ajuste operativo requerirá supervisor autorizado distinto del solicitante; la maqueta no envía solicitudes, no crea aprobaciones ni movimientos. La palabra Descontar es una entrada al formulario visual y no una operación directa sobre existencias. No se implementan ventas, consumo de recetas ni otros orígenes de salidas por deducción de esta interfaz.

No hay llamadas de escritura al backend ni cambios a PostgreSQL, permisos o estadísticas. El flujo de carga general y sus descargas existentes se conserva independiente.

## Presentaciones mixtas y revisión de traslado a cocina

Decisión del propietario: conservar los productos porcionados existentes y añadir Cocina Principal. Arroz en sacos de 25 lb; contenido de cajas variable (por ejemplo 24 o 30 unidades); botes con contenido introducido por el cliente en litros/mililitros. No imponer una presentación única a toda la ubicación ni alterar equivalencias históricas.

`/inventario/presentaciones` permite introducir nombre, tipo, contenido, unidad, cantidad entera de empaques y origen, con revisión de total y destino Cocina Principal. Accesible desde inventario y detalle por zona. Solo formulario local, no persiste configuración ni crea productos y no ejecuta traslados. El nombre introducido no identifica por sí mismo un artículo físico. Los cálculos son de revisión, no acreditan stock disponible. Cajas requieren contenido entero; sacos y botes admiten decimales. No hay costos ni cantidades precargados como existencias reales.

La implementación operativa del traslado queda pendiente: selección de producto/lote, equivalencias persistentes, permisos de operación, disponibilidad bajo bloqueo, idempotencia, despacho/recepción y movimientos con costo conservado en transacciones autorizadas. Un traslado no es consumo ni ajuste; no utilizar rebaja manual para sustituirlo. Las cantidades/configuración de nuevos productos deben definirse antes de sembrar nuevos saldos. No se crearon movimientos de prueba por este formulario.

Validación: Nuxt build y prueba de navegador con respuestas interceptadas para saco de 25 lb, cajas de 30 unidades y botes de 750 ml; revisión de totales y tamaños 320/390/768/1440 sin desbordamiento.
