# FastRestaurant v2

## Contexto vigente

Consultar este archivo y `docs/README.md` antes de modificar el proyecto. Las decisiones expresas de v2 prevalecen sobre documentos históricos de v1. No trasladar instrucciones operativas de `fastrestaurant-project` ni sus bases de datos a este proyecto. Conservar los documentos históricos sin sobrescribirlos.

## Estándar permanente de programación

- Priorizar código que otra persona pueda leer, explicar y modificar sobre la reducción del número de líneas. Usar nombres sencillos y descriptivos en español para variables, funciones, componentes, clases y selectores CSS propios. Mantener las convenciones de Vue, Nuxt, Express, Dart y SQL, y respetar las interfaces existentes entre módulos, clientes y servidores.
- Separar validación, transformación y efectos en pasos visibles. Preferir funciones tradicionales con nombre, condicionales claros y ciclos explícitos cuando aclaren el flujo. Evitar abreviaciones y expresiones que encadenen varios operadores o concentren decisiones distintas.
- Organizar cada archivo relevante para que el lector pueda identificar su responsabilidad y encontrar dónde modificarla. Documentar en español las decisiones, los supuestos, las reglas de negocio y el orden de las operaciones cuando importen. Mantener los comentarios cerca del código que explican.
- Preferir bloques con llaves en las estructuras condicionales. Usar variables intermedias con nombres descriptivos cuando ayuden a seguir un cálculo.
- Documentar el propósito de constantes numéricas, factores de conversión, unidades de medida y tipos de datos especiales cuando no sea evidente en el código.
- Separar archivos o componentes cuando sus responsabilidades puedan entenderse y mantenerse mejor de forma independiente. La cantidad de líneas por sí sola no justifica dividirlos.
- Evitar comentarios que repitan la instrucción siguiente. Explicar las decisiones, reglas de negocio y efectos cuyo motivo no se deduce al leer el código.
- Escribir una propiedad CSS por línea. Agrupar comportamiento y dimensiones, espaciado y bordes, colores y tipografía. Separar las abreviaturas cuando facilite el ajuste independiente de sus valores y se conserve su efecto sobre la cascada. Mantener juntos los estados y variantes del mismo elemento, incluidos tema, foco y tamaños de pantalla.
- Trabajar por módulos y en cambios pequeños que se puedan revisar por separado. Antes de reformatear, renombrar o extraer código, identificar qué comportamiento se debe conservar. Verificarlo con las pruebas existentes y comprobaciones enfocadas al cambio, incluidas las variantes visuales cuando corresponda.
- Simplificar la escritura y la organización del código preservando las funcionalidades, las reglas de negocio y los casos que el sistema admite. Introducir abstracciones o patrones de diseño cuando aporten un beneficio concreto que justifique su complejidad.
- Equilibrar legibilidad, facilidad de mantenimiento, rendimiento y seguridad. Proteger los permisos, la integridad y la compatibilidad. Mantener rutas, contratos, migraciones y reglas de operación dentro del alcance autorizado. Para localizar los módulos y seguir una solicitud, consultar [la guía de desarrollo](docs/guia_desarrollo_v2.md).

## Stack aprobado

- PostgreSQL 18 exclusivamente, administración mediante pgAdmin 4; migraciones SQL versionadas en `database/postgresql/migrations/`, semillas en `database/postgresql/seeds/`.
- Backend JavaScript ES Modules, Node.js 24, Express 5, pnpm, cliente `pg` con Pool. Conexión existente: `backend/src/config/database.js`; entorno privado: `backend/.env`. No introducir ORM, MySQL, MongoDB ni dependencias o cambios de versión sin autorización.
- API REST con separación de rutas, controladores, servicios y acceso a datos. La lógica común y las autorizaciones pertenecen al backend.
- Web Nuxt 4 y Vue 3, JavaScript, componentes reutilizables, interfaz adaptable, minimalista y consistente. No introducir otros frameworks de interfaz sin autorización.
- Todas las pantallas web deben ser responsive: escritorio, portátiles, tabletas, teléfonos (incluido iPhone) y dispositivos plegables o de doble pantalla. Adaptar la composición al espacio disponible, en vertical y horizontal, sin desplazamiento horizontal accidental ni controles recortados o superpuestos. Mantener textos legibles, controles táctiles accesibles y formularios utilizables al abrir el teclado. Verificar cada pantalla en distintos tamaños y orientaciones; contemplar áreas seguras y cambios de tamaño sin depender de un modelo específico de dispositivo.
- Móvil Flutter y Dart, Android e iOS. Orden de desarrollo: web, Android, iOS. Misma API y base operativa; clientes sin acceso directo a PostgreSQL ni bases móviles independientes sin aprobación.

## Bases autorizadas y seguridad

Solo `fastrestaurant_v2_test` y `fastrestaurant_v2_dev`, usuario `fastrestaurant_v2_app`. Verificar configuración y `current_database()` antes de actuar. Prohibido utilizar o modificar `fastrestaurant_dev`, `fastrestaurant_test`, `psinapsis`, `postgres` u otras bases ajenas. Ante objetos inesperados o riesgo de pérdida, detenerse y consultar. No operaciones destructivas ni reconstrucciones.

No modificar credenciales ni revelar secretos. No registrar contraseñas, hashes de contraseñas, tokens o credenciales en auditoría; tokens de sesión solo como hash. `.env` no va a Git. Aplicar mínimos privilegios y verificar permisos y ámbitos al confirmar operaciones. El propietario DDL no equivale a un rol restringido de ejecución.

## Reglas y arquitectura

Interfaces por permisos efectivos, no pantallas precargadas o duplicadas por nombre de rol. Compartir rutas, layouts y componentes; adaptar navegación, indicadores, columnas y acciones a los accesos y ámbitos vigentes de cada usuario en su sucursal. Los roles agrupan permisos configurables y un usuario puede acumular varios roles activos. Los prototipos de administrador, gerente, mesero y cocina son perspectivas visuales de esta misma arquitectura, no autorizaciones implícitas. Ocultar los elementos sin permiso y distinguir las acciones permitidas temporalmente indisponibles. El backend debe autorizar cada consulta/operación y filtrar sus datos independientemente de lo que muestre el frontend; no enviar información restringida para ocultarla solo con CSS. No conceder nuevos permisos ni implementar módulos por deducción de una imagen.

Inventario prioritario: materias primas, preparados, unidades, ubicaciones/sububicaciones, lotes, recepciones, traslados, conteos, producción y movimientos trazables. Todos los ajustes requieren supervisor autorizado distinto del solicitante, sin excepciones por cantidad, valor o rol. Nunca aplicar antes de aprobar ni más de una vez. Correcciones mediante registros vinculados, sin sobrescribir historia.

Recetas y producción se relacionan con inventario: preparación directa consume ingredientes; producción anticipada consume materia prima y genera preparados; consumo posterior afecta preparados sin repetir sus ingredientes. Conteos físicos consideran referencia, corte efectivo y movimientos concurrentes; diferencias inciertas requieren verificación.

Pedidos local/delivery/pickup, mesas/reservas/cocina/pagos y auditoría deben conservar responsables, fechas `TIMESTAMPTZ` e historia. Importes y cantidades decimales, claves e integridad de empresa/sucursal, idempotencia y transacciones cortas. Caja, turnos, propinas, división de cuentas, impresión, catering y sububicaciones se incorporan según requisitos definidos; documentar pendientes sin inventar reglas.

Planificar operación LAN y conectividad inestable. La estrategia específica de desconexión/sincronización requiere diseño y aprobación antes de implementarse; no asumir éxito en dispositivo sin confirmación del servidor ni autonomía móvil. Impresión no determina la confirmación de pedidos o pagos.

## Portabilidad, instalación y operación comercial

FastRestaurant v2 es un sistema comercial destinado a servidores de restaurantes y hoteles reales. Todo desarrollo debe considerar instalación, operación y mantenimiento, con despliegues reproducibles. Conservar el stack y las reglas vigentes.

- Desarrollo inicial en macOS; probar la primera versión funcional posteriormente en Windows y validar también el destino Linux antes de producción. No asumir portabilidad sin pruebas.
- Estrategia preferida de producción: Docker Compose con contenedores Linux cuando el servidor sea compatible. Contemplar alternativas para Windows Server; no asumir que Docker Desktop está soportado allí ni que un mismo instalador cubre todos los sistemas.
- Configuración mediante variables de entorno, rutas relativas o resueltas desde los módulos y dependencias multiplataforma. No introducir rutas absolutas del equipo de desarrollo, IP/puertos de instalación rígidos ni dependencias innecesarias del sistema operativo. No exponer secretos mediante variables públicas de Nuxt.
- Operación principal en la LAN sin dependencia permanente de internet. Esto no autoriza autonomía offline de clientes ni sincronización distribuida. Preparar la arquitectura para impresoras térmicas locales sin vincular la confirmación de pedidos o pagos al resultado de impresión.
- PostgreSQL debe tener almacenamiento persistente independiente del ciclo de vida de los servicios. Planificar reinicio automático en producción, comprobaciones de salud, cierre ordenado, respaldos, restauraciones verificadas y actualizaciones seguras.
- Las migraciones versionadas deberán crear y actualizar una base de producción, con validación explícita del destino e historial, sin perder datos. Actualmente solo están autorizadas dev/test: esta decisión futura no habilita una nueva base ni cambia permisos o credenciales.
- Evaluar posteriormente instalación automatizada. No instalar Docker, crear contenedores o automatizar respaldos/despliegues sin una tarea autorizada para implementarlos.

Estrategia y pendientes: `docs/arquitectura_despliegue.md`; aceptación progresiva: `docs/checklist_preparacion_produccion.md`. Cada tarea requiere su alcance autorizado; la documentación de despliegue no autoriza por sí sola instalar infraestructura ni actuar sobre producción.

## Forma de trabajo y alcance

Repositorio `Fer-Banegas/FastRestaurant-v2`, rama principal `main`. Revisar estado Git y preservar cambios del usuario. No commits ni push sin instrucción expresa. No eliminar funcionalidades ni cambiar arquitectura aprobada sin consultar. Prioridad: integridad, seguridad, funcionalidad, trazabilidad, mantenibilidad, rendimiento y experiencia de usuario.

La migración inicial completa es `001_estructura_inicial.sql`; las modificaciones posteriores requieren nuevas migraciones, sin editar archivos ya aplicados. Usar el ejecutor y comprobaciones documentados en `database/postgresql/README.md`.

Las restricciones de entregas previas se interpretan según su alcance histórico. El propietario autorizó posteriormente la interfaz de login, el arranque técnico y ahora autenticación real, dashboard y tres cuentas de aplicación de prueba (administrador, mesero y cajero) exclusivamente en desarrollo. No cambiar credenciales PostgreSQL ni crear cuentas de prueba automáticamente al arrancar. La semilla manual está en `database/postgresql/seeds/001_usuarios_desarrollo.mjs`; no usarla en test o producción. Contraseñas como hash scrypt; sesiones opacas en cookie HttpOnly y hash SHA-256 en PostgreSQL; validar roles/permisos actuales y ámbito de empresa/sucursal en backend. No simular ventas o pedidos para llenar indicadores. Flujos de venta, caja, descuentos, inventario y demás módulos requieren su propia implementación autorizada. Estado y límites de esta entrega en `docs/autenticacion_dashboard_v2.md`.

La solicitud posterior de pantallas de Nuevo pedido y personalización autoriza únicamente interfaz y carrito local, según confirmación expresa del propietario. Referencia y límites en `docs/pantalla_nuevo_pedido_v2.md`. No guardar pedidos, inventar impuestos, modificar inventario ni simular confirmación de venta; una implementación operativa requiere su alcance propio.

El propietario amplió el flujo visual para habilitar Siguiente y completar datos/revisión de comer en restaurante, delivery y pickup. Conservar carrito y formularios separados por canal en memoria; mesas y disponibilidad son ejemplos. No interpretar el prototipo «Pagado» como autorización para registrar pagos manualmente ni «Enviar a cocina» como envío real: el alcance sigue siendo vista previa sin escrituras de pedidos, caja o inventario.

El módulo visual de Mesas está autorizado como vista previa: plano con estados/tiempos de ejemplo, filtros, búsqueda y preparación de carrito local desde una mesa disponible. No confundir esos datos con ocupación o reservas reales ni conceder permisos de gestión por una imagen. Alcance en `docs/modulo_mesas_v2.md`.

Las acciones visuales de Mesas incluyen menú contextual, reserva, consulta de carrito/pedido, edición, unión y revisión de liberación. Se autorizan como interfaz/formularios de vista previa: no aplicar reservas, cambios de estado, uniones, liberaciones, cobros, impresión o cancelaciones reales. No inventar un pedido asociado a una mesa de ejemplo. Liberación real requiere saldo cero y autorización, sin cierre automático por la imagen histórica.

Inventario fue autorizado expresamente como «Primero interfaz y formularios, sin modificar existencias»: resumen y carga ilustrativos, revisión y resultado de vista previa. No crear recepción, movimiento, saldo, folio ni comprobante real ni simular inventario registrado. Capacidades y estadísticas del prototipo son ejemplos, no sumas de unidades incompatibles. No otorgar permisos operativos por la imagen; integrar permisos específicos y transacciones reales requiere otro alcance. Documentado en `docs/modulo_inventario_visual_v2.md`.

La ampliación posterior de Inventario autoriza formularios locales de insumo/categoría/proveedor y descargas PDF/XLSX de prueba expresamente marcadas «VISTA PREVIA — SIN REGISTRO REAL». No crean folios, recepciones, movimientos ni existencias. Conservar esta distinción al integrar el registro operativo futuro.

Los módulos de Reportes y Usuarios/roles continúan como interfaces de vista previa: datos ilustrativos, filtros/gráficos, CSV de prueba y edición local de usuarios, roles y sucursales. No consultar personal/finanzas reales ni modificar cuentas, credenciales, permisos efectivos o auditoría por esta maqueta. Alcance en `docs/reportes_usuarios_visual_v2.md`.

Configuración/Impresoras y dispositivos se revisa desde el menú del usuario como maqueta: filtros, formularios y asignaciones solo en memoria. No probar conexiones, instalar drivers/agentes, enviar impresiones ni afirmar detección/estados reales sin implementación autorizada. Alcance en `docs/configuracion_dispositivos_visual_v2.md`.

## Entorno activo y promoción de estructura

Decisión del propietario del 27/10/2026: el backend local utilizará inicialmente `fastrestaurant_v2_test`, seleccionada en `backend/.env`. La estructura de test y dev debe mantenerse alineada mediante las mismas migraciones versionadas: probar primero en test, validar y promover la misma migración a `fastrestaurant_v2_dev`, comprobando equivalencia de catálogo e historial al terminar. No hacer cambios DDL manuales sin migración ni modificar migraciones ya aplicadas. Esta política no activa sincronización automática ni copia de datos, usuarios o credenciales. Durante la validación de una migración puede existir una diferencia temporal explícita entre ambos entornos. Eliminaciones de tablas/columnas o cambios con pérdida de datos requieren evaluación, respaldo y autorización expresa específica; no están autorizados globalmente por la solicitud de mantener estructuras iguales. Conservar la restricción de la semilla de usuarios: solo dev, sin ejecutarla en test automáticamente.

El propietario autorizó expresamente copiar las tres cuentas de aplicación de dev a test para iniciar sesión. La copia manual `database/postgresql/seeds/002_copiar_usuarios_dev_a_test.mjs` conserva hashes y asignaciones existentes, usa dev solo como origen de lectura y exige test vacío de datos de acceso; no copia sesiones ni sobrescribe cuentas. Esta excepción no cambia la restricción de la semilla 001 (solo dev) ni autoriza sincronización automática de datos o credenciales. Las tres cuentas ya están disponibles en test.

El 27/10/2026 el propietario autorizó una carga real de datos ficticios de inventario exclusivamente en test: semilla manual `database/postgresql/seeds/003_inventario_pruebas_test.mjs`, 36 insumos (12 por cada una de tres ubicaciones), recepciones/lotes/movimientos y políticas de stock. No promover estos datos a dev ni ejecutar la semilla al arrancar. Porciones recibidas ya fraccionadas, no producción interna ficticia. La autorización de datos no implementa endpoints ni conecta la maqueta visual. Detalle en `docs/inventario_datos_prueba_test.md`.

El propietario autorizó lectura real del inventario (resumen/detalle) y confirmó acceso solo al administrador de pruebas. API protegida por `inventario.ver`, ámbito de empresa/sucursal desde la sesión, sin permisos por nombre de rol ni datos restringidos ocultos solo en CSS. Semilla manual 004 concede ese permiso únicamente a admin.prueba en test. Resumen y detalle usan PostgreSQL; carga/descuento por zona solo consultan los productos y mantienen sus escrituras en vista previa. Detalle vigente: `docs/inventario_lectura_postgresql_v2.md`.

El 28/10/2026 el propietario autorizó el ingreso real de inventario exclusivamente en test desde el formulario tabular. Permiso `inventario.recibir` asignado manualmente solo al administrador de pruebas mediante semilla 007. Migraciones aditivas 004/005 mantienen estructura equivalente en test/dev; no copiar datos ni permisos a dev. Ingreso atómico con catálogos, presentación, lotes/vencimiento, recepción, movimientos, saldos y auditoría; idempotencia por clave/hash. No amplía autorización a descuentos, traslados o producción. Los flujos clásicos de vista previa permanecen delimitados. Detalle vigente: `docs/registro_recepciones_inventario_v2.md`.

La composición web en tabletas debe conservar, cuando el espacio lo permita, las columnas y filas de escritorio mediante medidas fluidas. No usar zoom global ni escalado que reduzca la legibilidad o las áreas táctiles. Tablas anchas mantienen desplazamiento contenido; teléfonos conservan su adaptación específica. Referencia: `docs/responsive_tablets_v2.md`.

El propietario confirmó operación sin internet conservando conexión al router/LAN. Mantener recursos de ejecución locales y no introducir dependencias externas obligatorias para login, navegación u operaciones locales. Esto no autoriza escrituras desconectadas ni sincronización de clientes. Procedimiento y pruebas en `docs/operacion_red_local.md`.

La ampliación posterior autoriza gestión real de ubicaciones exclusivamente en test para el administrador de pruebas: altas y cierre de ubicaciones con traslado interno completo, confirmado físicamente y sin ajustar cantidades. Permiso específico `inventario.ubicaciones.gestionar`; no autoasignarlo al arrancar. Preservar lotes, costos, cantidades, historial e idempotencia; bloquear reservas, ajustes/conteos y traslados pendientes. Esta autorización sustituye la limitación histórica de solo lectura para estas acciones concretas. Alcance: `docs/gestion_ubicaciones_inventario_v2.md`.

Decisión del 30/10/2026: preparar red y soporte sin asumir sistema operativo. La IP estable se configura por instalación en el router/servidor, nunca fijándola en el código. Registro privado y preflight en `ops/`; no activan red ni servicios. CI valida en tres sistemas; soporte remoto y despliegue automático requieren destino, acceso seguro, supervisor y recuperación verificados antes de activarse. Ver `docs/red_soporte_actualizaciones_v2.md`. El borrador de recepción es local, por usuario/sucursal, vence dos horas después de la última edición y nunca registra existencias automáticamente.

El 30/10/2026 el propietario amplió la gestión de ubicaciones en test a fichas editables con clase de almacenaje, comentarios, códigos automáticos por clase/sucursal y modalidad bruto/porcionado/mixto. Bruto prioriza lb y porcionado oz como peso individual para nuevos productos; no convierte saldos existentes ni modifica recetas/costos. Migración 006 se comparte en test/dev; normalización de códigos y modalidades de las cuatro zonas de prueba mediante semilla manual 009 solo en test. Mantener autorización efectiva, auditoría y edición con control de concurrencia. Detalle en `docs/gestion_ubicaciones_inventario_v2.md`.

Las preferencias de ubicación se amplían a dos unidades para modalidad mixta (migración 008): bruto lb/kg y porcionado oz/g/unidad. Son valores iniciales para nuevos productos, no conversiones ni restricciones retroactivas sobre existencias. En mixto se seleccionan de forma independiente las preferencias de granel y de porciones. Validar en backend combinaciones y reintentos; una unidad de conteo no equivale a un peso.

Los PDF generados por FastRestaurant y las vistas de impresión usan A4 vertical por defecto. Aplicar otra orientación solo cuando el propietario lo solicite expresamente para un reporte.

Para nuevos diálogos modales web, usar `<dialog>` con `showModal()`. El estilo global bloquea el desplazamiento del fondo mientras haya un modal abierto y conserva el desplazamiento dentro del diálogo.

El 05/11/2026 el propietario centralizó el stock mínimo en Insumos: crear/editar desde el catálogo aplica el mismo mínimo en las ubicaciones activas finales de la sucursal. Recepciones y demás pantallas solo lo muestran; no crean ni modifican políticas de stock. El catálogo permite clasificar insumos en bruto, porcionado o híbrido (migración aditiva 010 compartida en test/dev), sin convertir presentaciones, unidades ni existencias. Mantener permisos efectivos, concurrencia y auditoría.

Aclaración posterior del propietario: insumos porcionados son unidades listas para retirar y preparar, con peso/volumen individual definido (ej. 8 oz por porción). Cantidades, costo y mínimo se expresan en porciones enteras; el contenido físico se conserva separado. No reinterpretar fichas históricas de peso como conteos. Recibir porciones ya fraccionadas no autoriza registrar producción interna: porcionar materia prima requiere consumo/generación trazables mediante producción.

Bebidas: litros y mililitros se permiten solo para esta categoría en fichas nuevas. Cajas/cartones nuevos de bebidas deben declarar unidades por empaque y controlar saldo, costo base y mínimo en unidades individuales; la recepción multiplica empaques por contenido y conserva los datos originales auditados. No reinterpretar fichas históricas cuya base ya es CAJA/CARTON ni asumir un contenido estándar.

El 06/11/2026 el propietario autorizó conectar Proveedores al catálogo real de Inventario en test, con códigos automáticos, edición/inactivación auditada, formulario modal y reportes PDF/impresión A4 vertical. Migración aditiva 011 compartida en test/dev. Lectura por `inventario.ver`, alta por `inventario.recibir`, edición/inactivación por `inventario.insumos.editar`; sin nuevas concesiones de permisos. Detalles en `docs/proveedores_visual_v2.md`.

El 09/11/2026 el propietario autorizó salidas documentadas de materia prima en test: desde ubicaciones en bruto hacia un destino previsto porcionado o mixto, descontando únicamente origen por consumo manual, sin ingreso ni conversión automática en destino. Comprobante A4 con lotes, costos y hoja manual de resultados; historial inmutable e idempotencia. Permiso específico `inventario.salidas.registrar`, asignado expresamente solo a admin.prueba como cuenta provisional de Don Marco, Sebastián, Judit y chef; no extender al resto del rol administrador ni crear cuentas automáticamente. No sustituye ajustes sujetos a aprobación ni implementa producción interna. Detalle en `docs/salidas_materia_prima_v2.md`.

## Preferencia de interfaz

Al cambiar entre pestañas o categorías, usar cuando encaje una transición breve y perceptible como la del Historial de inventario. Deslizar el indicador activo y mostrar el contenido con un fundido y un desplazamiento vertical suave de unos 200 ms. Respetar la preferencia de movimiento reducido. Reutilizar el patrón en vistas similares o cuando el usuario lo solicite.

## Excepción temporal autorizada para bajas de inventario

Solo las bajas de inventario pueden aplicarse directamente con el permiso efectivo `inventario.bajas.aplicar_directa`. En esta etapa se concede exclusivamente a `admin.prueba` en test mediante la semilla manual 027 y un rol de uso específico. Las demás cuentas y los demás ajustes conservan la revisión por un supervisor distinto. Cuando estén listas las cuentas individuales de Don Marco, Judith y Sebastián, retirar la concesión provisional y asignar el permiso únicamente a esas tres identidades verificadas en su ámbito autorizado. Mantener confirmación explícita, versiones de lote, idempotencia, transacción y auditoría. La migración 034 mantiene la estructura equivalente en test/dev y la concesión de test no se promueve a dev.
