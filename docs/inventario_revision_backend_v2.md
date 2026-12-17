# Inventario de revisión del backend y módulos compartidos

El inventario registra la decisión de mantenimiento por archivo a lo largo de las etapas de refactorización. Una revisión estática de un archivo crítico permite decidir si se conserva. Las verificaciones de ejecución con PostgreSQL, dispositivos o impresoras se registran por separado en [Pruebas funcionales pendientes](pruebas_funcionales_pendientes_v2.md).

| Clasificación | Archivos |
| --- | ---: |
| Refactorizado | 14 |
| Documentado | 12 |
| Sin cambios | 9 |
| Pendiente | 0 |
| Crítico conservado | 42 |
| Total | 77 |

## Inventario por archivo

| Archivo | Clasificación | Decisión |
| --- | --- | --- |
| [backend/src/app.js](../backend/src/app.js) | Documentado | Procesamiento común de errores y acceso. Las anotaciones no cambian el código ejecutable. |
| [backend/src/config/database.js](../backend/src/config/database.js) | Crítico conservado | Conexión, arranque y durabilidad. Verificación en entorno autorizado. |
| [backend/src/controllers/auth.controller.js](../backend/src/controllers/auth.controller.js) | Crítico conservado | Validación, limitación de acceso, cookies o derivación de contraseña. Mantiene intacto el mecanismo de seguridad. |
| [backend/src/controllers/dashboard.controller.js](../backend/src/controllers/dashboard.controller.js) | Refactorizado | Entradas HTTP de lectura. Conserva filtros, contratos y respuestas. |
| [backend/src/controllers/inventory-catalog.controller.js](../backend/src/controllers/inventory-catalog.controller.js) | Crítico conservado | Validación de entradas, permisos o ámbito de operaciones de catálogo e inventario. |
| [backend/src/controllers/inventory-draft.controller.js](../backend/src/controllers/inventory-draft.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/controllers/inventory-locations.controller.js](../backend/src/controllers/inventory-locations.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/controllers/inventory-loss.controller.js](../backend/src/controllers/inventory-loss.controller.js) | Crítico conservado | Validación de entradas, permisos o ámbito de operaciones de catálogo e inventario. |
| [backend/src/controllers/inventory-outgoing.controller.js](../backend/src/controllers/inventory-outgoing.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/controllers/inventory-receipt.controller.js](../backend/src/controllers/inventory-receipt.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/controllers/inventory-supplier.controller.js](../backend/src/controllers/inventory-supplier.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/controllers/inventory-supply.controller.js](../backend/src/controllers/inventory-supply.controller.js) | Crítico conservado | Validación de entradas, permisos o ámbito de operaciones de catálogo e inventario. |
| [backend/src/controllers/inventory.controller.js](../backend/src/controllers/inventory.controller.js) | Refactorizado | Entradas HTTP de lectura. Conserva filtros, contratos y respuestas. |
| [backend/src/controllers/order-draft.controller.js](../backend/src/controllers/order-draft.controller.js) | Sin cambios | Adaptadores acotados. Los controladores delegan y manejan errores según el contrato; no se justifica introducir otra abstracción. |
| [backend/src/middleware/auth.js](../backend/src/middleware/auth.js) | Documentado | Procesamiento común de errores y acceso. Las anotaciones no cambian el código ejecutable. |
| [backend/src/repositories/active-accounts.repository.js](../backend/src/repositories/active-accounts.repository.js) | Crítico conservado | SQL financiero, permisos de lectura, integridad de cobros, turnos o documentos de Caja. |
| [backend/src/repositories/auth.repository.js](../backend/src/repositories/auth.repository.js) | Documentado | Procesamiento común de errores y acceso. Las anotaciones no cambian el código ejecutable. |
| [backend/src/repositories/cash-shift.repository.js](../backend/src/repositories/cash-shift.repository.js) | Crítico conservado | SQL financiero, permisos de lectura, integridad de cobros, turnos o documentos de Caja. |
| [backend/src/repositories/cashier-document.repository.js](../backend/src/repositories/cashier-document.repository.js) | Crítico conservado | SQL financiero, permisos de lectura, integridad de cobros, turnos o documentos de Caja. |
| [backend/src/repositories/cashier-payment.repository.js](../backend/src/repositories/cashier-payment.repository.js) | Documentado | Tramo crítico. Se explica la identidad de la operación, el ámbito o el bloqueo y se conserva su lógica. |
| [backend/src/repositories/dashboard.repository.js](../backend/src/repositories/dashboard.repository.js) | Crítico conservado | SQL financiero, permisos de lectura, integridad de cobros, turnos o documentos de Caja. |
| [backend/src/repositories/financial-report.repository.js](../backend/src/repositories/financial-report.repository.js) | Refactorizado | Lecturas de inventario o reportes. Se conservan delegación, SQL y parámetros. |
| [backend/src/repositories/inventory-activity.repository.js](../backend/src/repositories/inventory-activity.repository.js) | Sin cambios | Ruta corta con permisos visibles o consulta de lectura acotada. El cambio sería principalmente de formato. |
| [backend/src/repositories/inventory-catalog.repository.js](../backend/src/repositories/inventory-catalog.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-draft.repository.js](../backend/src/repositories/inventory-draft.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-folio.repository.js](../backend/src/repositories/inventory-folio.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-locations.repository.js](../backend/src/repositories/inventory-locations.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-loss.repository.js](../backend/src/repositories/inventory-loss.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-outgoing.repository.js](../backend/src/repositories/inventory-outgoing.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-receipt.repository.js](../backend/src/repositories/inventory-receipt.repository.js) | Documentado | Tramo crítico. Se explica la identidad de la operación, el ámbito o el bloqueo y se conserva su lógica. |
| [backend/src/repositories/inventory-supplier.repository.js](../backend/src/repositories/inventory-supplier.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-supply-name.repository.js](../backend/src/repositories/inventory-supply-name.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-supply-stock.repository.js](../backend/src/repositories/inventory-supply-stock.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory-supply.repository.js](../backend/src/repositories/inventory-supply.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/inventory.repository.js](../backend/src/repositories/inventory.repository.js) | Crítico conservado | SQL, alcance, bloqueos o escrituras de Inventario. Requiere validar combinaciones y concurrencia en PostgreSQL. |
| [backend/src/repositories/kitchen-folio.repository.js](../backend/src/repositories/kitchen-folio.repository.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/repositories/kitchen-print.repository.js](../backend/src/repositories/kitchen-print.repository.js) | Documentado | Ruta y cola de impresión. Las anotaciones preservan reclamo, entrega y confirmación. |
| [backend/src/repositories/menu.repository.js](../backend/src/repositories/menu.repository.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/repositories/order-draft.repository.js](../backend/src/repositories/order-draft.repository.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/repositories/order-inventory-hold.repository.js](../backend/src/repositories/order-inventory-hold.repository.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/repositories/order-kitchen-pilot.repository.js](../backend/src/repositories/order-kitchen-pilot.repository.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/repositories/order-kitchen.repository.js](../backend/src/repositories/order-kitchen.repository.js) | Documentado | Tramo crítico. Se explica la identidad de la operación, el ámbito o el bloqueo y se conserva su lógica. |
| [backend/src/repositories/table-reservation-window.js](../backend/src/repositories/table-reservation-window.js) | Documentado | Tramo crítico. Se explica la identidad de la operación, el ámbito o el bloqueo y se conserva su lógica. |
| [backend/src/repositories/test-accounts.repository.js](../backend/src/repositories/test-accounts.repository.js) | Crítico conservado | SQL financiero, permisos de lectura, integridad de cobros, turnos o documentos de Caja. |
| [backend/src/routes/auth.routes.js](../backend/src/routes/auth.routes.js) | Crítico conservado | Validación, limitación de acceso, cookies o derivación de contraseña. Mantiene intacto el mecanismo de seguridad. |
| [backend/src/routes/dashboard.routes.js](../backend/src/routes/dashboard.routes.js) | Sin cambios | Ruta corta con permisos visibles o consulta de lectura acotada. El cambio sería principalmente de formato. |
| [backend/src/routes/document-archive.routes.js](../backend/src/routes/document-archive.routes.js) | Crítico conservado | Validación de documentos, límites y almacenamiento. Los cambios requieren verificar las fronteras de carga. |
| [backend/src/routes/inventory.routes.js](../backend/src/routes/inventory.routes.js) | Crítico conservado | Validación de entradas, permisos o ámbito de operaciones de catálogo e inventario. |
| [backend/src/routes/kitchen-pilot.routes.js](../backend/src/routes/kitchen-pilot.routes.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/routes/kitchen-print-agent.routes.js](../backend/src/routes/kitchen-print-agent.routes.js) | Documentado | Ruta y cola de impresión. Las anotaciones preservan reclamo, entrega y confirmación. |
| [backend/src/routes/menu.routes.js](../backend/src/routes/menu.routes.js) | Crítico conservado | Validación de entradas, permisos o ámbito de operaciones de catálogo e inventario. |
| [backend/src/routes/reports.routes.js](../backend/src/routes/reports.routes.js) | Refactorizado | Entradas HTTP de lectura. Conserva filtros, contratos y respuestas. |
| [backend/src/security/password.js](../backend/src/security/password.js) | Crítico conservado | Validación, limitación de acceso, cookies o derivación de contraseña. Mantiene intacto el mecanismo de seguridad. |
| [backend/src/server.js](../backend/src/server.js) | Crítico conservado | Conexión, arranque y durabilidad. Verificación en entorno autorizado. |
| [backend/src/services/auth.service.js](../backend/src/services/auth.service.js) | Documentado | Procesamiento común de errores y acceso. Las anotaciones no cambian el código ejecutable. |
| [backend/src/services/database-durability.js](../backend/src/services/database-durability.js) | Crítico conservado | Conexión, arranque y durabilidad. Verificación en entorno autorizado. |
| [backend/src/services/inventory-conservation.js](../backend/src/services/inventory-conservation.js) | Crítico conservado | Validaciones de conservación, unidades, cantidades o disponibilidad de lotes. Se preservan redondeo y reglas de negocio. |
| [backend/src/services/inventory-outgoing.validation.js](../backend/src/services/inventory-outgoing.validation.js) | Crítico conservado | Validaciones de conservación, unidades, cantidades o disponibilidad de lotes. Se preservan redondeo y reglas de negocio. |
| [backend/src/services/inventory-receipt.validation.js](../backend/src/services/inventory-receipt.validation.js) | Crítico conservado | Validaciones de conservación, unidades, cantidades o disponibilidad de lotes. Se preservan redondeo y reglas de negocio. |
| [backend/src/services/inventory-supply-units.js](../backend/src/services/inventory-supply-units.js) | Refactorizado | Reglas puras de catálogo, unidades, disponibilidad de menú y períodos. Cambios de nombres, estructura o formato. |
| [backend/src/services/inventory.service.js](../backend/src/services/inventory.service.js) | Refactorizado | Lecturas de inventario o reportes. Se conservan delegación, SQL y parámetros. |
| [backend/src/services/menu-ingredients.js](../backend/src/services/menu-ingredients.js) | Refactorizado | Reglas puras de catálogo, unidades, disponibilidad de menú y períodos. Cambios de nombres, estructura o formato. |
| [backend/src/services/menu-photo.validation.js](../backend/src/services/menu-photo.validation.js) | Crítico conservado | Validación de documentos, límites y almacenamiento. Los cambios requieren verificar las fronteras de carga. |
| [backend/src/services/menu-stock.js](../backend/src/services/menu-stock.js) | Refactorizado | Reglas puras de catálogo, unidades, disponibilidad de menú y períodos. Cambios de nombres, estructura o formato. |
| [backend/src/services/order-document-archive.js](../backend/src/services/order-document-archive.js) | Crítico conservado | Validación de documentos, límites y almacenamiento. Los cambios requieren verificar las fronteras de carga. |
| [backend/src/services/order-draft.validation.js](../backend/src/services/order-draft.validation.js) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [backend/src/services/order-history-period.js](../backend/src/services/order-history-period.js) | Refactorizado | Reglas puras de catálogo, unidades, disponibilidad de menú y períodos. Cambios de nombres, estructura o formato. |
| [backend/src/services/soft-drink-volumes.js](../backend/src/services/soft-drink-volumes.js) | Refactorizado | Reglas puras de catálogo, unidades, disponibilidad de menú y períodos. Cambios de nombres, estructura o formato. |
| [backend/src/services/transfer-attachment.validation.js](../backend/src/services/transfer-attachment.validation.js) | Crítico conservado | Validación de documentos, límites y almacenamiento. Los cambios requieren verificar las fronteras de carga. |
| [shared/cash-shift.mjs](../shared/cash-shift.mjs) | Documentado | Unidades monetarias y reglas de arqueo o desglose. Se conservan fórmulas y orden. |
| [shared/customer-name.mjs](../shared/customer-name.mjs) | Refactorizado | Reglas de formulario compartidas. Misma validación y mensajes. |
| [shared/honduras-phone.mjs](../shared/honduras-phone.mjs) | Refactorizado | Reglas de formulario compartidas. Misma validación y mensajes. |
| [shared/inventory-loss.mjs](../shared/inventory-loss.mjs) | Sin cambios | Constantes compartidas de motivos y límite de observación. Su estructura ya es directa. |
| [shared/kitchen-esc-pos.mjs](../shared/kitchen-esc-pos.mjs) | Refactorizado | Formateadores verificados en byte a byte durante la etapa de Impresión. |
| [shared/order-composition.mjs](../shared/order-composition.mjs) | Crítico conservado | Recetas, pedidos, apartados, borradores o numeración concurrente. Mantiene contratos, SQL y transacciones. |
| [shared/prebill.mjs](../shared/prebill.mjs) | Documentado | Unidades monetarias y reglas de arqueo o desglose. Se conservan fórmulas y orden. |
| [shared/raster-pdf.mjs](../shared/raster-pdf.mjs) | Refactorizado | Formateadores verificados en byte a byte durante la etapa de Impresión. |
