# Verificación de coherencia documental — consolidación A a L

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


Fecha: 14 de octubre de 2026. Fuente funcional principal: `Reglas del negocio.docx`, versión 1.1. Resultado: coherencia estática del diseño consolidado; no certificación de una implementación.

## Alcance revisado y actualizado

Se actualizaron doce documentos: el maestro Word y `modelo-base-datos.md`, `diagrama-entidad-relacion.md`, `dependencias-y-conjunto-minimo.md`, `arquitectura-backend.md`, `plan-implementacion.md`, `analisis-prototipos.md`, `regla-negocio-15-descuentos-promociones.md`, `decisiones-pendientes.md`, `trazabilidad-reglas.md`, `historial-diseno.md` y este informe.

El maestro conserva el texto y numeración de las 22 reglas y complementarias 15.1/15.2. Las decisiones A a L se incorporan en 33.1 a 33.12. Los pendientes anteriores superados llevan notas de actualización; no deben leerse como decisiones abiertas vigentes. El anexo complementario repetido se consolidó en A a L, con su texto íntegro y equivalencias conservados en `historial-diseno.md`.

## Comprobaciones efectuadas

| Comprobación documental | Resultado |
|---|---|
| Diccionario, entidades ER y manifiesto de dependencias | Mismo conjunto de 100 tablas, sin nombres duplicados |
| Partición por alcance | 71 iniciales + 29 posteriores = 100 |
| Reconciliación con propuesta anterior | 93 − 3 entidades de recetas/consumo automático + 10 nuevas = 100 |
| Reconciliación inicial | 49 + 5 de descuentos manuales + 7 de ingredientes básicos + 10 nuevas = 71 |
| Referencias explícitas del diccionario y ER | 241 relaciones FK contrastadas |
| Orden de creación propuesto | Dependencias anteriores a sus consumidores; 11 referencias declaradas de incorporación diferida |
| Independencia inicial | Ninguna FK inicial exige crear una tabla posterior: columnas futuras opcionales y FK añadida sólo cuando exista su destino |
| Trazabilidad | 24 entradas originales (22 + 15.1/15.2) y 12 complementarias A–L |
| Conservación funcional | Texto original y decisiones complementarias cotejados; anexo previo preservado íntegro en historial |
| Documento Word | Render de 43 páginas, todas inspeccionadas visualmente; sin contenido recortado |
| Protección de implementación | Comparación de hashes de archivos de frontend/backend respecto al inicio, sin cambios |

Las once referencias diferidas están enumeradas con etapa y motivo en `dependencias-y-conjunto-minimo.md`. Incluyen ciclos internos que se resuelven después de crear ambos destinos y enlaces a módulos posteriores que no deben exigirse inicialmente. Diferir una FK de creación no significa permitir permanentemente datos inconsistentes.

## Contradicciones corregidas

- Inventario pasa a primera versión. Porciones de platillos se descuentan transaccionalmente al confirmar el pedido; ingredientes tienen movimientos manuales. Se retiran del modelo activo recetas, componentes y consumo automático de ingredientes. No se les asigna una fase futura aprobada.
- Descuentos manuales pasan a primera versión; promociones programadas quedan para después. Reactivación crea nueva activación y el empate absoluto usa identificador estable. Mayor ahorro, prioridad y activación conservan su precedencia aprobada.
- Pagos confirmados y sus asignaciones no se redistribuyen ni sobrescriben. Sólo se mueve pendiente mediante eventos compensados; cada centavo y componente queda conciliable. Pago general sigue el orden de adición del producto. Cancelación completa de parcialmente pagado queda bloqueada hasta procedimiento formal.
- Cierre formal impide nuevos intentos en esa caja y espera resolver los admitidos; no bloquea otras cajas. Cierre confirmado es inmutable; ajustes y efectivo posterior quedan vinculados y en el turno real. Propinas y traspasos tienen trazabilidad propia.
- Desconexión durante cobro significa verificación pendiente; intento único, consulta y resolución preceden a otro cobro. Recepción física y confirmación informática se distinguen.
- Pedido confirmado y disponibilidad en Cocina no dependen de imprimir. Intentos de impresión conservan incertidumbre sobre salida física y advertencia de papel duplicado.
- Conteos en operación consideran referencia inicial, corte efectivo por artículo y movimientos concurrentes. La corrección aplica una diferencia verificada sobre el saldo actual, sin sustituirlo por una medición antigua.
- Firma del reporte es manuscrita sobre papel. Autorización autenticada en el sistema es distinta y previa al ajuste; no se exige firma electrónica ni escaneo.
- Autoridad local, versiones, transacciones e idempotencia se diseñan desde el inicio. Nube y operación autónoma en tablet no se confunden con continuidad de la red local.
- Respaldo físico completo cada seis horas y WAL continuo separado sustituyen cualquier interpretación de pg_dump ordinario más WAL como PITR físico.

## Riesgos y límites de la revisión

Persisten riesgos que deben demostrarse resueltos al implementar: carreras entre Cocina y cancelación, sobreventa concurrente, doble cobro o descuento por reintento, movimiento de saldo pagado, cierre con cobro incierto, doble contabilización de traspasos, diferencias falsas durante conteos y autorización fuera de sucursal. Los invariantes y casos de aceptación están descritos en el modelo, arquitectura y plan; todavía no se han ejecutado.

No se identifica una decisión funcional nueva que impida proponer el esquema inicial protegido. Validación fiscal hondureña es bloqueante antes de la fase fiscal; retención/RPO/RTO y parámetros de seguridad requieren definición antes del despliegue. Combinaciones automáticas, procedimiento formal de devolución/cancelación pagada y protocolos de nube permanecen delimitados en `decisiones-pendientes.md`; las recomendaciones técnicas no son aprobaciones funcionales.

No se ejecutaron pruebas funcionales, SQL, migraciones, restauraciones ni pruebas de concurrencia. No se verificó render gráfico del Mermaid como prueba de implementación; se contrastaron entidades y relaciones de su fuente. No se creó base de datos, no se instalaron paquetes y no se modificaron código, interfaces ni dependencias. El siguiente paso es revisión y aprobación documental del usuario.
