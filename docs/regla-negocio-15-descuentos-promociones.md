# Manuales iniciales y promociones posteriores

Fuente: maestro v1.1, R15/15.1/15.2 y complementos A/B; reglas originales conservadas. Decisiones nuevas aprobadas sustituyen las fases anteriores: **manuales v1, automáticos programados fuera de v1**. Modelo **100 tablas, 71 iniciales y 29 posteriores**; no variantes opcionales de alcance anteriores.

## Manuales aprobados y soporte

Porcentaje/monto fijo sobre productos o importe elegible aún no pagado, incluso tras abonos. Motivo, solicitante, gerente/administrador autorizador, cálculo visible y auditoría. Bases/versión del pedido y cuenta se verifican al aplicar; cambiar base requiere revisar la autorización. No cambia pago confirmado ni componente ya imputado. No acumulación por defecto; excepción exige gerente, razón, cálculo visible y auditoría A.7. No habilita motor arbitrario de combinaciones.

Iniciales authorization_limits, discount_requests/items, applied_discounts y discount_allocations, con cuentas/eventos/imputaciones. Manual exige request_id; promotion_version_id/activation_id no existen hasta instalar su modalidad. No CHECK que consulte columnas futuras. discount_allocations vincula evento financiero para afectar exigible una sola vez. Cálculo provisional de impuesto sobre pendiente descontado en modelo A.8, con snapshot/versión, no validación tributaria hondureña ni autorización de factura fiscal.

Pago general ya no tiene imputación pendiente: productos agregados primero con orden persistido y centavos exactos; específico selecciona su base. Redistribuir pendiente no traslada pago. Producto parcialmente pagado no se cancela completamente hasta procedimiento formal. Adición después de finalizado crea orden nueva en misma sesión; adición a no finalizado conserva líneas/comandas históricas.

## Automáticos futuros y decisiones ya resueltas

Se conservan promociones por fecha/rango/día recurrente, horarios y canal Local/Delivery/Pickup/todos sólo cuando estén implementados. Al confirmar, zona de sucursal y versión autorizada determinan elegibilidad, sin nueva aprobación por pedido. Configuración/snapshots y efecto no cambian retroactivamente. Pausa/desactivación conserva historia.

Selección aprobada: mayor ahorro monetario real en productos/montos elegibles; luego mayor prioridad; luego primera activación del episodio vigente; empate absoluto por identificador interno estable B.5. Cada reactivación genera episodio nuevo con propia fecha/hora B.4. Propuesta técnica de codificación: entero mayor representa prioridad mayor y UUID canónico ascendente para empate final; no deja pendiente la elección del criterio ni aplica prioridad sobre ahorro mayor.

promotions/versions/schedules/products y promotion_activations son posteriores. Datos de cada candidato y regla de selección pueden quedar en snapshot; no son descuentos aplicados adicionales. No acumular sin configuración autorizada; algoritmo concreto de combinaciones es fase posterior. Tratamiento promocional de nuevas adiciones, horarios nocturnos y acumulación se detalla al implementar esa fase sin alterar ventas previas. No receta, link a ingredientes ni pasarela incorporados por promoción.

## Verificación futura

Manual después de abono afecta sólo base pendiente; excepción de acumulación sin motivo/gerente/cálculo se rechaza; reintento no aplica dos veces; cambio concurrente de base revalida autorización. Futuros automáticos prueban ahorro vs porcentaje nominal, prioridad, episodio nuevo, UUID final, canales/horarios, no retroactividad y pausa concurrente. Estas pruebas no se ejecutaron. Ver [modelo](modelo-base-datos.md), [dependencias](dependencias-y-conjunto-minimo.md), [plan](plan-implementacion.md) y [pendientes clasificados](decisiones-pendientes.md).
