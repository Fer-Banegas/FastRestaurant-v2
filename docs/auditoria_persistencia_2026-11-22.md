# Auditoría de persistencia — 22 de noviembre de 2026

Actualización posterior del propietario: se conserva la caducidad de dos horas **solo para borradores**. Migración 022 y pruebas de aislamiento sustituyen la retención sin caducidad descrita en la auditoría original de abajo. Inventario y demás registros confirmados no se modifican al vencer un formulario.

Solicitud del propietario: revisar pérdida aparente de inventario, recuperar ingresos verificables y retirar guardados únicamente en memoria. El propietario confirmó durante la revisión que la recuperación se limita a ingresos desde el 19/11/2026. No restaurar los conjuntos descartados el 1 y el 16 de noviembre.

## Evidencia de inventario

Destino verificado: `fastrestaurant_v2_test`, usuario `fastrestaurant_v2_app`. Lectura transaccional consistente, sin modificar cantidades, recepciones ni movimientos.

| Ubicación | Modalidad | Insumos con posiciones | Lotes/posiciones |
|---|---|---:|---:|
| Almacen Seco 1 | Porcionado | 3 | 3 |
| Freezer Cocina 2 | Bruto | 5 | 7 |
| Refrigerador cocina | Porcionado | 0 | 0 |
| Refrigerador Piscina | Porcionado | 0 | 0 |
| Freezer Cocina 1 | Mixto | 0 | 0 |

Cuatro recepciones confirmadas: `ENT-SHAK0Q7M-BTDF` (cuatro insumos), `ENT-FT02UL7B-NU19` (café, huevos y pan), `ENT-26NB492Z-3B2E` (camarones y cangrejo), `ENT-4EXYBHGQ-ORA4` (camarones). Diez detalles, diez lotes, diez posiciones y diez movimientos. Cada detalle confirmado tiene exactamente un movimiento de recepción. El saldo de cada posición coincide exactamente con la suma de sus movimientos; cero diferencias.

Alitas (`INS-043`) existe en el catálogo importado el 19/11, pero no tiene lotes, posiciones ni recepción actual. Crear una ficha no registra existencias. No hay evidencia verificable para inventar cantidad, costo o ubicación. La auditoría antigua menciona «Alitas de pollo brutas», retiradas con el conjunto ficticio del 1/11; es otro registro, excluido expresamente de esta recuperación.

No se encontraron eliminaciones de recepciones, detalles, movimientos o existencias posteriores al 19/11 en la auditoría conservada. Las últimas eliminaciones de ese conjunto corresponden al 16/11. Esto acredita lo observable en el historial, no prueba que un formulario no confirmado haya llegado alguna vez al servidor.

No hubo ingresos desde el 19/11 que fuera necesario reinsertar. Restaurarlos otra vez duplicaría cantidades. Los respaldos del 1/11 y 16/11 tienen productos y ubicaciones diferentes y no se mezclaron con el inventario actual.

## Causas y correcciones

1. Los borradores pendientes se vaciaban automáticamente después de dos horas sin editar. Migración 021: vencimiento nullable, sin valor automático; se conservaron los contenidos que aún existían. Backend y formulario dejan de eliminarlos por inactividad. Solo confirmar o descartar expresamente los cierra. Esto no recupera contenidos ya vaciados antes de la corrección.
2. Configuración del menú modificaba solamente un `useState` de Vue. Ahora GET/PUT `/api/menu` consulta/confirma PostgreSQL. Guarda producto, categoría, precio/disponibilidad por sucursal, receta e ingredientes con una transacción y auditoría. Cambiar receta crea una versión nueva; conserva las anteriores. Identificador estable evita duplicar al reintentar tras perder la respuesta; versión evita sobrescribir una edición concurrente. No se concedieron permisos nuevos: gestión con `menu.gestionar` o el permiso existente `inventario.insumos.editar`; lectura con acceso efectivo a pedidos o gestión. Escrituras limitadas a test como el resto del alcance operativo actual.
3. El menú deja de reconstruirse con ejemplos. Las instantáneas de productos del borrador de pedido permanecen dentro de ese borrador y no sustituyen el catálogo del servidor.
4. Las rutas históricas `/inventario/cargar` y `/inventario/nuevo`, que ofrecían guardado local, redirigen a recepción real y catálogo real. Los formularios operativos esperan respuesta del servidor. El cliente avisa al cerrar con cambios de borrador aún pendientes y trata de enviarlos al ocultar la pantalla; no promete guardar una edición que no fue confirmada por el servidor.
5. Cada conexión del pool solicita `synchronous_commit=on`. El arranque rechaza `fsync`, `full_page_writes` o `synchronous_commit` desactivados. No hay semillas, reinicios de datos ni restauraciones automáticas en el arranque.

## Estado por módulo y límites

| Módulo | Fuente/guardado actual | Pendiente antes de producción |
|---|---|---|
| Login, sesiones y permisos efectivos | PostgreSQL | Revalidar login de las tres cuentas con sus contraseñas privadas; no se cambiaron credenciales |
| Catálogos, proveedores y ubicaciones | PostgreSQL | Operaciones habilitadas en test según permisos vigentes |
| Resumen/detalle, recepciones y movimientos | PostgreSQL, transaccional e idempotente | Aceptación comercial en destino y respaldo/recuperación externos |
| Salidas de materia prima y solicitudes/revisión de bajas | Repositorios PostgreSQL y autorización específica | Conservar alcance y aprobación independiente; no equivalen a producción interna automática |
| Borradores de recepción/pedido | PostgreSQL privado por cuenta/sucursal, sin caducidad automática | No son una operación confirmada; no hay autonomía offline |
| Configuración de platillos y recetas | PostgreSQL tras esta corrección | Validación visual final en los dispositivos físicos; no activa por sí sola ventas/cocina/pagos |
| Pedidos generales | Borrador persistente; finalización de vista previa separada del piloto real | Implementar y aceptar registro comercial general, cocina, impuestos/pagos según reglas definidas |
| Mesas y reservas | Vista previa con ejemplos y estado de interfaz | Integración operativa pendiente |
| Usuarios/roles/sucursales en pantalla de gestión | Maqueta local; no modifica identidades ni accesos reales | Gestión autorizada de cuentas y permisos pendiente |
| Reportes financiero/insumos | Vista previa ilustrativa | Consultas y conciliación reales pendientes |
| Impresoras/dispositivos | Configuración de maqueta local | Persistencia/configuración comercial e integración de impresión pendientes |
| Preferencia de tema | Almacenamiento local del navegador | No es un registro de negocio |

Por estos pendientes **no está acreditado que todo el sistema sea persistente ni que esté listo para producción**. No se implementaron ventas, pagos, cambios de permisos o conexiones a hardware por deducción de una maqueta. Conservar esta distinción hasta definir y verificar cada operación.

## Pruebas y protección

- Batería completa: 89 pruebas; 83 aprobadas, cero fallos, seis omitidas porque requieren contraseñas de prueba que no estaban disponibles. Se actualizaron fixtures antiguos a las reglas actuales: 100 tablas, conservación explícita y mínimos centrales sin asignación automática a ubicaciones. No se desactivaron validaciones para hacer pasar pruebas.
- Pruebas de platillos: producto/precio/estado, receta y sus versiones, auditoría, repetición exacta sin duplicados, conflicto de edición e identidad sin permiso. Escrituras de pruebas terminan en ROLLBACK.
- Pruebas de borradores: recuperación, privacidad, conservación tras inactividad, concurrencia, cierre único y reintentos. Cliente: fallo de red no informa guardado y cambios durante un envío se serializan.
- Tres ciclos con backend temporal aislado: SIGTERM, SIGKILL y SIGTERM. Consulta mediante procesos/conexiones independientes tras cada cierre: mismas huellas de tablas, sin diferencias de saldo. No se detuvo el backend activo del usuario ni PostgreSQL.
- Nuxt: compilación con directorio temporal separado. No se afirma haber probado físicamente un corte eléctrico, disco dañado o reinicio de PostgreSQL; no se provocaron esas fallas sobre los datos del usuario.
- Migración 021 aplicada primero en test, probada y promovida a dev; ejecutor oficial confirmó estructura e historial equivalentes. Sin copiar datos entre bases.
- Respaldo manual privado del estado actual: `tmp/respaldos/2026-11-22T07-07-56.875Z/negocio-persistencia-test.json`, SHA-256 `f5c8aea5a53ad4343a68ad7a9fa2cacf274bd255d46776450eb7c88d89ec6a02`. Conserva JSON original de PostgreSQL para no redondear cantidades; incluye borradores y datos de negocio, sin cuentas, hashes ni sesiones. Es copia parcial relacional de negocio, no un respaldo completo recuperable por sí solo de todo el clúster.

Configuración observada: `fsync=on`, `synchronous_commit=on`, `full_page_writes=on`, `data_checksums=on`, `wal_level=replica`; `archive_mode=off`. Tablas funcionales permanentes, ninguna temporal/unlogged. El usuario de aplicación tiene propiedad/capacidad DDL en este entorno: no equivale a un usuario restringido de producción. No se alteraron credenciales, propiedad ni privilegios durante esta tarea.

Un reinicio de frontend/backend no debe borrar una transacción confirmada; una edición pendiente no confirmada puede perderse si el dispositivo se apaga antes de enviarla. La resistencia a fallas físicas requiere además almacenamiento fiable, UPS, respaldos fuera del equipo, retención y restauración comprobada. Falta definir destino y operación de esos respaldos, y verificar la instalación de producción; no se instaló infraestructura ni se afirmó pérdida cero absoluta.

Diagnósticos manuales reproducibles: `node backend/scripts/audit-persistence.mjs`; respaldo parcial explícito `node backend/scripts/backup-inventory.mjs --crear`; reinicios aislados `node --test backend/tests/persistence-restart.test.js`. No ejecutarlos automáticamente al arrancar ni usar la copia parcial para sobrescribir registros.
