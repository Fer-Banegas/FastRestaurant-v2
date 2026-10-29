# Pendientes después de decisiones A a L

Autoridad: maestro v1.1, reglas 1–22/15.1/15.2 y A–L. Propuesta técnica **100 tablas: 71 iniciales y 29 posteriores**. No se reabre una lista extensa de decisiones resueltas.

## Bloqueos reales

No se detecta una nueva decisión funcional pendiente que impida proponer el esquema inicial bajo los comportamientos ya aprobados. Esto **no autoriza implementación** ni garantiza cierre de todos los detalles. Las situaciones operativas inciertas tienen estados de verificación/revisión y no se resuelven con pagos/ajustes automáticos.

Antes de emitir documentos fiscales sí es bloqueante validar normativa y tratamiento tributario en Honduras; esa fase no pertenece a v1. Recomendación: revisión normativa/profesional de fórmulas, tasas, descuentos/propinas y numeración antes de habilitar fiscal; no sustituirla por ejemplos ni por el método provisional A.8.

## Clasificación de lo que queda por precisar

| Asunto | Clasificación | Recomendación técnica, no aprobación implícita |
|---|---|---|
| Retención, RPO y RTO exactos, frecuencia de ensayos, cifrado y umbrales de alerta | No bloqueante para esquema; requerido antes de despliegue | Dimensionar con comercio y volumen. Frecuencia/tipo ya aprobados: físico completo cada seis horas + WAL continuo separado |
| Codificación de identificador estable y escala numérica de prioridad | No bloqueante, automáticos posteriores | UUID en orden canónico ascendente y mayor entero como mayor prioridad; convenciones propuestas que conservan criterio aprobado, no prioridad por azar |
| Algoritmo de combinaciones automáticas autorizadas | Fase posterior | Lista compatible/orden/límites por base y comparación contra alternativas; sin configurar combinación no acumula |
| Procedimiento formal para resolver dinero de producto parcialmente pagado que se desea cancelar completamente | Fase posterior al flujo protegido | Diseñar reversos/devoluciones autorizados; hasta estar definido e implementado se bloquea cancelación completa (A.4), no se bloquea toda cuenta |
| Protocolos de nube, acuses, reconciliación y solicitudes incompatibles | Fase posterior | Outbox/inbox, versiones esperadas, grupo transaccional y resultado local; pending/applied/rejected aprobados |
| Perfiles de sesión, recuperación de acceso y seguridad LAN del sistema objetivo | No bloqueante para diseño; requerido antes de puesta en servicio | Tokens hash/expiración, validación local en cada confirmación, certificados/orígenes y gestor de servicios acordes al comercio |
| Métodos de captura física y pruebas por modelo de impresora | No bloqueante | Guardar corte de conteo y advertir ambigüedad; no ajustar sin verificación. Impresora sin evidencia física queda unknown, no prometer papel confirmado |

No se decide unilateralmente una excepción a autorización gerencial para retiros de propinas: aplica el control vigente de retiro. Gerente puede autorizar directamente diferencia de inventario K.7; no generaliza autoaprobación a todas las acciones sensibles. Si se solicita otra excepción, requerirá regla explícita.

## Pendientes anteriores resueltos o acotados

- Imputación general: productos agregados primero, determinista; selección específica permitida A.1/A.2. No FIFO de costo de ingredientes ni asignación por reloj de tablet.
- Pedido finalizado: nueva orden en misma sesión A.5; no reapertura.
- Manuales sobre parcialmente pagado: sólo elegible impagado A.6; protege principal y sus componentes históricos.
- Manuales v1, automáticos posteriores B; ya no son variantes opcionales 49/54/56/59.
- Reactivación con nueva fecha/hora y último empate por identificador estable B.4/B.5.
- Cierre formal bloquea nuevas admisiones y espera resolver las previas; demás cajas siguen y siguiente turno de misma caja espera C.
- Corrección de cerrado vinculada y autorizada, efectivo en turno real; propinas pueden entregarse después y traspasos se registran C.
- Frecuencia de backup y tipo físico/PITR aprobados E; no pg_dump ordinario+WAL.
- Concurrencia optimista y transacciones cortas F; no bloqueo exclusivo por mantener pantalla.
- Intento de cobro único/consulta ante pérdida de respuesta G; dinero físico y commit se distinguen.
- Inventario básico inicial I: porciones automáticas; ingredientes manuales; **sin recetas ni relación automática**.
- Devolver porciones antes de preparar y sólo tras cancelación/reducción válida; después recuperación autorizada explícita J.
- Firma de diferencia manuscrita impresa; gerente autenticado digitalmente autoriza, puede ajustar directamente, sin firma electrónica/scan K.
- Conteo concurrente con referencia inicial, momento efectivo, movimientos y verificación ante ambigüedad L.

El cálculo provisional de impuesto sobre pendiente descontado se expone como T en modelo, con versión/snapshot y pendiente normativo fiscal. Las propuestas de codificación o despliegue no cambian ninguna regla aprobada.
