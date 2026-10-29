# Plan técnico consolidado sin ejecución

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


Fuente: maestro v1.1, reglas 1–22 y 15.1/15.2 conservadas, complementos A–L. **100 tablas propuestas: 71 iniciales, 29 posteriores.** No se ejecuta este plan ni se crean migraciones. Selección/versión de Sequelize sigue evaluación técnica previa, sin instalación.

## Alcance vigente de primera versión

Local y efectivo; mesas/sesiones, pedidos/comandas/adiciones, cuentas/divisiones/redistribución pendiente, imputación específica o general por orden de agregado, intentos inciertos, propinas/desembolsos entre turnos y traspasos, cierres formales y correcciones vinculadas, permisos/auditoría, **descuentos manuales** e **inventario básico automatizado**. Documentos/impresión y contingencias locales son iniciales.

Inventario se divide en porciones de platillos con descuento al confirmar y en ingredientes con movimientos manuales autorizados. Disponibilidad manual es independiente, umbral de porciones inicial 3 configurable, alertas por audiencia. Conteos concurrentes y reporte de diferencia con autorización informática gerencial y firma manuscrita sobre impreso incluidos. No recetas ni relación automática platillo-ingrediente.

Posteriores: automáticos programados, Delivery/Pickup, procesamiento de tarjeta, fiscal, compras/lotes/traslados avanzados y sincronización/remoto. No mantener variantes antiguas que hacían manuales/inventario opcionales. Cantidad de tablas no equivale a endpoints ni a una migración única.

## Etapas recomendadas para implementar después de autorización

| Etapa | Trabajo futuro | Dependencias y aceptación verificable |
|---|---|---|
| 0 | Revisar/aprobar documentación, elegir versión PostgreSQL/ORM/entorno | Nueva autorización antes de instalar, crear base o escribir/ejecutar migraciones |
| 1 | Fundamentos PostgreSQL, migraciones controladas, claves/tenant, transacciones/idempotencia, registro de instalación | Orden de tablas del manifiesto, ensayo desde vacío y rollback controlado; ningún destino futuro ausente |
| 2 | Usuarios, cinco roles ampliables/múltiples, permisos/sucursal, auditoría y sesiones locales | Acceso sin internet, bloqueo local efectivo para operaciones nuevas sin invalidar historia |
| 3 | Catálogos, menú/impuestos históricos y mesas/sesiones | Concurrencia optimista, conflicto sin efectos parciales; nadie ocupa mesa por tener pantalla abierta |
| 4 | Inventario básico inicial: porciones y movimientos manuales de ingredientes | No oversell concurrente, agotado manual independiente, mínimos/alertas por roles; no consumo ingrediente por venta |
| 5 | Pedidos, confirmación con stock, cocina incremental/estados y notificación durable | Comanda/stock/importe en mismo commit, impresión no condiciona pedido; cancelación antes/después preparación devuelve sólo cuando corresponde |
| 6 | Cuentas, eventos de asignación, pagos específicos/generales, intentos e imputaciones | FIFO por agregado de producto, centavos exactos, pago desde confirmación, redistribuir sólo pendiente; cancelación completa parcial pagada bloqueada |
| 7 | Manuales autorizados y cálculo provisional, propinas/entregas, movimientos y traspasos | Manual sólo impagado, excepción de acumulación gerencial/motivo/cálculo; deuda de propina y efectivo separados, no doble ingreso |
| 8 | Cierre open/closing/closed y correcciones posteriores | closing bloquea nuevos intentos sólo esa caja, drena previos, closed inmutable; otra caja opera y siguiente turno mismo registro espera |
| 9 | Conteos concurrentes, reportes K y rectificaciones | Snapshot+hora/corte por ítem, movimientos legítimos considerados, ambigüedad pide verificación; gerente puede ajustar directamente con autorización; firma sólo manuscrita |
| 10 | Documentos operativos, tareas/intentos de impresión e integración | Recibo por abono, precuenta y reporte sin fiscal; evidencia física unknown advierte posible duplicado, reimpresión no crea orden |
| 11 | Despliegue LAN/arranque automático, backup físico seis horas + WAL, restauración y alertas | Perder internet no impide flujo; servidor/LAN caídos dejan operaciones pendientes de verificación; ensayo PITR y respaldo separado verificado |
| Hito v1 | Aceptación de las 71 iniciales integradas | Flujo real sin inventar reglas fiscales; no vender por tener pantallas o health solamente |
| 12 | Ampliaciones por dominio: opciones, reservas, otros canales y registros avanzados de ingredientes | Dependencias/restricciones por fase; nunca incluir recetas como ampliación aprobada |
| 13 | Promociones automáticas | Ahorro→prioridad→episodio de activación→identificador estable, nuevo episodio por reactivar, no retroactividad |
| 14 | Fiscal y pagos externos según autorización separada | Validación normativa previa de tributación/documentos y proveedor; no confundir recibo interno con factura |
| 15 | Transporte nube y solicitudes remotas, consolidación | Outbox/inbox, versiones/grupos, pending/applied/rejected y confirmación local; sin overwrite de finanzas |

Estos son lotes funcionales; el orden de tabla dentro de cada lote respeta [dependencias](dependencias-y-conjunto-minimo.md). Caja y catálogo deben existir como datos dependientes antes de ejecutar flujo, aunque su comportamiento se complete después. Notificaciones/impresión no se implementan como dependencia externa dentro de una transacción financiera. Captura durable/seguridad/backup se diseñan desde etapa1, aunque el ensayo operativo integral cierre etapa11.

## Casos de aceptación mínimos futuros

| Área | Casos a ejecutar cuando exista implementación |
|---|---|
| Pagos | Cuenta productos A pendiente100, B80, abono general150 asigna100/50; específico conserva selección; pagos simultáneos no sobrecobran; centavos y redistribución mantienen suma y pagado |
| Conexión | Cobro enviado con respuesta perdida queda pendiente; consulta misma clave encuentra commit sin duplicado. Efectivo físico declarado sin commit exige revisión antes de cerrar, no se descarta como failed |
| Pedidos | Adición a no finalizado genera sólo nueva comanda; tras finalizado orden nueva; pago no espera cocina; listo→servido y finalización idempotentes, liberación explícita sin deuda |
| Porciones | Stock5, confirmación2 deja3/alerta; dos pedidos simultáneos por últimas unidades no exceden; reintento no descuenta otra vez; agotado manual no se limpia al devolver |
| Cancelación | Antes de preparar devuelve salida original una vez; después no devuelve; recuperación física autorizada separada; parcialmente pagado no se cancela completo hasta resolver dinero formalmente |
| Ingredientes | Entrada/consumo/desperdicio/ajuste manual con permisos; venta no cambia ingredientes; alertas por mínimo y audiencia |
| Conteo | Baseline30, físico30 antes de cuatro ventas: saldo26, diferencia0. Lectura con movimiento solapado no demostrable pide verificación; no ajusta a30. Diferencia real aprobada aplica delta a saldo actual |
| Reporte K | Campos completos e ID único, firma manuscrita en impreso; autorización autenticada previa, gerente puede ajustar en misma operación. Sin scan ni certificado digital; rectificación conserva original |
| Caja | closing rechaza nueva admisión pero permite terminar previa; otra caja sigue; siguiente turno espera closed. Cierre diferencia exige gerente; corrección no muta snapshot y dinero actual no se retrodata |
| Propinas/traspasos | Recepción turnoA/entrega turnoB enlazadas, fuente no sobreentregada; traspaso que compone apertura no duplica entrada; fondos y deuda conciliados |
| Impresión | Pedido en Cocina aunque térmica falle; job/attempt conserva estados; ACK red no garantiza papel y reintento unknown advierte duplicado |
| Manuales | Sólo elegible impagado tras abono; no acumula por defecto; excepción exige gerente/razón/cálculo y audit; snapshots de cálculo provisional |
| Local/recuperación | Flujo con internet caído y LAN activa, arranque automático, autorización local; restaurar base física más WAL a punto concreto en entorno aislado sin repetir pagos/operaciones |
| Posteriores | Promos nueva activación por reactivar y UUID estable final; remoto no aplicado sin confirmación local, restore/reintentos sin duplicados |

No se ejecutaron estas pruebas funcionales ni SQL en la revisión. [Verificación](verificacion-coherencia.md) contiene sólo controles realmente realizados.

## Pendientes y límites

[Pendientes clasificados](decisiones-pendientes.md) acota lo restante sin reabrir A–L. No hay nueva pregunta funcional que impida proponer el esquema inicial con estados seguros de verificación; fiscal es bloqueante antes de su fase. Retención/RPO/RTO, seguridad LAN y herramientas de backup se precisan antes de desplegar; la frecuencia física/WAL ya está decidida. Diseño no significa implementación ni validación normativa.

## Entrega y siguiente acción

Actualizados maestro y documentos de modelo, ER, dependencias, arquitectura, análisis, promociones, trazabilidad, historial, pendientes y verificación. [Historial](historial-diseno.md) conserva decisiones previas y anexo duplicado archivado íntegro; ninguna regla1–22 fue renumerada o suprimida. No frontend/backend/código, instalaciones ni migraciones. El usuario revisa y aprueba el resultado documental antes de iniciar programación.
