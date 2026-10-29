# Dependencias y primera versión

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


Fuente: maestro v1.1 y A–L. **100 tablas, 71 iniciales y 29 posteriores**, propuesta no ejecutada. No preservar 93/49 o variantes anteriores: manuales e inventario básico son iniciales, automáticos posteriores. Cada fila tiene dependencia explícita y el modelo agrega claves compuestas/restricciones. Orden de tabla no obliga a una migración única ni fija orden de habilitación comercial.

## Iniciales en orden topológico

| Orden | Tabla | Destinos previos no diferidos |
|---:|---|---|
| 1 | `restaurants` | — |
| 2 | `branches` | restaurants |
| 3 | `users` | restaurants |
| 4 | `roles` | restaurants |
| 5 | `permissions` | restaurants |
| 6 | `menu_categories` | restaurants |
| 7 | `units` | restaurants |
| 8 | `supply_categories` | restaurants |
| 9 | `payment_methods` | restaurants |
| 10 | `role_permissions` | permissions, restaurants, roles |
| 11 | `user_branch_roles` | branches, restaurants, roles, users |
| 12 | `authorization_limits` | branches, restaurants, roles, users |
| 13 | `audit_events` | branches, restaurants, users |
| 14 | `auth_sessions` | branches, restaurants, users |
| 15 | `products` | menu_categories, restaurants |
| 16 | `dining_tables` | branches, restaurants |
| 17 | `kitchen_stations` | branches, restaurants |
| 18 | `supplies` | restaurants, supply_categories, units |
| 19 | `storage_locations` | branches, restaurants, units |
| 20 | `cash_registers` | branches, restaurants |
| 21 | `devices` | branches, restaurants |
| 22 | `branch_settings` | branches, restaurants, users |
| 23 | `branch_nodes` | branches, restaurants |
| 24 | `inventory_counts` | branches, restaurants, users |
| 25 | `branch_products` | branches, products, restaurants |
| 26 | `table_sessions` | branches, dining_tables, restaurants, users |
| 27 | `supply_location_settings` | restaurants, storage_locations, supplies |
| 28 | `inventory_balances` | restaurants, storage_locations, supplies |
| 29 | `register_payment_methods` | cash_registers, payment_methods, restaurants |
| 30 | `register_users` | cash_registers, restaurants, users |
| 31 | `cash_sessions` | cash_registers, restaurants, users |
| 32 | `device_routes` | cash_registers, devices, kitchen_stations, restaurants |
| 33 | `change_events` | branch_nodes, restaurants |
| 34 | `backup_runs` | branch_nodes, restaurants |
| 35 | `table_session_members` | dining_tables, restaurants, table_sessions, users |
| 36 | `orders` | branches, restaurants, table_sessions, users |
| 37 | `product_station_routes` | branch_products, kitchen_stations, restaurants |
| 38 | `dish_portion_balances` | branch_products, restaurants |
| 39 | `inventory_count_items` | branch_products, inventory_counts, restaurants, storage_locations, supplies, users |
| 40 | `order_items` | orders, products, restaurants |
| 41 | `order_status_history` | orders, restaurants, users |
| 42 | `kitchen_tickets` | kitchen_stations, orders, restaurants, users |
| 43 | `bills` | orders, restaurants |
| 44 | `operational_authorizations` | branches, cash_sessions, order_items, orders, restaurants, users |
| 45 | `kitchen_ticket_items` | kitchen_tickets, order_items, restaurants |
| 46 | `discount_requests` | bills, orders, restaurants, users |
| 47 | `bill_allocations` | bills, order_items, restaurants, users |
| 48 | `payment_attempts` | bills, cash_sessions, restaurants, users |
| 49 | `kitchen_status_history` | kitchen_ticket_items, kitchen_tickets, restaurants, users |
| 50 | `order_item_revisions` | operational_authorizations, order_items, restaurants, users |
| 51 | `discount_request_items` | bill_allocations, discount_requests, order_items, restaurants |
| 52 | `applied_discounts` | bills, discount_requests, orders, restaurants, users |
| 53 | `payments` | bills, cash_sessions, payment_attempts, restaurants, users |
| 54 | `tip_disbursements` | cash_sessions, operational_authorizations, restaurants, users |
| 55 | `payment_attempt_events` | payment_attempts, restaurants, users |
| 56 | `cash_session_adjustments` | cash_sessions, operational_authorizations, restaurants, users |
| 57 | `cash_transfers` | cash_sessions, operational_authorizations, restaurants, users |
| 58 | `payment_parts` | payment_methods, payments, restaurants |
| 59 | `bill_allocation_events` | bill_allocations, operational_authorizations, order_item_revisions, restaurants, users |
| 60 | `documents` | bills, branches, payments, restaurants |
| 61 | `discount_allocations` | applied_discounts, bill_allocation_events, bill_allocations, restaurants |
| 62 | `tips` | payment_parts, restaurants, users |
| 63 | `payment_allocations` | bill_allocations, payment_parts, restaurants |
| 64 | `cash_movements` | cash_session_adjustments, cash_sessions, cash_transfers, operational_authorizations, payment_parts, restaurants, tip_disbursements, users |
| 65 | `document_items` | bill_allocations, documents, restaurants |
| 66 | `print_jobs` | devices, documents, kitchen_tickets, restaurants, users |
| 67 | `inventory_adjustment_reports` | documents, inventory_count_items, restaurants, users |
| 68 | `inventory_movements` | branches, inventory_adjustment_reports, restaurants, storage_locations, supplies, users |
| 69 | `tip_disbursement_items` | restaurants, tip_disbursements, tips |
| 70 | `dish_portion_movements` | branch_products, inventory_adjustment_reports, order_item_revisions, order_items, restaurants, users |
| 71 | `print_attempts` | print_jobs, restaurants, users |

## Posteriores en orden topológico

| Orden | Tabla | Destinos previos no diferidos |
|---:|---|---|
| 1 | `modifiers` | restaurants |
| 2 | `reservations` | branches, restaurants, users |
| 3 | `order_deliveries` | orders, restaurants |
| 4 | `order_pickups` | orders, restaurants |
| 5 | `suppliers` | restaurants |
| 6 | `inventory_receipts` | branches, restaurants, users |
| 7 | `inventory_transfers` | restaurants, storage_locations, users |
| 8 | `promotions` | branches, restaurants, users |
| 9 | `bank_accounts` | branches, restaurants |
| 10 | `void_requests` | payments, restaurants, users |
| 11 | `fiscal_authorizations` | branches, restaurants |
| 12 | `sync_outbox` | change_events, restaurants |
| 13 | `sync_inbox` | branch_nodes, restaurants |
| 14 | `product_modifiers` | branch_products, modifiers, restaurants |
| 15 | `reservation_tables` | dining_tables, reservations, restaurants |
| 16 | `order_item_modifiers` | modifiers, order_items, restaurants |
| 17 | `supply_suppliers` | restaurants, suppliers, supplies |
| 18 | `inventory_receipt_items` | inventory_receipts, restaurants, storage_locations, suppliers, supplies, units |
| 19 | `promotion_versions` | promotions, restaurants, users |
| 20 | `payment_reversals` | cash_sessions, payment_parts, restaurants, users, void_requests |
| 21 | `request_attachments` | restaurants, users, void_requests |
| 22 | `remote_requests` | branches, restaurants, sync_inbox, users |
| 23 | `inventory_lots` | inventory_receipt_items, restaurants, supplies |
| 24 | `promotion_schedules` | promotion_versions, restaurants |
| 25 | `promotion_products` | products, promotion_versions, restaurants |
| 26 | `promotion_activations` | promotion_versions, promotions, restaurants, users |
| 27 | `reversal_allocations` | payment_allocations, payment_reversals, restaurants |
| 28 | `tip_reversal_allocations` | payment_reversals, restaurants, tips |
| 29 | `remote_request_events` | remote_requests, restaurants, users |

## Referencias diferidas y restricciones por fase

| Campo | Momento de añadir columna y FK |
|---|---|
| payment_parts.bank_account_id | Bancos/transferencias posteriores |
| cash_movements.reversal_id | Reversos financieros posteriores |
| documents.authorization_id | Emisión fiscal posterior; reportes/precuentas/recibos iniciales no la requieren |
| cash_sessions.closure_authorization_id | En conjunto inicial, después de operational_authorizations; creación de autorización depende de sesión. No habilitar cierre con diferencia antes de completar ciclo |
| promotions.current_version_id | Dentro de promociones posteriores, crear identidad y versión primero; publicar luego |
| applied_discounts.promotion_version_id / activation_id | Sólo automáticos posteriores; manual inicial no referencia esas tablas |
| inventory_movements.lot_id / receipt_item_id / transfer_id | Capas posteriores de lotes/compras/traslados de ingredientes; movimiento básico no requiere ellas |
| inventory_balances.lot_id | Lotes posteriores con migración de saldos/índices y sin sumar resumen más detalle |

Once FK diferidas en total. request_id de applied_discounts ya no se difiere: manual es inicial. Se retiraron vínculos a recetas; no existe relación automática platillo-ingrediente. Autorreferencias pueden declararse con su tabla. Triggers de agregado se añaden después de todos sus destinos, no antes de pagos o reportes. Campos no instalados no se consultan ni aparecen en CHECK de fase inicial.

## Conjuntos que deben aceptarse integrados

1. Identidad, permisos/auditoría y autoridad local antes de confirmar acciones sensibles.
2. Cuentas/asignaciones/eventos + intentos/partes/imputaciones + sesión open/closing/closed antes de caja real. Manuales y cálculo provisional sólo sobre pendiente elegible; no modificar pagos.
3. Porciones/movimientos y disponibilidad manual antes de confirmar pedidos con control de stock. Confirmación, descuento, comanda, historia y change_events en mismo commit.
4. Ingredientes/ubicación/saldo/movimiento manual antes de habilitar gestión; conteos/lecturas/reportes/autorización/documentos antes de ajustes por diferencias.
5. Reporte de inventario puede referir documento operativo sin cuenta; documents no debe exigir bill_id para este tipo. Print jobs/attempts guardan resultado de transporte y físico incierto.
6. Tipos manual_discount, inventory_difference, cierre con diferencia y retiros tienen sus propios permisos/evidencia; no forzar reporte de diferencia a toda entrada ordinaria.
7. Corrección de cierre y traspaso se vinculan al original; efectivo se mueve en turno real o se identifica como componente de apertura, nunca entrada duplicada ni UPDATE de cerrado.
8. Captura durable/backup físico inicial; nube outbox/inbox/solicitudes sólo después. No bloquear operación por internet ni permitir cobro autónomo de tablet sin servidor.

## Evolución del conteo

93 anteriores − 3 entidades activas de recetas/consumo automático + 10 nuevas = 100. Inicial: 49 anteriores + 5 de manuales + 7 de ingredientes básicos + 10 nuevas = 71. Restan 29. No se cuentan snapshots, vistas, triggers o índices como tablas; tampoco futuros metadatos internos del ORM. Tablas de recetas retiradas se explican en historial, no constituyen una fase futura aprobada.

## Validación

Orden topológico, cobertura y columnas/destinos comprobados estáticamente; no SQL ni migraciones ejecutados. La prueba de base vacía y ampliaciones con datos queda en plan posterior. [Verificación](verificacion-coherencia.md) registra límites y resultados reales.
