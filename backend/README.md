# Backend de FastRestaurant v2

Requiere Node.js 24, pnpm, dependencias ya instaladas y PostgreSQL 18 activo. No depende de VS Code ni de pgAdmin.

Abrir dos terminales desde la raíz del proyecto:

| Terminal | Comandos | Dirección predeterminada |
| --- | --- | --- |
| Backend | `cd backend` y luego `pnpm dev` | http://127.0.0.1:3000 |
| Frontend | `cd frontend` y luego `pnpm dev` | http://localhost:3002/login |

`pnpm dev` en backend usa el observador nativo de Node para reiniciar al cambiar módulos. Para ejecutar sin observador: `pnpm start`. Detener con Ctrl+C. Después de cambiar `.env`, reiniciar manualmente.

## Configuración

`src/server.js` carga `backend/.env` con Node nativo, antes de importar el pool. Las variables del proceso prevalecen sobre el archivo; también se puede iniciar sin archivo si todas las variables requeridas ya están definidas.

- Requeridas: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.
- Bases permitidas actualmente: `fastrestaurant_v2_dev` y `fastrestaurant_v2_test`.
- Usuario permitido: `fastrestaurant_v2_app`.
- `PORT`: puerto HTTP, predeterminado 3000, entero entre 1 y 65535.
- `HOST`: interfaz de escucha, predeterminada `127.0.0.1` (solo acceso local). Para una prueba LAN expresamente configurada, usar una interfaz accesible como `0.0.0.0` y acceder mediante la dirección del servidor; esto no configura firewall, HTTPS ni seguridad de producción.

No copiar credenciales al frontend, publicar `.env` ni cambiar contraseñas para arrancar. Esta entrega conserva el archivo privado existente. Los cambios de configuración pueden suministrarse mediante el entorno de la terminal, sin modificarlo.

## Comportamiento

Al iniciar se validan las variables, el destino autorizado, la identidad efectiva de PostgreSQL y su versión 18 mediante SELECT. Si falla la comprobación o el puerto está ocupado, el backend no queda operativo, informa el error sin imprimir credenciales y termina con código distinto de cero.

Al recibir SIGINT o SIGTERM se deja de aceptar HTTP, se espera el cierre de solicitudes activas y después se cierra el pool. El cierre tiene un límite de 10 segundos; si se supera, termina con error.

Visitar `/` sigue devolviendo **404**. La API implementada es:

- `POST /api/auth/login`: valida credenciales y crea sesión.
- `GET /api/auth/me`: identidad, sucursal y permisos actuales.
- `POST /api/auth/logout`: revoca la sesión.
- `GET /api/dashboard`: indicadores y pedidos filtrados por permisos.
- `GET /api/dashboard/finanzas`: misma consulta, exige además permiso financiero.

Las escrituras de autenticación requieren JSON y `X-FastRestaurant-Request: 1`; no se habilita CORS. Nuxt reenvía `/api` al backend desde el mismo origen del navegador. Cookie HttpOnly/SameSite=Lax, Secure cuando `NODE_ENV=production`. `SESSION_HOURS` es configurable entre 1 y 24; predeterminado de desarrollo: 8 horas. El rol actual de base y las bases permitidas siguen limitando producción.

El arranque no aplica migraciones ni crea cuentas. La semilla manual autorizada se ejecuta desde la raíz: `node database/postgresql/seeds/001_usuarios_desarrollo.mjs`. Solo permite dev, muestra claves recién generadas una vez y no restablece las existentes. No guardar esas claves en el repositorio.

## Pruebas

`pnpm test` verifica protección de API, validación, aislamiento transaccional y sanitización de auditoría en la base autorizada configurada. Las filas auxiliares se revierten con ROLLBACK. Para incluir los tres casos de login, suministrar por entorno `TEST_ADMIN_PASSWORD`, `TEST_MESERO_PASSWORD` y `TEST_CAJERO_PASSWORD` con las claves de las cuentas de desarrollo; sin ellas esos casos se omiten explícitamente. Las sesiones creadas por las pruebas se revocan conservando auditoría.

Alcance, permisos iniciales y limitaciones: [autenticación y dashboard](../docs/autenticacion_dashboard_v2.md).

## Base local activa

Decisión del 27/10/2026: `backend/.env` selecciona `fastrestaurant_v2_test`. Después de cambiar `DB_NAME`, detener el backend con Ctrl+C y ejecutar `pnpm dev` desde `backend/` para crear un pool con el destino nuevo. No hay que reiniciar PostgreSQL. Los datos/cuentas de dev no se transfieren a test. El mismo conjunto de migraciones se prueba primero en test y luego se promueve a dev; véase la guía de `database/postgresql/README.md`.

## Inventario de solo lectura

`GET /api/inventario` y `GET /api/inventario/ubicaciones/:id` requieren sesión válida y permiso efectivo `inventario.ver`. Ámbito desde la sesión autenticada; no aceptan empresa/sucursal seleccionadas por el cliente. No retornan costos. Disponible excluye reservas y lotes bloqueados/vencidos; umbrales de política por ubicación, sin mínimos inventados. No implementan escrituras. En test solo admin.prueba tiene este permiso por autorización expresa. Detalle: `docs/inventario_lectura_postgresql_v2.md` desde la raíz.

Pruebas específicas: `node --test tests/inventory-read.test.js` desde backend; exigen DB_NAME=test. Variables TEST_ADMIN_PASSWORD, TEST_MESERO_PASSWORD y TEST_CAJERO_PASSWORD habilitan los casos de login de esas cuentas sin guardar claves en el código.
