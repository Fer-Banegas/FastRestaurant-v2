# Trazabilidad consolidada de reglas y decisiones

Fuente: maestro v1.1. Conserva22 principales+15.1/15.2 (24 entradas) y añade12 complementos A–L sin renumerar. Modelo técnico **100 tablas,71 iniciales,29 posteriores**. Columnas de pruebas son criterios futuros, no resultados ejecutados. Propuestas técnicas no se convierten en reglas funcionales aprobadas.

## Reglas originales

| Regla | Decisión aprobada | Soporte técnico propuesto | Prueba/pendiente relevante |
|---|---|---|---|
| 1 | Flujo Local/efectivo, propinas y operación LAN inicial; externos después | 71 iniciales del manifiesto, módulos locales | Flujo integrado sin internet; manuales iniciales y automáticos posteriores B |
| 2 | Varios pedidos y nuevos consumos con abonos sin alterar pagos | table_sessions/orders, líneas, imputaciones y eventos | 600−300+200=500, no duplicar deuda |
| 3 | Liberar explícitamente sólo saldo cero; pago no libera | table_session_members + bloqueo sesión/saldo | Carrera contra nuevo pedido; acción explícita y saldo cero R3 |
| 4 | Cobrar desde confirmado sin esperar cocina | payments y estados operativos independientes | Pagar antes de listo no sirve producto |
| 5 | Abonos efectivo independientes y conciliables por turno | payments/parts/payment_allocations/cash_movements | Reintento mismo pago y saldo; asignación específica/general A.1/A.2 |
| 6 | Diferencias autorizadas, cierre con mesas pendientes | operational_authorizations + cash_sessions | Diferencia cualquiera, pago posterior en turno receptor |
| 7 | Cancelación tras envío autorizada/motivada/avisada; no borrar pagado | order_item_revisions + aprobación + cocina + change_events | Cancelar sin autorización falla; cancelación completa parcialmente pagada bloqueada A.4 |
| 8 | Finalización automática servicio/cancelación y saldo cero | order_status_history con sistema, saldo por imputación | Doble trigger no duplica; cancelación total sin pago ficticio |
| 9 | Listo→servido automático con ambos estados históricos | kitchen_status_history correlacionado | Actor/cause/orden de eventos, no cambia cobro |
| 10 | Dividir por productos/personas/importes, suma exacta | bills/allocations/events y pagos | Centavos y concurrencia |
| 11 | Redistribuir sólo pendiente, pagado protegido | payment_allocations + bill_allocation_events | No mover principal cobrado; historial de transferencias |
| 12 | Propina voluntaria inicial separada de venta | tips/parts, ingreso de efectivo neto | Venta 500/propina50/efectivo550 |
| 13 | Custodia y desembolsos parciales con beneficiario/salida | tip_disbursements/items + cash_movements | Sobreentrega bloqueada; custodia/traspasos/desembolso posterior C |
| 14 | Incluido/excluido e historia tributaria | branch_products/tax_components y snapshots de línea/documento | Config actual no cambia venta; cálculo provisional A.8 y fiscal posterior |
| 15 | Manual autorizado y promociones configurables/históricas | solicitudes/aplicaciones/promociones/versiones | manuales v1 B; base impagada A.6 |
| 15.1 | Mayor ahorro real, no acumulable salvo excepción autorizada | Evaluador, snapshots y aplicaciones | Bases distintas; excepción gerencial A.7 y combinación automática posterior |
| 15.2 | Empate prioridad, luego primera activación | priority versionada + promotion_activations | UUID estable final y reactivación nueva B.4/B.5 |
| 16 | Una sesión por caja, turnos sucesivos y retiros autorizados | cash_sessions/registers/movements/approval | Varias cajas; no imponer una por cajero |
| 17 | Cinco roles, personalizados/múltiples y scope sucursal | roles/permissions/user_branch_roles/auth_sessions | Bloqueo efectivo local, historia conserva actor; D/F |
| 18 | Decimal, dos decimales HNL y reparto exacto | NUMERIC, utilidades decimales futuras, eventos | 100 repartido 33.34/33.33/33.33; fiscal posterior A.8 |
| 19 | Adiciones/comandas, cambio enviado aprobado y avisado | Líneas/revisiones/tickets/historia, capture local | No reenviar originales; nueva orden en sesión A.5 |
| 20 | Traslado/unión con permiso sin aprobación extra; conservar pagos | Sesiones/membresías/historia, bloqueos ordenados | No fusionar irreversiblemente cuentas; reservas según módulo |
| 21 | Precuenta/recibo por abono/comanda y reimpresión sin duplicado | documents/items operativos + devices/routes/print_jobs | Reimpresión no emite pago ni documento fiscal |
| 22 | Autoridad local por sucursal, sin internet, backups y remoto gradual | branch_nodes/auth/change_events/backup_runs iniciales; transporte/remoto posterior | Corte internet, restore; respaldo físico6h/WAL E y remoto posterior D; no autonomía tablet ni HA obligatoria |


## Complementos aprobados A a L

| Decisión | Reglas afectadas | Entidades principales | Criterio verificable futuro |
|---|---|---|---|
| A | R2/R5/R7/R10/R11/R14/R15/R18/R19 | payment_allocations, order_items/order sequence, discount_requests/applied/allocations | Pago general FIFO de agregado, centavos, impagado elegible, parcialmente pagado no cancelado completo, finalizado genera orden nueva |
| B | R1/R15/15.1/15.2 | Manuales iniciales; promotions/versions/activations posteriores | Reactivación episodio propio, empate final ID estable; no automáticos v1 |
| C | R6/R12/R13/R16 | cash_sessions, payment_attempts/events, cash_session_adjustments, cash_transfers, desembolsos | closing drena previos, bloquea nuevos, closed inmutable, dinero en turno real y traspasos conciliados |
| D | R17/R22 | auth_sessions, branch_nodes, change_events; remoto posterior | LAN sin internet, pendiente de verificación si cae servidor, bloqueo local, pending/applied/rejected según commit local |
| E | R22/recuperación | backup_runs, archivos de base física y WAL fuera de DB | Backup físico completo6h, WAL continuo, restore/alertas y almacenamiento separado; no pg_dump+WAL |
| F | R2/R3/R7/R10/R11/R19/R20 | versions de sesión/pedido/cuentas/balances, idempotencia/auditoría | Conflicto obsoleto rechazado sin parcial; no lock por pantalla abierta |
| G | R5/R6/R16/R22 | payment_attempts/events, payments/parts/imputaciones | Timeout pendiente de verificación, consulta misma clave; recibido físico no implica commit ni nuevo cobro |
| H | R19/R21/R22 | kitchen_tickets, print_jobs/attempts, documentos | Confirmado disponible en Cocina aunque impresora falle; unknown advierte posible papel duplicado |
| I | R1/R19/R22 y nuevo alcance básico | branch_products, dish_portion_balances/movements; supplies/units/stock manual | Confirmación descuenta porciones transaccional, agotado manual independiente, mínimos/alertas por audiencia; venta no cambia ingredientes |
| J | R7/R19 + I | dish_portion_movements, kitchen start/version, order_item_revisions | Devolución pre-preparación una vez, recuperación posterior autorizada, pago protegido |
| K | R17/R21 + I | inventory_adjustment_reports, count_items, documents, movimientos | Reporte único y gerente autenticado; firma manuscrita impresa, sin scan/certificado, rectificación enlazada |
| L | R18/R22 + I/K | inventory_counts/items, versiones/movimientos/reportes | Referencia inicial y momento efectivo, movimientos legítimos reconciliados, ambigüedad needs_verification |

## Documentación relacionada

[Modelo](modelo-base-datos.md), [ER](diagrama-entidad-relacion.md), [dependencias](dependencias-y-conjunto-minimo.md), [arquitectura](arquitectura-backend.md), [plan](plan-implementacion.md), [pendientes](decisiones-pendientes.md), [historial](historial-diseno.md) y [verificación](verificacion-coherencia.md). No se perdió requisito original por añadir los complementos. Recetas no forman catálogo ni plan activo; referencia anterior sólo histórica.

## Evidencia de implementación para demostración del 16/10/2026

R17/R22/D/F/G: identidad real, sesiones/permisos locales y alcance por sucursal; nombres físicos españoles mediante migración. I: catálogo de productos/platillos, porciones independientes de ingredientes, mínimos y movimientos manuales. K: autorización gerencial, reporte de diferencia con firma manuscrita y rectificación enlazada sin mutar historia. L: ajuste por artículo exige versión vigente desde consulta y verificación adicional ante movimiento concurrente; no se declara implementado el proceso completo de conteos masivos. J y descuento transaccional por pedido permanecen pendientes porque no hay backend de pedidos; el borrador no confirma ni toca stock. Las pruebas y límites están en guia-demostracion-2026-10-16.md y el esquema ejecutado en modelo-fisico-demo.md.
