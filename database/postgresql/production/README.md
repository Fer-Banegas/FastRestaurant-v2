# Línea base productiva 034

Esta herramienta instala únicamente el esquema. La configuración del backend sigue limitada a DEV y TEST. El aprovisionamiento productivo y la concesión de privilegios operativos pertenecen a la etapa 2B. No usar este procedimiento en ARPSERVER ni en una base comercial hasta que se autoricen esas etapas.

## Archivos

- `history-034.json` fija el commit histórico y las huellas de los 34 archivos originales.
- `baseline-034/baseline.sql` es el artefacto de esquema. `manifest.json` identifica el commit de origen, la cadena histórica, PostgreSQL, Node, Git, las herramientas PostgreSQL, la plataforma, la huella estructural y el SHA-256 del artefacto. Se publica la huella SHA-256 del manifiesto por un canal autorizado separado del artefacto. Una huella recalculada sobre una copia recibida no demuestra su autenticidad.
- `generate.mjs` construye y comprueba la línea base en un clúster nuevo. `migrate.mjs` instala, verifica o avanza una base vacía ya aprovisionada y expresamente autorizada.
- `integrity.test.mjs` verifica el contrato sin abrir conexiones a PostgreSQL.

## Generación y validación en macOS o Windows

1. Obtener autorización para el ensayo en el equipo seleccionado. Informar que el programa creará un clúster bajo el directorio temporal privado del usuario, escuchará únicamente en `127.0.0.1:55434` y usará identidades efímeras con SCRAM. El puerto debe estar libre. No ejecutar con permisos administrativos. En Windows usar el directorio temporal protegido por los permisos de la cuenta dedicada.
2. Preparar Node.js 24, Git, dependencias del backend mediante el lockfile y los binarios PostgreSQL 18 `initdb`, `pg_ctl` y `pg_dump`. Ejecutar desde un checkout de la versión verificada. Los originales deberán coincidir tanto con Git como con el manifiesto histórico. No se lee `backend/.env`.
3. Ejecutar desde la raíz. El directorio de salida debe ser nuevo.

   ```powershell
   node database/postgresql/production/generate.mjs --approved-disposable 'RUTA_BIN_POSTGRESQL_18' 'DIRECTORIO_NUEVO'
   ```

4. El generador usa `initdb` con UTF-8 y locale C para el ensayo. Comprueba la identidad del clúster y su directorio físico antes de crear sus dos bases internas. Aplica el SQL original 001–034, en orden y bajo bloqueo transaccional, a la base histórica interna recién creada. Extrae solo el esquema con `pg_dump`, sin el historial de migraciones y con propietarios y ACL separados. Retira únicamente el par de metacomandos de protección de psql que el propio generador solicita a pg_dump. No ejecuta semillas ni copia datos de otras bases.
5. Restaura la línea base en la segunda base interna y compara catálogo, columnas, restricciones, índices, funciones, vistas, triggers y configuración de secuencias. Propietarios y ACL se excluyen de la comparación estructural y quedan sujetos al diseño 2B. Verifica el historial, ensaya la migración 035 y comprueba el rollback de una 036 sintética que intenta confirmar la transacción. Esas dos migraciones son internas al ensayo y no se incluyen en el artefacto.
6. El programa primero detiene PostgreSQL y elimina su directorio temporal. Después escribe los dos archivos de salida y muestra las huellas. Si no se puede detener o limpiar el clúster, informa la ruta y falla. En caso de interrupción abrupta, comprobar el directorio y el proceso PostgreSQL asociado a ese clúster antes de detenerlo mediante su propio `pg_ctl -D`. No eliminar el directorio mientras la instancia esté activa. No usar comandos globales para detener PostgreSQL.

El artefacto incluido se verificó en macOS ARM64 con PostgreSQL 18.4. Para el ensayo posterior en Windows, verificar primero los archivos distribuidos con el SHA-256 del manifiesto previamente aprobado, correr las pruebas sin base y generar en un directorio independiente. Comparar la huella estructural y la cadena histórica con el artefacto publicado. Las versiones de herramienta y los encabezados de pg_dump pueden cambiar entre versiones menores o plataformas. No exigir que los manifiestos de dos herramientas distintas sean idénticos. El despliegue instala los bytes del artefacto publicado y rechaza divergencias estructurales en el destino.

## Instalación y verificación en una base ya autorizada

Este procedimiento describe el contrato para la etapa siguiente. Esta herramienta no crea bases ni roles. Requiere una base PostgreSQL 18 vacía, `fastrestaurant_v2_prod`, con el login controlado `fastrestaurant_v2_migrator` y la capacidad explícita de asumir `fastrestaurant_v2_owner`. El maestro de instalación debe verificar el OID de la base previamente por un canal administrativo autorizado y suministrar estos valores al proceso:

| Variable | Valor requerido |
|---|---|
| `FR_MIGRATION_HOST` | `127.0.0.1`. No se admite un destino remoto. |
| `FR_MIGRATION_PORT` | Puerto TCP explícito y verificado. |
| `FR_MIGRATION_DATABASE` | `fastrestaurant_v2_prod`. |
| `FR_MIGRATION_DATABASE_OID` | OID decimal de la base aprovisionada. Se vuelve a verificar en cada operación. |
| `FR_MIGRATION_USER` | `fastrestaurant_v2_migrator`. |
| `FR_MIGRATION_PASSWORD` | Credencial privada del rol de mantenimiento, disponible solo al proceso autorizado. |
| `FR_BASELINE_MANIFEST_SHA256` | SHA-256 aprobado del manifiesto, obtenido por el canal de versión autorizado. |

Con la aplicación fuera de servicio y un respaldo previo si corresponde:

```powershell
node database/postgresql/production/migrate.mjs install 'DIRECTORIO_BASE_VERIFICADO'
node database/postgresql/production/migrate.mjs verify 'DIRECTORIO_BASE_VERIFICADO'
```

`install` comprueba identidad de sesión, OID, versión, durabilidad y ausencia de objetos inesperados. Asume localmente el propietario, aplica el artefacto y comprueba equivalencia dentro de la misma transacción. Registra una fila en `schema_baseline` con versión 034, procedencia, huellas, fecha e identidad ejecutora. `schema_migrations` existe y queda vacía. `verify` es transaccional de solo lectura y comprueba el catálogo, historial y migraciones pendientes.

En una versión futura aprobada, `apply` reconoce el registro de la línea base y aplica únicamente archivos comunes desde 035, en secuencia sin saltos. Verifica el catálogo actual antes de ejecutar cambios, conserva el bloqueo compartido con el ejecutor histórico e inserta los registros bajo la misma transacción que el SQL. El SQL del artefacto y de las migraciones productivas se ejecuta dentro de un bloque PostgreSQL que rechaza control de transacciones de los archivos. Las migraciones deben ser transaccionales y venir de un artefacto confiable y verificado. Esta etapa no implementa firma ni promoción automática. Después de 2B, los cambios intencionales de ACL deberán pasar por migración o un procedimiento revisado que conserve el control de deriva.

Una segunda instalación en una base ya inicializada se rechaza. Ante un error de identidad, catálogo, huellas, permisos o formato, conservar el estado y detenerse para revisión. No corregir la discrepancia editando el historial ni recreando una base comercial.

## Pruebas sin base

Con las dependencias del backend instaladas:

```powershell
node --test database/postgresql/production/integrity.test.mjs
git ls-files --eol 'database/postgresql/migrations/*.sql'
```

En Windows, se puede calcular el SHA-256 con `Get-FileHash -Algorithm SHA256` y cotejarlo con el publicado. Conservar UTF-8 sin BOM y LF. `.gitattributes` fija LF para el SQL histórico, futuro y productivo. No renormalizar ni editar las migraciones históricas.
