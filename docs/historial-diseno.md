# Historial y auditoría de consolidación documental

Maestro v1.1 mantiene reglas1–22 y15.1/15.2 con numeraciones originales. Incorpora sección33 A–L y34 control de cambios; el anexo complementario repetido se conserva íntegro al final de este historial. La sección33 es consolidación vigente, no decisión inventada. Se modificó sólo documentación, autorizado expresamente; no se ejecutó sistema.

## Resultado recalculado

**100 tablas: 71 iniciales y29 posteriores.** Cálculo:93 anteriores−3 retiradas activas+10 nuevas=100; inicial49+5 manuales+7 ingredientes básicos+10 nuevas=71. Los retiros son de propuesta, no tablas físicas. Se justifican abajo y no se esconden como una fase de recetas posterior. Los conteos antiguos y sus variantes quedan como antecedentes, no alcance vigente.

## Contradicciones y duplicados resueltos

| Antes | Resolución vigente y fuente |
|---|---|
| Manuales opcionales y automáticos posiblemente v1 | Manuales iniciales, automáticos posteriores B |
| Ingredientes/recetas previstos para automatismo posterior; inventario fuera de v1 | Inventario básico inicial I: porciones automáticas e ingredientes manuales. Sin recetas ni relación automática |
| Imputación general pendiente; finalizado quizá reabierto | Orden de productos agregados primero A.2; finalizado conserva historia y nueva orden A.5 |
| Cancelación parcial pagada no definida | Bloqueo de cancelación completa hasta resolución formal A.4, sin impedir otras adiciones/redistribuciones |
| Empate absoluto/reactivación pendientes | Identificador interno estable y episodio nuevo B.4/B.5 |
| Cierre descrito sólo por bloqueo en commit | Estado closing y admisión durable, drenar previos; otras cajas continúan C |
| Cierre corregible por proyección sin entidad clara | Ajuste vinculado autorizado y efectivo en turno real C |
| Backup sin frecuencia/tipo | Físico completo seis horas y WAL continuo separado E; pg_dump+WAL no es PITR |
| Firma confundible con autorización digital | Sólo manuscrita impresa K; autenticación gerencial digital es registro distinto, sin certificado/scan |
| Conteo comparado con saldo actual | Snapshot/corte efectivo y movimientos; needs_verification ante ambigüedad L |
| Anexo y nueva lista duplicaban requisitos | Sección33 A–L canónica; anexo anterior archivado íntegro aquí, originales1–22 permanecen |

## Tablas nuevas

| Nombre | Fase | Propósito/regla |
|---|---|---|
| `dish_portion_balances` | Inicial | Disponibilidad contable de porciones de un platillo por sucursal; independiente de ingredientes. · I/J/K/L |
| `dish_portion_movements` | Inicial | Libro de confirmación, devolución previa a preparación, recuperación y ajustes de porciones. · I/J/K/L |
| `inventory_counts` | Inicial | Sesión de conteo físico en sucursal con referencia consistente y operación continua. · I/J/K/L |
| `inventory_count_items` | Inicial | Lectura física por platillo o ingrediente y corte efectivo usado para diferencia. · I/J/K/L |
| `inventory_adjustment_reports` | Inicial | Reporte único de diferencia con autorización autenticada y espacio impreso para firma manuscrita. · I/J/K/L |
| `payment_attempts` | Inicial | Identidad durable del intento y evidencia de dinero recibido ante confirmación incierta. · R4/R5/R10/R11/R18; A/C/G |
| `payment_attempt_events` | Inicial | Historia de admisión, declaración, consulta, commit y resolución del intento. · R4/R5/R10/R11/R18; A/C/G |
| `cash_session_adjustments` | Inicial | Corrección autorizada posterior al cierre sin modificar el cierre original. · R6/R12/R13/R16; C |
| `cash_transfers` | Inicial | Evidencia de traspaso físico y custodia entre turnos sin duplicar fondo ni movimientos. · R6/R12/R13/R16; C |
| `print_attempts` | Inicial | Intentos auditables de una tarea de impresión con estado físico explícitamente incierto cuando corresponda. · R21/R22; H |

## Propuestas retiradas del catálogo activo

| Nombre anterior | Justificación y conservación |
|---|---|
| recipes | Editor/versiones de recetas excluidos del alcance aprobado I; sin tablas de receta activas. Su finalidad previa se documentó para recetas por producto/opción, ya no se propone crear |
| recipe_components | Relación receta-insumo era soporte de consumo automático no aprobado; se retira junto a recipes |
| inventory_consumptions | Consumo por venta y versión de receta reemplazado en el alcance aprobado por porciones de platillo y consumo manual de ingredientes |

Se eliminan FK recipe_id de order_items/order_item_modifiers y consumption_id del libro de ingredientes; no se sustituyen por UUID sin restricción. Nada físico fue eliminado. Los ingredientes y sus movimientos/entradas/lotes/proveedores existentes siguen presentes; compras/lotes/traslados avanzados conservan fase posterior.

## Modificaciones y adelantos de tablas existentes

- `applied_discounts`: source manual/automatic; CHECK manual exige request_id y promotion_version_id NULL, automático exige promoción autorizada y request_id NULL. UNIQUE parcial request_id no nulo; UNIQUE parcial(order_id,promotion_version_id) para confirmación automática; UNIQUE(restaurant_id,idempotency_key). Importe>0 y no superior a base elegible. applied_by puede ser NULL para sistema: no inventar usuario cajero; aprobador se conserva en versión o solicitud. Capturar configuración, zona, instante, base, descuento real y política de cálculo. Inmutabilidad tras confirmar; correcciones requieren flujo auditado y nunca borran pagos. Campos/FK de orígenes aún ausentes se añaden por extensión, según manifiesto. Automáticos: mayor ahorro; empate mayor prioridad; empate primera activación. Snapshot conserva prioridad/instante de selección. Empate absoluto aprobado B.5: identificador interno estable; propuesta de comparación UUID canónica ascendente. Descuentos manuales iniciales sólo sobre bases elegibles no pagadas; excepción de acumulación exige gerente, motivo, cálculo visible y auditoría A.7.
- `backup_runs`: E aprobado: backup físico completo cada seis horas + archivo WAL continuo, almacenamiento separado; verificación, restauración periódica y alertas. Retención/RPO/RTO pendientes técnicos. pg_dump ordinario + WAL no sirve para PITR físico. No guardar claves. Respaldar también recursos/config no incluidos en WAL. Evidencia no sustituye artefacto ni restore.
- `bill_allocations`: UNIQUE(bill_id,order_item_id,generation); neto original>=0; nuevas generaciones permiten destinos de redistribución sin borrar origen. Cuenta/línea del mismo pedido. No editar importe original confirmado; el exigible vigente se deriva con bill_allocation_events. Una cantidad NULL no significa unidad pagada. Orden técnico persistido para asignaciones de la misma línea, con UNIQUE(bill_id,allocation_sequence).
- `branch_products`: UNIQUE(restaurant_id,branch_id,product_id); price>=0, tasa 0..100; impuesto sujeto a validación fiscal. Desglose tributario validado/versionado para varias tasas, no sólo tasa agregada. Configuración no equivale a norma legal aprobada. manual_availability available/sold_out independiente del saldo; threshold inicial 3 configurable; agotado manual impide venta aunque saldo>0 y una devolución no lo cambia. Alertas <=umbral visibles a mesero/Cocina. Sin relación a ingredientes ni receta; activo no sustituye manual_availability.
- `cash_movements`: delta<>0; UNIQUE parcial por payment_part, reversal, tip_disbursement y UNIQUE(restaurant_id,idempotency_key). Exactamente un origen compatible con tipo. Retiros requieren aprobación gerente/administrador y motivo; ingreso adicional justificado. Apertura vive sólo en sesión; propina cobrada dentro del neto de efectivo, desembolso salida separada. Sin cambios en turno cerrado. Corrección física posterior usa turno actual. Transfer handoff_to_opening forma parte del fondo, nunca también entrada; active_movement conserva dos lados balanceados. status closing sólo permite terminar operaciones previamente admitidas, no nuevos movimientos de cobro.
- `cash_sessions`: status open/closing/closed. UNIQUE parcial por register_id WHERE status IN(open,closing); closing bloquea admisión nueva, drena intentos admitidos; no abre turno siguiente hasta closed. Cierre confirmado inmutable, mesas pueden conservar deuda. Diferencia<>0 requiere autorización gerente/administrador; no exclusividad extra por cajero. Correcciones sólo en cash_session_adjustments con vínculo/autoridad, dinero físico en turno real.
- `discount_requests`: kind percent/fixed; scope bill_pending/items; valor>0; porcentaje<=100; pendientes no alteran total; decisión única de gerente/administrador con permiso y sucursal válidos; bill_id obligatorio para bill_pending; motivo no vacío; nunca incluye importes pagados. Manuales V1, incluso tras abonos sólo sobre impagado elegible. Revalidar base y pagado bajo bloqueo. Si stacking_exception, permiso gerencial, motivo/cálculo visible y auditoría obligatorios; algoritmos de combinación concretos siguen posteriores si no están definidos.
- `inventory_balances`: V1 una existencia por insumo/ubicación, UNIQUE(restaurant_id,supply_id,location_id), sin columna lot_id inicial. quantity>=0 propuesta técnica, ajustar si se aprueba otra política. Fase lotes agrega FK, divide saldo trazablemente y reemplaza clave por índices únicos parciales con y sin lote; no duplica saldo resumen y lote al sumar.
- `inventory_movements`: Libro de ingredientes: entradas/consumos/desperdicios/ajustes manuales con permiso, responsable, cantidad y motivo aplicable. No se crea movimiento por venta de platillo. delta<>0; unidad base, saldo no negativo bajo propuesta técnica salvo política futura; ajustes por diferencia requieren reporte y gerente autenticado, no firma digital. UNIQUE(restaurant_id,idempotency_key), reversos vinculados sin borrar original; lote/compra/traslado añadidos sólo en sus fases. UNIQUE(supply_id,location_id,balance_version) en núcleo básico; asignar versión al bloquear existencia, no confiar en hora cliente o sequence de commit.
- `kitchen_ticket_items`: quantity>0; evitar doble envío de la misma porción; reglas de varias estaciones pendientes. J.1/J.2: frontera transaccional de preparación por porción/línea; si Cocina y cancelación compiten, bloqueo decide antes/después. started_quantity acota qué parte no retorna automáticamente; si no se conoce detalle parcial, exigir verificación y no devolución automática insegura.
- `order_item_modifiers`: Historial de precios/opciones y cambios conservado; producto pagado no se elimina. No existe vínculo automático a ingredientes. Porciones se controlan con movimientos de platillos al confirmar; cambios enviados requieren autorización/motivo y notificación. Bloquear cancelación completa de producto parcialmente pagado hasta procedimiento financiero formal (A.4).
- `order_items`: Historial de precios/opciones y cambios conservado; producto pagado no se elimina. No existe vínculo automático a ingredientes. Porciones se controlan con movimientos de platillos al confirmar; cambios enviados requieren autorización/motivo y notificación. Bloquear cancelación completa de producto parcialmente pagado hasta procedimiento financiero formal (A.4). UNIQUE(order_id,added_sequence); secuencia estable de creación, no reloj del cliente; orden de sesión combina orders.session_sequence y added_sequence para pagos generales si abarcan varios pedidos.
- `orders`: UNIQUE(restaurant_id,branch_id,code); tipo CHECK local/delivery/pickup; estados operativos separados del saldo cobrado; local requiere sesión; otros no. UNIQUE(table_session_id,session_sequence); más consumo tras pedido finalizado crea otro pedido en misma sesión; no reabre finalizado.
- `payment_allocations`: UNIQUE(restaurant_id,idempotency_key); amount>0; parte y asignación de la misma cuenta/pedido/moneda. SUM(amount) por parte = applied_amount; nunca imputar tip_amount. Cantidad sólo si se eligieron unidades inequívocas; en abono monetario no inferir unidades proporcionales. A.1/A.2: selección expresa o abono general a pendientes de productos agregados primero; orden persistido order_items.added_sequence y asignaciones con allocation_sequence como desempate técnico; residual al centavo sin sobreimputar. Cantidad física sólo cuando fue seleccionada expresamente.
- `payments`: UNIQUE(restaurant_id,idempotency_key); total>0; repetición con payload distinto debe dar conflicto. UNIQUE(attempt_id); pago confirmado se consulta por attempt_key, no se crea uno nuevo por timeout.
- `print_jobs`: Pedido y pago confirman independientemente de impresión; job durable local después del commit no crea orden al reintentar. Tarea con intentos print_attempts; attempts es proyección. ACK de transporte no prueba papel físico. Reintento tras resultado físico incierto debe advertir posible duplicado. Reimpresión enlaza job original/documento inmutable; no nuevo pago.
- `promotion_activations`: Cada reactivación crea episodio con fecha/hora propios (B.4); primera activación aplicable en desempate es la del episodio vigente, sin reutilizar el antiguo timestamp. Guardar historial. Empate absoluto se resuelve por identificador UUID estable de promoción en orden canónico ascendente como propuesta técnica de codificación del criterio aprobado B.5; escala de prioridad se documenta mayor entero=mayor prioridad como convención propuesta, no cambia requisito mayor prioridad.
- `remote_requests`: UNIQUE(branch_id,request_key). Estado recibido/aplicado distinto. Validación por autoridad local y permisos vigentes; stale rechaza o exige revisión, no sobrescribe pagos. Estados propuestos subjectos al protocolo. Versión nube/local son réplicas de la misma identidad de solicitud. D.7: estados funcionales pending/applied/rejected; registrado/recibido/en_validacion son detalle técnico bajo pending, no cuarto resultado funcional. No applied sin commit local.

Las doce tablas existentes adelantadas son authorization_limits, discount_requests, discount_request_items, applied_discounts, discount_allocations, units, supply_categories, supplies, storage_locations, supply_location_settings, inventory_movements e inventory_balances. No se duplican entidades por haber cambiado de fase. Además de restricciones, documents permite reporte sin cuenta, y operational_authorizations amplía destinos de corrección/traspaso. La tabla pública del modelo incluye cada columna y FK finales.

## Revisión precedente conservada como antecedente

La revisión anterior propuso93/49 y añadió17 tablas respecto a76. Algunas se mantienen por necesidad financiera y local-first; sus fases se recalculan ahora. La congelación global de cuentas se retiró para cumplir regla11. Se adelantaron propinas/documentos locales y se separó fase fiscal. No se restaura ninguna propuesta anterior que contradiga A–L. Textos previos de pendientes superados no son decisiones vigentes.

## Anexo complementario anterior archivado íntegro

El texto siguiente conserva el anexo presente en el DOCX antes de esta consolidación. Es antecedente; si expresa «previsto para después» sobre recetas, no aprueba incorporarlas: I excluye recetas y su automatismo. Numeración de este anexo era independiente y no reemplaza las22 reglas originales. Equivalencias: anexo1→A/F;2→A/G;3→C;4→A/B;5→H/J;6→I/J;7→K;8→L;9→D/F;10→D/E;11→B/I;12→principios generales.

> FASTRESTAURANT
> ANEXO DE REGLAS DE NEGOCIO Y DECISIONES COMPLEMENTARIAS APROBADAS
> Documento: Complemento de las reglas de negocio originales
> Proyecto: FastRestaurant
> Fecha de consolidación: 14 de octubre de 2026
> Estado: Decisiones funcionales aprobadas para documentación y posterior implementación.
> Introducción
> El presente documento complementa las 22 reglas de negocio originales del sistema FastRestaurant y reúne las decisiones funcionales y operativas definidas durante las sesiones de análisis.
> Su objetivo es establecer claramente cómo deberá comportarse el sistema ante situaciones habituales y excepcionales relacionadas con pedidos, mesas, pagos, caja, descuentos, cocina, inventario, impresión, usuarios y conectividad.
> Estas disposiciones deberán considerarse durante el diseño de la base de datos, el desarrollo del backend y la implementación de los módulos correspondientes.
> Las reglas originales mantienen su vigencia, salvo aquellas cuyo alcance haya sido expresamente actualizado en este anexo.
>
> 1. GESTIÓN DE PEDIDOS, MESAS Y CUENTAS
> Regla complementaria 1.1. Incorporación de productos a cuentas con pagos parciales
> FastRestaurant permitirá agregar nuevos productos a una mesa que tenga una sesión activa, incluso cuando existan pagos parciales previamente registrados.
> Los nuevos productos incrementarán únicamente el saldo pendiente correspondiente, sin alterar los pagos confirmados ni el historial de los productos anteriores.
> Escenario: una mesa consume L 800, realiza un pago parcial de L 500 y posteriormente solicita productos adicionales por L 200. El sistema conservará el pago de L 500 y calculará un saldo pendiente de L 500.
> Regla complementaria 1.2. Órdenes finalizadas y nuevos consumos
> Cuando una orden haya sido finalizada y los clientes soliciten nuevos productos, FastRestaurant deberá crear una nueva orden dentro de la misma sesión de mesa.
> No se reabrirá ni modificará la orden finalizada. Ambas órdenes permanecerán vinculadas a la sesión de mesa y conservarán sus respectivos productos, pagos, estados e historial.
> Regla complementaria 1.3. Liberación de mesas
> Una mesa solamente podrá liberarse cuando el saldo total de su sesión sea cero y un usuario autorizado ejecute expresamente la acción de liberación.
> La finalización de una orden no liberará automáticamente la mesa si existen otras órdenes o saldos pendientes dentro de la sesión.
> Regla complementaria 1.4. Trabajo simultáneo sobre mesas
> FastRestaurant permitirá que varios usuarios consulten y operen simultáneamente sobre una misma mesa.
> Antes de confirmar modificaciones, el servidor validará la versión y las condiciones actuales de los datos.
> Si dos usuarios realizan operaciones incompatibles, el sistema rechazará de forma segura la operación desactualizada, sin aplicar cambios parciales ni sobrescribir información confirmada.
> Se utilizarán mecanismos de control de concurrencia y transacciones de PostgreSQL para proteger las operaciones críticas.
> Escenario: dos meseros intentan modificar simultáneamente el mismo pedido. Si el primero confirma un cambio que vuelve incompatible la operación del segundo, este último deberá actualizar la información antes de continuar.
> Regla complementaria 1.5. Transferencia y unión de mesas
> Los usuarios que cuenten con el permiso correspondiente podrán transferir o unir mesas sin requerir una autorización gerencial adicional para cada operación.
> Estas acciones deberán preservar las órdenes, cuentas, pagos y movimientos históricos, evitando que se mezclen indebidamente obligaciones financieras.
>
> 2. PAGOS, SALDOS Y DISTRIBUCIÓN DE CUENTAS
> Regla complementaria 2.1. Pagos parciales y distribución por productos
> FastRestaurant permitirá realizar pagos parciales de una cuenta y asignarlos a productos o importes específicos.
> Cuando el usuario registre un pago general sin seleccionar productos, el sistema distribuirá automáticamente el importe entre los saldos pendientes, comenzando por los productos agregados primero.
> La distribución deberá ser determinista y respetar los centavos exactos.
> Regla complementaria 2.2. Inmutabilidad de pagos confirmados
> Una vez confirmado un pago, su importe, asignaciones y datos históricos no podrán modificarse directamente.
> Las correcciones deberán realizarse mediante procedimientos formales que generen nuevos registros vinculados a la operación original.
> Ningún producto o importe podrá considerarse pagado dos veces.
> Regla complementaria 2.3. Cancelación de productos parcialmente pagados
> Un producto que haya recibido un pago parcial no podrá cancelarse completamente sin resolver previamente el dinero recibido.
> Dicha resolución deberá realizarse mediante un procedimiento formal, autorizado y auditable.
> Mientras FastRestaurant no cuente con ese procedimiento implementado, deberá bloquear la cancelación que afecte importes ya pagados.
> Regla complementaria 2.4. Pagos independientemente del estado de Cocina
> Los pagos podrán registrarse después de la confirmación del pedido, sin necesidad de esperar a que Cocina termine la preparación o a que los productos sean servidos.
> El estado financiero y el estado de preparación deberán gestionarse de manera independiente.
> Regla complementaria 2.5. Pérdida de conexión durante un cobro
> Cada intento de cobro deberá contar con un identificador único que permita reconocerlo y evitar duplicaciones.
> Si el dispositivo pierde conexión con el servidor mientras confirma un pago, FastRestaurant no deberá considerarlo automáticamente como fallido.
> La operación quedará pendiente de verificación hasta que el sistema determine si el servidor la registró.
> Antes de repetir el cobro, deberá comprobarse el resultado del intento original.
> Escenario: un cajero recibe L 500 y confirma el pago, pero pierde la conexión antes de recibir respuesta. Al restablecerse la comunicación, FastRestaurant verificará si el pago fue registrado. Si ya existe, recuperará su confirmación sin generar otro pago.
> El sistema también deberá distinguir entre dinero recibido físicamente y pago confirmado informáticamente, para facilitar la conciliación de caja.
> Regla complementaria 2.6. División de cuentas
> FastRestaurant permitirá dividir cuentas por productos, personas o importes.
> Las asignaciones deberán conservar exactitud monetaria, evitar duplicaciones y respetar los pagos confirmados.
> Después de un pago parcial, solamente podrán reorganizarse los importes que continúen pendientes.
>
> 3. CAJA, TURNOS Y PROPINAS
> Regla complementaria 3.1. Inicio del cierre de caja
> Cuando un cajero inicie formalmente el proceso de cierre de su caja, FastRestaurant bloqueará el inicio de nuevos pagos en esa caja.
> Los pagos que ya estén en curso deberán finalizarse o resolverse antes de confirmar el cierre.
> Las demás cajas del restaurante podrán continuar operando normalmente.
> Regla complementaria 3.2. Apertura de nuevos turnos
> Cada caja física podrá tener únicamente un turno activo.
> No se permitirá abrir un nuevo turno en la misma caja mientras el anterior no haya sido cerrado correctamente.
> Las órdenes pendientes y las mesas ocupadas podrán continuar entre turnos, pero cada pago quedará asociado al turno que efectivamente lo recibió.
> Regla complementaria 3.3. Inmutabilidad de cierres
> Los cierres de caja confirmados serán inmutables.
> Si posteriormente se identifica una diferencia o error, se deberá registrar un ajuste independiente, autorizado y auditado, vinculado al cierre original.
> No se permitirá modificar silenciosamente el cierre histórico.
> Regla complementaria 3.4. Propinas recibidas y entregadas en turnos distintos
> Las propinas voluntarias se registrarán separadamente de las ventas.
> Podrán permanecer físicamente en caja hasta su entrega al beneficiario.
> Si una propina se recibe durante un turno y se entrega durante otro, FastRestaurant deberá conservar la referencia al turno de recepción y registrar la salida de efectivo en el turno en que realmente se efectúe el desembolso.
> Se permitirán entregas parciales, manteniendo el saldo pendiente y la trazabilidad correspondiente.
> Regla complementaria 3.5. Traspasos físicos de efectivo
> Cuando exista un traslado real de efectivo entre turnos o cajas, deberá registrarse como movimiento identificado y auditable.
> Este control permitirá conciliar el efectivo físico con los movimientos financieros registrados.
>
> 4. DESCUENTOS, PROMOCIONES E IMPUESTOS
> Regla complementaria 4.1. Descuentos manuales
> La primera versión de FastRestaurant incluirá descuentos manuales que requieran autorización de gerente o administrador.
> Cada descuento deberá conservar su importe, motivo, responsable, autorización y efecto financiero.
> Regla complementaria 4.2. Descuentos después de pagos parciales
> Si una cuenta tiene pagos confirmados, un descuento nuevo solamente podrá aplicarse sobre importes elegibles que continúen pendientes.
> No se permitirá modificar retroactivamente los pagos confirmados ni sus asignaciones.
> Regla complementaria 4.3. Acumulación de descuentos y promociones
> Como comportamiento predeterminado, los descuentos y promociones no se acumularán.
> Una acumulación excepcional requerirá autorización gerencial, motivo, cálculo visible y auditoría, sin afectar importes ya pagados.
> Regla complementaria 4.4. Promociones automáticas en fase posterior
> Las promociones automáticas programadas no formarán parte de la primera versión.
> Para su implementación futura se conservarán las reglas de selección de la promoción que genere el mayor ahorro real, desempates por prioridad, fecha de activación y, finalmente, identificador interno estable.
> Cada reactivación de una promoción deberá generar un nuevo registro de activación sin eliminar el historial anterior.
> Regla complementaria 4.5. Impuestos e historial de precios
> FastRestaurant deberá conservar los importes históricos de precio, descuento, base imponible, impuesto y total de cada operación.
> Se contemplarán precios configurados con impuestos incluidos o excluidos.
> El tratamiento tributario definitivo de descuentos e impuestos deberá validarse conforme a la normativa hondureña aplicable antes de implementar facturación fiscal.
>
> 5. COCINA, ESTADOS E IMPRESIÓN
> Regla complementaria 5.1. Confirmación de pedidos independiente de la impresión
> La confirmación de un pedido no dependerá del funcionamiento de la impresora térmica.
> Una vez confirmado por el servidor, el pedido deberá conservarse en la base de datos y estar disponible en el módulo de Cocina.
> Regla complementaria 5.2. Fallas de impresión
> Cada comanda tendrá su propio seguimiento de impresión, incluyendo intentos, resultados y errores.
> Cuando una impresora esté apagada, sin papel o presente una falla, FastRestaurant deberá conservar el pedido y advertir al personal.
> Se permitirá reintentar la impresión sin crear una nueva orden ni duplicar productos.
> Regla complementaria 5.3. Impresiones con resultado incierto
> Si no puede comprobarse que una comanda salió físicamente por la impresora, el sistema deberá advertir sobre el riesgo de impresión duplicada.
> No deberá asumir que todas las impresoras térmicas pueden confirmar la salida física del papel.
> Las reimpresiones deberán quedar registradas para evitar confusiones en Cocina.
> Regla complementaria 5.4. Productos agregados después del envío
> Cuando se agreguen productos a una orden ya enviada a Cocina, FastRestaurant deberá generar únicamente las nuevas instrucciones o comandas necesarias.
> No deberá volver a procesar los productos anteriores como si fueran nuevos.
> Regla complementaria 5.5. Cancelaciones de productos enviados
> Las cancelaciones de productos que ya hayan sido enviados a Cocina requerirán las autorizaciones y motivos establecidos en las reglas originales.
> El sistema deberá comunicar la cancelación a Cocina y conservar su historial.
> Los productos pagados tendrán las restricciones financieras correspondientes.
>
> 6. INVENTARIO BÁSICO AUTOMATIZADO
> Regla complementaria 6.1. Inclusión del inventario en la primera versión
> FastRestaurant incluirá un módulo de inventario básico automatizado desde su primera versión.
> Esta decisión reemplaza cualquier disposición anterior que excluyera completamente el inventario automatizado del alcance inicial.
> El inventario se organizará en dos controles independientes:
> Inventario de platillos y porciones.
> Inventario de ingredientes y existencias.
> Regla complementaria 6.2. Exclusión del módulo de recetas
> FastRestaurant no implementará un módulo de recetas en la primera versión.
> No existirá una relación automática entre platillos e ingredientes para calcular consumos.
> La venta de un platillo no descontará automáticamente cantidades de queso, carne, harina u otros ingredientes.
> El inventario de ingredientes se administrará mediante movimientos manuales autorizados.
> Regla complementaria 6.3. Descuento automático de porciones
> Cuando un mesero envíe un pedido y el servidor confirme su registro, FastRestaurant descontará automáticamente las porciones correspondientes.
> Antes de confirmar, el servidor verificará que existan cantidades suficientes.
> El descuento deberá ejecutarse de manera transaccional para impedir ventas superiores a las existencias controladas y evitar duplicaciones por solicitudes repetidas.
> Escenario: si existen cinco porciones de lasaña y se confirma un pedido de dos, el sistema actualizará las existencias a tres porciones.
> Regla complementaria 6.4. Disponibilidad manual de platillos
> Cocina y los usuarios autorizados podrán marcar un platillo como disponible o agotado.
> Cuando esté marcado como agotado, FastRestaurant impedirá incluirlo en nuevos pedidos confirmados.
> La disponibilidad manual deberá mantenerse independiente del número de porciones.
> Escenario: un platillo puede tener porciones registradas, pero Cocina lo marca como agotado temporalmente por una falla del equipo necesario para prepararlo.
> Regla complementaria 6.5. Alertas de porciones para meseros y Cocina
> FastRestaurant mostrará alertas de stock bajo de platillos a los meseros y al personal de Cocina.
> Como valor inicial, se generará una advertencia cuando queden tres porciones o menos.
> Este umbral deberá ser configurable.
> Cuando las existencias lleguen a cero, no podrán confirmarse nuevas ventas del platillo mientras no se restablezca su disponibilidad efectiva.
> Regla complementaria 6.6. Inventario independiente de ingredientes
> FastRestaurant permitirá registrar ingredientes, unidades de medida y cantidades existentes.
> Los movimientos de ingredientes serán manuales y deberán clasificarse, como mínimo, en:
> Entradas.
> Consumos.
> Desperdicios.
> Ajustes autorizados.
> Cada movimiento conservará su responsable, fecha, hora, cantidad y motivo cuando corresponda.
> Regla complementaria 6.7. Alertas de ingredientes para gerentes y propietarios
> Las alertas de stock bajo de ingredientes estarán dirigidas a los gerentes y propietarios.
> Cada ingrediente podrá tener un nivel mínimo configurable.
> El objetivo será facilitar la reposición de existencias y permitir al propietario identificar productos con consumo elevado, desperdicios o faltantes recurrentes.
> Regla complementaria 6.8. Cancelación antes de comenzar la preparación
> Si un producto se cancela antes de que Cocina comience su preparación, FastRestaurant devolverá automáticamente las porciones previamente descontadas.
> La devolución deberá registrarse como un movimiento vinculado al descuento original y no podrá ejecutarse dos veces por la misma cancelación.
> Escenario: existen cinco porciones, se vende una y quedan cuatro. Si el pedido se cancela antes de prepararse, la existencia vuelve a cinco.
> Regla complementaria 6.9. Cancelación después de comenzar la preparación
> Cuando Cocina ya haya comenzado a preparar un producto, su cancelación no devolverá automáticamente las porciones al inventario.
> Si existen porciones o cantidades físicamente recuperables, un usuario autorizado podrá registrar una recuperación justificada y auditable.
> El sistema deberá distinguir entre cancelación comercial y recuperación real de existencias.
> Regla complementaria 6.10. Modificación de cantidades
> Si un pedido confirmado aumenta sus cantidades, FastRestaurant verificará las nuevas existencias antes de descontarlas.
> Si reduce cantidades de productos cuya preparación todavía no haya comenzado, devolverá las porciones correspondientes.
> Si la preparación ya comenzó, se aplicarán las reglas de recuperación autorizada.
> Regla complementaria 6.11. Productos agotados y devoluciones
> Si un producto fue marcado manualmente como agotado, la devolución de porciones por una cancelación no deberá habilitarlo automáticamente.
> Cocina o un usuario autorizado deberá restablecer expresamente su disponibilidad.
>
> 7. AJUSTES Y DIFERENCIAS DE INVENTARIO
> Regla complementaria 7.1. Identificación de diferencias
> FastRestaurant permitirá registrar diferencias positivas o negativas entre las existencias del sistema y las cantidades encontradas mediante conteo físico.
> Toda diferencia deberá conservar un historial que permita determinar su origen y efecto sobre el inventario.
> Regla complementaria 7.2. Autorización gerencial
> Las diferencias de inventario deberán contar con autorización autenticada del gerente antes de aplicarse.
> Si el gerente realiza directamente el ajuste, podrá autorizarlo durante la misma operación.
> La autorización informática deberá identificar al usuario responsable y conservar fecha y hora.
> Regla complementaria 7.3. Reporte imprimible de diferencias
> Cada diferencia de inventario generará un reporte con identificador único que contenga, como mínimo:
> Nombre del restaurante y sucursal.
> Número del reporte.
> Producto o ingrediente afectado.
> Existencia registrada.
> Cantidad encontrada físicamente.
> Diferencia positiva o negativa.
> Motivo y observaciones.
> Responsable del conteo.
> Gerente responsable.
> Fecha y hora de generación.
> Fecha y hora de autorización.
> Espacio para firma manuscrita del gerente.
> El documento deberá poder imprimirse para su conservación física.
> Regla complementaria 7.4. Firma manuscrita del gerente
> La firma requerida en el reporte será física y manuscrita.
> FastRestaurant no necesitará implementar firma electrónica, firma digital certificada ni captura de firmas en pantalla para este procedimiento.
> El gerente firmará el documento impreso y el propietario podrá conservarlo como respaldo físico.
> El sistema mantendrá por separado el registro digital de la diferencia y de la autorización gerencial.
> No será obligatorio escanear o cargar fotografías del reporte firmado en la primera versión.
> Regla complementaria 7.5. Inmutabilidad y rectificaciones
> Los movimientos de ajuste confirmados y los reportes generados deberán conservar su historial.
> No se permitirá modificar silenciosamente las cantidades, responsables o autorizaciones de operaciones ya confirmadas.
> Cualquier corrección posterior deberá generar un nuevo movimiento vinculado al original.
> Regla complementaria 7.6. Consulta del propietario
> El propietario podrá consultar los reportes de diferencias y los movimientos de inventario, incluyendo responsables, fechas, cantidades y motivos.
> Esto permitirá identificar pérdidas, sobrantes, desperdicios y variaciones recurrentes.
>
> 8. CONTEOS FÍSICOS SIN DETENER EL RESTAURANTE
> Regla complementaria 8.1. Continuidad operativa
> FastRestaurant permitirá realizar conteos físicos de inventario sin detener la atención a clientes, los pedidos ni las operaciones de Cocina.
> Regla complementaria 8.2. Referencia inicial
> Al iniciar un conteo, el sistema conservará una referencia consistente de las existencias registradas.
> También deberá registrar el momento efectivo en que se cuenta cada producto.
> Regla complementaria 8.3. Movimientos durante el conteo
> FastRestaurant conservará los movimientos ocurridos mientras se realiza el conteo.
> Al calcular diferencias, deberá considerar los movimientos realizados antes y después del momento efectivo de conteo de cada producto.
> Escenario: el sistema registra 30 bebidas al comenzar el conteo. Durante el proceso se venden cuatro. Si el encargado contó las 30 antes de esas ventas, no deberá registrarse un sobrante de cuatro al comparar el conteo con las 26 unidades posteriores.
> Regla complementaria 8.4. Diferencias inciertas
> Si el sistema no cuenta con información suficiente para determinar una diferencia real, deberá solicitar una verificación adicional.
> No se permitirá aplicar automáticamente ajustes basados en comparaciones inconsistentes.
> Regla complementaria 8.5. Aplicación de diferencias
> Cuando se confirme una diferencia real, se seguirá el procedimiento de autorización gerencial, generación del reporte imprimible y registro auditable establecido en las reglas anteriores.
>
> 9. USUARIOS, PERMISOS Y AUDITORÍA
> Regla complementaria 9.1. Permisos por operación
> Las acciones sensibles deberán estar protegidas mediante permisos específicos, entre ellas:
> Cancelación de productos enviados a Cocina.
> Aplicación de descuentos.
> Ajustes de inventario.
> Autorización de diferencias.
> Modificación manual de disponibilidad.
> Movimientos extraordinarios de caja.
> Cierre y corrección de turnos.
> Regla complementaria 9.2. Múltiples roles y sucursales
> Los usuarios podrán contar con más de un rol, conforme a la configuración del restaurante.
> Los permisos deberán respetar el ámbito de sucursal y las restricciones de acceso correspondientes.
> Regla complementaria 9.3. Historial auditable
> Las operaciones sensibles deberán conservar, según corresponda, identificador, usuario, sucursal, fecha, hora, motivo, estado anterior, estado posterior y referencias a los registros afectados.
> Las operaciones confirmadas no podrán eliminarse o alterarse de forma que se pierda la trazabilidad.
>
> 10. OPERACIÓN LOCAL, CONECTIVIDAD Y RESPALDOS
> Regla complementaria 10.1. Servidor local por sucursal
> Cada sucursal operará mediante un servidor local con Node.js, Express y PostgreSQL.
> Las tabletas y computadoras se conectarán mediante la red local.
> La sucursal deberá continuar operando durante una interrupción de internet siempre que su servidor y red local permanezcan disponibles.
> Regla complementaria 10.2. Pérdida de conexión con el servidor local
> Si un dispositivo pierde conexión con el servidor local, las operaciones cuya confirmación no haya sido recibida deberán identificarse como pendientes de verificación.
> FastRestaurant no permitirá asumir que una operación fue confirmada sin comprobar su estado.
> Los reintentos deberán protegerse contra duplicaciones.
> La primera versión no incluirá operación completamente independiente por dispositivo cuando el servidor local no esté disponible.
> Regla complementaria 10.3. Administración remota futura
> En una fase posterior, las solicitudes administrativas realizadas desde servicios remotos podrán permanecer pendientes mientras una sucursal esté desconectada.
> El servidor local deberá recibirlas, validarlas y determinar si se aplican o rechazan.
> Una solicitud remota no podrá considerarse aplicada hasta recibir confirmación de la sucursal.
> Regla complementaria 10.4. Respaldos de PostgreSQL
> La estrategia de recuperación deberá contemplar respaldos físicos completos compatibles con PostgreSQL cada seis horas y archivado continuo de WAL para recuperación a un punto en el tiempo.
> También deberá contemplar almacenamiento separado, verificación, alertas y pruebas periódicas de restauración.
> Los períodos exactos de retención y los objetivos RPO y RTO se definirán posteriormente durante el diseño técnico.
> Regla complementaria 10.5. Protección de operaciones históricas
> La suspensión o revocación de permisos de un usuario no deberá invalidar pagos u operaciones históricas que fueron confirmados legítimamente.
> El sistema deberá conservar su autoría y trazabilidad.
>
> 11. ALCANCE DE LA PRIMERA VERSIÓN
> La primera versión de FastRestaurant contemplará, entre otras funcionalidades aprobadas:
> Gestión de mesas y sesiones.
> Registro, confirmación y seguimiento de pedidos.
> Operación de Cocina y comandas.
> Impresión de documentos internos y comprobantes por pago.
> Cobros en efectivo, pagos parciales y división de cuentas.
> Gestión de caja, turnos, movimientos y cierres.
> Propinas y sus desembolsos.
> Usuarios, roles, permisos y auditoría.
> Descuentos manuales autorizados.
> Inventario básico automatizado de porciones.
> Inventario de ingredientes mediante movimientos manuales.
> Alertas diferenciadas de platillos e ingredientes.
> Conteos físicos y reportes auditables de diferencias.
> Operación local con protección frente a fallas de conexión.
> Control de concurrencia e integridad transaccional.
> Funcionalidades excluidas o previstas para etapas posteriores:
> Recetas y descuento automático de ingredientes basado en recetas.
> Promociones automáticas programadas.
> Facturación fiscal integrada con requisitos SAR.
> Integraciones de pago con tarjeta y otras formas de cobro no aprobadas para el alcance inicial.
> Sincronización remota avanzada y administración en la nube.
> Operación independiente sin servidor local en cada dispositivo.
> Otras funciones expresamente aplazadas en las reglas originales.
>
> 12. CRITERIOS GENERALES DE IMPLEMENTACIÓN
> Todas las funcionalidades descritas deberán cumplir los siguientes principios:
> Integridad: no se permitirán saldos, existencias o movimientos inconsistentes.
> Trazabilidad: las operaciones importantes deberán conservar su historial.
> Autorización: las acciones sensibles requerirán los permisos correspondientes.
> Idempotencia: una solicitud repetida no deberá generar movimientos duplicados.
> Concurrencia: las operaciones simultáneas deberán validarse de manera segura.
> Exactitud financiera: los importes se manejarán en lempiras con dos decimales y sin pérdidas de centavos.
> Continuidad: las fallas de internet o impresión no deberán detener innecesariamente la operación local.
> Separación de responsabilidades: los módulos de pedidos, pagos, caja, Cocina e inventario deberán mantener reglas y registros diferenciados.
> Conservación histórica: las operaciones confirmadas deberán preservarse mediante registros inmutables o rectificaciones auditadas.
> Desarrollo por etapas: la implementación deberá respetar el alcance aprobado y evitar incorporar funcionalidades no autorizadas.
>
> OBSERVACIÓN FINAL
> Este anexo documenta decisiones funcionales aprobadas durante el análisis de FastRestaurant.
> Su contenido deberá integrarse con las 22 reglas originales, la documentación de arquitectura y el diseño de base de datos.
> La aprobación de estas reglas no implica que ya estén implementadas ni probadas.
> Las decisiones técnicas que todavía requieran validación deberán identificarse expresamente durante la revisión documental, sin alterar las reglas de negocio aquí establecidas.
> Fin del anexo de reglas de negocio y decisiones complementarias.
>
>
>

## 15/10/2026 — prioridad de demostración autorizada

El usuario autorizó Login y navegación por cinco pantallas, inventario mínimo real y nomenclatura física española. Se conservaron migraciones históricas; 002 renombra identidad, 003 añade nueve proyecciones mínimas del inventario conceptual y 004/005 endurecen idempotencia e historial. 18 tablas físicas funcionales, sin materializar las otras entidades del catálogo de 100. No se retiran decisiones de negocio ni se crea un módulo de recetas. Véanse modelo-fisico-demo.md y guia-demostracion-2026-10-16.md para diferencias de alcance y pruebas. Mesas/Nueva orden son explícitamente demostrativas; confirmar está bloqueado. El alta real se realizó interactivamente por el usuario, sin contraseña predeterminada.

## 19/10/2026 — contexto comercial e inventario central; planificación de 2.0

El propietario comunica aceptación del proyecto por el cliente y nuevas necesidades: ubicaciones/sububicaciones configurables, traslados, porcionado por peso/rendimiento/merma, catering, responsables configurables y mesas por zonas. Se registran en [requerimientos-cliente-inventario-2026-10.md](requerimientos-cliente-inventario-2026-10.md), separados de propuestas y decisiones pendientes. Inventario pasa a orientar la prioridad; los módulos y reglas previos se conservan.

Se documenta 2.0 como proyecto independiente Vue/Nuxt + Express + MySQL, Flutter y MongoDB opcional de diagnóstico; no se convierte 1.0 React/Vite/PostgreSQL. Recetas se analizan como propuesta pendiente frente a exclusión previa; no se aprueba automatización ni doble descuento. Se crea AGENTS.md con referencia persistente. Sólo documentación: no código, SQL, migraciones, interfaces, cambios de servicios, copia técnica o respaldo nuevo. Los conteos anteriores de tablas conservan valor histórico, no se asignan a 2.0 sin rediseño autorizado.
