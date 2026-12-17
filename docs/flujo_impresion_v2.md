# Impresión en FastRestaurant v2

## Recorrido del trabajo

1. La confirmación del pedido guarda la comanda y, cuando existe una ruta de Cocina, encola su impresión. Las opciones de impresión y reimpresión consultan documentos confirmados. El navegador solicita la acción a Nuxt, que la reenvía al backend de Express.
2. El backend identifica el destino lógico y la sucursal, prepara el contenido ESC/POS y guarda los bytes en `cola_comandas_lan`. El destino es `kitchen` para Cocina, `reception` para Recepción o `prebill` para precuentas y comprobantes internos. La cola permite confirmar la incorporación de un trabajo aunque la estación Windows todavía no esté disponible.
3. El agente de Windows pide trabajo mediante `POST /api/impresion/agente/siguiente`. La credencial del agente se asocia a empresa, sucursal y destino en el servidor. En la estación, cada destino autorizado tiene un nombre de cola de Windows. El servidor selecciona por destino lógico. El agente entrega los bytes a la cola de Windows configurada para ese destino.
4. Si hay un trabajo, el backend devuelve su identificador y los bytes codificados en Base64. El agente los decodifica y los entrega en modo RAW al spooler mediante `WritePrinter`. Informa el resultado mediante `POST /api/impresion/agente/:id/resultado`. Si no hay trabajo, la consulta devuelve 204 sin contenido.

Código de referencia: [rutas de pedidos](../backend/src/routes/kitchen-pilot.routes.js), [rutas del agente](../backend/src/routes/kitchen-print-agent.routes.js), [repositorio de impresión](../backend/src/repositories/kitchen-print.repository.js) y [agente Windows](../ops/imprimir-cocina-wispos.ps1).

## Identidad y resultado de un intento

- La clave de operación y la clave de impresión identifican el intento en el ámbito de empresa, sucursal, usuario y destino que corresponda. Las inserciones de la cola tienen restricciones de unicidad y el mismo intento no produce otra fila. Una copia deliberada puede usar una nueva clave.
- La reimpresión histórica usa la comanda guardada y recupera la operación de origen de su borrador finalizado. La copia recibe el encabezado «COPIA - REIMPRESION». Si el navegador no recibe respuesta, conserva la clave para el siguiente intento de esa comanda.
- Para el comprobante interno, el backend también consulta si existe un envío con el mismo contenido para la cuenta. Un reenvío explícito referencia el trabajo anterior. La confirmación repetida del mismo estado y número de spool es aceptada por el endpoint de resultados.
- El reclamo toma el trabajo pendiente más antiguo del destino. PostgreSQL bloquea la fila seleccionada y omite filas bloqueadas por otro agente. El agente recibe un trabajo ya marcado como `enviando`.

| Estado o señal | Interpretación |
| --- | --- |
| `pendiente` | El trabajo espera a la estación asignada. Si la estación está desconectada antes del reclamo, la cola lo conserva. |
| `enviando` | Un agente reclamó el trabajo. Todavía falta registrar el resultado de la entrega. |
| `enviado` | El agente obtuvo un identificador del spooler. La salida física del papel se verifica en la estación. |
| `incierto` | El agente no pudo confirmar la entrega, o un reclamo quedó sin resultado durante más de dos minutos y una consulta posterior lo marcó incierto. El reclamo normal solo toma trabajos pendientes. Se comprueba el papel o la cola de Windows antes de solicitar una copia. |
| Estado de interfaz o aviso de error | Un rechazo de la API o un fallo al encolar el comprobante se muestra según el flujo. Una pérdida de respuesta por sí sola no determina si el servidor encoló el trabajo. |

## Qué cambia según el documento

| Documento | Origen, destino y formato |
| --- | --- |
| Comanda | Usa el pedido confirmado, sus cantidades, cambios y observaciones. La impresión inicial corresponde a Cocina. Una copia solicitada desde el pedido puede ir a Cocina o Recepción. El historial reimprime la comanda guardada en Cocina. ESC/POS mantiene su tabla de caracteres, énfasis, saltos, avance y corte. |
| Precuenta | Resume una cuenta y su consumo. El servidor prioriza el contenido guardado de Caja o del respaldo cuando está disponible. Usa la estación `prebill`, avance de diez líneas y guía visible de rasgado, sin comando de corte. |
| Comprobante interno | Acredita un cobro confirmado y parte del contenido guardado para esa operación. Comparte la estación y formato RAW de precuenta. La confirmación del cobro y el estado de su impresión se registran por separado. |
| Cierre de Caja | La pantalla de turnos genera un documento A4 a partir del cierre registrado. El PDF se descarga o comparte según el flujo de esa pantalla. |

La vista previa o descarga PDF se genera en el navegador con Canvas y páginas JPEG. El generador conserva el tamaño de rollo o A4 según el documento. Los flujos que habilitan el archivo documental suben el PDF a su sección correspondiente. La impresión por navegador que ofrecen algunas pantallas usa su propia vista de impresión. Las vistas y archivos PDF no son el contenido RAW que reclama el agente LAN.

Referencias: [generación de tickets PDF](../frontend/app/utils/kitchenTicketPdf.js), [codificación ESC/POS](../shared/kitchen-esc-pos.mjs), [archivo documental](archivo_documentos_pedidos_v2.md) y [Configuración de dispositivos](configuracion_dispositivos_visual_v2.md).
