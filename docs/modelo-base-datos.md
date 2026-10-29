# Modelo de datos consolidado

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


Autoridad: [Reglas del negocio.docx](Reglas%20del%20negocio.docx) v1.1, reglas 1–22 y 15.1/15.2, complementos aprobados A–L (sección 33). Este catálogo es **propuesta técnica**, no SQL ni migración. Aprobado funcionalmente ≠ implementado. Maestro conserva las reglas originales con notas de vigencia y registro de sustituciones.

## Conteos recalculados

**100 tablas propuestas: 71 iniciales y 29 posteriores.** Frente a 93/49: +10 tablas nuevas; se retiran 3 entidades ligadas a recetas/consumo automático de ingredientes del catálogo activo y se adelantan 12 existentes (manuales y siete de ingredientes). Historial conserva y justifica ese retiro. No hay módulo de recetas ni enlace automático de platillo con ingredientes en ninguna fase aprobada. El sistema controla por separado porciones de platillos y movimientos manuales de ingredientes.

## Convenciones e integridad

Todas tienen id UUID PK y created_at TIMESTAMPTZ. Todas salvo restaurants tienen restaurant_id UUID FK; catálogos editables updated_at. ? permite NULL; configuración/borradores no dispensan restricciones al confirmar. UNIQUE(restaurant_id,id) y claves compuestas de sucursal cuando se necesiten, FK compuestas/trigger verifican tenant/sucursal y ramas financieras. Índices de FK, estados válidos y versión; RESTRICT a historia, nunca borrar pagos o movimientos confirmados.

NUMERIC(14,2) para importes, (14,4) cantidades, (16,6) costos opcionales, (18,8) conversiones. JavaScript futuro usa cadenas decimales y aritmética decimal. JSONB sólo snapshots versionados/validados; saldos, imputaciones y movimientos mantienen FK explícitas. Reglas de integridad agregada no caben en CHECK de fila: transacción más triggers diferibles/funciones controladas, con pruebas desde SQL directo.

I=primera versión, P=fase posterior. El orden real y las columnas diferidas están en [dependencias](dependencias-y-conjunto-minimo.md). El diccionario muestra esquema final; proyección inicial omite FK/columnas de destinos ausentes (bancos, lotes/compras, fiscal, promociones/reversos). No crear UUID huérfanos. Cada tabla declara propósito, módulo (sección), fase, columnas, relaciones, restricciones y regla justificante.

## Distribución por módulos

| Módulo | Iniciales | Posteriores | Total |
|---|---:|---:|---:|
| Organización y acceso | 11 | 0 | 11 |
| Menú y productos | 3 | 2 | 5 |
| Mesas y reservas | 3 | 2 | 5 |
| Pedidos y cocina | 9 | 3 | 12 |
| Inventario | 7 | 6 | 13 |
| Descuentos y autorizaciones | 3 | 5 | 8 |
| Cuentas y cobros | 12 | 6 | 18 |
| Caja | 8 | 0 | 8 |
| Facturación | 2 | 1 | 3 |
| Dispositivos | 4 | 0 | 4 |
| Configuración | 1 | 0 | 1 |
| Infraestructura local | 3 | 0 | 3 |
| Sincronización posterior | 0 | 4 | 4 |
| Inventario básico | 5 | 0 | 5 |

## Organización y acceso

### `restaurants` · I

Identidad comercial y fiscal del restaurante.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `commercial_name TEXT; legal_name TEXT; rtn VARCHAR(30); address TEXT; phone TEXT; email TEXT; currency CHAR(3); timezone TEXT`.

Relaciones: Raíz sin restaurant_id.

Restricciones: Moneda HNL y zona America/Tegucigalpa propuestas como configuración, no reglas universales.

### `branches` · I

Sucursales de un restaurante.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `name TEXT; code TEXT; address TEXT; phone TEXT; timezone TEXT; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,code).

### `users` · I

Identidad del personal sin duplicar un usuario por sucursal.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `username TEXT; full_name TEXT; email TEXT?; phone TEXT?; password_hash TEXT; pin_hash TEXT?; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,lower(username)); nunca contraseñas ni PIN en texto plano.

### `roles` · I

Roles configurables del restaurante.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `name TEXT; description TEXT; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,name).

### `permissions` · I

Catálogo de acciones verificadas por la API.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `code TEXT; description TEXT`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,code); no confiar en ocultar botones.

### `role_permissions` · I

Permisos concedidos a cada rol.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `role_id UUID; permission_id UUID`.

Relaciones: `role_id` → `roles.id`, `permission_id` → `permissions.id`

Restricciones: UNIQUE(restaurant_id,role_id,permission_id).

### `user_branch_roles` · I

Asignación de usuarios y roles por sucursal.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `branch_id UUID; user_id UUID; role_id UUID; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`, `user_id` → `users.id`, `role_id` → `roles.id`

Restricciones: UNIQUE(restaurant_id,branch_id,user_id,role_id).

### `authorization_limits` · I

Límites por acción para un rol o usuario.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `branch_id UUID; role_id UUID?; user_id UUID?; action TEXT; max_amount NUMERIC(14,2)?; max_percent NUMERIC(7,4)?; requires_approval BOOLEAN`.

Relaciones: `branch_id` → `branches.id`, `role_id` → `roles.id`, `user_id` → `users.id`

Restricciones: CHECK exactamente un titular entre rol y usuario; límites >=0; porcentaje 0..100; precedencia de excepciones pendiente.

### `audit_events` · I

Registro inmutable de cambios sensibles y accesos relevantes.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `branch_id UUID?; actor_id UUID?; action TEXT; entity_type TEXT; entity_id UUID?; occurred_at TIMESTAMPTZ; request_id UUID; metadata JSONB`.

Relaciones: `branch_id` → `branches.id`, `actor_id` → `users.id`

Restricciones: JSONB sólo contexto redactado, sin claves, PIN, tarjetas o contraseñas; permisos de escritura append-only.

### `operational_authorizations` · I

Solicitud y decisión local para acciones sensibles distintas de descuentos manuales y devoluciones financieras.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `branch_id UUID; order_id UUID?; order_item_id UUID?; cash_session_id UUID?; action TEXT; requested_by UUID; approved_by UUID?; requested_at TIMESTAMPTZ; decided_at TIMESTAMPTZ?; status TEXT; reason TEXT; payload_snapshot JSONB; payload_hash CHAR(64); target_version INTEGER; executed_at TIMESTAMPTZ?; execution_key UUID?`.

Relaciones: `branch_id` → `branches.id`, `order_id` → `orders.id`, `order_item_id` → `order_items.id`, `cash_session_id` → `cash_sessions.id`, `requested_by` → `users.id`, `approved_by` → `users.id`

Restricciones: Acciones acotadas: modificación/cancelación enviada, retiro y cierre con diferencia. Validar destino tipado según acción, motivo, rol gerente/administrador, permiso y alcance local. Decisión vinculada a payload/versiones y diferencia exacta; revalidar antes de ejecutar. Una ejecución por aprobación; no reutilizar para otro importe. No requiere autorización extra para traslado/unión si ya hay permiso. Acciones ampliadas tipadas closure_adjustment/cash_transfer, con turno/versión/payload vinculados; corrección posterior no muta cierre. Autorización autenticada de diferencia de inventario vive en inventory_adjustment_reports, con gerente que puede ajustar directamente según K.7.

### `auth_sessions` · I

Sesiones autenticadas localmente, revocables sin depender de nube.

Fase: Primera versión · Justificación: R6/R7/R15/R16/R17/R22; C/D/F.

Columnas además de las comunes: `branch_id UUID; user_id UUID; token_hash TEXT; issued_at TIMESTAMPTZ; expires_at TIMESTAMPTZ; revoked_at TIMESTAMPTZ?; permission_version INTEGER`.

Relaciones: `branch_id` → `branches.id`, `user_id` → `users.id`

Restricciones: Sólo hashes de tokens, nunca token/PIN/clave íntegros. Validar expiración y estado/permisos efectivos locales al confirmar cada acción. Bloqueo local invalida operaciones posteriores, no historia. Duración y recuperación quedan por aprobar.

## Menú y productos

### `menu_categories` · I

Clasificación de productos vendidos.

Fase: Primera versión · Justificación: R1/R14; I/J (sin recetas).

Columnas además de las comunes: `name TEXT; sort_order INTEGER; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,name).

### `products` · I

Productos del menú; no representan existencias físicas.

Fase: Primera versión · Justificación: R1/R14; I/J (sin recetas).

Columnas además de las comunes: `category_id UUID; code TEXT; name TEXT; description TEXT; image_url TEXT?; active BOOLEAN`.

Relaciones: `category_id` → `menu_categories.id`

Restricciones: UNIQUE(restaurant_id,code); categoría de menú distinta de categoría de insumo.

### `branch_products` · I

Disponibilidad y precio actual por sucursal.

Fase: Primera versión · Justificación: R1/R14; I/J (sin recetas).

Columnas además de las comunes: `branch_id UUID; product_id UUID; price NUMERIC(14,2); tax_rate NUMERIC(7,4); tax_included BOOLEAN; active BOOLEAN; tax_components JSONB; portion_tracking BOOLEAN; manual_availability TEXT; low_portion_threshold NUMERIC(14,4); availability_version INTEGER`.

Relaciones: `branch_id` → `branches.id`, `product_id` → `products.id`

Restricciones: UNIQUE(restaurant_id,branch_id,product_id); price>=0, tasa 0..100; impuesto sujeto a validación fiscal. Desglose tributario validado/versionado para varias tasas, no sólo tasa agregada. Configuración no equivale a norma legal aprobada. manual_availability available/sold_out independiente del saldo; threshold inicial 3 configurable; agotado manual impide venta aunque saldo>0 y una devolución no lo cambia. Alertas <=umbral visibles a mesero/Cocina. Sin relación a ingredientes ni receta; activo no sustituye manual_availability.

### `modifiers` · P

Extras y opciones como sin cebolla o extra queso.

Fase: Posterior · Justificación: R1/R14; I/J (sin recetas).

Columnas además de las comunes: `name TEXT; kind TEXT; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: kind CHECK extra/omission/instruction; precio no reside aquí, depende del producto y sucursal.

### `product_modifiers` · P

Opciones válidas para un producto por sucursal.

Fase: Posterior · Justificación: R1/R14; I/J (sin recetas).

Columnas además de las comunes: `branch_product_id UUID; modifier_id UUID; price NUMERIC(14,2); max_quantity NUMERIC(14,4)`.

Relaciones: `branch_product_id` → `branch_products.id`, `modifier_id` → `modifiers.id`

Restricciones: UNIQUE(restaurant_id,branch_product_id,modifier_id); precio>=0; máximo>0.

## Mesas y reservas

### `dining_tables` · I

Mesas físicas y temporales de la sucursal.

Fase: Primera versión · Justificación: R2/R3/R20; F.

Columnas además de las comunes: `branch_id UUID; number TEXT; capacity INTEGER; area TEXT?; description TEXT?; temporary BOOLEAN; active BOOLEAN; version INTEGER`.

Relaciones: `branch_id` → `branches.id`

Restricciones: UNIQUE(restaurant_id,branch_id,number); capacidad>0; estado ocupado se deriva de membresía activa. F: rechazar versión obsoleta sin efectos parciales; no bloqueo de pantalla, sólo protección transaccional al confirmar.

### `table_sessions` · I

Servicio o grupo que ocupa una o varias mesas.

Fase: Primera versión · Justificación: R2/R3/R20; F.

Columnas además de las comunes: `branch_id UUID; opened_by UUID; opened_at TIMESTAMPTZ; closed_at TIMESTAMPTZ?; guests INTEGER; primary_table_id UUID?; version INTEGER`.

Relaciones: `branch_id` → `branches.id`, `opened_by` → `users.id`, `primary_table_id` → `dining_tables.id`

Restricciones: guests>0; sesión con varios pedidos y saldo global derivado. Liberación explícita con saldo cero; pago/finalización no libera automáticamente. Uniones/traslados preservan IDs e historia con permiso específico sin nueva aprobación. No añadir requisito de servido para liberar sin decisión explícita. F: rechazar versión obsoleta sin efectos parciales; no bloqueo de pantalla, sólo protección transaccional al confirmar.

### `table_session_members` · I

Ocupación temporal de cada mesa; historial de uniones y transferencias.

Fase: Primera versión · Justificación: R2/R3/R20; F.

Columnas además de las comunes: `table_id UUID; session_id UUID; joined_at TIMESTAMPTZ; left_at TIMESTAMPTZ?; actor_id UUID`.

Relaciones: `table_id` → `dining_tables.id`, `session_id` → `table_sessions.id`, `actor_id` → `users.id`

Restricciones: UNIQUE parcial(restaurant_id,table_id) WHERE left_at IS NULL; validar intervalo temporal.

### `reservations` · P

Datos y horario de una reserva.

Fase: Posterior · Justificación: R2/R3/R20; F.

Columnas además de las comunes: `branch_id UUID; customer_name TEXT; phone TEXT?; start_at TIMESTAMPTZ; end_at TIMESTAMPTZ; guests INTEGER; notes TEXT?; status TEXT; created_by UUID`.

Relaciones: `branch_id` → `branches.id`, `created_by` → `users.id`

Restricciones: end_at>start_at; guests>0; estado CHECK pending/confirmed/seated/cancelled/no_show; duración pendiente.

### `reservation_tables` · P

Mesas asignadas a una reserva con prevención de traslapes.

Fase: Posterior · Justificación: R2/R3/R20; F.

Columnas además de las comunes: `reservation_id UUID; table_id UUID; slot TSTZRANGE; blocks BOOLEAN`.

Relaciones: `reservation_id` → `reservations.id`, `table_id` → `dining_tables.id`

Restricciones: UNIQUE(reservation_id,table_id); EXCLUDE USING gist(table_id WITH =,slot WITH &&) WHERE blocks; requiere btree_gist tras aprobación; slot/blocks se sincronizan por trigger con reserva.

## Pedidos y cocina

### `orders` · I

Cabecera única de pedidos local, delivery o pickup.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `branch_id UUID; code TEXT; type TEXT; table_session_id UUID?; waiter_id UUID; customer_name TEXT?; guests INTEGER?; status TEXT; payment_intent TEXT; customer_notes TEXT?; internal_notes TEXT?; scheduled_at TIMESTAMPTZ?; version INTEGER; confirmed_at TIMESTAMPTZ?; confirmation_key UUID?; confirmation_hash CHAR(64)?; session_sequence BIGINT`.

Relaciones: `branch_id` → `branches.id`, `table_session_id` → `table_sessions.id`, `waiter_id` → `users.id`

Restricciones: UNIQUE(restaurant_id,branch_id,code); tipo CHECK local/delivery/pickup; estados operativos separados del saldo cobrado; local requiere sesión; otros no. UNIQUE(table_session_id,session_sequence); más consumo tras pedido finalizado crea otro pedido en misma sesión; no reabre finalizado.

### `order_items` · I

Líneas con precio, nombre e impuesto históricos.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_id UUID; product_id UUID; quantity NUMERIC(14,4); product_name TEXT; unit_price NUMERIC(14,2); tax_rate NUMERIC(7,4); tax_included BOOLEAN; notes TEXT?; status TEXT; line_subtotal NUMERIC(14,2); tax_amount NUMERIC(14,2); tax_snapshot JSONB; added_sequence BIGINT; submitted_quantity NUMERIC(14,4)`.

Relaciones: `order_id` → `orders.id`, `product_id` → `products.id`

Restricciones: Historial de precios/opciones y cambios conservado; producto pagado no se elimina. No existe vínculo automático a ingredientes. Porciones se controlan con movimientos de platillos al confirmar; cambios enviados requieren autorización/motivo y notificación. Bloquear cancelación completa de producto parcialmente pagado hasta procedimiento financiero formal (A.4). UNIQUE(order_id,added_sequence); secuencia estable de creación, no reloj del cliente; orden de sesión combina orders.session_sequence y added_sequence para pagos generales si abarcan varios pedidos.

### `order_item_modifiers` · P

Extras y omisiones históricos por línea.

Fase: Posterior · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_item_id UUID; modifier_id UUID; name TEXT; quantity NUMERIC(14,4); unit_price NUMERIC(14,2)`.

Relaciones: `order_item_id` → `order_items.id`, `modifier_id` → `modifiers.id`

Restricciones: Historial de precios/opciones y cambios conservado; producto pagado no se elimina. No existe vínculo automático a ingredientes. Porciones se controlan con movimientos de platillos al confirmar; cambios enviados requieren autorización/motivo y notificación. Bloquear cancelación completa de producto parcialmente pagado hasta procedimiento financiero formal (A.4).

### `order_status_history` · I

Transiciones con hora, responsable y motivo.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_id UUID; from_status TEXT?; to_status TEXT; actor_id UUID?; actor_kind TEXT; trigger_key UUID; occurred_at TIMESTAMPTZ; reason TEXT?; order_version INTEGER`.

Relaciones: `order_id` → `orders.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(order_id,order_version), UNIQUE(order_id,trigger_key,to_status). Usuario o proceso de sistema explícito; actor NULL sólo si sistema con causa. Finalización automática servidos/cancelados válidos y saldo atribuible cero; no libera mesa.

### `order_deliveries` · P

Detalle 1:1 del pedido a domicilio conservado como snapshot.

Fase: Posterior · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_id UUID; company_name TEXT; driver_name TEXT; driver_phone TEXT?; recipient_name TEXT; recipient_phone TEXT; address TEXT; city TEXT; reference TEXT?; instructions TEXT?; payer_kind TEXT`.

Relaciones: `order_id` → `orders.id`

Restricciones: UNIQUE(order_id); exclusivamente delivery; el driver paga es intención, no pago confirmado.

### `order_pickups` · P

Datos 1:1 de solicitante y persona que recoge.

Fase: Posterior · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_id UUID; requester_name TEXT; requester_phone TEXT; collector_name TEXT; collector_phone TEXT?; instructions TEXT?`.

Relaciones: `order_id` → `orders.id`

Restricciones: UNIQUE(order_id); exclusivamente pickup; copiar explícitamente datos si recoge la misma persona.

### `kitchen_stations` · I

Cocina o barra receptora de comandas.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `branch_id UUID; name TEXT; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`

Restricciones: UNIQUE(restaurant_id,branch_id,name).

### `product_station_routes` · I

Enrutamiento de productos a cocina o barra.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `branch_product_id UUID; station_id UUID`.

Relaciones: `branch_product_id` → `branch_products.id`, `station_id` → `kitchen_stations.id`

Restricciones: UNIQUE(branch_product_id,station_id); validar misma sucursal.

### `kitchen_tickets` · I

Comandas por estación y envío incremental.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_id UUID; station_id UUID; sent_by UUID; sent_at TIMESTAMPTZ; status TEXT; notes TEXT?; revision INTEGER`.

Relaciones: `order_id` → `orders.id`, `station_id` → `kitchen_stations.id`, `sent_by` → `users.id`

Restricciones: UNIQUE(order_id,station_id,revision); varias comandas por pedido para adiciones.

### `kitchen_ticket_items` · I

Cantidades enviadas y preparadas por línea y estación.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `ticket_id UUID; order_item_id UUID; quantity NUMERIC(14,4); status TEXT; preparation_started_at TIMESTAMPTZ?; started_quantity NUMERIC(14,4); version INTEGER`.

Relaciones: `ticket_id` → `kitchen_tickets.id`, `order_item_id` → `order_items.id`

Restricciones: quantity>0; evitar doble envío de la misma porción; reglas de varias estaciones pendientes. J.1/J.2: frontera transaccional de preparación por porción/línea; si Cocina y cancelación compiten, bloqueo decide antes/después. started_quantity acota qué parte no retorna automáticamente; si no se conoce detalle parcial, exigir verificación y no devolución automática insegura.

### `kitchen_status_history` · I

Historial por comanda o línea preparada.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `ticket_id UUID; ticket_item_id UUID?; from_status TEXT?; to_status TEXT; actor_id UUID?; actor_kind TEXT; trigger_key UUID; occurred_at TIMESTAMPTZ; notes TEXT?`.

Relaciones: `ticket_id` → `kitchen_tickets.id`, `ticket_item_id` → `kitchen_ticket_items.id`, `actor_id` → `users.id`

Restricciones: Línea pertenece al ticket. Al marcar listo registrar listo y servido como eventos distintos correlacionados/idempotentes, sin dos cobros ni simular dos acciones humanas. Mantener causa/orden estable para tiempos iguales. Preparación no cambia saldo.

### `order_item_revisions` · I

Versiones inmutables de modificación o cancelación, con valores anteriores y nuevos y vínculo a autorización.

Fase: Primera versión · Justificación: R2/R4/R7/R8/R9/R19; A/F/H/J.

Columnas además de las comunes: `order_item_id UUID; version INTEGER; authorization_id UUID?; actor_id UUID; kind TEXT; before_snapshot JSONB; after_snapshot JSONB; reason TEXT?; occurred_at TIMESTAMPTZ; idempotency_key UUID`.

Relaciones: `order_item_id` → `order_items.id`, `authorization_id` → `operational_authorizations.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(order_item_id,version), UNIQUE(restaurant_id,idempotency_key). Tras envío, modificar/cancelar exige autorización válida de gerente/administrador, motivo y aviso durable a cocina. Cambio no afecta principal pagado. Añadir productos crea líneas y comandas nuevas; no borra originales.

## Inventario

### `units` · I

Unidades base y conversión dentro de una dimensión.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `code TEXT; name TEXT; dimension TEXT; factor_to_reference NUMERIC(18,8)`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,code); factor>0; masa, volumen y conteo no se suman sin conversión específica.

### `supply_categories` · I

Clasificación de insumos.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `name TEXT; description TEXT?`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,name).

### `supplies` · I

Catálogo físico de insumos; independiente del menú.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `category_id UUID; unit_id UUID; code TEXT; barcode TEXT?; name TEXT; description TEXT?; image_url TEXT?; reference_cost NUMERIC(16,6); active BOOLEAN`.

Relaciones: `category_id` → `supply_categories.id`, `unit_id` → `units.id`

Restricciones: UNIQUE(restaurant_id,code); costo>=0; stock no reside en esta tabla.

### `suppliers` · P

Proveedores del restaurante.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `name TEXT; phone TEXT?; email TEXT?; address TEXT?; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: No imponer unicidad por nombre sin validar duplicados legítimos.

### `supply_suppliers` · P

Proveedores habituales de cada insumo.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `supply_id UUID; supplier_id UUID; supplier_code TEXT?`.

Relaciones: `supply_id` → `supplies.id`, `supplier_id` → `suppliers.id`

Restricciones: UNIQUE(supply_id,supplier_id); proveedor real de compra se registra por entrada.

### `storage_locations` · I

Ubicaciones por sucursal.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `branch_id UUID; name TEXT; kind TEXT; capacity NUMERIC(14,4)?; capacity_unit_id UUID?; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`, `capacity_unit_id` → `units.id`

Restricciones: UNIQUE(branch_id,name); capacidad>0 si existe; no sumar libras y litros para calcular ocupación. Inicial una ubicación predeterminada puede existir por sucursal; configuración posterior no mezcla unidades/dimensiones.

### `supply_location_settings` · I

Umbrales por insumo y ubicación.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `supply_id UUID; location_id UUID; min_stock NUMERIC(14,4)`.

Relaciones: `supply_id` → `supplies.id`, `location_id` → `storage_locations.id`

Restricciones: UNIQUE(supply_id,location_id); mínimo>=0 en unidad base.

### `inventory_receipts` · P

Cabecera de carga con varios proveedores por detalle.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `branch_id UUID; code TEXT; purchased_on DATE?; recorded_by UUID; recorded_at TIMESTAMPTZ; confirmed_at TIMESTAMPTZ?; status TEXT; notes TEXT?; subtotal NUMERIC(14,2); discount_total NUMERIC(14,2); total NUMERIC(14,2)`.

Relaciones: `branch_id` → `branches.id`, `recorded_by` → `users.id`

Restricciones: UNIQUE(branch_id,code); borrador no afecta existencias; confirmar una sola vez.

### `inventory_receipt_items` · P

Cantidad, costo y proveedor por entrada.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `receipt_id UUID; supply_id UUID; location_id UUID; supplier_id UUID; unit_id UUID; input_quantity NUMERIC(14,4); conversion_factor NUMERIC(18,8); base_quantity NUMERIC(14,4); unit_cost NUMERIC(16,6); expires_on DATE?; notes TEXT?; discount_amount NUMERIC(14,2); line_total NUMERIC(14,2)`.

Relaciones: `receipt_id` → `inventory_receipts.id`, `supply_id` → `supplies.id`, `location_id` → `storage_locations.id`, `supplier_id` → `suppliers.id`, `unit_id` → `units.id`

Restricciones: Cantidades y factor>0; costo>=0; guardar conversión histórica.

### `inventory_lots` · P

Lotes para vencimiento, trazabilidad y costo histórico.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `receipt_item_id UUID?; supply_id UUID; code TEXT; expires_on DATE?; base_unit_cost NUMERIC(16,6)`.

Relaciones: `receipt_item_id` → `inventory_receipt_items.id`, `supply_id` → `supplies.id`

Restricciones: Costo>=0; lotes iniciales/ajustes sin entrada requieren evento documentado.

### `inventory_movements` · I

Libro inmutable por insumo, lote y ubicación.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `branch_id UUID; supply_id UUID; location_id UUID; lot_id UUID?; quantity_delta NUMERIC(14,4); kind TEXT; occurred_at TIMESTAMPTZ; actor_id UUID; receipt_item_id UUID?; transfer_id UUID?; reverses_id UUID?; base_unit_cost NUMERIC(16,6)?; reason TEXT; adjustment_report_id UUID?; idempotency_key UUID; request_hash CHAR(64); balance_version BIGINT`.

Relaciones: `branch_id` → `branches.id`, `supply_id` → `supplies.id`, `location_id` → `storage_locations.id`, `lot_id` → `inventory_lots.id`, `actor_id` → `users.id`, `receipt_item_id` → `inventory_receipt_items.id`, `transfer_id` → `inventory_transfers.id`, `reverses_id` → `inventory_movements.id`, `adjustment_report_id` → `inventory_adjustment_reports.id`

Restricciones: Libro de ingredientes: entradas/consumos/desperdicios/ajustes manuales con permiso, responsable, cantidad y motivo aplicable. No se crea movimiento por venta de platillo. delta<>0; unidad base, saldo no negativo bajo propuesta técnica salvo política futura; ajustes por diferencia requieren reporte y gerente autenticado, no firma digital. UNIQUE(restaurant_id,idempotency_key), reversos vinculados sin borrar original; lote/compra/traslado añadidos sólo en sus fases. UNIQUE(supply_id,location_id,balance_version) en núcleo básico; asignar versión al bloquear existencia, no confiar en hora cliente o sequence de commit.

### `inventory_balances` · I

Proyección bloqueable de existencias por ubicación y lote.

Fase: Primera versión · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `supply_id UUID; location_id UUID; lot_id UUID?; quantity NUMERIC(14,4); version INTEGER`.

Relaciones: `supply_id` → `supplies.id`, `location_id` → `storage_locations.id`, `lot_id` → `inventory_lots.id`

Restricciones: V1 una existencia por insumo/ubicación, UNIQUE(restaurant_id,supply_id,location_id), sin columna lot_id inicial. quantity>=0 propuesta técnica, ajustar si se aprueba otra política. Fase lotes agrega FK, divide saldo trazablemente y reemplaza clave por índices únicos parciales con y sin lote; no duplica saldo resumen y lote al sumar.

### `inventory_transfers` · P

Agrupa salidas y entradas de un traslado.

Fase: Posterior · Justificación: I ingredientes; K/L (compras/lotes posteriores).

Columnas además de las comunes: `from_location_id UUID; to_location_id UUID; created_by UUID; completed_at TIMESTAMPTZ?; status TEXT; notes TEXT?`.

Relaciones: `from_location_id` → `storage_locations.id`, `to_location_id` → `storage_locations.id`, `created_by` → `users.id`

Restricciones: origen<>destino; ambas ubicaciones del mismo restaurante; cantidades por movimientos balanceadas.

## Descuentos y autorizaciones

### `discount_requests` · I

Solicitud manual, motivo obligatorio y decisión de gerente o administrador autorizado; no se usa para cada aplicación automática.

Fase: Primera versión · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `order_id UUID; bill_id UUID?; requested_by UUID; decided_by UUID?; requested_at TIMESTAMPTZ; decided_at TIMESTAMPTZ?; kind TEXT; requested_value NUMERIC(14,4); approved_value NUMERIC(14,4)?; scope TEXT; status TEXT; reason TEXT; decision_notes TEXT?; order_version INTEGER; bill_version INTEGER?; eligible_base NUMERIC(14,2); stacking_exception BOOLEAN; visible_calculation JSONB`.

Relaciones: `order_id` → `orders.id`, `bill_id` → `bills.id`, `requested_by` → `users.id`, `decided_by` → `users.id`

Restricciones: kind percent/fixed; scope bill_pending/items; valor>0; porcentaje<=100; pendientes no alteran total; decisión única de gerente/administrador con permiso y sucursal válidos; bill_id obligatorio para bill_pending; motivo no vacío; nunca incluye importes pagados. Manuales V1, incluso tras abonos sólo sobre impagado elegible. Revalidar base y pagado bajo bloqueo. Si stacking_exception, permiso gerencial, motivo/cálculo visible y auditoría obligatorios; algoritmos de combinación concretos siguen posteriores si no están definidos.

### `discount_request_items` · I

Unidades específicas elegidas para descuento.

Fase: Primera versión · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `request_id UUID; order_item_id UUID; bill_allocation_id UUID?; quantity NUMERIC(14,4)?; base_amount NUMERIC(14,2)`.

Relaciones: `request_id` → `discount_requests.id`, `order_item_id` → `order_items.id`, `bill_allocation_id` → `bill_allocations.id`

Restricciones: UNIQUE(request_id,order_item_id); quantity, si existe, positiva y limitada a unidades elegibles no pagadas; base_amount positiva y limitada a importe pendiente elegible bajo bloqueo; pertenencia de cuenta/línea/pedido verificada.

### `applied_discounts` · I

Descuento efectivamente aplicado, manual o automático; no equivale a una solicitud ni a una regla editable.

Fase: Primera versión · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `source TEXT; request_id UUID?; promotion_version_id UUID?; order_id UUID; bill_id UUID?; applied_by UUID?; applied_at TIMESTAMPTZ; confirmed_at TIMESTAMPTZ?; branch_timezone TEXT; order_version INTEGER; eligible_base NUMERIC(14,2); kind TEXT; value NUMERIC(14,4); total_amount NUMERIC(14,2); configuration_snapshot JSONB; policy_snapshot JSONB; idempotency_key UUID; request_hash CHAR(64); reversed_at TIMESTAMPTZ?; activation_id UUID?`.

Relaciones: `request_id` → `discount_requests.id`, `promotion_version_id` → `promotion_versions.id`, `order_id` → `orders.id`, `bill_id` → `bills.id`, `applied_by` → `users.id`, `activation_id` → `promotion_activations.id`

Restricciones: source manual/automatic; CHECK manual exige request_id y promotion_version_id NULL, automático exige promoción autorizada y request_id NULL. UNIQUE parcial request_id no nulo; UNIQUE parcial(order_id,promotion_version_id) para confirmación automática; UNIQUE(restaurant_id,idempotency_key). Importe>0 y no superior a base elegible. applied_by puede ser NULL para sistema: no inventar usuario cajero; aprobador se conserva en versión o solicitud. Capturar configuración, zona, instante, base, descuento real y política de cálculo. Inmutabilidad tras confirmar; correcciones requieren flujo auditado y nunca borran pagos. Campos/FK de orígenes aún ausentes se añaden por extensión, según manifiesto. Automáticos: mayor ahorro; empate mayor prioridad; empate primera activación. Snapshot conserva prioridad/instante de selección. Empate absoluto aprobado B.5: identificador interno estable; propuesta de comparación UUID canónica ascendente. Descuentos manuales iniciales sólo sobre bases elegibles no pagadas; excepción de acumulación exige gerente, motivo, cálculo visible y auditoría A.7.

### `promotions` · P

Identidad de una promoción de una sucursal y control de activación sin borrar historia.

Fase: Posterior · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `branch_id UUID; code TEXT; name TEXT; status TEXT; current_version_id UUID?; created_by UUID; status_changed_by UUID?; status_changed_at TIMESTAMPTZ?`.

Relaciones: `branch_id` → `branches.id`, `current_version_id` → `promotion_versions.id`, `created_by` → `users.id`, `status_changed_by` → `users.id`

Restricciones: UNIQUE(branch_id,code); status draft/active/paused/inactive. Activar exige versión autorizada de esa misma promoción; FK compuesta o trigger verifica pertenencia. current_version_id y su FK se añaden después de crear promotion_versions dentro de E04A: es un ciclo conocido de creación, no una FK a tabla ausente. Estado y cambios quedan auditados; pause/inactive no alteran descuentos históricos. Una promoción para varias sucursales requiere registros separados inicialmente; no se presupone aprobación global.

### `promotion_versions` · P

Configuración versionada y autorización previa de una promoción; las aplicaciones no necesitan otra aprobación por pedido.

Fase: Posterior · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `promotion_id UUID; version INTEGER; kind TEXT; value NUMERIC(14,4); scope TEXT; eligible_local BOOLEAN; eligible_delivery BOOLEAN; eligible_pickup BOOLEAN; created_by UUID; approved_by UUID?; approved_at TIMESTAMPTZ?; calculation_policy_snapshot JSONB; stacking_policy_snapshot JSONB; priority INTEGER`.

Relaciones: `promotion_id` → `promotions.id`, `created_by` → `users.id`, `approved_by` → `users.id`

Restricciones: UNIQUE(promotion_id,version); kind percent/fixed; value>0 y porcentaje<=100; scope bill/products; al menos un tipo elegible; «todos» corresponde a los tres indicadores y no a un cuarto tipo de pedido. Autorización requiere usuario con permiso; approved_by/approved_at conjuntamente presentes. Antes de autorizar puede ser borrador; después se sella configuración, horarios y productos de esa versión. Editar exige versión nueva y nueva autorización; publicar cambia current_version_id sin reescribir las anteriores. La posibilidad de que creador y autorizador sean la misma persona queda pendiente. En primera versión sólo se configura eligible_local=true; Delivery/Pickup se habilitan con E07. Prioridad versionada obligatoria al autorizar; dirección numérica de la escala debe documentarse antes de configurar, no se impone por ejemplo. Configuración de elegibilidad se conserva aunque canales no se habiliten aún.

### `promotion_schedules` · P

Ventanas de una versión: fecha concreta, rango de fechas o recurrencia por días, con horario local de sucursal.

Fase: Posterior · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `promotion_version_id UUID; mode TEXT; date_from DATE?; date_to DATE?; weekdays SMALLINT[]?; all_day BOOLEAN; starts_at TIME?; ends_at TIME?`.

Relaciones: `promotion_version_id` → `promotion_versions.id`

Restricciones: mode date/date_range/weekly; date exige una misma fecha en ambos extremos, date_range exige inicio<=fin, weekly exige días ISO 1..7 únicos y puede limitarse con fechas. Horas obligatorias si no all_day; con all_day ambas NULL. Varias filas de una versión se combinan con OR, nunca aplican varias veces el mismo descuento. Propuesta de ventanas [inicio,fin), recurrencia sobre fecha local; cierre de rango de fechas, cruce de medianoche, zona modificada y cambios estacionales requieren política aprobada antes de habilitarlos. Un tipo de calendario no mezcla campos contradictorios; validar arrays y fechas.

### `promotion_products` · P

Selección explícita de productos alcanzados por una versión.

Fase: Posterior · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `promotion_version_id UUID; product_id UUID`.

Relaciones: `promotion_version_id` → `promotion_versions.id`, `product_id` → `products.id`

Restricciones: UNIQUE(promotion_version_id,product_id); todos del restaurante de la promoción y disponibles en su sucursal. scope products exige al menos una fila, scope bill no usa este selector; validar al autorizar la versión. No es una lista editable de productos de descuentos pasados: líneas y snapshots conservan lo aplicado.

### `promotion_activations` · P

Episodios históricos de activación para reproducir el desempate de regla 15.2.

Fase: Posterior · Justificación: R15/R15.1/R15.2; A.6–8/B.

Columnas además de las comunes: `promotion_id UUID; promotion_version_id UUID; activated_by UUID; activated_at TIMESTAMPTZ; ended_at TIMESTAMPTZ?; priority_snapshot INTEGER`.

Relaciones: `promotion_id` → `promotions.id`, `promotion_version_id` → `promotion_versions.id`, `activated_by` → `users.id`

Restricciones: Cada reactivación crea episodio con fecha/hora propios (B.4); primera activación aplicable en desempate es la del episodio vigente, sin reutilizar el antiguo timestamp. Guardar historial. Empate absoluto se resuelve por identificador UUID estable de promoción en orden canónico ascendente como propuesta técnica de codificación del criterio aprobado B.5; escala de prioridad se documenta mayor entero=mayor prioridad como convención propuesta, no cambia requisito mayor prioridad.

## Cuentas y cobros

### `bills` · I

Cuentas que distribuyen el importe de un pedido.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `order_id UUID; label TEXT; split_mode TEXT; status TEXT; subtotal NUMERIC(14,2); discount_total NUMERIC(14,2); tax_total NUMERIC(14,2); total NUMERIC(14,2); version INTEGER`.

Relaciones: `order_id` → `orders.id`

Restricciones: Totales como proyección reconstruible; versión por operación. No congelar toda la cuenta al primer abono. Redistribuir sólo pendiente y conservar pagos/asignaciones pagadas. No borrar cuentas con historia; conservación exacta por pedido/sesión.

### `bill_allocations` · I

Asignación identificable de una línea a una cuenta; importe original inmutable y saldo derivado de eventos y pagos.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `bill_id UUID; order_item_id UUID; quantity NUMERIC(14,4)?; gross_amount NUMERIC(14,2); discount_amount NUMERIC(14,2); tax_amount NUMERIC(14,2); net_amount NUMERIC(14,2); generation INTEGER; created_by UUID; operation_key UUID; allocation_sequence BIGINT`.

Relaciones: `bill_id` → `bills.id`, `order_item_id` → `order_items.id`, `created_by` → `users.id`

Restricciones: UNIQUE(bill_id,order_item_id,generation); neto original>=0; nuevas generaciones permiten destinos de redistribución sin borrar origen. Cuenta/línea del mismo pedido. No editar importe original confirmado; el exigible vigente se deriva con bill_allocation_events. Una cantidad NULL no significa unidad pagada. Orden técnico persistido para asignaciones de la misma línea, con UNIQUE(bill_id,allocation_sequence).

### `discount_allocations` · I

Reparto exacto del descuento aplicado entre asignaciones.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `applied_discount_id UUID; bill_allocation_id UUID; amount NUMERIC(14,2); allocation_event_id UUID`.

Relaciones: `applied_discount_id` → `applied_discounts.id`, `bill_allocation_id` → `bill_allocations.id`, `allocation_event_id` → `bill_allocation_events.id`

Restricciones: UNIQUE(applied_discount_id,bill_allocation_id); importe>0; suma igual al descuento efectivo sin aplicarlo dos veces. Evento del mismo destino y operación refleja descuento exactamente una vez, sin sumar otro débito al saldo por leer ambas tablas.

### `payment_methods` · I

Métodos individuales como efectivo, tarjeta y transferencia.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `code TEXT; name TEXT; active BOOLEAN`.

Relaciones: restaurant_id → restaurants.id.

Restricciones: UNIQUE(restaurant_id,code); mixto es combinación, no un método que duplique ingresos.

### `bank_accounts` · P

Cuentas receptoras para transferencias.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `branch_id UUID; bank_name TEXT; holder_name TEXT; account_mask TEXT; account_reference TEXT?; currency CHAR(3); active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`

Restricciones: No credenciales bancarias; número completo sólo si se justifica y protege posteriormente.

### `register_payment_methods` · I

Métodos habilitados en una caja.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `register_id UUID; payment_method_id UUID; active BOOLEAN`.

Relaciones: `register_id` → `cash_registers.id`, `payment_method_id` → `payment_methods.id`

Restricciones: UNIQUE(register_id,payment_method_id); caja determina sucursal.

### `payments` · I

Cabecera de un cobro, parcial o completo, de una cuenta.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `bill_id UUID; cash_session_id UUID; cashier_id UUID; status TEXT; occurred_at TIMESTAMPTZ; total_amount NUMERIC(14,2); idempotency_key UUID; request_hash CHAR(64); bill_version INTEGER; attempt_id UUID`.

Relaciones: `bill_id` → `bills.id`, `cash_session_id` → `cash_sessions.id`, `cashier_id` → `users.id`, `attempt_id` → `payment_attempts.id`

Restricciones: UNIQUE(restaurant_id,idempotency_key); total>0; repetición con payload distinto debe dar conflicto. UNIQUE(attempt_id); pago confirmado se consulta por attempt_key, no se crea uno nuevo por timeout.

### `payment_parts` · I

Importes individuales de un pago mixto.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `payment_id UUID; method_id UUID; bank_account_id UUID?; applied_amount NUMERIC(14,2); tip_amount NUMERIC(14,2); tendered_amount NUMERIC(14,2)?; change_amount NUMERIC(14,2); reference TEXT?; card_last4 CHAR(4)?; authorization_reference TEXT?`.

Relaciones: `payment_id` → `payments.id`, `method_id` → `payment_methods.id`, `bank_account_id` → `bank_accounts.id`

Restricciones: aplicado/propina/cambio>=0; aplicado+propina>0; efectivo recibido-cambio=aplicado+propina; no PAN/CVV/pistas.

### `tips` · I

Propina cobrada separadamente de ventas, por beneficiario.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `payment_part_id UUID; beneficiary_id UUID; amount NUMERIC(14,2); suggested_percent NUMERIC(7,4)?`.

Relaciones: `payment_part_id` → `payment_parts.id`, `beneficiary_id` → `users.id`

Restricciones: Inicial: voluntaria, separada de venta, importe>0; SUM(amount) por parte = tip_amount; beneficiario conservado. Saldo pendiente de entregar derivado de desembolsos válidos, no sobreescribir amount. Revocación posterior de usuario no borra atribución histórica.

### `void_requests` · P

Solicitud de anulación de un cobro y decisión.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `payment_id UUID; requested_by UUID; decided_by UUID?; status TEXT; requested_at TIMESTAMPTZ; decided_at TIMESTAMPTZ?; reason TEXT; notes TEXT?`.

Relaciones: `payment_id` → `payments.id`, `requested_by` → `users.id`, `decided_by` → `users.id`

Restricciones: Una solicitud pendiente por cobro, índice parcial; autorización no borra cobro ni factura.

### `payment_reversals` · P

Reversos o devoluciones explícitas contra cada parte original.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `void_request_id UUID; payment_part_id UUID; cash_session_id UUID?; actor_id UUID; principal_amount NUMERIC(14,2); tip_amount NUMERIC(14,2); occurred_at TIMESTAMPTZ; reference TEXT?; status TEXT; idempotency_key UUID; request_hash CHAR(64)`.

Relaciones: `void_request_id` → `void_requests.id`, `payment_part_id` → `payment_parts.id`, `cash_session_id` → `cash_sessions.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(restaurant_id,idempotency_key); importes>=0 y suma>0; acumulado no excede original; status pending/executed/failed; sólo executed afecta saldo y caja; transición única y sesión actual para devolución efectiva.

### `request_attachments` · P

Adjuntos de solicitudes de anulación.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `void_request_id UUID; uploaded_by UUID; storage_key TEXT; mime_type TEXT; size_bytes BIGINT; checksum TEXT`.

Relaciones: `void_request_id` → `void_requests.id`, `uploaded_by` → `users.id`

Restricciones: Metadatos, no binarios dentro de JSON; acceso autenticado, tamaño/tipo verificados.

### `bill_allocation_events` · I

Libro inmutable de cambios de exigible y transferencias entre asignaciones pendientes.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `bill_allocation_id UUID; paired_allocation_id UUID?; item_revision_id UUID?; authorization_id UUID?; kind TEXT; gross_delta NUMERIC(14,2); discount_delta NUMERIC(14,2); tax_delta NUMERIC(14,2); net_delta NUMERIC(14,2); quantity_delta NUMERIC(14,4)?; operation_key UUID; event_index INTEGER; actor_id UUID; occurred_at TIMESTAMPTZ; reason TEXT`.

Relaciones: `bill_allocation_id` → `bill_allocations.id`, `paired_allocation_id` → `bill_allocations.id`, `item_revision_id` → `order_item_revisions.id`, `authorization_id` → `operational_authorizations.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(restaurant_id,operation_key,event_index). Transferencia tiene pareja opuesta misma línea/pedido/moneda en mismo commit; suma de componentes cero. Ningún débito reduce exigible por debajo de principal pagado. Cambios económicos distintos de transferencia enlazan revisión/autorización o aplicación de descuento mediante el origen tipado; no usar eventos para esconder ajustes.

### `payment_allocations` · I

Imputación inmutable del principal cobrado a asignaciones, productos y bases monetarias concretas.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `payment_part_id UUID; bill_allocation_id UUID; amount NUMERIC(14,2); quantity NUMERIC(14,4)?; idempotency_key UUID; occurred_at TIMESTAMPTZ`.

Relaciones: `payment_part_id` → `payment_parts.id`, `bill_allocation_id` → `bill_allocations.id`

Restricciones: UNIQUE(restaurant_id,idempotency_key); amount>0; parte y asignación de la misma cuenta/pedido/moneda. SUM(amount) por parte = applied_amount; nunca imputar tip_amount. Cantidad sólo si se eligieron unidades inequívocas; en abono monetario no inferir unidades proporcionales. A.1/A.2: selección expresa o abono general a pendientes de productos agregados primero; orden persistido order_items.added_sequence y asignaciones con allocation_sequence como desempate técnico; residual al centavo sin sobreimputar. Cantidad física sólo cuando fue seleccionada expresamente.

### `reversal_allocations` · P

Distribución del reverso de principal sobre imputaciones originales de pago, sin editar cobros.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `reversal_id UUID; payment_allocation_id UUID; amount NUMERIC(14,2)`.

Relaciones: `reversal_id` → `payment_reversals.id`, `payment_allocation_id` → `payment_allocations.id`

Restricciones: UNIQUE(reversal_id,payment_allocation_id); amount>0; suma por reverso=principal_amount ejecutado; acumulado por imputación<=amount original. Misma parte de pago; el saldo se reabre en asignación original antes de otra redistribución autorizada. No se habilita en versión inicial.

### `tip_reversal_allocations` · P

Reverso futuro de propina por atribución original y beneficiario.

Fase: Posterior · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `reversal_id UUID; tip_id UUID; amount NUMERIC(14,2)`.

Relaciones: `reversal_id` → `payment_reversals.id`, `tip_id` → `tips.id`

Restricciones: UNIQUE(reversal_id,tip_id); amount>0; suma=tip_amount ejecutado; no reducir disponible por debajo de lo ya entregado. Propina ya desembolsada requiere procedimiento pendiente, no débito silencioso al beneficiario.

### `payment_attempts` · I

Identidad durable del intento y evidencia de dinero recibido ante confirmación incierta.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `bill_id UUID; cash_session_id UUID; cashier_id UUID; attempt_key UUID; payload_hash CHAR(64); status TEXT; admitted_at TIMESTAMPTZ; last_checked_at TIMESTAMPTZ?; resolved_at TIMESTAMPTZ?; declared_cash_received NUMERIC(14,2)?; resolution JSONB?`.

Relaciones: `bill_id` → `bills.id`, `cash_session_id` → `cash_sessions.id`, `cashier_id` → `users.id`

Restricciones: UNIQUE(restaurant_id,attempt_key). Admitir sólo turno open bajo bloqueo; intento admitted puede terminar al pasar closing. No tomar nuevo intento mientras anterior no esté resuelto. Distinguir dinero declarado recibido de pago confirmado; timeout cliente produce pendiente de verificación, no server failed inventado. Huella idéntica para replay. Sin SQL de cobro fuera de transacción.

### `payment_attempt_events` · I

Historia de admisión, declaración, consulta, commit y resolución del intento.

Fase: Primera versión · Justificación: R4/R5/R10/R11/R18; A/C/G.

Columnas además de las comunes: `attempt_id UUID; event_key UUID; status TEXT; actor_id UUID?; occurred_at TIMESTAMPTZ; detail JSONB`.

Relaciones: `attempt_id` → `payment_attempts.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(attempt_id,event_key); no duplicar dinero al registrar declaración y posterior pago. Evento de confirmación y effects financieros en mismo commit; reconciliar ingreso físico incierto de forma autorizada, no borrar intento.

## Caja

### `cash_registers` · I

Cajas físicas por sucursal.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `branch_id UUID; code TEXT; name TEXT; description TEXT?; allow_tips BOOLEAN; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`

Restricciones: UNIQUE(branch_id,code).

### `register_users` · I

Usuarios autorizados para operar una caja.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `register_id UUID; user_id UUID; active BOOLEAN`.

Relaciones: `register_id` → `cash_registers.id`, `user_id` → `users.id`

Restricciones: UNIQUE(register_id,user_id); además requiere permiso y asignación a sucursal.

### `cash_sessions` · I

Apertura, fondo y cierre del turno de caja.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `register_id UUID; cashier_id UUID; opened_at TIMESTAMPTZ; closed_at TIMESTAMPTZ?; opening_amount NUMERIC(14,2); expected_amount NUMERIC(14,2)?; counted_amount NUMERIC(14,2)?; difference NUMERIC(14,2)?; closed_by UUID?; notes TEXT?; closure_authorization_id UUID?; status TEXT; closing_started_at TIMESTAMPTZ?; close_key UUID?; version INTEGER`.

Relaciones: `register_id` → `cash_registers.id`, `cashier_id` → `users.id`, `closed_by` → `users.id`, `closure_authorization_id` → `operational_authorizations.id`

Restricciones: status open/closing/closed. UNIQUE parcial por register_id WHERE status IN(open,closing); closing bloquea admisión nueva, drena intentos admitidos; no abre turno siguiente hasta closed. Cierre confirmado inmutable, mesas pueden conservar deuda. Diferencia<>0 requiere autorización gerente/administrador; no exclusividad extra por cajero. Correcciones sólo en cash_session_adjustments con vínculo/autoridad, dinero físico en turno real.

### `cash_movements` · I

Libro de efectivo del turno, incluido cobro y devolución.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `cash_session_id UUID; type TEXT; amount_delta NUMERIC(14,2); payment_part_id UUID?; reversal_id UUID?; actor_id UUID; occurred_at TIMESTAMPTZ; reason TEXT; reverses_id UUID?; authorization_id UUID?; tip_disbursement_id UUID?; idempotency_key UUID; request_hash CHAR(64); closure_adjustment_id UUID?; transfer_id UUID?`.

Relaciones: `cash_session_id` → `cash_sessions.id`, `payment_part_id` → `payment_parts.id`, `reversal_id` → `payment_reversals.id`, `actor_id` → `users.id`, `reverses_id` → `cash_movements.id`, `authorization_id` → `operational_authorizations.id`, `tip_disbursement_id` → `tip_disbursements.id`, `closure_adjustment_id` → `cash_session_adjustments.id`, `transfer_id` → `cash_transfers.id`

Restricciones: delta<>0; UNIQUE parcial por payment_part, reversal, tip_disbursement y UNIQUE(restaurant_id,idempotency_key). Exactamente un origen compatible con tipo. Retiros requieren aprobación gerente/administrador y motivo; ingreso adicional justificado. Apertura vive sólo en sesión; propina cobrada dentro del neto de efectivo, desembolso salida separada. Sin cambios en turno cerrado. Corrección física posterior usa turno actual. Transfer handoff_to_opening forma parte del fondo, nunca también entrada; active_movement conserva dos lados balanceados. status closing sólo permite terminar operaciones previamente admitidas, no nuevos movimientos de cobro.

### `tip_disbursements` · I

Entrega total o parcial de propinas a un beneficiario desde un turno de caja.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `cash_session_id UUID; beneficiary_id UUID; responsible_id UUID; authorization_id UUID; amount NUMERIC(14,2); occurred_at TIMESTAMPTZ; idempotency_key UUID; request_hash CHAR(64)`.

Relaciones: `cash_session_id` → `cash_sessions.id`, `beneficiary_id` → `users.id`, `responsible_id` → `users.id`, `authorization_id` → `operational_authorizations.id`

Restricciones: Importe>0; UNIQUE(restaurant_id,idempotency_key). Beneficiario idéntico al de fuentes. Registrar salida cash_movements única en mismo commit; por tratarse de retiro se usa aprobación de regla 16 (interpretación técnica conservadora a confirmar si se pretende excepción). No alterar propina original.

### `tip_disbursement_items` · I

Imputación de cada entrega a propinas originales, conservando deuda pendiente por beneficiario.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `disbursement_id UUID; tip_id UUID; amount NUMERIC(14,2)`.

Relaciones: `disbursement_id` → `tip_disbursements.id`, `tip_id` → `tips.id`

Restricciones: UNIQUE(disbursement_id,tip_id); amount>0; suma de entregas por propina<=propina disponible; suma por cabecera=amount. Bloquear fuentes en orden estable; relación de tenant/sucursal/beneficiario obligatoria. No confundir custodia de efectivo con consumo de mesa.

### `cash_session_adjustments` · I

Corrección autorizada posterior al cierre sin modificar el cierre original.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `original_session_id UUID; authorization_id UUID; actual_session_id UUID?; amount NUMERIC(14,2); reason TEXT; actor_id UUID; occurred_at TIMESTAMPTZ; operation_key UUID; corrects_adjustment_id UUID?; accounting_snapshot JSONB`.

Relaciones: `original_session_id` → `cash_sessions.id`, `authorization_id` → `operational_authorizations.id`, `actual_session_id` → `cash_sessions.id`, `actor_id` → `users.id`, `corrects_adjustment_id` → `cash_session_adjustments.id`

Restricciones: UNIQUE(restaurant_id,operation_key); original closed inmutable. Si hay dinero físico, movimiento sólo en actual_session abierto cuando ocurre; ajuste puramente informativo no crea efectivo. Vistas muestran original más correcciones vinculadas, no reemplazan difference. Autorización/cálculo auditados.

### `cash_transfers` · I

Evidencia de traspaso físico y custodia entre turnos sin duplicar fondo ni movimientos.

Fase: Primera versión · Justificación: R6/R12/R13/R16; C.

Columnas además de las comunes: `source_session_id UUID; target_session_id UUID?; amount NUMERIC(14,2); physical_at TIMESTAMPTZ; registered_by UUID; authorization_id UUID?; mode TEXT; status TEXT; operation_key UUID`.

Relaciones: `source_session_id` → `cash_sessions.id`, `target_session_id` → `cash_sessions.id`, `registered_by` → `users.id`, `authorization_id` → `operational_authorizations.id`

Restricciones: UNIQUE(restaurant_id,operation_key); amount>0; modo handoff_to_opening vincula efectivo de cierre anterior y componente de apertura siguiente, sin volver a sumar entrada; modo active_movement enlaza salida/entrada en sesiones realmente abiertas. No escribir en turno cerrado. Persistir destino hasta recepción; completar sólo con constancia de entrega/recepción. Monto a trasladar determinado explícitamente, no inferido por deuda de propinas.

## Facturación

### `fiscal_authorizations` · P

CAI y rango autorizado por sucursal, punto y tipo documental.

Fase: Posterior · Justificación: R14/R21; A.8/B.

Columnas además de las comunes: `branch_id UUID; document_type TEXT; establishment_code TEXT; emission_point TEXT; series TEXT; cai TEXT; range_start BIGINT; range_end BIGINT; next_number BIGINT; authorized_on DATE?; emission_deadline DATE; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`

Restricciones: inicio<=siguiente<=fin+1; prevenir solapamientos por emisor/punto/tipo; correlativo bajo bloqueo; validación SAR pendiente.

### `documents` · I

Documento operativo o fiscal con snapshot histórico; comprobante por pago y precuenta independiente de emisión fiscal.

Fase: Primera versión · Justificación: R14/R21; A.8/B.

Columnas además de las comunes: `branch_id UUID; bill_id UUID?; payment_id UUID?; scope TEXT; snapshot_version INTEGER; idempotency_key UUID; authorization_id UUID?; related_document_id UUID?; type TEXT; number TEXT; issued_at TIMESTAMPTZ; issuer_snapshot JSONB; customer_snapshot JSONB; authorization_snapshot JSONB?; currency CHAR(3); subtotal NUMERIC(14,2); discount NUMERIC(14,2); tax NUMERIC(14,2); tip NUMERIC(14,2); total NUMERIC(14,2); status TEXT`.

Relaciones: `branch_id` → `branches.id`, `bill_id` → `bills.id`, `payment_id` → `payments.id`, `authorization_id` → `fiscal_authorizations.id`, `related_document_id` → `documents.id`

Restricciones: Inicial scope operational: precuenta o comprobante interno por payment_id, sin numeración ni autorización fiscal. No presentar como factura legal. Snapshot de precuenta refleja saldo/fecha; recibo de abono refleja ese pago, no toda venta como nuevo ingreso. UNIQUE(restaurant_id,idempotency_key), UNIQUE parcial(payment_id,type) para emisión inicial. scope fiscal y authorization_id llegan después; reimpresión usa mismo documento. Reporte de diferencia de inventario no exige cuenta/pago: bill_id NULL permitido sólo para tipo inventory_difference; snapshot contiene campos K y espacio de firma manuscrita. Comprobantes/precuentas siguen exigiendo su cuenta correspondiente.

### `document_items` · I

Detalle histórico de documento operativo/fiscal que conserva precio, cantidades, conceptos e impuestos.

Fase: Primera versión · Justificación: R14/R21; A.8/B.

Columnas además de las comunes: `document_id UUID; bill_allocation_id UUID?; description TEXT; quantity NUMERIC(14,4); unit_price NUMERIC(14,2); discount NUMERIC(14,2); tax_rate NUMERIC(7,4); taxable_base NUMERIC(14,2); tax_amount NUMERIC(14,2); total NUMERIC(14,2); tax_snapshot JSONB`.

Relaciones: `document_id` → `documents.id`, `bill_allocation_id` → `bill_allocations.id`

Restricciones: Vínculo opcional a asignación de misma cuenta; snapshot inmutable. Comprobante de pago parcial expresa principal/propina/recibido/cambio del abono, no afirma que todas sus líneas estén pagadas. Impuestos múltiples como desglose estructurado versionado; fórmulas fiscales pendientes.

## Dispositivos

### `devices` · I

Impresoras y estaciones por sucursal.

Fase: Primera versión · Justificación: R21/R22; H.

Columnas además de las comunes: `branch_id UUID; name TEXT; model TEXT?; kind TEXT; connection_type TEXT; address TEXT?; port INTEGER?; paper_width INTEGER?; active BOOLEAN`.

Relaciones: `branch_id` → `branches.id`

Restricciones: UNIQUE(branch_id,name); IP/USB son configuración restringida; estado en línea es observación, no garantía.

### `device_routes` · I

Asignación de impresoras a caja o estación.

Fase: Primera versión · Justificación: R21/R22; H.

Columnas además de las comunes: `device_id UUID; register_id UUID?; station_id UUID?; purpose TEXT`.

Relaciones: `device_id` → `devices.id`, `register_id` → `cash_registers.id`, `station_id` → `kitchen_stations.id`

Restricciones: CHECK exactamente un destino; validar misma sucursal y ruta única.

### `print_jobs` · I

Cola y auditoría de impresión y reimpresión.

Fase: Primera versión · Justificación: R21/R22; H.

Columnas además de las comunes: `device_id UUID; document_id UUID?; ticket_id UUID?; requested_by UUID; status TEXT; attempts INTEGER; requested_at TIMESTAMPTZ; printed_at TIMESTAMPTZ?; idempotency_key UUID; reprint_of_id UUID?; status_detail TEXT?`.

Relaciones: `device_id` → `devices.id`, `document_id` → `documents.id`, `ticket_id` → `kitchen_tickets.id`, `requested_by` → `users.id`, `reprint_of_id` → `print_jobs.id`

Restricciones: Pedido y pago confirman independientemente de impresión; job durable local después del commit no crea orden al reintentar. Tarea con intentos print_attempts; attempts es proyección. ACK de transporte no prueba papel físico. Reintento tras resultado físico incierto debe advertir posible duplicado. Reimpresión enlaza job original/documento inmutable; no nuevo pago.

### `print_attempts` · I

Intentos auditables de una tarea de impresión con estado físico explícitamente incierto cuando corresponda.

Fase: Primera versión · Justificación: R21/R22; H.

Columnas además de las comunes: `job_id UUID; attempt_number INTEGER; started_at TIMESTAMPTZ; ended_at TIMESTAMPTZ?; transport_status TEXT; physical_status TEXT; error_code TEXT?; actor_id UUID?`.

Relaciones: `job_id` → `print_jobs.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(job_id,attempt_number). physical_status unknown/verified sólo con evidencia soportada, no todo equipo puede verificar papel; ACK de red no equivale verified. UI futura advierte posible duplicado antes de repetir estado incierto. No nuevos pedidos/pagos.

## Configuración

### `branch_settings` · I

Parámetros tipados por sucursal.

Fase: Primera versión · Justificación: R14/R17/R22; D/I.

Columnas además de las comunes: `branch_id UUID; key TEXT; value JSONB; changed_by UUID`.

Relaciones: `branch_id` → `branches.id`, `changed_by` → `users.id`

Restricciones: UNIQUE(branch_id,key); esquema validado por clave; sin secretos; no sustituye entidades relacionales.

## Infraestructura local

### `branch_nodes` · I

Identidad de instalación local y ámbito de autoridad de sucursal; metadatos de recuperación.

Fase: Primera versión · Justificación: R22; D/E.

Columnas además de las comunes: `branch_id UUID; node_id UUID; installation_epoch UUID; schema_version TEXT; active BOOLEAN; restored_at TIMESTAMPTZ?`.

Relaciones: `branch_id` → `branches.id`

Restricciones: UNIQUE(node_id); una autoridad activa por sucursal en despliegue inicial. Copia local no genera nuevo restaurante. Restaurar/reinstalar exige procedimiento que evite duplicar identidad/secuencia; no es alta disponibilidad ni elección de líder.

### `change_events` · I

Registro durable de operaciones confirmadas preparado para captura y futura sincronización; no es cola de transporte aún.

Fase: Primera versión · Justificación: R22; D/E.

Columnas además de las comunes: `node_id UUID; local_sequence BIGINT; operation_key UUID; aggregate_type TEXT; aggregate_id UUID; aggregate_version INTEGER; occurred_at TIMESTAMPTZ; event_type TEXT; payload_version INTEGER; payload JSONB; payload_hash CHAR(64)`.

Relaciones: `node_id` → `branch_nodes.id`

Restricciones: UNIQUE(node_id,local_sequence), UNIQUE(node_id,operation_key,event_type,aggregate_id,aggregate_version). Escribir en mismo commit que operación; secuencia no implica orden de commit: reconciliar por versión/agregado y grupos transaccionales. Referencias agregadas tipadas por esquema de evento, sin FK polimórfica ficticia. Retener payload mínimo redactado y hechos necesarios para replicar, no secretos.

### `backup_runs` · I

Evidencia de respaldos, verificación y ensayos de restauración locales.

Fase: Primera versión · Justificación: R22; D/E.

Columnas además de las comunes: `node_id UUID; started_at TIMESTAMPTZ; completed_at TIMESTAMPTZ?; status TEXT; storage_reference TEXT; checksum TEXT?; verified_at TIMESTAMPTZ?; restore_tested_at TIMESTAMPTZ?; recovery_manifest JSONB; backup_kind TEXT; start_lsn TEXT?; end_lsn TEXT?; timeline INTEGER?; wal_verified_until TEXT?; alert_status TEXT?`.

Relaciones: `node_id` → `branch_nodes.id`

Restricciones: E aprobado: backup físico completo cada seis horas + archivo WAL continuo, almacenamiento separado; verificación, restauración periódica y alertas. Retención/RPO/RTO pendientes técnicos. pg_dump ordinario + WAL no sirve para PITR físico. No guardar claves. Respaldar también recursos/config no incluidos en WAL. Evidencia no sustituye artefacto ni restore.

## Sincronización posterior

### `sync_outbox` · P

Entrega persistente de eventos locales a nube con reintentos y confirmación de recepción.

Fase: Posterior · Justificación: R22; D.

Columnas además de las comunes: `change_event_id UUID; destination TEXT; status TEXT; attempts INTEGER; next_attempt_at TIMESTAMPTZ?; acknowledged_at TIMESTAMPTZ?`.

Relaciones: `change_event_id` → `change_events.id`

Restricciones: UNIQUE(change_event_id,destination); reenviar no recrea pago. Acuse no es aplicación financiera externa. Selección sin depender de un único máximo de secuencia que pierda commits tardíos.

### `sync_inbox` · P

Deduplicación y resultado local de mensajes recibidos, separados de efectos de negocio.

Fase: Posterior · Justificación: R22; D.

Columnas además de las comunes: `node_id UUID; origin TEXT; message_id UUID; payload_hash CHAR(64); status TEXT; received_at TIMESTAMPTZ; applied_at TIMESTAMPTZ?; result JSONB?`.

Relaciones: `node_id` → `branch_nodes.id`

Restricciones: UNIQUE(node_id,origin,message_id); mismo identificador/payload distinto es conflicto. Aplicación y efecto en mismo commit; rechazado no cuenta como aplicado.

### `remote_requests` · P

Solicitud administrativa remota dirigida a una sucursal; nunca escritura financiera directa.

Fase: Posterior · Justificación: R22; D.

Columnas además de las comunes: `branch_id UUID; inbox_id UUID?; requester_id UUID; request_key UUID; action TEXT; expected_version INTEGER?; payload JSONB; payload_hash CHAR(64); status TEXT; submitted_at TIMESTAMPTZ; applied_at TIMESTAMPTZ?`.

Relaciones: `branch_id` → `branches.id`, `inbox_id` → `sync_inbox.id`, `requester_id` → `users.id`

Restricciones: UNIQUE(branch_id,request_key). Estado recibido/aplicado distinto. Validación por autoridad local y permisos vigentes; stale rechaza o exige revisión, no sobrescribe pagos. Estados propuestos subjectos al protocolo. Versión nube/local son réplicas de la misma identidad de solicitud. D.7: estados funcionales pending/applied/rejected; registrado/recibido/en_validacion son detalle técnico bajo pending, no cuarto resultado funcional. No applied sin commit local.

### `remote_request_events` · P

Historial de entrega, validación, aplicación o rechazo de solicitudes remotas.

Fase: Posterior · Justificación: R22; D.

Columnas además de las comunes: `remote_request_id UUID; actor_id UUID?; status TEXT; occurred_at TIMESTAMPTZ; result JSONB?; event_key UUID`.

Relaciones: `remote_request_id` → `remote_requests.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(remote_request_id,event_key). Proceso de sistema distinguido; no mostrar aplicado hasta commit local confirmado. Copias remotas pueden estar atrasadas y deben indicarlo.

## Inventario básico

### `dish_portion_balances` · I

Disponibilidad contable de porciones de un platillo por sucursal; independiente de ingredientes.

Fase: Primera versión · Justificación: I/J/K/L.

Columnas además de las comunes: `branch_product_id UUID; quantity NUMERIC(14,4); version INTEGER; last_operation_id UUID?`.

Relaciones: `branch_product_id` → `branch_products.id`

Restricciones: UNIQUE(branch_product_id); quantity>=0; sólo movimiento transaccional modifica proyección. Porciones sin control se distinguen con portion_tracking=false, no con stock infinito ficticio. Saldo no activa disponibilidad manual.

### `dish_portion_movements` · I

Libro de confirmación, devolución previa a preparación, recuperación y ajustes de porciones.

Fase: Primera versión · Justificación: I/J/K/L.

Columnas además de las comunes: `branch_product_id UUID; order_item_id UUID?; item_revision_id UUID?; original_movement_id UUID?; adjustment_report_id UUID?; kind TEXT; quantity_delta NUMERIC(14,4); actor_id UUID?; occurred_at TIMESTAMPTZ; operation_key UUID; movement_index INTEGER; reason TEXT?; balance_version BIGINT`.

Relaciones: `branch_product_id` → `branch_products.id`, `order_item_id` → `order_items.id`, `item_revision_id` → `order_item_revisions.id`, `original_movement_id` → `dish_portion_movements.id`, `adjustment_report_id` → `inventory_adjustment_reports.id`, `actor_id` → `users.id`

Restricciones: UNIQUE(restaurant_id,operation_key,movement_index), UNIQUE(branch_product_id,balance_version); delta<>0; confirmación descuenta sólo porciones nuevas; devolución parcial acumulada<=consumo original no preparado y sólo tras cancelación/reducción financieramente válida. Recuperación después de preparar requiere usuario con permiso y razón; agotado manual intacto. No borrar ni repetir devolución al reintentar.

### `inventory_counts` · I

Sesión de conteo físico en sucursal con referencia consistente y operación continua.

Fase: Primera versión · Justificación: I/J/K/L.

Columnas además de las comunes: `branch_id UUID; started_by UUID; started_at TIMESTAMPTZ; status TEXT; snapshot_manifest JSONB; operation_key UUID`.

Relaciones: `branch_id` → `branches.id`, `started_by` → `users.id`

Restricciones: UNIQUE(restaurant_id,operation_key); referencia de inicio y versiones por entidad materializadas bajo snapshot consistente. No bloquear restaurante durante conteo; movimientos conservan orden/versiones y hora efectiva. Reporte por diferencia no sustituye datos brutos del conteo.

### `inventory_count_items` · I

Lectura física por platillo o ingrediente y corte efectivo usado para diferencia.

Fase: Primera versión · Justificación: I/J/K/L.

Columnas además de las comunes: `count_id UUID; branch_product_id UUID?; supply_id UUID?; location_id UUID?; observed_quantity NUMERIC(14,4); counted_by UUID; effective_count_at TIMESTAMPTZ; recorded_at TIMESTAMPTZ; baseline_quantity NUMERIC(14,4); baseline_version BIGINT; effective_version BIGINT?; expected_at_count NUMERIC(14,4)?; difference NUMERIC(14,4)?; verification_status TEXT`.

Relaciones: `count_id` → `inventory_counts.id`, `branch_product_id` → `branch_products.id`, `supply_id` → `supplies.id`, `location_id` → `storage_locations.id`, `counted_by` → `users.id`

Restricciones: XOR platillo o ingrediente+ubicación. baseline consistente; comparación al instante efectivo, no contra saldo actual sin descontar movimientos legítimos. Si orden/medición ambiguos verification_status=needs_verification y ningún ajuste. Después de preparar reporte/confirmar, lectura inmutable; nueva lectura/evento para verificar, no sobrescritura silenciosa.

### `inventory_adjustment_reports` · I

Reporte único de diferencia con autorización autenticada y espacio impreso para firma manuscrita.

Fase: Primera versión · Justificación: I/J/K/L.

Columnas además de las comunes: `count_item_id UUID; code TEXT; manager_id UUID; authorized_at TIMESTAMPTZ; reason TEXT; observations TEXT?; snapshot JSONB; document_id UUID; applied_at TIMESTAMPTZ?; operation_key UUID; corrects_report_id UUID?`.

Relaciones: `count_item_id` → `inventory_count_items.id`, `manager_id` → `users.id`, `document_id` → `documents.id`, `corrects_report_id` → `inventory_adjustment_reports.id`

Restricciones: UNIQUE(restaurant_id,code), UNIQUE(restaurant_id,operation_key); snapshot producto/ingrediente, registrados/físicos/diferencia, responsables/sucursal/fecha. Autorización gerente con payload exacto antes del movimiento, puede ser mismo gerente que ajusta. Reporte+movimiento aplicado inmutables; rectificación enlaza original y nuevo movimiento. Firma manuscrita en papel, sin firma electrónica, scan ni foto obligatorios. Reportes ordinarios de entrada/consumo/desperdicio no se fuerzan a este flujo. Los movimientos enlazados deben pertenecer al mismo objetivo y autorización; no se guarda imagen de firma ni certificado digital. Los reportes K no se exigen a entradas/consumos/desperdicios ordinarios.

## Flujos e invariantes consolidados A a L

### Pagos específicos, generales y saldo pendiente

Aprobado A/G: seleccionar productos o porciones monetarias, o distribuir pago general a pendientes de productos agregados primero. T: orden persistido (orders.session_sequence, order_items.added_sequence, bill_allocations.allocation_sequence); para pago de una cuenta se filtra primero su ámbito, sin tomar deuda de otras. Si se solicita pago de varias cuentas de sesión, conservar componentes por cuenta y aplicar mismo orden estable, sin doble deuda ni pago cruzado oculto. No usar hora cliente como orden ni UUID aleatorio como prioridad financiera.

Cada asignación tiene importe original inmutable. Exigible E = net_amount original + SUM(net_delta) de bill_allocation_events; pagado C = SUM(payment_allocations.amount) confirmado − reversos ejecutados cuando ese módulo exista; pendiente U=E−C>=0. SUM(imputaciones) por parte = applied_amount, sin tip_amount; SUM(partes aplicado+propina)=payments.total_amount. Imputar hasta pendiente y distribuir centavos exactos; pago general de 150 a producto primero con saldo100 y siguiente con saldo80 asigna100/50. Snapshot registra criterio general/específico e imputaciones efectivas.

Regla 11 aprobada: transferir sólo U mediante pares de eventos opuestos por componente/operación. No editar ni mover vínculos C; proteger también las asignaciones pagadas de otros participantes. Nuevas líneas/comandas de pedido no finalizado permitidas; finalizado recibe consumo posterior mediante pedido nuevo en misma sesión (A.5). Una cancelación completa de producto parcialmente pagado se bloquea hasta procedimiento formal autorizado de resolución del dinero, no se reduce deuda y se deja pago huérfano. Esto no bloquea redistribución de pendiente ni adiciones legítimas.

### Intento durable y confirmación incierta

payment_attempts es identidad de cobro y admisión; payments es hecho financiero confirmado. Propuesta de estados del intento: admitted/confirmed/rejected/needs_review; evento registra causa/resolución. El cliente sin respuesta muestra pendiente de verificación y consulta por attempt_key al recuperar enlace. No inicia otro cobro para «reintentar» el dinero. Declarar efectivo físicamente recibido no equivale a ledger confirmado; registrar actor/hora/evidencia y resolver por el mismo identificador. Ningún timeout prueba rollback. La declaración por sí sola no se suma a ingresos/propinas.

Admisión se serializa con estado del turno: crear intento bajo bloqueo sólo si open. Confirmación financiera revalida permiso, saldo y huella, permite terminar intento admitted antes de closing y guarda pago/partes/imputaciones/propinas/movimiento/eventos juntos. UNIQUE(attempt_id) y clave/hash evitan duplicado. Una confirmación perdida se recupera consultando pago existente. Un intento que no puede confirmarse y tiene efectivo declarado pasa a needs_review; se resuelve de forma autorizada y auditada antes de cerrar, sin convertirlo automáticamente en pago o devolución. Resolución operativa concreta de dinero incierto está especificada como revisión, no pago duplicado ni cambio de historia.

### Estados de caja, cierre inmutable y custodia

C aprobado: open→closing bloquea nuevas admisiones sólo en esa caja; otras siguen. Se permite drenar/resolver intentos ya admitidos; cerrar espera que ninguno amenace conciliación, sin sostener una transacción SQL durante la espera humana/red. No eliminar intentos por tiempo para desbloquear. Proyección de versión y estado se revalida al cierre; el siguiente turno de la misma caja no abre mientras closing. Cualquier diferencia exige aprobación existente de gerente/administrador sobre snapshot exacto, no umbral implícito.

Cierre confirmado no cambia contado/esperado/diferencia ni fecha. cash_session_adjustments conserva corrección autorizada ligada al original; informe muestra original y ajustes, no sustituye cifras. Si hay movimiento físico posterior se registra en sesión realmente activa cuando sucede, con vínculo al ajuste. No insertar ingreso/egreso nuevo retrodatado en turno cerrado.

Efectivo esperado = opening_amount + SUM(cash_movements.amount_delta). Cobro efectivo entra aplicado+propina=recibido−cambio; propina no se suma otra vez. Saldo por entregar al beneficiario = tips originales − entregas − reversos válidos posteriores. tip_disbursement_items enlaza las fuentes, de ahí se reconstruye turno original; el desembolso registra su turno actual, salida única y beneficiario. Puede ser turno posterior al de recepción (C.8), sin reabrirlo.

cash_transfers distingue entrega de custodia a próxima apertura y transferencias entre sesiones activas. En handoff_to_opening el monto se concilia como parte identificada del fondo de destino, no además como entrada; el origen cerrado permanece snapshot de cierre y la entrega física tiene hora propia. En active_movement hay dos lados físicos balanceados, ambos en sesiones realmente abiertas. No inventar apertura por el monto de deuda de propina: deuda y efectivo tienen libros distintos. La recepción y el origen del efectivo quedan explícitos; transfer incompleto no se declara recibido por defecto. Correcciones/traspasos con salida sujetas a permisos/autorización, sin excepción de aprobación inventada.

### Manuales iniciales y cálculo tributario provisional

A/B: manuales aprobados/auditados iniciales; automáticos programados posteriores. Base manual elegible excluye principal ya pagado y bases no elegibles o ya descontadas salvo excepción. Tras un abono revalidar imputaciones y base exacta bajo bloqueo, ajustar sólo exigible pendiente y nunca reescribir pago/impuesto histórico pagado. Solicitud debe conservar cantidad/base, antes/después y cálculo visible; cambio de base invalida decisión antigua para nueva revisión.

No acumulación por defecto; excepción gerencial requiere motivo, autorización y cálculo visible con auditoría. No se activa un algoritmo automático de combinaciones por este permiso. T provisional para una línea elegible: si precio es sin impuesto, determinar base pendiente, aplicar descuento autorizado y calcular impuesto provisional sobre base pendiente descontada; si incluye impuesto, desglosar primero bajo configuración vigente de la venta, descontar sólo la base pendiente elegible y recomponer su componente tributario. Snapshot guarda método provisional, componentes originales/pagados/pendientes y redondeo. No tratar esto como validación normativa: antes de emisión fiscal verificar régimen hondureño, tasas y tratamiento de base/propina/excepciones. Si la configuración no puede separar con precisión base pagada e impagada, pedir verificación de ese cálculo, no tocar pagado para cuadrar.

Este método es propuesta técnica provisional solicitada en A.8, no declaración de cumplimiento tributario. La selección de redondeo y bases en documentos fiscales se valida antes de esa fase. No fijar 15% universal ni ocultar diferencia con ajustes. NUMERIC y residuales al centavo conservan suma de originales, descuento, impuesto y neto.

### Porciones de platillos y disponibilidad manual

I/J: branch_products identifica platillo/sucursal; dish_portion_balances es cantidad disponible y dish_portion_movements su libro. portion_tracking indica control cuantitativo; manual_availability sold_out impide vender aunque existan porciones. La disponibilidad efectiva requiere catálogo activo, no agotado manualmente y saldo suficiente si está controlado. Umbral inicial 3 configurable; alertas a meseros/Cocina, separadas de ingredientes a gerentes/propietarios autorizados.

Al enviar/confirmar pedido: tomar pedido/versiones y balances de platillos en orden estable; validar disponibilidad/stock; descontar nuevas cantidades, crear comanda/historia/importe y change_events en un commit. Si un platillo falla no quedan descuentos ni líneas/comandas parciales. Dos usuarios no pueden consumir las últimas mismas porciones. Un reenvío de confirmación con misma operación retorna resultado, sin nueva salida. Cambiar disponibilidad manual tiene su versión/permisos/auditoría y no altera el libro de cantidades.

Cancelación/reducción financieramente válida antes de preparación devuelve porciones de la salida original y enlaza operación/revisión, tope acumulado a cantidad consumida no preparada. Preparación y cancelación comparten bloqueo/versión de línea/ticket: el orden de confirmación fija qué caso aplica. Tras comenzar preparación no hay devolución automática; recuperación física justificada por usuario autorizado crea movimiento explícito, con tope recuperable sin doble devolución. Si no puede determinarse parte preparada, verificar antes de reponer. Agregar productos valida/descuenta únicamente nuevos consumos. Una devolución/recuperación nunca cambia sold_out a available. No convertir cancelar producto pagado en mecanismo para recuperar stock ignorando A.4.

### Ingredientes manuales, sin automatismo desde venta

units/supplies/categories/storage/settings y balances/movimientos son iniciales. Una venta sólo descuenta porciones del platillo, nunca ingredientes. Entradas, consumos, desperdicios y ajustes manuales tienen permisos, responsable, momento/cantidad y motivo aplicable. Alertas bajo mínimo configurable a gerentes/propietarios vía permisos, no rol obligatorio adicional «propietario». Proveedor/compra/lote/traslado avanzado conserva fases posteriores; no son dependencias obligatorias de entrada básica.

No hay tablas de recetas ni vínculos receta en líneas/opciones ni evento de consumo por receta. Las tres entidades anteriores retiradas se registran sólo en historial; no se propone incorporarlas como fase aprobada. Costeo, transformación de unidades entre dimensiones y lotes no se inventan para demostrar automatización básica. Las restricciones de stock controlado impiden sobreventa de porciones; para ingredientes el diseño propone saldo no negativo y una verificación ante ajuste inválido, no inventa consumos de compensación.

### Conteo físico con operación concurrente

L: inventory_counts materializa una referencia consistente de saldos/versiones al inicio; no deja una transacción abierta ni una mesa/pantalla bloqueada durante todo el conteo. Cada lectura guarda hora efectiva (distinta de registro) y corte verificable por objetivo. La cadena de movimientos tiene versión de balance asignada bajo bloqueo, no sólo timestamp de cliente, MAX de secuencia ni contador que ignore commits tardíos.

Para lectura con corte vC: esperado_en_conteo = baseline_quantity + SUM(delta de movimientos legítimos con baseline_version < balance_version <= vC); diferencia = observado_físico − esperado_en_conteo. Guardar referencias/versiones necesarias y no comparar físico antiguo con saldo actual. En aplicación: saldo_nuevo = saldo_actual_verificado + diferencia aprobada; movimientos posteriores al conteo ya están incluidos en saldo_actual y no son faltante. Revalidar versión/cadena bajo bloqueo y registrar snapshot de antes/aplicado/después junto con reporte/movimiento. Sólo se aplica si el corte físico y el de libro son compatibles.

La hora declarada no prueba instante físico exacto. T: capturar marcadores servidor por ítem y detectar movimientos solapados con la medición; si el operario no puede identificar con seguridad qué unidades estaban físicamente presentes, marcar needs_verification y pedir nueva verificación de ese producto. No detener todo restaurante ni corregir una diferencia ambigua por autorización ciega. Pueden hacerse bloqueos transaccionales breves al guardar/corregir, no bloqueo exclusivo durante pantalla abierta. Orden de movimiento legítimo frente a corte es evidencia, no suposición.

### Reportes de diferencias y firma manuscrita

K: inventory_adjustment_reports para sobrante/faltante confirmado, con identificador único, platillo/ingrediente, registrados, físicos, delta, razón/observaciones, contador/gerente, sucursal/fecha/hora. Document operativo imprimible con espacio «Firma manuscrita del gerente». Antes de aplicar, gerente autenticado autoriza payload/diferencia exactos; si el propio gerente ajusta puede autorizar en misma operación. Autorización informática no es firma digital/electrónica. No exigir scan/foto/subida en v1.

Reporte digital consultable por propietario con permiso y ejemplar físico firmado pueden coexistir; el sistema no afirma validar que el papel fue firmado. Confirmados, reporte/movimiento no se alteran; rectificación genera nuevo reporte/movimiento vinculado al original y nueva auditoría. ordinary entrada/consumo/desperdicio tienen sus permisos, sin imponer este reporte a cada movimiento.

### Impresión y pérdidas de enlace

Pedido confirmado queda disponible en Cocina independientemente de papel. print_jobs y print_attempts son durables: intentos de transporte y evidencia física distintos. Una conexión aceptada o bytes enviados no prueban que papel salió. Estado físico unknown debe informar posible duplicado al reintentar; reimpresión preserva tarea/documento original y nunca crea venta/pedido. No se promete impresión exactamente una vez en hardware sin confirmación física.

Cliente que pierde servidor muestra operaciones sin respuesta pendientes de verificación, no «fallidas» ni confirmadas localmente por la tablet. Al recuperar, consulta operation_key y luego reintenta de forma idempotente sólo si servidor lo permite; dinero físico recibido se registra como declaración/evidencia distinta de commit. No hay base independiente ni autorizaciones autónomas en dispositivo en v1.

### Local-first, cambios y respaldo

Cada sucursal es autoridad financiera Node/Express+PostgreSQL local; LAN/servidor activos sostienen operación sin internet. Captura change_events, autenticación local, archivos/recursos, auditoría, bloqueo de emergencia, arranque automático y backups son iniciales. sync_outbox/inbox y remoto posteriores: pending/applied/rejected, con detalle interno de entrega/validación bajo pending; nunca applied sin confirmación local. Revocar permisos no invalida pagos históricos y debe afectar acciones nuevas cuando es efectivo localmente.

E: base física PostgreSQL completa cada seis horas y archivado WAL continuo a almacenamiento separado. Verificar continuidad de WAL desde backup compatible, integridad/checksums, versión/timeline, ensayos PITR y alertas (backup vencido, hueco WAL, archivo fallido, capacidad y restore fallido). No presentar pg_dump ordinario+WAL como PITR: dump es lógico y no base física reproducible con WAL. Recursos/config fuera de base se respaldan aparte; retención/RPO/RTO y precisión de alertas quedan técnicos, no reabrir frecuencia aprobada. Verificación documental apoyada en [PostgreSQL PITR](https://www.postgresql.org/docs/current/continuous-archiving.html) y [basebackup](https://www.postgresql.org/docs/current/app-pgbasebackup.html); no se ejecutaron comandos de backup ni cambios del sistema.
