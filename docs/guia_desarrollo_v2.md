# Guía de desarrollo y mantenimiento de FastRestaurant v2

Consulta primero el [estándar del proyecto](../AGENTS.md). Los nombres de rutas, campos y archivos se muestran tal como existen para que puedas buscarlos en el editor.

## Estructura del proyecto

| Carpeta | Qué contiene |
| --- | --- |
| `frontend/app/pages` | Pantallas web. Nuxt deriva su dirección de la ruta del archivo. Por ejemplo, `inventario/insumos.vue` corresponde a `/inventario/insumos`. |
| `frontend/app/components` | Componentes de interfaz, organizados por módulo. Una pantalla los instancia en su plantilla Vue. |
| `frontend/app/composables`, `utils` y `middleware` | Estado y lógica reutilizable, utilidades y controles de navegación. Los permisos de interfaz ayudan a mostrar las acciones disponibles. |
| `frontend/app/assets/css` y `frontend/server/api` | Estilos compartidos y proxy de Nuxt hacia la API Express. Los componentes también pueden tener estilos locales en `<style scoped>`. |
| `backend/src` | Express. `app.js` monta los módulos en `routes`. Según el flujo, las rutas usan controladores o llaman a la lógica de aplicación. Los servicios y repositorios contienen reglas y consultas. `config/database.js` configura el acceso a PostgreSQL. |
| `database/postgresql` | Migraciones, semillas y herramientas de validación. El [modelo físico](modelo_fisico_v2.md) sirve para consultar tablas y columnas. |
| `mobile/lib` y `mobile/android` | App Flutter y código nativo de Android. Las vistas integradas reutilizan la web mediante WebView. |
| `shared`, `ops` y `docs` | Funciones compartidas, herramientas operativas y documentación. |

## Mapa por módulos

| Módulo | Entrada para orientarte |
| --- | --- |
| Inicio de sesión y permisos | `frontend/app/pages/login.vue`, `backend/src/routes/auth.routes.js` y `backend/src/middleware/auth.js`. |
| Dashboard y reportes | `frontend/app/pages/dashboard.vue` y `pages/reportes` dentro de `frontend/app`. La API tiene rutas de dashboard y de reportes. |
| Inventario | `frontend/app/pages/inventario` agrupa existencias, ubicaciones, categorías, proveedores, recepciones y bajas. Los formularios reutilizables están en `frontend/app/components/inventario`. La entrada de la API es `backend/src/routes/inventory.routes.js`. |
| Pedidos, recetas y mesas | `frontend/app/pages/pedidos` contiene el menú, el carrito, pedidos activos, historial y recetas. `frontend/app/pages/mesas/index.vue` muestra el plano. Revisa `kitchen-pilot.routes.js` y `menu.routes.js` para seguir las solicitudes. |
| Caja | `frontend/app/pages/caja.vue` coordina precuentas, cobros y consultas. Los turnos tienen su componente en `frontend/app/components/caja`. En el backend, consulta las rutas de Caja dentro de `kitchen-pilot.routes.js`. |
| Notificaciones | `frontend/app/pages/notificaciones.vue` y `frontend/app/components/navegacion` contienen la página, la campana y la navegación. |
| Usuarios y configuración | Las vistas están en `frontend/app/pages/usuarios.vue` y `frontend/app/pages/configuracion`. Comprueba las etiquetas de vista previa y la fuente de datos antes de asumir que se guardan cambios. |
| App móvil | `mobile/lib/modulos` contiene el acceso, la conexión y el inicio. `mobile/lib/compartido/conexion/vista_web_integrada.dart` es la entrada al puente con las vistas web de Android. |

Las rutas cortas del mapa, como `kitchen-pilot.routes.js`, se encuentran en `backend/src/routes`. El [índice de documentación](README.md) enlaza las reglas de negocio y el alcance de cada módulo.

## Cómo localizar y cambiar una pantalla

1. Parte de la dirección del navegador o busca el texto visible en el editor. Para Categorías, busca `Listado de categorías` en `frontend/app`.
2. En el archivo Vue, revisa `<template>` para ver qué se dibuja, `<script setup>` para seguir el estado y los eventos, y `<style>` para el aspecto. Sigue el nombre del componente cuando la pantalla delegue una sección.
3. Para cambiar un color o un espacio, busca la clase del elemento tanto en el componente como en `assets/css`. Comprueba la variable del tema y los estados de foco, selección y desactivación. El inspector del navegador muestra qué regla gana cuando coinciden varias.
4. Para agregar un campo de interfaz, localiza primero el estado del formulario y su enlace, normalmente `v-model`. Comprueba el valor inicial, el reinicio, los mensajes de error y el dato que se envía. Para un campo persistente que aún no exista en el contrato, define su alcance antes de tocar la API o la base.
5. Para cambiar una validación, sigue el evento de envío hasta la función que revisa el dato. La interfaz da respuesta inmediata y el servidor aplica las reglas que protegen los datos. Al reorganizar código, comprueba que los mismos casos se acepten o rechacen en cada capa.

## Cómo seguir una solicitud hasta PostgreSQL

Un ejemplo de lectura es `GET /api/dashboard`.

1. **Vue** presenta la pantalla en [dashboard.vue](../frontend/app/pages/dashboard.vue). Busca `useFetch('/api/dashboard'` para encontrar la llamada y los filtros.
2. **Nuxt** resuelve la pantalla y [reenvía la solicitud](../frontend/server/api/%5B...path%5D.js) a Express. El navegador recibe la respuesta por el mismo origen.
3. **Express** monta el módulo en [app.js](../backend/src/app.js). La [ruta de Dashboard](../backend/src/routes/dashboard.routes.js) comprueba sesión y permiso. El [controlador](../backend/src/controllers/dashboard.controller.js) valida los parámetros.
4. El [repositorio](../backend/src/repositories/dashboard.repository.js) usa el conjunto de conexiones de `pg` y consulta **PostgreSQL** con el alcance de la sesión. Para interpretar una tabla o columna, vuelve al modelo físico.
5. Express devuelve JSON y la pantalla decide cómo mostrarlo. Si un dato se ve mal, revisa en orden el valor recibido, la transformación y el formato visual.

Para un cambio local en Categorías, empieza con las pruebas web existentes mediante `node --test frontend/tests/*.test.mjs`. Revisa además la búsqueda con acentos, la apertura de una categoría, la paginación y el aspecto en ambos temas. Para saber qué comprueba la validación del repositorio, consulta [el flujo de CI](../.github/workflows/validacion.yml).

## Importes y verificación de Caja

- La precuenta muestra importes en lempiras. La vista de cobro convierte el total a centavos con `Math.round(importe * 100)`. Los campos de importe aceptan hasta siete dígitos enteros y hasta dos decimales, con punto o coma. El límite de cobro, incluida la propina, es de 999 999 999 centavos.
- Los descuentos porcentuales que admiten decimales usan centésimas de punto porcentual. Por ejemplo, 12,50 % se interpreta como 1250 y se aplica dividiendo por 10 000. Promoción y tercera edad calculan el descuento y la reducción de ISV por línea en `shared/prebill.mjs`. Primero se redondea la proporción elegida de la base y del ISV, luego se redondean el descuento y el nuevo ISV. Se conservan el orden de las operaciones y el redondeo al centavo.
- El principal es el total de la precuenta menos el descuento y la reducción de ISV aplicables. La propina porcentual se calcula sobre ese principal. El cambio es el efectivo recibido menos la suma del principal y la propina. El registro actual en Caja usa un solo método para cubrir el importe completo. Las porciones elegidas para el descuento de tercera edad pueden ser parciales dentro de una línea.
- El arqueo multiplica el valor en centavos de cada denominación por la cantidad contada. La diferencia resta el saldo esperado al efectivo contado. La entrega resta el fondo retenido. Los resultados se muestran en lempiras.
- Para la validación integral, comprobar que el formulario y el servidor coincidan en los importes rechazados. En particular, la vista de Caja no comprueba de forma explícita que el principal sea mayor que cero, condición que sí valida el servidor. Probar también el reintento con la misma clave cuando se pierde la respuesta y verificar que se conserva un solo cobro y su comprobante.

## Cómo está organizada la API

Una API REST ofrece recursos mediante direcciones HTTP. El método expresa la acción. Por ejemplo, `GET /api/inventario` consulta el resumen de existencias y responde con JSON. El código HTTP distingue un resultado correcto de una solicitud inválida, una sesión ausente o un permiso insuficiente. El método, la dirección, los campos, sus tipos y las respuestas forman parte del contrato que usan los clientes.

| Pieza | Responsabilidad | Ejemplo real |
| --- | --- | --- |
| Ruta de Express | Asocia un método y una dirección con los pasos que atienden la solicitud. | [inventory.routes.js](../backend/src/routes/inventory.routes.js) asocia `GET /` con `summary` bajo el prefijo `/api/inventario`. |
| Middleware | Ejecuta una comprobación común antes de llegar al controlador. Puede responder en ese punto o llamar a `next()`. | [auth.js](../backend/src/middleware/auth.js) identifica la sesión y comprueba el permiso efectivo de la sucursal. |
| Controlador | Lee datos de la solicitud, llama al código de aplicación y construye la respuesta HTTP. | [inventory.controller.js](../backend/src/controllers/inventory.controller.js) toma `req.session`, solicita el resumen y lo devuelve como JSON. El [controlador de Dashboard](../backend/src/controllers/dashboard.controller.js) también valida filtros antes de consultar. |
| Servicio | Organiza una tarea o concentra una regla que se puede reutilizar. | [inventory.service.js](../backend/src/services/inventory.service.js) ofrece las lecturas de Inventario. [order-history-period.js](../backend/src/services/order-history-period.js) traduce filtros del Historial a fechas de calendario de la sucursal. |
| Repositorio | Ejecuta consultas, pasa parámetros y devuelve los datos de PostgreSQL. | [inventory.repository.js](../backend/src/repositories/inventory.repository.js) consulta ubicaciones y saldos con el identificador de empresa y sucursal de la sesión. |
| Módulo compartido | Conserva una regla o un formato que usan tanto el navegador como el servidor. | [honduras-phone.mjs](../shared/honduras-phone.mjs) exporta el patrón, el mensaje y las funciones de validación del teléfono. |

### Recorrido de una lectura de Inventario

1. [La pantalla de Inventario](../frontend/app/pages/inventario/index.vue) llama a `useInventoryRead('/api/inventario')`. La respuesta alimenta las tarjetas y ubicaciones.
2. [El proxy de Nuxt](../frontend/server/api/%5B...path%5D.js) reenvía la solicitud a Express. [app.js](../backend/src/app.js) dirige el prefijo de Inventario a su router.
3. El router exige sesión y permiso de lectura. Su controlador llama al servicio con la sesión autenticada, que aporta el ámbito operativo.
4. El servicio llama a `inventorySummary`. El repositorio obtiene una conexión del `Pool` de `pg`, definido en [database.js](../backend/src/config/database.js) con variables de entorno privadas. Pasa empresa y sucursal como parámetros SQL. La lectura aplica el aislamiento ya definido para consultar ubicaciones y saldos en la misma vista de datos y devuelve la conexión al pool al terminar.
5. Express devuelve `locations`, `summary` y `consultadoEn`. Nuxt entrega esos campos al navegador y Vue los presenta.

Para ajustar la presentación, empieza en Vue. Para cambiar la validación de un campo, sigue el evento del formulario hasta el controlador o servicio y comprueba si existe una regla compartida. Para revisar qué datos se leen, abre el repositorio y sigue los parámetros hasta el modelo físico. Para cambiar acceso o ámbito, revisa el middleware, los permisos del router y el filtro en el repositorio como un mismo flujo.

### Riesgo de una refactorización del backend

| Riesgo | Componentes revisados en esta etapa | Verificación adecuada |
| --- | --- | --- |
| Bajo | Utilidades de nombres, teléfonos, tamaños de bebidas y cálculo de períodos de lectura. | Comparación de entradas válidas e inválidas, fechas límite y mensajes. |
| Medio | Filtros de Dashboard, rutas de Reportes, servicio de lectura de Inventario y repositorio financiero. | Comparar rutas, orden de middleware, estados HTTP, encabezados, JSON, SQL y parámetros mediante dobles de prueba. |
| Alto | Sesiones, permisos, disponibilidad de mesas y repositorios operativos de cobros, existencias, pedidos e impresión. Incluye módulos compartidos que deciden importes o movimientos. | Documentación y lectura del código. Las pruebas de transacciones, concurrencia y recuperación requieren un entorno autorizado. |

## Seguridad e integridad de una operación

### Inicio de sesión, roles y sucursal

[Las rutas de autenticación](../backend/src/routes/auth.routes.js) reciben la solicitud de inicio de sesión. [El servicio](../backend/src/services/auth.service.js) comprueba la contraseña mediante el hash scrypt y evalúa las sucursales activas disponibles para el usuario. Si se necesita elegir sucursal, la respuesta incluye las opciones permitidas. La sesión se crea después de comprobar nuevamente el acceso a la sucursal elegida.

El navegador conserva un token opaco en la cookie de sesión HttpOnly. PostgreSQL conserva su hash SHA-256 y registra cuándo vence o se revoca. En una solicitud privada, el servidor comprueba la sesión y vuelve a obtener las asignaciones vigentes. Un rol agrupa permisos. Los permisos efectivos se obtienen de los roles activos del usuario en esa empresa y sucursal. El frontend usa esa información para mostrar acciones y el backend decide qué solicitud puede ejecutarse.

Para seguir el ámbito, busca `req.session` en el controlador y los parámetros que el repositorio pasa a `client.query`. Por ejemplo, [Inventario](../backend/src/repositories/inventory.repository.js) usa empresa y sucursal de la sesión, y busca la ubicación solicitada dentro de ese ámbito. La ubicación también debe pertenecer al ámbito aunque su identificador sea válido.

### Transacciones, concurrencia e idempotencia

Una transacción usa la misma conexión de PostgreSQL desde `BEGIN` hasta `COMMIT` o `ROLLBACK`. Si un repositorio recibe una conexión de otra operación, normalmente el llamador ya controla la transacción. Busca quién obtiene y libera la conexión antes de mover una escritura. Una consulta ejecutada en otra conexión queda fuera de esa transacción.

- **Concurrencia** es lo que ocurre cuando dos operaciones coinciden en el tiempo. `FOR UPDATE` protege filas que se van a modificar. `pg_advisory_xact_lock` coordina operaciones que comparten una clave lógica durante la transacción. La revisión de un borrador o una cuenta comprueba que el dispositivo siga trabajando sobre la versión vigente.
- **Idempotencia** permite repetir una solicitud sin volver a aplicar su efecto. El repositorio consulta la clave de la operación y, en flujos como recepción y cobro, compara también una huella de los datos. Con la clave y datos originales se puede recuperar el resultado. Reusar la clave con datos distintos se trata como conflicto.

### Inventario, pedidos y cobros

En [recepciones](../backend/src/repositories/inventory-receipt.repository.js), el registro autorizado incorpora la recepción, sus lotes, los saldos y los movimientos dentro de la misma operación. En [bajas](../backend/src/repositories/inventory-loss.repository.js), la aplicación revisa cantidades y versiones de los lotes y registra los movimientos correspondientes. Consulta AGENTS.md para los permisos y la excepción provisional vigente. Una existencia reservada y una existencia disponible representan cantidades diferentes.

[El envío a cocina](../backend/src/repositories/order-kitchen.repository.js) verifica el borrador, su revisión y la selección apartada. Conserva el resultado confirmado para reconocer un reintento. El pedido, sus líneas, la comanda y los movimientos de inventario se registran dentro del flujo transaccional. La salida del papel se verifica por separado.

[El registro de cobro](../backend/src/repositories/cashier-payment.repository.js) comprueba la revisión de la precuenta, el turno y el método admitido. Bloquea la operación financiera y verifica la identidad del intento antes de registrar el pago y aplicarlo a la cuenta. Un punto de guardado permite manejar un fallo de impresión dentro del flujo de cobro. Consulta [Impresión](flujo_impresion_v2.md) para el recorrido del comprobante.

### Errores y diagnóstico

Para averiguar de dónde sale un aviso, busca primero su texto en el controlador, la validación o el repositorio. Algunos módulos convierten errores de negocio en una respuesta con código y mensaje. Un 409 puede indicar una revisión antigua o una operación en conflicto. Un 401 indica que la sesión requerida no está disponible y un 403 que la acción carece de autorización. En [app.js](../backend/src/app.js), el manejador general responde con los códigos de lectura del cuerpo cuando corresponde y usa una respuesta genérica 503 para errores inesperados. Registra el código técnico y evita incluir el cuerpo de la solicitud, credenciales o detalles de la consulta en la respuesta.

El [inventario de revisión](inventario_revision_backend_v2.md) registra qué piezas se refactorizaron y qué mecanismos se conservaron. El [registro de pruebas](pruebas_funcionales_pendientes_v2.md) distingue las comparaciones locales de los escenarios que necesitan una base y dispositivos de prueba.

## Cómo está organizada la aplicación Flutter

**Dart** es el lenguaje de la app móvil. **Flutter** dibuja la interfaz a partir de un árbol de widgets, además de ofrecer navegación, temas y acceso a las funciones nativas. Un widget describe una parte de la pantalla. Por ejemplo, [Logotipo](../mobile/lib/compartido/componentes/logotipo.dart) combina ícono y texto y es un StatelessWidget porque no administra un estado propio. [PantallaDashboard](../mobile/lib/modulos/inicio/pantallas/pantalla_dashboard.dart) es un StatefulWidget porque mantiene la respuesta de la API, los filtros y la página actual. Su método build describe qué se dibuja a partir de esos valores y setState solicita que Flutter vuelva a construir la vista.

- [main.dart](../mobile/lib/main.dart) inicia [Aplicacion](../mobile/lib/app/aplicacion.dart). Aplicacion configura MaterialApp, el tema claro y oscuro, y abre el login.
- Las pantallas viven en `lib/modulos`. El [login](../mobile/lib/modulos/autenticacion/pantallas/pantalla_login.dart) cambia el contenido mostrado cuando hay una sesión validada. El Dashboard usa sus propias acciones, menú y navegación hacia funciones integradas. La [pantalla de conexión](../mobile/lib/modulos/conexion/pantalla_conexion.dart) es un diagnóstico separado.
- Para cambiar el aspecto general, consulta ThemeData en Aplicacion. Allí están la paleta, bordes de campos y botones globales. Para cambiar el espaciado, ancho o composición de una pantalla, revisa su método build y los widgets que construye. El tema y el ancho disponibles determinan parte de la composición.
- [ClienteApi](../mobile/lib/compartido/conexion/cliente_api.dart) llama por HTTP al origen indicado por API_BASE_URL. Si se usa el origen de Nuxt, Nuxt reenvía las rutas de API a Express. El [servicio de autenticación](../mobile/lib/modulos/autenticacion/servicio_autenticacion.dart) invoca las rutas de sesión. El Dashboard consulta primero la sesión vigente y después obtiene los datos del resumen. PostgreSQL queda detrás del backend.
- La app comparte pantallas web completas mediante [VistaWebIntegrada](../mobile/lib/compartido/conexion/vista_web_integrada.dart). Comprueba la sesión y el permiso de la ruta, exige que el origen web coincida con el de la API y llama a Kotlin con MethodChannel. [MainActivity](../mobile/android/app/src/main/kotlin/com/example/mobile/MainActivity.kt) abre [VistaWebActivity](../mobile/android/app/src/main/kotlin/com/example/mobile/VistaWebActivity.kt), que instala la cookie en el visor, limita la navegación y coordina adjuntos, descargas y salida. La app espera el resultado de esa actividad. La sesión persistida en Android pasa por [SesionSegura](../mobile/android/app/src/main/kotlin/com/example/mobile/SesionSegura.kt), con almacenamiento cifrado asociado al origen.
- Para modificar el comportamiento dentro de una vista integrada, busca la ruta en `frontend/app/pages`. Para modificar el acceso desde Flutter, sigue la acción del Dashboard hasta VistaWebIntegrada y el puente Kotlin. Para un cambio en la API o los permisos efectivos, sigue la solicitud hasta Express.

El [inventario móvil](inventario_revision_flutter_v2.md) clasifica los archivos revisados y explica qué lógica se conservó.
