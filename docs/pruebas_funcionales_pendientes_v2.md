# Pruebas funcionales pendientes de FastRestaurant v2

Este registro consolida las verificaciones pendientes de la refactorización. Los resultados esperados sirven para comprobar la aplicación durante la validación integral. Los casos que impliquen escrituras requieren un entorno de pruebas autorizado y datos preparados.

| Prioridad | Módulo | Escenario | Resultado que se debe verificar |
| --- | --- | --- | --- |
| P0 | Caja y Cuentas | Intentar cobrar con principal cero o negativo, con y sin propina. Comparar el formulario con la respuesta del servidor. | El servidor rechaza un principal que no sea mayor que cero. Registrar la diferencia conocida con la vista, que carece de esa comprobación explícita. |
| P0 | Caja y Cuentas | Perder la respuesta de un cobro ya confirmado y repetir el envío con los mismos datos. Probar también el intento simultáneo desde dos dispositivos. | Queda un solo cobro para la cuenta. El saldo, el turno, el comprobante interno y el estado de la cuenta coinciden con ese único cobro. |
| P0 | Mesas y Pedidos | Dos dispositivos abren la misma mesa o trabajan sobre el mismo pedido. Uno modifica la cuenta o su borrador y el otro intenta enviar desde una revisión anterior. | La revisión antigua no sobrescribe la vigente. La ocupación, la cuenta y los apartados reflejan las operaciones efectivamente aceptadas. |
| P0 | Pedidos y cocina | Enviar un pedido desde dos clientes o reintentar tras perder la respuesta del servidor. Revisar tanto la operación de pedido como la comanda. | El envío deja un solo pedido confirmado, una sola comanda para la operación y un solo consumo de existencias asociado. |
| P0 | Inventario | Validar recepciones, existencias y lotes, bajas, descuentos y movimientos. Incluir saldos modificados desde otra sesión, reintentos, vencimientos, porciones y empaques. | Cada operación se registra una vez. Las cantidades, unidades, costos, saldos e historial concilian con los movimientos confirmados y con los controles vigentes. |
| P1 | Pedidos e Inventario | Recuperar un borrador al recargar, cambiar de dispositivo o recuperar conexión. Probar revisión anterior, vencimiento y cambio de sesión o sucursal. | Se recupera el borrador correcto y su estado vigente. La recuperación conserva cantidades, unidades y datos del canal. Un borrador vencido o de otro ámbito sigue las reglas vigentes. |
| P1 | Caja, Cuentas e impresión | Completar cobros en efectivo, tarjeta y transferencia con los descuentos habilitados. Verificar arqueo, cierre, historial, comprobante interno y reimpresión, incluso si falla la impresora. | Conciliar principal, descuentos, ISV, propina y cambio. El cierre y los documentos reflejan las operaciones confirmadas. Reimprimir no vuelve a registrar el cobro. |
| P1 | Reportes | Conciliar el reporte financiero con cobros confirmados y el de insumos con existencias y movimientos. Probar límites de fechas, semana, cambio de mes y zona horaria de sucursal. | Coinciden los importes y cantidades del período. Verificar agrupaciones, filtros y filas exportadas en el CSV. |
| P2 | Interfaz web adaptable | Comparar capturas en escritorio, teléfono y tableta, en vertical y horizontal y con ambos temas. Incluir Dashboard, Menú, Notificaciones, Inventario, Mesas, Pedidos, Caja y Reportes. | Confirmar jerarquía visual, contraste, foco, recorte, desplazamiento contenido y estados de los controles con los mismos datos antes y después. |
| P0 | Impresión LAN | En una cola de prueba, reclamar un trabajo con dos agentes y simular pérdida de red antes y después de enviarlo al spooler. Repetir la notificación de resultado y la solicitud con la misma clave. | Cada trabajo se reclama una sola vez en condiciones normales. Confirmar que una entrega incierta no se reenvía automáticamente y que repetir el mismo intento no agrega otra fila. |
| P1 | Impresión y PDF | Con una estación de prueba autorizada, comparar comanda original, copia histórica, precuenta, comprobante y cierre A4. Incluir caracteres en español, negrita, avances y corte o guía de rasgado. | El documento sale por el destino correspondiente. Conciliar la numeración, el formato físico y el PDF, y verificar el mensaje que ve el usuario cuando la estación está desconectada. |

P0 cubre integridad de cobros, pedidos y existencias. P1 cubre flujos completos, recuperación y conciliación. P2 cubre equivalencia visual en dispositivos.

Antecedentes y alcance en [borradores de pedido compartidos](borradores_pedido_compartidos_v2.md), [guía de desarrollo y Caja](guia_desarrollo_v2.md) y [registro de recepciones](registro_recepciones_inventario_v2.md).

## Hallazgo de Reportes para revisión posterior

El selector web usa campos de fecha. Su validación de rango compara las fechas interpretadas por `Date.parse`. El servidor comprueba además que cada fecha coincida con su representación de calendario y rechaza valores inexistentes como el 31 de febrero. En la validación integral, cubrir entradas inválidas y revisar el mensaje que recibe el usuario si un cliente llega a enviarlas.

## Verificaciones de integración del backend

- **P0 · Sesiones y ámbito.** Probar sesión expirada y revocada, usuario sin permiso y acceso a datos de otra sucursal. Confirmar que las rutas de Inventario, Dashboard y Reportes conservan sus respuestas de rechazo y que ningún resultado incluye datos fuera del ámbito.
- **P1 · Contratos de lectura.** Comprobar Dashboard y Reportes con permisos distintos, filtros mal formados, fin de mes y cambios de día en la zona horaria de la sucursal. Comparar códigos HTTP, mensajes, JSON y datos obtenidos desde PostgreSQL con resultados conocidos.
- **P1 · Suite con PostgreSQL.** Ejecutar los casos de integración y persistencia que quedaron fuera de la verificación aislada. Confirmar previamente la base autorizada y preparar datos específicos para cada prueba.

## Cierre de la revisión estática del backend

- **P0 · Rollback y concurrencia.** Forzar un fallo controlado en una recepción, un envío a cocina o un cobro en un entorno autorizado. Comprobar que la transacción no deja saldos, comandas, pagos ni eventos huérfanos. Repetir con dos clientes y con claves iguales y distintas según la operación.
- **P0 · Cambios de acceso con sesión abierta.** Desactivar una asignación y verificar que la siguiente solicitud use los permisos actuales. Probar acceso fuera de la sucursal mediante identificadores directos. Comprobar que los errores de sesión y permisos respetan el contrato y no filtran datos.
- **P1 · Manejo de errores.** Verificar JSON inválido, cuerpo fuera de límite, recurso inexistente, revisión en conflicto y fallo inesperado del repositorio. Confirmar código HTTP, mensaje, comportamiento de la interfaz y ausencia de credenciales o detalles de consultas en la respuesta.

## Validación de Flutter y del puente Android

- **P0 · Sesión y permisos.** Probar inicio, selección de sucursal, cierre, revocación y recuperación de sesión en Android. Comprobar aislamiento de cookies por origen, rutas integradas con permisos retirados y el regreso a Flutter al vencer la sesión.
- **P1 · Conectividad y ciclo de vida.** Alternar Wi-Fi con y sin acceso a LAN, enviar la app a segundo plano y volver con una sesión válida o expirada. Verificar mensajes y recuperación sin confirmar operaciones que no llegaron al servidor.
- **P1 · Puente nativo.** En un entorno Android autorizado, probar retroceso, confirmación de salida, permisos, adjuntos, descarga y compartición de PDF. Confirmar también qué debe ocurrir con los grupos del menú lateral al reiniciar.
- **P2 · Dispositivos.** Comparar login, carga y Dashboard en teléfonos y tabletas Android en ambas orientaciones, con teclado y tema claro y oscuro. Las comparaciones del motor Flutter complementan esta comprobación física.
