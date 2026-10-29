# Arquitectura consolidada y operación local

> Actualización de implementación, 15/10/2026: la entrega autorizada para la demostración usa **18 tablas físicas funcionales en español**, con migraciones 001–005; el catálogo de 100 entidades/71 iniciales sigue siendo diseño de referencia, no implementación completa. Véanse [modelo físico actual](modelo-fisico-demo.md) y [guía de demostración](guia-demostracion-2026-10-16.md). Los nombres ingleses y declaraciones de “sin ejecución” del cuerpo describen la línea base documental del 14/10; no son los nombres físicos actuales ni el estado de esta entrega. Las ampliaciones pendientes también deberán usar nomenclatura española.


Fuente principal: [Reglas del negocio.docx](Reglas%20del%20negocio.docx) v1.1 (reglas originales y A–L). Diseño T **100 tablas: 71 iniciales, 29 posteriores**, no implementado. Se mantienen Node.js/Express/JavaScript, React/Vite y PostgreSQL previstos. Sequelize es recomendación técnica documentada, versión/elección concreta pendiente de la etapa autorizada; no se instala ni cambia dependencia.

## Topología y límites aprobados

Servidor Node/Express + PostgreSQL de cada sucursal es autoridad operativa/financiera. Dispositivos usan LAN, recursos e identificación locales; internet puede fallar sin detener operación mientras servidor/LAN sigan. No autonomía de tablet ni segunda autoridad nube. Servidor/LAN caídos sí impiden confirmar nuevas operaciones; cliente muestra pendiente de verificación para solicitudes sin respuesta y no inventa commit local.

Web compilada, imágenes, fuentes, permisos y menú necesarios se sirven localmente. localhost/CORS actuales son desarrollo, no despliegue LAN. Configurar dirección estable, seguridad/firewall, PostgreSQL privado, inicio automático y recuperación sólo en implementación autorizada; no exigir terminal del usuario. Un servidor principal y recomendación UPS, no alta disponibilidad obligatoria ni acceso PostgreSQL público.

## Monolito modular y transacciones

Se conserva organización config/routes/controllers/services/middlewares/repositories/utils. Controlador traduce HTTP; servicio valida permisos/estado/versiones/importes, repositorio recibe conexión transaccional. No microservicios ni TypeScript. Módulos iniciales: acceso/auditoría, mesas, pedidos/cocina, cuentas/caja/propinas, manuales, inventario básico/conteos, documentos/impresión y soporte local.

Confirmación de pedido coordina disponibilidad y saldo de porciones, nuevas líneas/importe, comanda y captura durable en un commit. Ingredientes nunca participan en ese descuento: movimientos manuales autorizados. Si un platillo no está disponible o falta stock, rollback sin pedido/comanda/salida parcial. No consulta a recetas ni a canales/promociones no instalados.

Cuentas usan imputaciones de pago inmutables y eventos de redistribución sólo sobre pendiente. Pago general sigue productos agregados primero; específicos conservan selección. Adiciones no reabren finalizado; orden nueva en sesión. Cobro desde confirmación independiente de cocina, listo→servido y finalización por servicio/cancelación+saldo cero separados de liberación explícita.

## Cierre formal e intentos inciertos

Estados de turno open/closing/closed. Admisión de payment_attempts y paso a closing se serializan bajo bloqueo de sesión. Nuevos intentos sólo open; admitidos antes terminan o se resuelven antes de closed, sin transacción larga esperando red/personas. Otras cajas siguen, misma caja no abre siguiente turno hasta closed. Confirmación incierta no significa fallo; cliente consulta attempt_key, no repite dinero. Evidencia de recibido físico no se suma al ledger hasta resolución/commit.

Pago, partes, imputaciones, propina, movimiento, auditoría y change_events juntos. Todas las rutas/idempotency_key/hash/versiones evitan duplicado; «no encontrado» debe interpretarse con estado de admisión y transacción antes de permitir otro intento. Conflicto de versión incompatible falla completo y cliente refresca. Revocación local afecta nuevas confirmaciones sin invalidar historia.

Cierre guarda snapshot y aprobación de cualquier diferencia; confirmado es inmutable. Corrección posterior en cash_session_adjustments, no UPDATE del cerrado; efectivo real se mueve en turno real. Propina fuente se reconstruye hasta recepción original; desembolso puede ocurrir en turno posterior. cash_transfers registra origen/destino/custodia: entrega incorporada a opening_amount no es otra entrada; no dinero ficticio para deuda de propina.

## Inventario básico aprobado para v1

Platillos: branch_products configura control cuantitativo, estado manual disponible/agotado y umbral inicial 3 configurable. dish_portion_balances/movements conserva existencias y confirmaciones/devoluciones/recuperaciones. Cancelar/reducir antes de preparación devuelve sólo cantidad originalmente descontada no preparada; tras preparación no devuelve automático; recuperar exige usuario autorizado, razón y auditoría. A.4 prevalece: no cancelar completamente parcialmente pagado sin procedimiento formal. Devolución nunca limpia agotado manual.

Ingredientes: catálogo/unidad/ubicación, mínimos, saldo y movimientos manuales entrada/consumo/desperdicio/ajuste. Alertas a gerente/propietario autorizado; porciones bajas a mesero/Cocina. No vínculo entre consumo de platillo e ingrediente y no módulo de recetas, tampoco fase de recetas aprobada. Proveedor/compra/lote/traslado avanzado puede llegar después sin ser dependencia de movimiento básico.

Conteos iniciales no detienen restaurante: materializar snapshot/versiones, lectura por objetivo con hora/corte efectivo y reconciliar movimientos legítimos. Saldo actual se corrige por delta verificado, no se sustituye por conteo antiguo. Si corte físico/movimientos no verificables, needs_verification y otra comprobación, no ajuste inseguro. K exige reporte único imprimible, campos completos y firma manuscrita en papel; autorización informática gerencial antes de movimiento, gerente puede hacerlo directamente. Sin firma digital/electrónica ni fotos/escaneo requeridos. Operación ordinaria de consumo no necesita reporte de diferencia.

## Impresión sin garantía falsa

Pedido confirmado disponible en Cocina aunque no imprima. Tarea local durable print_jobs más print_attempts; estado de transporte separado de physical_status unknown/verified sólo con evidencia de equipo. No todas las térmicas verifican papel. Si estado físico es incierto, advertir posible duplicado al reintentar. No se promete exactamente una vez físico; idempotencia sí protege pedido/cobro. Reimprimir conserva documento/comanda, no crea negocio nuevo. Precobro y reporte inventario no requieren pago ni factura fiscal; recibo de abono sólo ese pago.

## Control concurrente propuesto

Optimista con versión de agregado y transacción PostgreSQL para operaciones críticas. No bloqueo de mesa mientras una pantalla está abierta. Regla común de orden: sesión de mesa → pedidos/cuentas/asignaciones por orden → autorizaciones/partes/fuentes de propina pertinentes → sesión caja. Confirmación de porciones añade balances de platillos ordenados antes de efectos; cancelación y preparación comparten objetivo/versión. Conteos guardan cortes de versión, no bloqueos largos. Todos los cambios críticos revalidan lo leído tras obtener bloqueos; cierre/admisión utilizan protocolo que no toma pedidos después de sesión en orden inverso.

Stock y saldos reconstruibles, libro inmutable, CHECK local y trigger/función agregada protegen relaciones/sumas. Reintentos limitados de deadlock/serialización conservan clave. Dos operaciones incompatibles dan conflicto sin efectos parciales, cliente refresca y reintenta cuando corresponda.

## Captura inicial y sincronización posterior

Iniciales branch_nodes/auth_sessions/change_events/backup_runs. Cambio durable de negocio y evento en mismo commit, grupos/versiones de payload y agregado conservados; audit_events explica actor/autorizador. No sólo «último máximo» de secuencia para sincronizar: puede perder commit tardío de secuencia menor. Outbox/inbox y remote_requests/events posteriores; nube recibe hechos, no sobrescribe finanzas.

Estados funcionales remotos pending/applied/rejected, subestados técnicos bajo pending para entrega/validación. Sólo local valida y confirma applied. Offline queda pendiente; bloqueo local de emergencia independiente de internet. Restauración conserva IDs/huellas y reanudación sin pagos/eventos nuevos equivalentes. Protocolos/reintentos/reconciliación son fase posterior, no se ejecutan hoy.

## Respaldo físico y recuperación

E aprobado: base física completa PostgreSQL cada seis horas y archivado WAL continuo en almacenamiento separado; verificación de integridad/cadena, restauraciones periódicas y alertas. Propuesta: herramienta compatible de base física (por ejemplo pg_basebackup o gestor que la produzca), archivo WAL completo desde backup y control de timeline/LSN/versión; no ejecutar ahora. pg_dump ordinario es lógico y no base PITR con WAL. Backups también cubren archivos/configuración externos y eventos aún no enviados a nube. La configuración del propio archivado no queda respaldada sólo por WAL.

Retención/RPO/RTO/umbrales/ensayos exactos se precisan técnicamente antes de desplegar, sin reabrir seis horas o excluir WAL. Monitorear backup vencido, archivo fallido, huecos, capacidad y restore; fallo de archivo puede llenar almacenamiento local. No prometer RPO de seis horas sólo por programar base: depende de WAL durable y demora. Fuentes primarias consultadas: [PITR PostgreSQL](https://www.postgresql.org/docs/current/continuous-archiving.html), [pg_basebackup](https://www.postgresql.org/docs/current/app-pgbasebackup.html).

## Estado real

Sólo se actualizaron documentos y maestro autorizado. Salud HTTP previa no acredita estas reglas. No se cambió código, lockfile, servicios ni base. [Plan](plan-implementacion.md) define futuro trabajo, [pendientes](decisiones-pendientes.md) clasifica lo restante y [verificación](verificacion-coherencia.md) limita las comprobaciones realizadas.
