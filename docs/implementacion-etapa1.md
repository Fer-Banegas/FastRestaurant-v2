# Primera etapa implementada — 15 de octubre de 2026

> Informe histórico de la primera entrega. Después se autorizó la demostración: las nueve tablas se renombraron a español mediante migración y se incorporó inventario mínimo. El estado vigente está en [guía de demostración](guia-demostracion-2026-10-16.md) y [modelo físico](modelo-fisico-demo.md).


Autorización: únicamente fundamentos PostgreSQL, migraciones, identidad, roles, permisos y auditoría. Las reglas del maestro v1.1 continúan siendo autoridad funcional. Los documentos del modelo completo describen 100 tablas propuestas: esta entrega sólo materializa nueve, sin cambiar el alcance de los módulos posteriores.

## Archivos de la entrega

Modificados en backend: `package.json`, `package-lock.json`, `.env.example`, `README.md`, `src/app.js`, `src/server.js`, `src/middlewares/error.middleware.js`.

Añadidos en backend: `src/config/sequelize.js`, `src/db/migrate.js`, `src/db/migrations/202610150001-foundations.js`, `src/db/seed-access.js`, `src/services/password.js`, `src/services/identity.service.js`, `src/repositories/identity.repository.js`, `src/routes/identity.routes.js`, `scripts/migrate.js`, `scripts/seed-access.js`, `scripts/bootstrap.js`, `test/identity.integration.test.js`.

Documento añadido: este informe. No se editó `.env`, el maestro ni los prototipos del frontend.

## Estado comprobado

- Bases locales fastrestaurant_dev y fastrestaurant_test accesibles; ambas estaban sin tablas públicas antes de comenzar.
- Dependencias directas agregadas y fijadas: sequelize 6.37.8 y umzug 3.8.3. pg existente conservado.
- Migración versionada aplicada en fastrestaurant_dev: restaurants, branches, users, roles, permissions, role_permissions, user_branch_roles, audit_events y auth_sessions.
- SequelizeMeta es sólo bookkeeping técnico adicional de migraciones, no entidad funcional de las 100 propuestas.
- Segunda ejecución: cero migraciones pendientes; no sync del ORM ni migración automática al arrancar.
- No se crearon usuarios, restaurantes ni sucursales reales. Alta inicial mediante CLI interactiva, contraseña oculta y transacción auditada; requiere que el usuario proporcione datos y contraseña.
- Cinco roles iniciales y catálogo de cuatro permisos exclusivos de identidad preparados por semilla idempotente por restaurante. No se asignan privilegios de módulos ausentes. La semilla no restituye concesiones retiradas.

## Integridad y seguridad

FK compuestas de tenant en asignaciones, roles/permisos, sesiones y auditoría; unicidad de username insensible a mayúsculas dentro del restaurante; unicidad de código de sucursal/rol/permiso; RESTRICT para referencias históricas; índices de FK y acceso. Hashes scrypt con sal para contraseña y formato validado; PIN nullable sin flujo habilitado; tokens opacos con sólo SHA-256 persistido, expiración y revocación. Validación local viva de usuario/sucursal/roles/permisos en cada acción.

Auditoría append-only con trigger que impide UPDATE/DELETE/TRUNCATE, metadata permitida y request_id. Escritura de operación sensible y auditoría comparten transacción. Los permisos administrativos se verifican por ámbito y no permiten conceder privilegios superiores a los propios; modificaciones de roles compartidos o bloqueo global exigen autoridad en las sucursales afectadas.

Los bloqueos de identidad son transaccionales cortos por restaurante; no hay bloqueo por mantener pantalla abierta. Las operaciones son locales y no requieren nube. Sesión depende de AUTH_SESSION_TTL_SECONDS explícito; no se fija unilateralmente su duración definitiva.

## Verificaciones ejecutadas

| Comando o comprobación | Resultado |
|---|---|
| Acceso previo a ambas bases y listado de tablas | Correcto; sin tablas públicas inicialmente |
| npm run check | Correcto |
| npm test | 24 pruebas contabilizadas, 24 pasan, 0 fallos, 0 omitidas |
| Migraciones de integración | Desde vacío, concurrentes, repetición y down/up en esquema temporal |
| npm run db:migrate en desarrollo | 1 migración aplicada |
| Repetición npm run db:migrate | 0 aplicadas |
| npm run db:check | SELECT 1 correcto |
| Inspección posterior de desarrollo | Nueve tablas funcionales + SequelizeMeta; cero usuarios |
| npm audit | Seis entradas moderadas abiertas; no se declara limpio |

La suite usa PostgreSQL real: validación previa de URL y current_database(), esquema aleatorio exclusivo dentro de fastrestaurant_test y limpieza sólo de ese esquema. No se borra ni trunca public ni otra base. Incluye SQL directo para FK/uniqueness/hashes, login válido/fallido, token hash, expiración, aislamiento entre restaurantes y sucursales, permisos y múltiples roles, revocación efectiva, bloqueo local/logout, audit append-only, semillas y rollback completo ante fallo de auditoría.

Durante desarrollo del test de fallo de auditoría se detectó que bind vacío interpretaba delimitadores $$ en SQL de función. Se corrigió el repositorio para no enviar bind vacío; la suite completa posterior pasa. El error HTTP 500 que se genera intencionalmente en ese caso comprueba rollback y no indica fallo del resultado final.

## Problemas y acciones pendientes

npm reporta avisos moderados transitivos de uuid (Sequelize) y sprintf-js vía argparse (Umzug), seis entradas contando las cadenas. Las soluciones automáticas propuestas retroceden versiones mayores; no se ejecutó audit fix --force. La API no usa esas funciones con buffers UUID ni formatos sprintf de entrada externa; los avisos permanecen abiertos para evaluación/actualización antes de producción.

El usuario PostgreSQL de desarrollo es propietario, por lo que un acceso DDL privilegiado puede deshabilitar triggers. Antes de producción separar propietario/migrador y rol de ejecución sin DDL, configurar HTTPS/LAN, respaldos físicos/WAL y recuperación. Son tareas de despliegue pendientes, no realizadas.

Acciones locales del usuario: elegir AUTH_SESSION_TTL_SECONDS en backend/.env, ejecutar npm run identity:bootstrap en terminal y conservar los UUID impresos. No se necesitan otras tablas ni otra instalación PostgreSQL para probar esta entrega. README contiene comandos, rutas, cuerpos y límites. La duración definitiva y recuperación de acceso mantienen su condición de pendientes.

No implementados: cambio/recuperación de contraseña o PIN, administración HTTP de restaurantes/sucursales, interfaz de autenticación ni módulos operativos. No se incorporan tablas branch_nodes/change_events/backup_runs aún porque no están dentro de las nueve autorizadas. La futura captura de cambios durables deberá integrarse antes de módulos operativos/sincronización, sin declarar esta base como solución completa de respaldo o nube.

Siguiente paso: revisión de esta etapa, configuración/alta inicial por el usuario y autorización expresa del siguiente módulo. No se inicia la segunda etapa automáticamente.
