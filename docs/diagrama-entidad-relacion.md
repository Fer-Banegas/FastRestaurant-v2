# Diagrama entidad relación consolidado

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [ER físico ejecutado](diagrama-demo.md), [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


**100 entidades: 71 iniciales y 29 posteriores.** Fuente: maestro v1.1, reglas 1–22/15.1/15.2 y A–L. Esquema final propuesto; FK/columnas de fases ausentes se incorporan según [dependencias](dependencias-y-conjunto-minimo.md). Tenant es obligatorio según [modelo](modelo-base-datos.md), aunque se omitan aristas repetidas del restaurante. Las relaciones gráficas se complementan con las restricciones de unicidad/exclusividad del diccionario; no todo hijo admite múltiples filas por padre.

```mermaid
flowchart LR
  P[Pedido confirmado] --> Q[Descontar porciones de platillos]
  P --> K[Cocina disponible sin depender de impresión]
  P --> C[Cuenta cobrable]
  C --> A[Intento admitido e idempotente]
  A --> V[Pago confirmado e imputaciones inmutables]
  I[Ingredientes] --> M[Movimientos manuales autorizados]
  Q --> R[Cancelación válida previa a preparación devuelve porciones]
  K --> S[Listo y servido automático]
  S --> F[Finaliza con saldo cero]
  V --> F
```

No existe arista automática entre platillos e ingredientes. Un fallo de impresión no elimina el pedido; cerrar caja admite sólo terminar intentos previamente en curso. Reporte de diferencia exige autorización informática y firma manuscrita en papel.

## Organización y acceso

```mermaid
erDiagram
    restaurants {
        uuid id PK
    }
    branches {
        uuid id PK
        uuid restaurant_id FK
    }
    users {
        uuid id PK
        uuid restaurant_id FK
    }
    roles {
        uuid id PK
        uuid restaurant_id FK
    }
    permissions {
        uuid id PK
        uuid restaurant_id FK
    }
    role_permissions {
        uuid id PK
        uuid restaurant_id FK
        uuid role_id FK
        uuid permission_id FK
    }
    user_branch_roles {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid user_id FK
        uuid role_id FK
    }
    authorization_limits {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid role_id FK
        uuid user_id FK
    }
    audit_events {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid actor_id FK
    }
    operational_authorizations {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid order_id FK
        uuid order_item_id FK
        uuid cash_session_id FK
        uuid requested_by FK
        uuid approved_by FK
    }
    auth_sessions {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid user_id FK
    }
    roles ||--o{ role_permissions : role_id
    permissions ||--o{ role_permissions : permission_id
    branches ||--o{ user_branch_roles : branch_id
    users ||--o{ user_branch_roles : user_id
    roles ||--o{ user_branch_roles : role_id
    branches ||--o{ authorization_limits : branch_id
    roles |o--o{ authorization_limits : role_id
    users |o--o{ authorization_limits : user_id
    branches |o--o{ audit_events : branch_id
    users |o--o{ audit_events : actor_id
    branches ||--o{ operational_authorizations : branch_id
    orders |o--o{ operational_authorizations : order_id
    order_items |o--o{ operational_authorizations : order_item_id
    cash_sessions |o--o{ operational_authorizations : cash_session_id
    users ||--o{ operational_authorizations : requested_by
    users |o--o{ operational_authorizations : approved_by
    branches ||--o{ auth_sessions : branch_id
    users ||--o{ auth_sessions : user_id
```

## Menú y productos

```mermaid
erDiagram
    menu_categories {
        uuid id PK
        uuid restaurant_id FK
    }
    products {
        uuid id PK
        uuid restaurant_id FK
        uuid category_id FK
    }
    branch_products {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid product_id FK
    }
    modifiers {
        uuid id PK
        uuid restaurant_id FK
    }
    product_modifiers {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_product_id FK
        uuid modifier_id FK
    }
    menu_categories ||--o{ products : category_id
    branches ||--o{ branch_products : branch_id
    products ||--o{ branch_products : product_id
    branch_products ||--o{ product_modifiers : branch_product_id
    modifiers ||--o{ product_modifiers : modifier_id
```

## Mesas y reservas

```mermaid
erDiagram
    dining_tables {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    table_sessions {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid opened_by FK
        uuid primary_table_id FK
    }
    table_session_members {
        uuid id PK
        uuid restaurant_id FK
        uuid table_id FK
        uuid session_id FK
        uuid actor_id FK
    }
    reservations {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid created_by FK
    }
    reservation_tables {
        uuid id PK
        uuid restaurant_id FK
        uuid reservation_id FK
        uuid table_id FK
    }
    branches ||--o{ dining_tables : branch_id
    branches ||--o{ table_sessions : branch_id
    users ||--o{ table_sessions : opened_by
    dining_tables |o--o{ table_sessions : primary_table_id
    dining_tables ||--o{ table_session_members : table_id
    table_sessions ||--o{ table_session_members : session_id
    users ||--o{ table_session_members : actor_id
    branches ||--o{ reservations : branch_id
    users ||--o{ reservations : created_by
    reservations ||--o{ reservation_tables : reservation_id
    dining_tables ||--o{ reservation_tables : table_id
```

## Pedidos y cocina

```mermaid
erDiagram
    orders {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid table_session_id FK
        uuid waiter_id FK
    }
    order_items {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
        uuid product_id FK
    }
    order_item_modifiers {
        uuid id PK
        uuid restaurant_id FK
        uuid order_item_id FK
        uuid modifier_id FK
    }
    order_status_history {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
        uuid actor_id FK
    }
    order_deliveries {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
    }
    order_pickups {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
    }
    kitchen_stations {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    product_station_routes {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_product_id FK
        uuid station_id FK
    }
    kitchen_tickets {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
        uuid station_id FK
        uuid sent_by FK
    }
    kitchen_ticket_items {
        uuid id PK
        uuid restaurant_id FK
        uuid ticket_id FK
        uuid order_item_id FK
    }
    kitchen_status_history {
        uuid id PK
        uuid restaurant_id FK
        uuid ticket_id FK
        uuid ticket_item_id FK
        uuid actor_id FK
    }
    order_item_revisions {
        uuid id PK
        uuid restaurant_id FK
        uuid order_item_id FK
        uuid authorization_id FK
        uuid actor_id FK
    }
    branches ||--o{ orders : branch_id
    table_sessions |o--o{ orders : table_session_id
    users ||--o{ orders : waiter_id
    orders ||--o{ order_items : order_id
    products ||--o{ order_items : product_id
    order_items ||--o{ order_item_modifiers : order_item_id
    modifiers ||--o{ order_item_modifiers : modifier_id
    orders ||--o{ order_status_history : order_id
    users |o--o{ order_status_history : actor_id
    orders ||--o{ order_deliveries : order_id
    orders ||--o{ order_pickups : order_id
    branches ||--o{ kitchen_stations : branch_id
    branch_products ||--o{ product_station_routes : branch_product_id
    kitchen_stations ||--o{ product_station_routes : station_id
    orders ||--o{ kitchen_tickets : order_id
    kitchen_stations ||--o{ kitchen_tickets : station_id
    users ||--o{ kitchen_tickets : sent_by
    kitchen_tickets ||--o{ kitchen_ticket_items : ticket_id
    order_items ||--o{ kitchen_ticket_items : order_item_id
    kitchen_tickets ||--o{ kitchen_status_history : ticket_id
    kitchen_ticket_items |o--o{ kitchen_status_history : ticket_item_id
    users |o--o{ kitchen_status_history : actor_id
    order_items ||--o{ order_item_revisions : order_item_id
    operational_authorizations |o--o{ order_item_revisions : authorization_id
    users ||--o{ order_item_revisions : actor_id
```

## Inventario

```mermaid
erDiagram
    units {
        uuid id PK
        uuid restaurant_id FK
    }
    supply_categories {
        uuid id PK
        uuid restaurant_id FK
    }
    supplies {
        uuid id PK
        uuid restaurant_id FK
        uuid category_id FK
        uuid unit_id FK
    }
    suppliers {
        uuid id PK
        uuid restaurant_id FK
    }
    supply_suppliers {
        uuid id PK
        uuid restaurant_id FK
        uuid supply_id FK
        uuid supplier_id FK
    }
    storage_locations {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid capacity_unit_id FK
    }
    supply_location_settings {
        uuid id PK
        uuid restaurant_id FK
        uuid supply_id FK
        uuid location_id FK
    }
    inventory_receipts {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid recorded_by FK
    }
    inventory_receipt_items {
        uuid id PK
        uuid restaurant_id FK
        uuid receipt_id FK
        uuid supply_id FK
        uuid location_id FK
        uuid supplier_id FK
        uuid unit_id FK
    }
    inventory_lots {
        uuid id PK
        uuid restaurant_id FK
        uuid receipt_item_id FK
        uuid supply_id FK
    }
    inventory_movements {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid supply_id FK
        uuid location_id FK
        uuid lot_id FK
        uuid actor_id FK
        uuid receipt_item_id FK
        uuid transfer_id FK
        uuid reverses_id FK
        uuid adjustment_report_id FK
    }
    inventory_balances {
        uuid id PK
        uuid restaurant_id FK
        uuid supply_id FK
        uuid location_id FK
        uuid lot_id FK
    }
    inventory_transfers {
        uuid id PK
        uuid restaurant_id FK
        uuid from_location_id FK
        uuid to_location_id FK
        uuid created_by FK
    }
    supply_categories ||--o{ supplies : category_id
    units ||--o{ supplies : unit_id
    supplies ||--o{ supply_suppliers : supply_id
    suppliers ||--o{ supply_suppliers : supplier_id
    branches ||--o{ storage_locations : branch_id
    units |o--o{ storage_locations : capacity_unit_id
    supplies ||--o{ supply_location_settings : supply_id
    storage_locations ||--o{ supply_location_settings : location_id
    branches ||--o{ inventory_receipts : branch_id
    users ||--o{ inventory_receipts : recorded_by
    inventory_receipts ||--o{ inventory_receipt_items : receipt_id
    supplies ||--o{ inventory_receipt_items : supply_id
    storage_locations ||--o{ inventory_receipt_items : location_id
    suppliers ||--o{ inventory_receipt_items : supplier_id
    units ||--o{ inventory_receipt_items : unit_id
    inventory_receipt_items |o--o{ inventory_lots : receipt_item_id
    supplies ||--o{ inventory_lots : supply_id
    branches ||--o{ inventory_movements : branch_id
    supplies ||--o{ inventory_movements : supply_id
    storage_locations ||--o{ inventory_movements : location_id
    inventory_lots |o--o{ inventory_movements : lot_id
    users ||--o{ inventory_movements : actor_id
    inventory_receipt_items |o--o{ inventory_movements : receipt_item_id
    inventory_transfers |o--o{ inventory_movements : transfer_id
    inventory_movements |o--o{ inventory_movements : reverses_id
    inventory_adjustment_reports |o--o{ inventory_movements : adjustment_report_id
    supplies ||--o{ inventory_balances : supply_id
    storage_locations ||--o{ inventory_balances : location_id
    inventory_lots |o--o{ inventory_balances : lot_id
    storage_locations ||--o{ inventory_transfers : from_location_id
    storage_locations ||--o{ inventory_transfers : to_location_id
    users ||--o{ inventory_transfers : created_by
```

## Descuentos y autorizaciones

```mermaid
erDiagram
    discount_requests {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
        uuid bill_id FK
        uuid requested_by FK
        uuid decided_by FK
    }
    discount_request_items {
        uuid id PK
        uuid restaurant_id FK
        uuid request_id FK
        uuid order_item_id FK
        uuid bill_allocation_id FK
    }
    applied_discounts {
        uuid id PK
        uuid restaurant_id FK
        uuid request_id FK
        uuid promotion_version_id FK
        uuid order_id FK
        uuid bill_id FK
        uuid applied_by FK
        uuid activation_id FK
    }
    promotions {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid current_version_id FK
        uuid created_by FK
        uuid status_changed_by FK
    }
    promotion_versions {
        uuid id PK
        uuid restaurant_id FK
        uuid promotion_id FK
        uuid created_by FK
        uuid approved_by FK
    }
    promotion_schedules {
        uuid id PK
        uuid restaurant_id FK
        uuid promotion_version_id FK
    }
    promotion_products {
        uuid id PK
        uuid restaurant_id FK
        uuid promotion_version_id FK
        uuid product_id FK
    }
    promotion_activations {
        uuid id PK
        uuid restaurant_id FK
        uuid promotion_id FK
        uuid promotion_version_id FK
        uuid activated_by FK
    }
    orders ||--o{ discount_requests : order_id
    bills |o--o{ discount_requests : bill_id
    users ||--o{ discount_requests : requested_by
    users |o--o{ discount_requests : decided_by
    discount_requests ||--o{ discount_request_items : request_id
    order_items ||--o{ discount_request_items : order_item_id
    bill_allocations |o--o{ discount_request_items : bill_allocation_id
    discount_requests |o--o{ applied_discounts : request_id
    promotion_versions |o--o{ applied_discounts : promotion_version_id
    orders ||--o{ applied_discounts : order_id
    bills |o--o{ applied_discounts : bill_id
    users |o--o{ applied_discounts : applied_by
    promotion_activations |o--o{ applied_discounts : activation_id
    branches ||--o{ promotions : branch_id
    promotion_versions |o--o{ promotions : current_version_id
    users ||--o{ promotions : created_by
    users |o--o{ promotions : status_changed_by
    promotions ||--o{ promotion_versions : promotion_id
    users ||--o{ promotion_versions : created_by
    users |o--o{ promotion_versions : approved_by
    promotion_versions ||--o{ promotion_schedules : promotion_version_id
    promotion_versions ||--o{ promotion_products : promotion_version_id
    products ||--o{ promotion_products : product_id
    promotions ||--o{ promotion_activations : promotion_id
    promotion_versions ||--o{ promotion_activations : promotion_version_id
    users ||--o{ promotion_activations : activated_by
```

## Cuentas y cobros

```mermaid
erDiagram
    bills {
        uuid id PK
        uuid restaurant_id FK
        uuid order_id FK
    }
    bill_allocations {
        uuid id PK
        uuid restaurant_id FK
        uuid bill_id FK
        uuid order_item_id FK
        uuid created_by FK
    }
    discount_allocations {
        uuid id PK
        uuid restaurant_id FK
        uuid applied_discount_id FK
        uuid bill_allocation_id FK
        uuid allocation_event_id FK
    }
    payment_methods {
        uuid id PK
        uuid restaurant_id FK
    }
    bank_accounts {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    register_payment_methods {
        uuid id PK
        uuid restaurant_id FK
        uuid register_id FK
        uuid payment_method_id FK
    }
    payments {
        uuid id PK
        uuid restaurant_id FK
        uuid bill_id FK
        uuid cash_session_id FK
        uuid cashier_id FK
        uuid attempt_id FK
    }
    payment_parts {
        uuid id PK
        uuid restaurant_id FK
        uuid payment_id FK
        uuid method_id FK
        uuid bank_account_id FK
    }
    tips {
        uuid id PK
        uuid restaurant_id FK
        uuid payment_part_id FK
        uuid beneficiary_id FK
    }
    void_requests {
        uuid id PK
        uuid restaurant_id FK
        uuid payment_id FK
        uuid requested_by FK
        uuid decided_by FK
    }
    payment_reversals {
        uuid id PK
        uuid restaurant_id FK
        uuid void_request_id FK
        uuid payment_part_id FK
        uuid cash_session_id FK
        uuid actor_id FK
    }
    request_attachments {
        uuid id PK
        uuid restaurant_id FK
        uuid void_request_id FK
        uuid uploaded_by FK
    }
    bill_allocation_events {
        uuid id PK
        uuid restaurant_id FK
        uuid bill_allocation_id FK
        uuid paired_allocation_id FK
        uuid item_revision_id FK
        uuid authorization_id FK
        uuid actor_id FK
    }
    payment_allocations {
        uuid id PK
        uuid restaurant_id FK
        uuid payment_part_id FK
        uuid bill_allocation_id FK
    }
    reversal_allocations {
        uuid id PK
        uuid restaurant_id FK
        uuid reversal_id FK
        uuid payment_allocation_id FK
    }
    tip_reversal_allocations {
        uuid id PK
        uuid restaurant_id FK
        uuid reversal_id FK
        uuid tip_id FK
    }
    payment_attempts {
        uuid id PK
        uuid restaurant_id FK
        uuid bill_id FK
        uuid cash_session_id FK
        uuid cashier_id FK
    }
    payment_attempt_events {
        uuid id PK
        uuid restaurant_id FK
        uuid attempt_id FK
        uuid actor_id FK
    }
    orders ||--o{ bills : order_id
    bills ||--o{ bill_allocations : bill_id
    order_items ||--o{ bill_allocations : order_item_id
    users ||--o{ bill_allocations : created_by
    applied_discounts ||--o{ discount_allocations : applied_discount_id
    bill_allocations ||--o{ discount_allocations : bill_allocation_id
    bill_allocation_events ||--o{ discount_allocations : allocation_event_id
    branches ||--o{ bank_accounts : branch_id
    cash_registers ||--o{ register_payment_methods : register_id
    payment_methods ||--o{ register_payment_methods : payment_method_id
    bills ||--o{ payments : bill_id
    cash_sessions ||--o{ payments : cash_session_id
    users ||--o{ payments : cashier_id
    payment_attempts ||--o{ payments : attempt_id
    payments ||--o{ payment_parts : payment_id
    payment_methods ||--o{ payment_parts : method_id
    bank_accounts |o--o{ payment_parts : bank_account_id
    payment_parts ||--o{ tips : payment_part_id
    users ||--o{ tips : beneficiary_id
    payments ||--o{ void_requests : payment_id
    users ||--o{ void_requests : requested_by
    users |o--o{ void_requests : decided_by
    void_requests ||--o{ payment_reversals : void_request_id
    payment_parts ||--o{ payment_reversals : payment_part_id
    cash_sessions |o--o{ payment_reversals : cash_session_id
    users ||--o{ payment_reversals : actor_id
    void_requests ||--o{ request_attachments : void_request_id
    users ||--o{ request_attachments : uploaded_by
    bill_allocations ||--o{ bill_allocation_events : bill_allocation_id
    bill_allocations |o--o{ bill_allocation_events : paired_allocation_id
    order_item_revisions |o--o{ bill_allocation_events : item_revision_id
    operational_authorizations |o--o{ bill_allocation_events : authorization_id
    users ||--o{ bill_allocation_events : actor_id
    payment_parts ||--o{ payment_allocations : payment_part_id
    bill_allocations ||--o{ payment_allocations : bill_allocation_id
    payment_reversals ||--o{ reversal_allocations : reversal_id
    payment_allocations ||--o{ reversal_allocations : payment_allocation_id
    payment_reversals ||--o{ tip_reversal_allocations : reversal_id
    tips ||--o{ tip_reversal_allocations : tip_id
    bills ||--o{ payment_attempts : bill_id
    cash_sessions ||--o{ payment_attempts : cash_session_id
    users ||--o{ payment_attempts : cashier_id
    payment_attempts ||--o{ payment_attempt_events : attempt_id
    users |o--o{ payment_attempt_events : actor_id
```

## Caja

```mermaid
erDiagram
    cash_registers {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    register_users {
        uuid id PK
        uuid restaurant_id FK
        uuid register_id FK
        uuid user_id FK
    }
    cash_sessions {
        uuid id PK
        uuid restaurant_id FK
        uuid register_id FK
        uuid cashier_id FK
        uuid closed_by FK
        uuid closure_authorization_id FK
    }
    cash_movements {
        uuid id PK
        uuid restaurant_id FK
        uuid cash_session_id FK
        uuid payment_part_id FK
        uuid reversal_id FK
        uuid actor_id FK
        uuid reverses_id FK
        uuid authorization_id FK
        uuid tip_disbursement_id FK
        uuid closure_adjustment_id FK
        uuid transfer_id FK
    }
    tip_disbursements {
        uuid id PK
        uuid restaurant_id FK
        uuid cash_session_id FK
        uuid beneficiary_id FK
        uuid responsible_id FK
        uuid authorization_id FK
    }
    tip_disbursement_items {
        uuid id PK
        uuid restaurant_id FK
        uuid disbursement_id FK
        uuid tip_id FK
    }
    cash_session_adjustments {
        uuid id PK
        uuid restaurant_id FK
        uuid original_session_id FK
        uuid authorization_id FK
        uuid actual_session_id FK
        uuid actor_id FK
        uuid corrects_adjustment_id FK
    }
    cash_transfers {
        uuid id PK
        uuid restaurant_id FK
        uuid source_session_id FK
        uuid target_session_id FK
        uuid registered_by FK
        uuid authorization_id FK
    }
    branches ||--o{ cash_registers : branch_id
    cash_registers ||--o{ register_users : register_id
    users ||--o{ register_users : user_id
    cash_registers ||--o{ cash_sessions : register_id
    users ||--o{ cash_sessions : cashier_id
    users |o--o{ cash_sessions : closed_by
    operational_authorizations |o--o{ cash_sessions : closure_authorization_id
    cash_sessions ||--o{ cash_movements : cash_session_id
    payment_parts |o--o{ cash_movements : payment_part_id
    payment_reversals |o--o{ cash_movements : reversal_id
    users ||--o{ cash_movements : actor_id
    cash_movements |o--o{ cash_movements : reverses_id
    operational_authorizations |o--o{ cash_movements : authorization_id
    tip_disbursements |o--o{ cash_movements : tip_disbursement_id
    cash_session_adjustments |o--o{ cash_movements : closure_adjustment_id
    cash_transfers |o--o{ cash_movements : transfer_id
    cash_sessions ||--o{ tip_disbursements : cash_session_id
    users ||--o{ tip_disbursements : beneficiary_id
    users ||--o{ tip_disbursements : responsible_id
    operational_authorizations ||--o{ tip_disbursements : authorization_id
    tip_disbursements ||--o{ tip_disbursement_items : disbursement_id
    tips ||--o{ tip_disbursement_items : tip_id
    cash_sessions ||--o{ cash_session_adjustments : original_session_id
    operational_authorizations ||--o{ cash_session_adjustments : authorization_id
    cash_sessions |o--o{ cash_session_adjustments : actual_session_id
    users ||--o{ cash_session_adjustments : actor_id
    cash_session_adjustments |o--o{ cash_session_adjustments : corrects_adjustment_id
    cash_sessions ||--o{ cash_transfers : source_session_id
    cash_sessions |o--o{ cash_transfers : target_session_id
    users ||--o{ cash_transfers : registered_by
    operational_authorizations |o--o{ cash_transfers : authorization_id
```

## Facturación

```mermaid
erDiagram
    fiscal_authorizations {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    documents {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid bill_id FK
        uuid payment_id FK
        uuid authorization_id FK
        uuid related_document_id FK
    }
    document_items {
        uuid id PK
        uuid restaurant_id FK
        uuid document_id FK
        uuid bill_allocation_id FK
    }
    branches ||--o{ fiscal_authorizations : branch_id
    branches ||--o{ documents : branch_id
    bills |o--o{ documents : bill_id
    payments |o--o{ documents : payment_id
    fiscal_authorizations |o--o{ documents : authorization_id
    documents |o--o{ documents : related_document_id
    documents ||--o{ document_items : document_id
    bill_allocations |o--o{ document_items : bill_allocation_id
```

## Dispositivos

```mermaid
erDiagram
    devices {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    device_routes {
        uuid id PK
        uuid restaurant_id FK
        uuid device_id FK
        uuid register_id FK
        uuid station_id FK
    }
    print_jobs {
        uuid id PK
        uuid restaurant_id FK
        uuid device_id FK
        uuid document_id FK
        uuid ticket_id FK
        uuid requested_by FK
        uuid reprint_of_id FK
    }
    print_attempts {
        uuid id PK
        uuid restaurant_id FK
        uuid job_id FK
        uuid actor_id FK
    }
    branches ||--o{ devices : branch_id
    devices ||--o{ device_routes : device_id
    cash_registers |o--o{ device_routes : register_id
    kitchen_stations |o--o{ device_routes : station_id
    devices ||--o{ print_jobs : device_id
    documents |o--o{ print_jobs : document_id
    kitchen_tickets |o--o{ print_jobs : ticket_id
    users ||--o{ print_jobs : requested_by
    print_jobs |o--o{ print_jobs : reprint_of_id
    print_jobs ||--o{ print_attempts : job_id
    users |o--o{ print_attempts : actor_id
```

## Configuración

```mermaid
erDiagram
    branch_settings {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid changed_by FK
    }
    branches ||--o{ branch_settings : branch_id
    users ||--o{ branch_settings : changed_by
```

## Infraestructura local

```mermaid
erDiagram
    branch_nodes {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
    }
    change_events {
        uuid id PK
        uuid restaurant_id FK
        uuid node_id FK
    }
    backup_runs {
        uuid id PK
        uuid restaurant_id FK
        uuid node_id FK
    }
    branches ||--o{ branch_nodes : branch_id
    branch_nodes ||--o{ change_events : node_id
    branch_nodes ||--o{ backup_runs : node_id
```

## Sincronización posterior

```mermaid
erDiagram
    sync_outbox {
        uuid id PK
        uuid restaurant_id FK
        uuid change_event_id FK
    }
    sync_inbox {
        uuid id PK
        uuid restaurant_id FK
        uuid node_id FK
    }
    remote_requests {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid inbox_id FK
        uuid requester_id FK
    }
    remote_request_events {
        uuid id PK
        uuid restaurant_id FK
        uuid remote_request_id FK
        uuid actor_id FK
    }
    change_events ||--o{ sync_outbox : change_event_id
    branch_nodes ||--o{ sync_inbox : node_id
    branches ||--o{ remote_requests : branch_id
    sync_inbox |o--o{ remote_requests : inbox_id
    users ||--o{ remote_requests : requester_id
    remote_requests ||--o{ remote_request_events : remote_request_id
    users |o--o{ remote_request_events : actor_id
```

## Inventario básico

```mermaid
erDiagram
    dish_portion_balances {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_product_id FK
    }
    dish_portion_movements {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_product_id FK
        uuid order_item_id FK
        uuid item_revision_id FK
        uuid original_movement_id FK
        uuid adjustment_report_id FK
        uuid actor_id FK
    }
    inventory_counts {
        uuid id PK
        uuid restaurant_id FK
        uuid branch_id FK
        uuid started_by FK
    }
    inventory_count_items {
        uuid id PK
        uuid restaurant_id FK
        uuid count_id FK
        uuid branch_product_id FK
        uuid supply_id FK
        uuid location_id FK
        uuid counted_by FK
    }
    inventory_adjustment_reports {
        uuid id PK
        uuid restaurant_id FK
        uuid count_item_id FK
        uuid manager_id FK
        uuid document_id FK
        uuid corrects_report_id FK
    }
    branch_products ||--o{ dish_portion_balances : branch_product_id
    branch_products ||--o{ dish_portion_movements : branch_product_id
    order_items |o--o{ dish_portion_movements : order_item_id
    order_item_revisions |o--o{ dish_portion_movements : item_revision_id
    dish_portion_movements |o--o{ dish_portion_movements : original_movement_id
    inventory_adjustment_reports |o--o{ dish_portion_movements : adjustment_report_id
    users |o--o{ dish_portion_movements : actor_id
    branches ||--o{ inventory_counts : branch_id
    users ||--o{ inventory_counts : started_by
    inventory_counts ||--o{ inventory_count_items : count_id
    branch_products |o--o{ inventory_count_items : branch_product_id
    supplies |o--o{ inventory_count_items : supply_id
    storage_locations |o--o{ inventory_count_items : location_id
    users ||--o{ inventory_count_items : counted_by
    inventory_count_items ||--o{ inventory_adjustment_reports : count_item_id
    users ||--o{ inventory_adjustment_reports : manager_id
    documents ||--o{ inventory_adjustment_reports : document_id
    inventory_adjustment_reports |o--o{ inventory_adjustment_reports : corrects_report_id
```

