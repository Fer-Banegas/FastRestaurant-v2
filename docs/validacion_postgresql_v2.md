# Validación de la estructura PostgreSQL de FastRestaurant v2

Entrega: 23 de octubre de 2026. Resultado: estructura creada en las dos bases autorizadas, comprobaciones de integridad aprobadas y equivalencia estructural verificada. La entrega termina en documentación y base de datos; no hay funcionalidades nuevas de aplicación.

## Destinos y entorno comprobados

| Elemento | Resultado |
|---|---|
| Motor real | PostgreSQL 18.4, instalación Homebrew |
| Node.js real | 24.22.0 |
| Express instalado | 5.3.0 |
| Cliente `pg` instalado | 8.23.1 |
| Usuario conectado | `fastrestaurant_v2_app` |
| Pruebas | `fastrestaurant_v2_test` |
| Desarrollo | `fastrestaurant_v2_dev` |
| Inspección previa | Ambas bases sin tablas, vistas, secuencias ni funciones de aplicación |
| Permisos previos | USAGE y CREATE efectivos sobre `public` en ambas |
| Datos finales | Cero filas de negocio en ambas; solo historial técnico de migraciones |

No se conectó a bases de proyectos anteriores. La prueba del argumento prohibido `postgres` fue rechazada por la validación del CLI antes de abrir conexión. No se modificaron credenciales, roles globales o permisos ajenos.

## Migraciones aplicadas

| Versión | Archivo | SHA-256 del archivo |
|---|---|---|
| 001 | `001_estructura_inicial.sql` | `056009d2781e6ca1da2b36daa08bcb98485f9d285c701baa0b63d331733b5814` |
| 002 | `002_correccion_validadores.sql` | `23d7ead831a49b964803baf5b5d70765cd48289e301b54dce1aacd4d350d0888` |
| 003 | `003_precision_sanitizacion_auditoria.sql` | `34a97131e157b6786d520149a2d5de3a2196f86f12aabf83442840180289cca8` |

La 001 contiene todas las tablas, relaciones, índices y protecciones iniciales. Las primeras pruebas de escritura detectaron referencias a campos de triggers compartidos y alias PL/pgSQL ambiguos; se resolvieron en 002. La precisión de redacción de PIN, para conservar `propina`, se resolvió en 003. Se conservaron los archivos ya aplicados y sus huellas. Las correcciones candidatas se probaron en transacciones con ROLLBACK antes de confirmarse. No se borraron/reconstruyeron objetos ni bases.

Orden real: inspección de ambas bases → 001 en test → pruebas y corrección 002 en test → suite correcta → 001/002 en dev → precisión 003 validada primero en test → 003 en dev → comparación y documentación final. Las repeticiones posteriores no aplicaron migraciones adicionales. No se realizó una migración por tabla.

## Estructura comprobada en cada base

| Objeto | Cantidad por base |
|---|---:|
| Tablas de negocio | 92 |
| Tabla técnica `schema_migrations` | 1 |
| Total tablas | 93 |
| Claves primarias | 93 |
| Claves foráneas | 385 |
| Restricciones CHECK | 238 |
| Restricciones UNIQUE | 250 |
| Índices, incluidos PK/UNIQUE y parciales | 751 |
| Vistas | 2 |
| Funciones de integridad | 22 |
| Triggers de usuario | 430 |
| Migraciones registradas | 3 |

Todas las tablas tienen PK y todas las restricciones catalogadas aparecen validadas. Los tipos, columnas, nulabilidad, predeterminados/cálculos, definiciones de FK, CHECK y UNIQUE, índices, funciones, triggers, vistas, propietarios y permisos explícitos de objetos fueron cotejados, además de los archivos e historial de migración. El [diccionario](modelo_fisico_v2.md) agrupa y enumera las tablas por módulo y describe columnas/restricciones; el [ER](diagrama_entidad_relacion_v2.md) presenta las referencias por módulo.

Huella de estructura equivalente, igual en ambas:

`797b176bf02a60d396ff5d65ee981a77907d72cc7f53fcb7932445068e1bba1f`

Existe una diferencia preexistente de representación de grants del esquema `public`: dev concede `USAGE` directamente al usuario de aplicación, mientras test lo hereda de `PUBLIC`. En ambas el usuario tiene USAGE/CREATE y PUBLIC tiene USAGE. Se conservaron esos permisos, sin alterarlos para forzar igualdad textual. Las huellas crudas locales incluyen esa diferencia y sirven para detectar deriva por base:

- Test: `788ede8a0a630a01ddb7ac2c0ad60392c20d08b03cbb4b57b509868c5d865ea4`.
- Dev: `f56d1f785976daeddd94483db9fec2828d0137abfffb3daf6f29801b24be64e5`.

Por tanto, se confirma equivalencia de estructura y permisos efectivos, sin afirmar identidad textual de aquella ACL heredada.

## Pruebas de escritura ejecutadas

Comando: `node database/postgresql/validate.mjs`. Resultado final: **32 aprobadas, cero fallos**. Cada caso abre una transacción en test, utiliza datos temporales y termina con ROLLBACK. Se comprueba después que no quede ninguna fila de negocio.

| Área | Casos comprobados |
|---|---|
| Ámbito | FK rechaza referencias entre empresas y ubicación de otra sucursal |
| Unicidad | No duplicar existencia sin lote; no repetir clave de movimiento |
| Libro | Saldo no cambia sin movimiento; entrada/consumo concilian; no negativo; versión obsoleta rechazada |
| Historia y secretos | UPDATE de libro/auditoría rechazado; redacción JSON anidada sin perder propina |
| Aprobación | Autoaprobación rechazada aun teniendo permiso; supervisor sin permiso rechazado; pendiente sin movimiento |
| Ajustes | Detalle presentado sellado; aplicación exige movimientos; aplicación única e inmutable; versión cambiada impide aplicar; rechazo no se reabre |
| Conteos | Referencia 30, salida legítima 4 y corte previo no producen diferencia ficticia; lectura verificada inmutable |
| Mínimos y ubicaciones | Alerta con disponible igual al mínimo; padre hoja y ciclos rechazados |
| Consumo y producción | Línea sin modalidad preparada no consume preparado; producción anticipada + venta no repite materia prima; directa no añade consumo preparado |
| Recepción | Confirmación y entrada única compatibles; confirmación sin entrada rechazada |
| Traslado | Despacho 4/recepción 3 conserva total y deja 1 en tránsito; sobre-recepción rechazada |
| Finanzas | Pago/partes/imputación/propina/efectivo concilian; pago inmutable; exigible no baja del pagado |
| Caja | Cerrando rechaza nuevos intentos; cierre confirmado inmutable |
| Reservas | Superposición de reservas confirmadas de una mesa rechazada |
| Catering | Planificar no mueve ni reserva stock |

También se lanzaron dos migradores simultáneos sobre test: ambos terminaron con **cero migraciones pendientes/aplicadas**, historial sin duplicados y huellas correctas. No se hizo una prueba de carga ni de todas las carreras posibles de pedidos, cocina, stock y pagos entre conexiones concurrentes; esas pruebas deberán acompañar las transacciones futuras del backend.

## Archivos y límites de entrega

- `AGENTS.md`: contexto persistente, stack y límites de seguridad.
- Documentación vigente: índice, reglas, arquitectura, diccionario, ER y esta validación. Documentación histórica preservada.
- SQL 001–003, ejecutor, utilidades de conexión/catálogo, validación y generación del diccionario bajo `database/postgresql/`.
- No se cambiaron backend, frontend o móvil. Los cambios de manifiestos y archivos que ya existían al comenzar se preservaron. Sin instalaciones, commits o push.

Pendientes concretos y responsabilidades del backend están en [arquitectura](arquitectura_datos_v2.md): autenticación y permisos en cada acción, filtros por empresa/sucursal, transacciones y claves estables, corte físico de conteos, control de cantidades por línea, cancelaciones/devoluciones, fórmulas fiscales, reservas de stock, catering operativo, validación de unidades, impresión real, conectividad y despliegue. No se presentan esas funcionalidades como implementadas.

El rol actual es propietario de objetos y podría deshabilitar protecciones con DDL. La separación de migrador/ejecución, seguridad LAN y recuperación productiva quedan pendientes antes de producción; no se modificaron roles o credenciales para ello. La estructura creada y verificada no equivale a una certificación de operación productiva.
