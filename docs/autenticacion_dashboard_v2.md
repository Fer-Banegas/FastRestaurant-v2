# Autenticación real y dashboard v2

Entrega autorizada por el propietario el 23/10/2026: conectar la interfaz con backend/PostgreSQL, abrir dashboard después del login y crear tres cuentas de aplicación para pruebas. Amplía los alcances anteriores sin cambiar el stack, las credenciales PostgreSQL o las reglas de inventario/finanzas. No es una habilitación de producción.

## Flujo implementado

Nuxt `/login` → proxy del mismo origen `/api/auth/login` → Express → usuario activo en PostgreSQL → verificación de contraseña → selección de sucursal autorizada → creación de sesión → cookie HttpOnly → `/dashboard` → API de resumen con permisos actuales.

Backend separado en rutas, controladores, servicios de autenticación, middleware y repositorios. El entorno se carga antes de importar módulos que construyen el pool. Una consulta de sesión vuelve a comprobar empresa, usuario, sucursal, asignaciones y roles activos. Si cambia un permiso, el siguiente acceso refleja el cambio. El rol llamado Administrador no recibe excepciones implícitas ni autoaprobación de ajustes.

Si un identificador coincide con varios usuarios activos, se rechaza de forma genérica para no elegir otra empresa arbitrariamente. Si un usuario tiene varias sucursales disponibles, el login solicita selección después de verificar su contraseña. No hay cambio de sucursal en una sesión ya abierta ni recuperación/registro de usuarios implementados.

## Decisión de interfaces adaptadas por permisos

El propietario confirmó que las referencias visuales de administrador, gerente, mesero y cocina deben resolverse mediante pantallas compartidas que carguen los privilegios del usuario, sin duplicar un dashboard por cada nombre de rol. Los roles son agrupaciones configurables; los permisos efectivos proceden de las asignaciones activas en la empresa/sucursal y pueden combinar varios roles.

El frontend debe adaptar menú, tarjetas, columnas y acciones según esos permisos. Un elemento sin autorización se oculta; una acción autorizada pero aún no implementada o temporalmente indisponible se distingue de la falta de permiso. El backend conserva la obligación de autorizar cada operación y limitar los datos enviados. Ocultar datos ya recibidos no sustituye la autorización.

Las cuatro imágenes adjuntas se conservan como referencias de perspectivas visuales: resumen financiero para los accesos correspondientes, indicadores operativos para atención y enfoque de pedidos para cocina. No determinan por sí solas permisos, fórmulas, turnos o ámbitos de estaciones. La matriz completa y los módulos no implementados se concretarán en sus respectivas tareas.

Estado actual: ya se consultan permisos efectivos en backend y se limita el alcance de pedidos e información financiera. El dashboard todavía muestra tarjetas financieras como «Restringido» al mesero y acciones de módulos pendientes deshabilitadas; la adaptación completa de menús y composición según esta decisión sigue pendiente. Esta actualización registra la decisión, sin cambiar código ni otorgar nuevos accesos.

## Credenciales y sesiones

- Contraseñas con sal aleatoria y scrypt de Node nativo, N=131072, r=8, p=1, clave derivada de 64 bytes; comparación de longitud fija con `timingSafeEqual`. No se guardan claves legibles en SQL, semillas, frontend o documentación.
- Token opaco aleatorio de 256 bits; PostgreSQL conserva solo SHA-256. Cookie `fr_session`, HttpOnly, SameSite=Lax, Path=/ y Secure en entorno productivo. No se devuelve el token en JSON ni se almacena en localStorage/sessionStorage.
- Duración provisional de desarrollo: 8 horas absolutas, configurable mediante `SESSION_HOURS` (1–24). «Recordar usuario» no amplía la sesión y conserva solo el identificador. Duración e inactividad para producción deben revisarse antes del despliegue.
- Logout revoca la sesión y elimina cookie. Sesiones expiradas/revocadas o con membresía inactiva no autorizan API. La interfaz por sí sola nunca concede permiso.
- Intentos limitados por IP de conexión al backend: 30 cada 15 minutos y almacenamiento acotado; derivaciones concurrentes limitadas a dos. Con el proxy Nuxt, clientes pueden compartir esa IP: antes de producción hay que definir proxy confiable, identidad de cliente y limitación persistente/distribuida. El contador local se reinicia con el proceso.
- Escrituras de autenticación requieren JSON y cabecera personalizada; se rechaza Sec-Fetch-Site cross-site y no se habilita CORS. El proxy Nuxt conserva el mismo origen y no expone su destino privado como configuración pública.
- Inserción/revocación de sesiones utiliza contexto transaccional de usuario y motivo. Los triggers registran auditoría sin hash de contraseña ni hash/token de sesión. Errores no imprimen cuerpos de login ni objetos de conexión.

Referencias técnicas: [almacenamiento de contraseñas OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) y [gestión de sesiones OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Estos mecanismos no sustituyen validación de seguridad productiva, HTTPS ni separación de roles PostgreSQL.

## Cuentas de desarrollo

Semilla manual: `database/postgresql/seeds/001_usuarios_desarrollo.mjs`. Rechaza cualquier base distinta de `fastrestaurant_v2_dev` y usuario PostgreSQL distinto del autorizado. Verifica identidad antes de escribir, usa una transacción/bloqueo y no modifica estructura ni ejecuta migraciones.

Crea `Restaurante de pruebas v2`, `Sucursal Centro · pruebas` y estas cuentas cuando no existen:

| Identificador | Rol | Permisos iniciales |
| --- | --- | --- |
| admin.prueba | Administrador | dashboard.ver, dashboard.finanzas.ver, pedidos.ver_sucursal |
| mesero.prueba | Mesero | dashboard.ver, pedidos.ver_propios |
| cajero.prueba | Cajero | dashboard.ver, dashboard.finanzas.ver, pedidos.ver_sucursal |

También admite sus correos con dominio reservado `@fastrestaurant.test`. Las claves aleatorias de cada cuenta se entregan al propietario; la semilla muestra solo las recién generadas. Repetirla no cambia claves ni duplica cuentas/asignaciones. No se ejecuta al arrancar y no crea roles o usuarios PostgreSQL. Esta matriz es limitada a las funciones actuales; no concede permisos de cobro, usuarios, inventario o aprobación de ajustes aún no implementados.

No se insertan pedidos, pagos o ventas para imitar los números del prototipo. La semilla deja trazabilidad de preparación como sistema con motivo explícito. La excepción de pruebas se documenta en RN02; no autoriza cuentas de demostración universales en producción.

## Dashboard y definiciones

Se toma la imagen adjunta como referencia: barra lateral, buscador superior, perfil, saludo/fecha, cuatro indicadores y pedidos recientes. Responsive con navegación modal en móvil y tabla convertida en tarjetas cuando falta ancho.

Las consultas se filtran por empresa y sucursal de la sesión, nunca por un ámbito confiado al navegador. `pedidos.ver_sucursal` permite sucursal completa; `pedidos.ver_propios` limita a `tomado_por = usuario actual`. Sin alguno de estos permisos no se consulta el dashboard. La información financiera exige `dashboard.finanzas.ver` y no se envía al mesero.

| Elemento | Definición actual |
| --- | --- |
| Fecha | Día local de la sucursal; el backend calcula límites en PostgreSQL usando su zona horaria. |
| Ventas de hoy | Principal cobrado: suma de imputaciones vinculadas a pagos del día local; excluye propinas. No es facturación, utilidad ni cálculo fiscal. |
| Ticket promedio | Principal cobrado dividido por número de pagos con imputaciones del día; se rotula «Por pago · sin propinas». No promedio por pedido. Sin cobros muestra —. |
| Activos | Pedidos confirmados, en_preparacion, listos o servidos del ámbito autorizado, aunque se crearan antes de hoy. |
| Listos | Pedidos activos con estado listo en el mismo ámbito. |
| Completados | Pedidos creados hoy que actualmente están finalizados; no pretende contar finalizaciones de pedidos creados en días anteriores. |
| Total de pedido | Exigible actual de cuentas mediante `v_saldos_cuentas`; si aún no hay asignaciones muestra —. No suma un importe estimado como si fuera cobrado. |
| Tiempo de preparación | — mientras no se implemente una métrica sustentada en eventos de cocina; no se inventan tiempos. |

Importes agregados en PostgreSQL NUMERIC y enviados como cadenas; el cliente solo los formatea para presentación. No se muestran porcentajes de variación inventados.

Búsqueda por código, cliente o número de mesa; filtros por estado y tipo; listados ordenados por fecha/id; páginas de diez; botón Ver todos limpia filtros. Actualización manual y cada 30 segundos con la pestaña visible. Error de backend muestra reintento; no se presenta como una base vacía. Un estado vacío correcto distingue falta de operaciones de falta de coincidencias.

Los botones de venta, mesas, descuentos y notificaciones no ejecutan acciones: aparecen deshabilitados o sus submenús identifican las acciones pendientes. La pantalla no implementa todavía POS, caja, gestión de pedidos o alertas. No se habilitan accesos ficticios por seleccionar un rol.

## Evidencia de verificación

- Compilación Nuxt correcta y flujo navegador de los tres roles con PostgreSQL real.
- Login incorrecto rechazado; contraseña eliminada del formulario tras error; dashboard protegido sin sesión; recarga conserva sesión; logout bloquea reutilización.
- Cookie HttpOnly/SameSite; almacenamiento navegador solo contiene identificador recordado; sin token o contraseña en almacenamiento web.
- Mesero sin información financiera; endpoint financiero responde 403. Se comprobaron búsqueda, filtros, navegación móvil y estados vacíos.
- Ocho tamaños/orientaciones entre 320 y 1698 px sin overflow horizontal ni errores JavaScript.
- Suite de backend: ocho pruebas satisfactorias, incluidas autenticación por rol, intención de solicitud, validación, aislamiento por empresa/sucursal/usuario, búsqueda/paginación, sanitización de auditoría y conservación de 93 tablas.
- Filas auxiliares de aislamiento creadas dentro de transacción y revertidas con ROLLBACK; sesiones reales de prueba revocadas sin borrar historia.

Pruebas reproducibles: `pnpm --dir backend test`. Los casos de login requieren `TEST_ADMIN_PASSWORD`, `TEST_MESERO_PASSWORD`, `TEST_CAJERO_PASSWORD` por entorno; sin ellas se omiten explícitamente. No se versionan sus valores.

No se aplicaron migraciones, cambiaron tablas o credenciales PostgreSQL, instalaron dependencias ni realizaron commits/push. Las bases de proyectos anteriores no se utilizan. La base test no recibió cuentas permanentes. Los pendientes productivos de la [arquitectura de despliegue](arquitectura_despliegue.md) siguen vigentes.

## Actualización posterior: vista previa de nuevo pedido

El propietario autorizó interfaz y carrito sin guardar pedidos. La navegación y el botón Nuevo pedido ahora abren `/pedidos/nuevo` según permisos de lectura existentes; el guardado y los módulos operativos siguen pendientes. Encabezado y navegación se comparten con el dashboard. Ver [alcance y pruebas del carrito](pantalla_nuevo_pedido_v2.md).

Actualización del 27/10/2026: por solicitud expresa del propietario, las tres cuentas de desarrollo se copiaron a `fastrestaurant_v2_test`, incluyendo empresa/sucursal y asignaciones necesarias, sin cambiar sus credenciales. Se verificó el inicio de sesión de cada una y se cerraron las sesiones de verificación. Dev no se modificó. La copia manual y sus restricciones se documentan en `database/postgresql/README.md`; no se ejecuta automáticamente ni permite sobrescribir cuentas existentes.
