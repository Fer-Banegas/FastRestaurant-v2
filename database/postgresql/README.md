# Migraciones PostgreSQL de FastRestaurant v2

Requiere Node.js 24, dependencias existentes de `backend/` y PostgreSQL 18. El ejecutor usa `pg` mediante resolución desde backend, sin modificar su manifiesto ni introducir ORM. Lee `backend/.env` sin imprimir credenciales; no se necesita copiarlo.

Desde la raíz:

```sh
node database/postgresql/migrate.mjs inspect --database fastrestaurant_v2_test
node database/postgresql/migrate.mjs inspect --database fastrestaurant_v2_dev
node database/postgresql/migrate.mjs apply --database fastrestaurant_v2_test
node database/postgresql/validate.mjs
node database/postgresql/migrate.mjs apply --database fastrestaurant_v2_dev
node database/postgresql/migrate.mjs verify
```

`inspect` es solo lectura. `apply` exige destino explícito, comprueba `DB_NAME` autorizado, usuario, `current_database()` y versión. La conexión nunca usa una base predeterminada como `postgres`. Antes de primera aplicación exige ausencia de objetos/funciones de aplicación; cualquier objeto inesperado detiene la ejecución. No borrar/reconstruir para resolver conflictos: consultar al propietario.

Control: `schema_migrations`, versión, archivo, SHA-256 del SQL, SHA-256 de catálogo, fecha, duración y ejecutor. Migración e historial se confirman en una transacción y un advisory lock impide ejecución simultánea. Error hace ROLLBACK. Repetición verifica huella y estructura, sin ejecutar el SQL otra vez. No usar `IF NOT EXISTS` para ocultar diferencias.

El ejecutor acepta una secuencia ordenada desde `001`, sin huecos ni versiones repetidas. Comprueba el historial aplicado y su estructura antes de ejecutar pendientes; cada nuevo registro guarda la huella resultante de catálogo. Antes de modificar objetos, definir compatibilidad con datos. No reescribir una migración ya aplicada.

`001_estructura_inicial.sql` contiene la estructura completa. Las pruebas posteriores detectaron referencias polimórficas y alias ambiguos en tres funciones; `002_correccion_validadores.sql` las corrige mediante `CREATE OR REPLACE FUNCTION`, sin eliminar objetos ni datos. Se conserva íntegra la 001 ya registrada en test. Las instalaciones nuevas aplican ambas, en una misma transacción. No se usa una migración por tabla.

`003_precision_sanitizacion_auditoria.sql` precisa la identificación de claves PIN para conservar campos legítimos como `propina`. También es una sustitución no destructiva de función. El estado final requiere las tres migraciones; el ejecutor las registra y verifica individualmente.

`verify` abre ambas bases en lectura consistente y coteja tablas, columnas, tipos, nulabilidad, valores predeterminados, claves/restricciones validadas, índices, funciones, triggers, vistas, propietarios y ACL explícitas de objetos, además de historial y huellas de archivos. Para el esquema `public`, conserva su huella cruda por base y contrasta derechos efectivos: desarrollo ya tenía USAGE directo y pruebas lo hereda de PUBLIC. No altera esos grants preexistentes. La igualdad estructural no depende de contar tablas ni exige que esa representación de permisos sea idéntica. No compara credenciales, datos ni políticas de despliegue externas.

`validate.mjs` ejecuta pruebas de integridad exclusivamente en test dentro de transacciones que terminan en ROLLBACK; no conserva datos ficticios ni usa DROP/DELETE/TRUNCATE para limpiar. Durante preparación, `--candidate` permite cargar las correcciones 002/003 dentro de cada transacción reversible antes de confirmarlas. El registro de la migración sí permanece como evidencia técnica. No ejecutar manualmente fragmentos del SQL ni activar funcionalidades con esta herramienta.

`node database/postgresql/document.mjs` consulta exclusivamente test en lectura consistente y regenera `docs/modelo_fisico_v2.md` y `docs/diagrama_entidad_relacion_v2.md`. No ejecuta DDL ni modifica datos.

Estructura: `migrations/001_estructura_inicial.sql`. `seeds/` queda reservado, sin semillas de usuarios, contraseñas o datos de negocio inventados. Ver [reglas](../../docs/reglas_negocio_v2.md), [arquitectura](../../docs/arquitectura_datos_v2.md) y [validación](../../docs/validacion_postgresql_v2.md).

## Entorno local activo y cambios futuros

Desde el 27/10/2026 el backend local apunta a `fastrestaurant_v2_test` mediante `backend/.env`. Reiniciar el proceso backend para que recargue la configuración; el pool abierto no cambia de base automáticamente. El frontend sigue utilizando la misma API. Esto no configura un explorador de PostgreSQL en VSCode.

Cambios de estructura: crear una nueva migración, probarla en test, verificar integridad y aplicarla sin modificaciones a dev. Confirmar la equivalencia de ambas estructuras al finalizar. No copiar datos de pruebas ni sincronizar automáticamente DDL manual de pgAdmin/VSCode. Diferencias temporales durante la prueba deben ser explícitas; si falla la validación, corregir antes de promover. Las operaciones con pérdida de datos requieren su autorización específica y no se ejecutan por esta política general. La semilla `001_usuarios_desarrollo.mjs` permanece autorizada únicamente para dev.

## Cuentas copiadas a test por autorización expresa

Se copiaron manualmente desde dev las cuentas `admin.prueba`, `mesero.prueba` y `cajero.prueba`, con la misma empresa/sucursal de pruebas, roles, permisos y credenciales existentes. Dev se leyó con una transacción READ ONLY. No se copiaron sesiones, auditoría de dev, pedidos o inventario. No se modificó la estructura ni la contraseña de ninguna cuenta.

El script `seeds/002_copiar_usuarios_dev_a_test.mjs` documenta esta operación y solo permite origen dev/destino test con el usuario autorizado. Exige que las tablas de acceso y sesiones estén vacías en el destino; repetirlo ahora se rechaza sin sobrescribir ni duplicar datos. No debe ejecutarse al arrancar el sistema. No sustituye las migraciones ni habilita una réplica automática de datos. La semilla 001 sigue siendo exclusivamente para dev.

Se verificó el login real de las tres cuentas contra test mediante el servicio de autenticación existente; las sesiones de verificación se cerraron. Esto deja en test los correspondientes registros nuevos de sesión/auditoría, no sesiones importadas de dev.

## Inventario ficticio en test

Carga manual autorizada: `seeds/003_inventario_pruebas_test.mjs`, ejecutada en test el 27/10/2026. Exige inventario vacío y origen de usuario/sucursal de pruebas reconocido, rechaza repetir datos, no deshabilita validaciones y concilia entradas/saldos en una transacción. No ejecutar al arrancar ni en dev. Incluye 36 insumos y sus recepciones/lotes/movimientos; distribución y validación en `docs/inventario_datos_prueba_test.md` desde la raíz del proyecto. No cambia el esquema ni integra la API visual.

Permiso de lectura real: el propietario autorizó exclusivamente al administrador de pruebas en test. Semilla manual `004_permiso_lectura_inventario_test.mjs`, idempotente y auditada, añade `inventario.ver` al rol de esa cuenta sin alterar contraseñas ni estructura. No habilita movimientos, no se ejecuta al arrancar y no se promueve automáticamente a dev.

## Recepción real autorizada en test (28/10/2026)

Migraciones 004/005 añaden presentación/contenido y metadatos de recepción con integridad de unidad. Aplicadas y verificadas en ambas bases, sin copiar datos. Semilla manual `007_permiso_recepcion_inventario_test.mjs` concede `inventario.recibir` solo al administrador en test. La nueva API verifica destino test y no se activa por migración en dev. Ver `docs/registro_recepciones_inventario_v2.md`. El validador histórico de base vacía ya no es ejecutable sobre el conjunto sembrado; las pruebas de recepción usan transacciones con ROLLBACK.

## Configuración de ubicaciones (30/10/2026)

Migración aditiva 006 aplicada en test/dev: clase de almacenaje, modalidad de captura y comentarios. No convierte cantidades ni unidades históricas. Semilla manual `009_codigos_ubicaciones_test.mjs` normaliza las cuatro ubicaciones de prueba mediante operaciones auditadas, verifica saldos iguales antes/después y no se ejecuta al arrancar ni en dev. Alcance y nomenclaturas en `docs/gestion_ubicaciones_inventario_v2.md`.

Migración 007: preferencia nullable de unidad de masa por ubicación (lb/oz/kg/g), solo como valor inicial de captura. Aplicada primero en test y posteriormente en dev; equivalencia verificada. No se convierten existencias ni se cambian unidades de productos anteriores.

Migración 008: segunda unidad preferida para ubicaciones mixtas y restricciones por modalidad (bruto lb/kg, porcionado oz/g/unidad). Se inspeccionaron las preferencias existentes antes de aplicar. Test y dev equivalentes; cantidades, costos y unidades base de productos sin cambios.

Migración 010: clasificación nullable de insumos por modalidad bruto/porcionado/mixto. Aplicada en test y dev con el ejecutor y equivalencia verificada. No reclasifica filas históricas ni convierte existencias; la ficha del catálogo confirma la modalidad al editar.

## Salidas documentadas de materia prima (09/11/2026)

Migraciones aditivas 012/013 aplicadas primero en test y luego en dev, con equivalencia verificada. La API de salidas permanece limitada a test. La semilla manual `013_permiso_salidas_test.mjs` asigna `inventario.salidas.registrar` solo a admin.prueba, como cuenta provisional expresamente autorizada; no se ejecuta al arrancar ni en dev. No se crean existencias en el destino. Alcance y pruebas: [salidas de materia prima](../../docs/salidas_materia_prima_v2.md).

## Activación de compatibilidad por conservación

La migración 015 deja pendientes las fichas y ubicaciones existentes. Desde **Insumos**, guardar uno o dos tipos por ficha activa. Desde **Gestionar ubicaciones**, guardar un tipo por ubicación operativa. Las ubicaciones de tránsito del sistema quedan fuera de esta clasificación.

Antes de activar el bloqueo, verificar en la base autorizada que estas consultas no devuelvan registros:

```sql
SELECT codigo, nombre FROM insumos WHERE activo AND tipos_conservacion IS NULL;
SELECT codigo, nombre FROM ubicaciones_inventario
WHERE activa AND es_hoja AND tipo <> 'transito' AND tipo_conservacion IS NULL;
```

Tras verificar ambas listas, configurar `INVENTORY_ENFORCE_CONSERVATION=true` en el entorno del backend y reiniciar ese proceso. Esta opción activa el filtro y la validación de entradas y traslados. Durante la clasificación, el catálogo y las ubicaciones ya permiten guardar la configuración, mientras las operaciones siguen disponibles.

## Disponibilidad según vencimiento

La migración 033 centraliza el corte de vencimiento en la fecha local de la sucursal. Un lote fechado puede usarse durante su fecha de vencimiento y sale del disponible al comenzar el día siguiente. Los lotes sin fecha siguen sujetos a las demás condiciones de disponibilidad. PostgreSQL rechaza apartados nuevos y movimientos de consumo de lotes vencidos. El saldo físico y el historial se conservan, y la baja documentada sigue disponible.

Aplicada en test y dev con equivalencia verificada. La prueba en test comprobó el cambio a medianoche en Honduras, el saldo físico, la exclusión del disponible y el rechazo de un apartado y un consumo. Los datos utilizados en la prueba se restauraron con ROLLBACK.
