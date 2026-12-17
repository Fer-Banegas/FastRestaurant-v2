# Pedidos: borrador privado y finalización única

El propietario autorizó extender a pedidos la continuidad entre dispositivos y el aviso de formulario finalizado, como en recepciones. La implementación no convierte pedidos de vista previa en ventas reales ni amplía el envío piloto existente.

## Alcance

- Un borrador activo por cuenta/empresa/sucursal. El canal local, delivery o pickup y sus formularios separados se conservan en el mismo flujo de pedido, igual que antes.
- Se guardan carrito, cantidades, opciones, notas, datos de cliente/mesa/canal, paso y una instantánea de los productos referenciados. Esta instantánea permite representar el carrito en otro dispositivo aunque allí no esté configurado el menú de ejemplo. No crea ni modifica el catálogo operativo, recetas o precios reales.
- Las cuentas requieren `dashboard.ver` y `pedidos.ver_propios` o `pedidos.ver_sucursal`. El backend consulta permisos efectivos en cada acceso; no concede ninguno. Los borradores de otro usuario nunca se devuelven, ni conociendo su UUID.
- API de test: `GET/PUT /api/pedidos/borradores/actual`, `POST /api/pedidos/borradores/actual/finalizar`. Cuerpo limitado a 256 KB, hasta 100 líneas/productos, validación y lista de campos admitidos. No se almacenan imágenes locales ni credenciales.
- Guardado breve y serializado con la misma lógica del borrador de recepción. Se recupera al abrir el formulario; no sustituye datos de una pantalla abierta en segundo plano. Solo se informa guardado después de confirmación del servidor.
- Desde el 22/11/2026 (migración 021), permanece hasta finalizar o descartar expresamente; no se vacía por inactividad. No hay infraestructura de sincronización offline.

## Protección de finalización

Cada borrador tiene clave de operación estable y versión UUID. Se comprueba al avanzar y antes del envío final. Los cambios desde otro dispositivo generan conflicto y requieren cargar su versión. Un pedido finalizado/cancelado bloquea el formulario y muestra «Este pedido ya terminó»; «Cerrar» vuelve al inicio. Las marcas finales conservan la operación sin datos de contacto para reconocer pantallas antiguas incluso después de iniciar un pedido nuevo.

Finalizar un envío de **vista previa** solo cierra este borrador y genera su referencia `PRUEBA-…`. No inserta un pedido, comanda, pago ni movimiento de inventario. Ya no se vuelve a enviar el mismo carrito de prueba después de finalizarlo; se puede comenzar uno nuevo.

El piloto real sigue limitado a admin.prueba en test, Pollo guisado/Mesa 1, con sus ingredientes y reglas existentes. El cliente usa la clave del borrador compartido. Para envíos nuevos, el repositorio exige versión de borrador, obtiene su bloqueo y marca su finalización en la misma transacción que pedido/comanda/consumo. Los reintentos de operaciones ya existentes recuperan su resultado idempotente, sin repetir consumos; solicitudes antiguas sin versión no pueden registrar nuevos pedidos. No se autoenvían pedidos ni se reintentan escrituras de negocio sin intervención del usuario.

## Estructura y comprobaciones

Migración aditiva `020_borradores_pedido_compartidos.sql`, primero test y luego dev con el ejecutor oficial; sin copiar datos. La operativa continúa limitada a test. No modifica tablas ni registros existentes de pedidos.

Pruebas con rollback verifican recuperación, aislamiento incluso frente a otra cuenta autorizada, versiones obsoletas, vencimiento, finalización única de vistas previas, reconocimiento de operaciones antiguas después de empezar otra y rechazo del piloto sin versión o con borrador ya finalizado. Se comprueba que estas pruebas de vista previa no creen pedidos ni movimientos. Las pruebas del cliente verifican recuperación del carrito/menú de ejemplo/datos por canal y el mismo control de conflictos/cierre utilizado en inventario. Build de Nuxt y equivalencia de estructura test/dev completan la validación técnica.

## Aclaración vigente del propietario: caducidad aislada

El 22/11/2026 el propietario confirmó que sí desea dos horas de inactividad para borradores. La migración 022 sustituye la política sin caducidad de 021, sin modificar migraciones aplicadas. Cada edición confirmada renueva dos horas; abrir el formulario o reenviar contenido idéntico no lo renueva. Al vencer se vacía únicamente el contenido temporal y se conserva el control de versión; no se eliminan ingresos confirmados, existencias, movimientos, fichas, recetas ni pedidos registrados. La pantalla consulta el servidor al vencer para no descartar una versión renovada desde otro dispositivo. Una copia antigua no puede volver a guardar ni confirmar un borrador vencido. El descarte se aplica al acceder al borrador; sin clientes conectados no se ejecuta una tarea programada.

Pruebas PostgreSQL con ROLLBACK comparan las huellas de quince tablas persistentes antes y después de vencer borradores de ambos flujos: idénticas.

## Validación de concurrencia para una etapa posterior

Agregar una prueba de integración con dos clientes que recuperen la misma revisión de un borrador de prueba. Verificar que una revisión anterior no pueda sobrescribir la más reciente y que, si ambos intentan enviar el mismo pedido, solo quede un pedido confirmado y una comanda asociada. Incluir el reintento tras perder la respuesta del servidor y comprobar el resultado junto con el apartado de existencias y la cuenta de mesa. Esta prueba requiere un entorno de integración autorizado con datos preparados y revisión de los efectos en inventario.
