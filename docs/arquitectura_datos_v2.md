# Arquitectura de datos de FastRestaurant v2

Vigente desde el 23/10/2026. Stack: PostgreSQL 18, Node.js 24, Express 5, JavaScript ES Modules, pnpm y `pg`/Pool; Nuxt 4/Vue 3 y Flutter/Dart comparten API y base. Sin ORM, MySQL ni MongoDB. No se modifica el backend existente en esta entrega.

## Fuentes y alcance

Decisiones del propietario y [reglas v2](reglas_negocio_v2.md) prevalecen. Los archivos previos permanecen como historia y evidencia funcional compatible, sin ejecutar sus comandos o acceder a sus bases. La raíz `empresas` representa la unidad administrativa del restaurante; `sucursales` son sus operaciones. No se incluye un PMS hotelero.

La migración inicial contiene organización, acceso, configuraciones, catálogo/unidades, compras/recepciones, inventario por ubicación/lote, traslados con tránsito, conteos/ajustes, recetas/producción/preparados, menú, mesas/reservas, pedidos/cocina/canales, cuentas/pagos/caja/propinas/descuentos manuales, documentos/impresión, catering básico y auditoría. El diccionario de la estructura real se mantiene en [modelo físico](modelo_fisico_v2.md).

## Identidad y normalización

UUID generados por PostgreSQL sin extensión adicional; nombres españoles `snake_case`. Empresa obligatoria salvo raíz y control técnico de migraciones. Cada destino expone `(empresa_id,id)` y los destinos locales `(empresa_id,sucursal_id,id)`; las FK incluyen esos ámbitos. No se usan FK ficticias a identificadores polimórficos: cada origen de movimiento tiene referencia tipada. Auditoría sí usa entidad/registro genéricos para conservar hechos sin exigir destinos borrables.

Cantidades `NUMERIC(20,6)`, factores `NUMERIC(24,12)`, costos `NUMERIC(20,6)`, importes cobrables `NUMERIC(18,2)`, horas `TIMESTAMPTZ`, fechas de vencimiento `DATE`, IP `INET`, snapshots JSONB. El cliente `pg` debe conservar decimales como cadenas y usar aritmética decimal al implementar cálculos; no convertir dinero a Number para decidir importes.

Índices cubren FK y accesos por empresa, sucursal, estado, fecha, lote y entidad auditada. Unicidad con `NULLS NOT DISTINCT` evita duplicar existencias sin lote o configuraciones globales. Unicidad parcial protege caja abierta, ocupación activa, operación y orígenes de movimientos. No hay borrado en cascada. Historial se protege contra UPDATE/DELETE y tablas de negocio contra TRUNCATE; catálogos/operaciones se conservan o desactivan. Las concesiones rol-permiso pueden retirarse conservando auditoría.

## Libro de inventario y efectos únicos

Un solo catálogo físico incluye materia prima, preparado y reventa. `existencias` es proyección bloqueable; `movimientos_inventario` es libro. Solo ubicaciones hoja custodian cantidades. El lote pertenece al mismo insumo. Cada movimiento tiene delta en unidad base, versión consecutiva, actor, motivo, dos fechas y clave/hash de operación. El ejecutor futuro debe bloquear existencias en orden estable, insertar movimiento antes de actualizar saldo y establecer cantidad/version conjuntamente. Triggers diferibles verifican saldo=sum(delta) y cadena completa al commit; no actualizan el saldo automáticamente.

Preparación directa enlaza línea directa y receta; anticipada consume entradas y genera preparados por lote. Las líneas congelan modalidad de consumo. Un consumo de pedido debe corresponder al insumo preparado de esa línea, por lo que no puede representar simultáneamente consumo directo de ingredientes. La unicidad de orígenes evita repetir su movimiento; el backend debe reutilizar claves estables y controlar cantidad total por línea para evitar solicitudes semánticamente duplicadas con identificadores distintos.

Despacho y recepción de traslado generan pares conservando artículo/lote. El tránsito es una existencia real de custodia y puede quedar con remanente. Recepción interna no es compra. Cantidades acumuladas se validan bajo bloqueo. La autorización comercial de faltantes y recepciones excepcionales debe concretarse; esta entrega no inventa tolerancias.

Conteos materializan referencia y corte por artículo. El esperado se coteja con versiones del libro, no con reloj del cliente ni máximo global de secuencia. El procedimiento futuro determinará la compatibilidad física del corte y requerirá nueva verificación si hay ambigüedad. Ajuste sella el delta, exige aprobador distinto con permiso actual, no cambia antes de aprobar y requiere movimiento/estado aplicado en el mismo commit. Rechazados y aplicados permanecen inmutables.

## Finanzas e historia

Cuentas distribuyen productos; asignaciones y pagos son inmutables, cambios de exigible se expresan mediante eventos. Imputaciones no pueden exceder exigible ni cruzar cuenta. Partes, principal, propinas, desembolsos y efectivo concilian mediante restricciones diferibles. Redistribuciones tienen pareja compensada de la misma línea; descuentos enlazan su evento una vez. La aplicación comprobará además elegibilidad, centavos y autorización sobre base exacta.

Los cambios financieros adquieren un advisory lock transaccional por empresa. Es una protección inicial conservadora de agregados: permite transacciones cortas y evita validaciones agregadas concurrentes incompatibles. Puede limitar rendimiento si una empresa opera muchas cajas; el backend podrá refinar a bloqueos de agregados con orden estable y pruebas, sin debilitar invariantes. No hay bloqueo por mantener una pantalla abierta.

Admisión de pago y cierre se serializan. Turno cerrado es inmutable, cierre compara libro y exige resolver intentos pendientes. Propina no se suma dos veces al efectivo y conserva su fuente aunque se entregue en otro turno. Correcciones y traspasos son entidades separadas; su aplicación exacta, autoridad y estados de custodia requieren las futuras transacciones del backend. No existe flujo de devolución financiera ni emisión fiscal habilitado.

## Auditoría y permisos

Cambios de todas las tablas de negocio, salvo la propia auditoría, generan un evento en la misma transacción. Auditoría y libros son append-only; los JSON de auditoría se limpian recursivamente de claves sensibles. El contexto transaccional identifica actor/sesión; SQL sin contexto se registra como sistema. El registro de usuario en una FK no demuestra autenticación: el backend debe validar sesión y permisos antes de establecerlo.

FK compuestas impiden referencias cruzadas; no se habilitó RLS ni se promete aislamiento de lectura por usuario con el rol compartido actual. La API deberá filtrar todas las consultas por empresa/sucursal/permiso. El rol existente es propietario de objetos y puede alterar DDL: separar migración/ejecución y restringir privilegios antes de producción, sin cambiar roles globales o credenciales en esta entrega. No se alteran permisos de otros proyectos.

## Pendientes delimitados

| Pendiente | Límite del modelo inicial |
|---|---|
| Matriz de permisos real y duración de sesiones | Tablas y comprobación del permiso de ajustes; no usuarios ni credenciales precargados |
| Conectividad de casa/sitios externos, servidor por sucursal y eventual sincronización | Sitio externo y tránsito representables; no autonomía offline ni protocolo distribuido |
| Reservas de stock por pedido/evento, expiración y liberación | Cantidad reservada limitada por físico; protocolo y evidencia de reservas pendientes antes de usarla |
| Estándares de unidad, tara, rendimiento, tolerancias, subproductos y peso individual | Unidades/factores, consumo real, merma incluida, peso y lote; sin fórmulas físicas inventadas |
| Costeo y selección de lotes FIFO/FEFO/promedio | Costos históricos opcionales; no algoritmo de valoración o selección aprobado |
| Catering operativo y sobrantes reutilizables | Evento/estimaciones y vínculos; planificar no mueve ni reserva inventario |
| Tolerancias/autorización de traslados, exceso y faltante | Recepción hasta lo enviado; faltante queda en tránsito hasta ajuste aprobado |
| Reservas: duración, tolerancia, no-show y unión de áreas | Intervalos confirmados sin superposición; sin valores fijos supuestos |
| Versionado publicado de recetas, sustituciones, menú por estación | Versión y snapshot; backend deberá sellar y validar composición y enrutamiento |
| Cancelaciones parciales, recuperación y devoluciones financieras | Historia y referencias; no cancelar pagado sin flujo formal |
| Promociones automáticas, impuestos definitivos y fiscal SAR | Descuentos manuales, snapshots y comprobantes internos; no certificación normativa ni factura fiscal |
| Cierre corregido y traspaso a apertura | Relaciones y libros; ejecución debe conciliar custodia sin duplicar fondo |
| Impresoras reales y verificación física | Intentos y estado físico desconocido; prueba por equipo antes de marcar verificado |
| Retención, RPO/RTO, backup, seguridad LAN y despliegue | Documentar/aprobar y probar antes de puesta en servicio; no instalar servicios aquí |

Estos pendientes no impiden crear la estructura definida; sí impiden afirmar que los comportamientos correspondientes estén implementados. El siguiente trabajo de aplicación requerirá alcance propio. Esta entrega termina al validar esquema y documentación.
