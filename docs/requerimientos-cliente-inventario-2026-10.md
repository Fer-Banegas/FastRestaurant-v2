# FastRestaurant — contexto del cliente y prioridad de inventario

Versión documental: 1.0. Fecha de registro: 19 de octubre de 2026.
Fuente: reunión con el cliente comunicada por el propietario del proyecto en esta sesión. No se entrevistó directamente al cliente ni se validaron procesos físicos en sitio.
Estado: análisis y registro de necesidades; **no autoriza implementación**.

## 1. Alcance de este registro y precedencia

El cliente aceptó el proyecto y su necesidad central es la administración y el control del inventario. Inventario pasa a orientar la secuencia de trabajo. Mesas, pedidos, Cocina, usuarios, reportes, prototipos y avances existentes se conservan y deberán integrarse con un inventario confiable.

Se distinguen cuatro estados:

- **Confirmado en el contexto comunicado:** necesidad expresamente indicada en la reunión o decisión de versión/arquitectura comunicada por el propietario.
- **Aprobado previamente:** regla del maestro vigente para FastRestaurant 1.0; no se elimina por omisión en este registro.
- **Propuesta:** alternativa funcional o técnica para revisión, no regla aprobada ni capacidad implementada.
- **Pendiente:** detalle que requiere validación con cliente/propietario antes de diseñar o habilitar la parte afectada.

El maestro [Reglas del negocio.docx](Reglas%20del%20negocio.docx) conserva sus 22 reglas y complementarias 15.1/15.2 y A–L. Este documento es el registro principal del nuevo contexto comercial, la prioridad del inventario y la separación 1.0/2.0. No constituye una sustitución global del maestro ni aprobación automática de todas las propuestas. Ante conflicto concreto, aplicar la distinción por versión y elevar el punto pendiente; no extender una decisión nueva a funcionalidades no discutidas.

La solicitud de proponer recetas **autoriza su análisis**, pero no aprueba recetas automáticas ni revoca implícitamente la exclusión expresa anterior. El vínculo entre materias primas y porciones es una necesidad nueva de transformación: debe diseñarse por separado de una receta de venta y someter sus reglas detalladas a validación.

## 2. Fuentes contrastadas y estado de partida

| Fuente existente | Evidencia pertinente |
|---|---|
| [Maestro funcional](Reglas%20del%20negocio.docx), R17/R22, I/J/K/L | Roles configurables, autoridad local, porciones independientes de ingredientes, cancelación según preparación, auditoría, firma manuscrita y conteos en operación |
| [Modelo conceptual](modelo-base-datos.md), Inventario y Mesas/reservas | Unidades por dimensión y factores; ubicaciones por sucursal; mínimos por ubicación; lotes/entradas/traslados previstos; mesas con area de texto |
| [Modelo físico de demo](modelo-fisico-demo.md) | 18 tablas funcionales en español; saldo de ingredientes y porciones por sucursal; sin ubicaciones operativas, conversiones ni transformación enlazada |
| [Guía de demo](guia-demostracion-2026-10-16.md) | Login e Inventario conectados; Mesas y Nueva orden demostrativas, sin confirmación de pedidos |
| [Arquitectura](arquitectura-backend.md) y [plan anterior](plan-implementacion.md) | React/Vite + Express + PostgreSQL para 1.0; LAN, transacciones, idempotencia, respaldo; secuencia anterior orientada también a pedidos |
| [Prototipos analizados](analisis-prototipos.md), I15–I20/I25–I35 | Ubicación de mesas, almacenamiento, cargas, unidades, entradas y reportes ya aparecían en las propuestas visuales |
| [Pendientes](decisiones-pendientes.md) y [trazabilidad](trazabilidad-reglas.md) | Duración/recuperación, fiscal, respaldo/despliegue; límites de lo que la demo acredita |

Los números **100 entidades conceptuales / 71 iniciales / 29 posteriores** corresponden a la línea base anterior. Las **18 tablas físicas** corresponden al inventario/identidad de la demo documentada de 1.0. No se trasladan esos conteos a 2.0 ni se fija un nuevo total en este análisis. No se conectó ni se inspeccionó la base durante esta tarea para volver a certificar su estado.

## 3. Necesidades confirmadas y cobertura actual

| ID | Necesidad comunicada | Cobertura anterior | Brecha que debe revisarse |
|---|---|---|---|
| RC01 | Inventario como módulo central de un sistema comercial real | Inventario básico ya era inicial | Cambia prioridad y amplitud; no significa retirar pedidos/mesas |
| RC02 | Ubicaciones y sububicaciones configurables, sin límite de cinco | Catálogo conceptual storage_locations por sucursal | Falta jerarquía explícita y determinar propiedad/conectividad de casa; demo sólo por sucursal |
| RC03 | Freezer de la casa para materia prima comprada a granel | Insumos y entradas conceptuales | Modelar almacenamiento externo, peso y custodia; casa no es automáticamente otra sucursal |
| RC04 | Cocina recibe materia prima y registra utilización, porciones, peso, merma y restante desde tablet | Porciones e ingredientes separados | No existe transformación enlazada con consumo de entrada y generación de salida |
| RC05 | Vinera con existencias/movimientos | Catálogo genérico podría representarla | Definir unidad botella/copa/volumen y manejo de apertura, sin asumir consumo por copa |
| RC06 | Bodega mixta con estantes/cajas/freezer y reposición de exhibidora | Ubicaciones y traslados conceptuales | Distinguir contenedor, empaque y ubicación; movimientos entre niveles sin duplicar saldos |
| RC07 | Traslados casa→cocina y cajas/bodega→freezer→exhibidora no son ventas ni consumos | inventory_transfers era posterior | Adelantar diseño de transferencias y recepción; no simular con salidas/entradas manuales desconectadas |
| RC08 | Distinguir materia prima en bruto de porciones preparadas | Separación de catálogos/libros aprobada I | Registrar transformación y trazabilidad de origen, sin doble descuento posterior |
| RC09 | Rendimiento, mermas, existencia restante, responsable y fecha | Movimientos/auditoría básicos | Añadir evidencia de entradas/salidas reales del proceso y conciliar masa/unidades compatibles |
| RC10 | Sebastián, Judith, Chef y Don Marco son responsables; permisos configurables | R17 y usuarios/roles/sucursal | Matriz y alcances por ubicación pendientes; no crear cuentas ni roles con esos nombres automáticamente |
| RC11 | Catering: evento, planificación, destino de materias primas, preparación, consumo, sobrantes/mermas | No módulo específico en el diseño revisado | Separar planificación, asignación/reserva, traslado y consumo; creación no descuenta todo |
| RC12 | Zonas configurables: restaurante principal, salón de eventos, piscina grande y piscina pequeña | dining_tables.area era texto; Mesas demo | Entidad de zona y pertenencia de mesa; cuatro ejemplos, no valores fijos |
| RC13 | Operación sin internet cuando servidor/LAN son accesibles | Aprobado R22/D | Distinguir Wi-Fi, servidor, dispositivo e internet; verificar acceso desde cada ubicación física |
| RC14 | Conservar 1.0 y desarrollar 2.0 independiente | Sólo 1.0 actual | Registrar separación y estrategia de preservación, sin crear proyecto/copia/migración ahora |

**Propuesta preliminar, no estándar cerrado:** preferir peso —posiblemente onzas— para camarón/carne de tamaño variable y convertir libras a onzas. La capacidad de registrar cantidades/unidades/peso se requiere; unidad base definitiva, estándar de libra/onza, peso de cada porción, tolerancias y reglas de consumo siguen pendientes.

## 4. Ubicaciones físicas y modelo operativo propuesto

Jerarquía configurable sugerida: restaurante → sucursal responsable → ubicación → sububicación. Mantener ubicación administrativa y dirección/sitio físico como conceptos distintos para no convertir “casa” en sucursal por conveniencia técnica.

Ejemplos para validar, no catálogos precargados:

| Sitio/ubicación | Uso descrito | Posibles subdivisiones/observaciones |
|---|---|---|
| Casa / freezer | Materias primas a granel | Verificar acceso al servidor local desde casa; no asumir misma LAN |
| Restaurante / cocina | Recepción, conservación y porcionado | Separar recepción, almacenamiento y proceso sólo si el cliente lo necesita |
| Restaurante / vinera | Vinos | Botellas y eventuales unidades abiertas por definir |
| Restaurante / bodega mixta | Secos, cajas, salsas, condimentos | Estantes, posiciones y freezer; una caja puede ser empaque y no ubicación |
| Restaurante / exhibidora o cámara fría | Bebidas disponibles para servicio | Confirmar si son un mismo equipo o ubicaciones distintas |

Propuesta de integridad: cada existencia reside en una ubicación física hoja; los totales del padre se calculan agregando, no almacenando otra copia del mismo stock. No permitir ciclos ni trasladar una ubicación con historia a otro restaurante. Reorganizar/desactivar debe conservar la ubicación histórica de movimientos. Capacidad es opcional y por dimensión compatible; no sumar libras, litros y unidades para un porcentaje ficticio.

El inventario mínimo actual por sucursal no se convierte automáticamente en “cocina” o “bodega”. Antes de ampliar habrá que definir y aprobar un saldo inicial por ubicación, conciliado contra el total anterior y con un registro de apertura/transferencia verificable. Para 2.0, una eventual importación será un proyecto posterior de mapeo y validación, nunca un cambio directo de las bases 1.0.

### Traslados: alternativas pendientes

- Si origen y destino comparten servidor y la entrega es inmediata, proponer confirmación atómica de salida/entrada con cantidades iguales en unidad base y una referencia única.
- Si hay transporte y recepción diferida, proponer despacho → en tránsito → recepción, con existencia/custodia en tránsito; faltantes o rechazo se registran, no desaparecen.
- Si intervienen servidores distintos o ubicaciones desconectadas, no prometer una transacción distribuida automática. Definir quién registra, cuándo confirma el receptor y cómo se concilia antes de implementar.

En ningún caso un traslado normal representa venta, preparación o consumo. No aumentar el total del restaurante al recibir ni descontarlo dos veces al despachar y recibir. Cantidad reservada, disponible, en tránsito y físicamente almacenada necesitan definiciones antes de calcular totales.

## 5. Estructura funcional propuesta para transformación y recetas

### Separar cuatro operaciones

1. **Traslado:** cambia la ubicación/custodia de la misma existencia, sin transformarla ni consumirla.
2. **Transformación o porcionado:** consume materia prima realmente utilizada y genera una o varias salidas preparadas, merma y posibles subproductos; identifica insumos/porciones y conserva su vínculo.
3. **Receta o ficha de preparación:** describe una preparación esperada. Versiones, rendimiento teórico, sustituciones y descuentos automáticos son propuestas pendientes, no funcionalidades aprobadas.
4. **Servicio/consumo de porción:** descuenta la porción o preparación existente si el flujo aprobado lo exige, sin repetir consumo de la materia prima que ya se transformó.

El chef debe poder registrar en tablet: recepción vinculada, insumo/unidad/cantidad recibida, cantidad utilizada en el proceso, cantidad de porciones obtenidas, pesos, merma, restante, notas, usuario y fecha. La recepción desde otra ubicación debe cerrar su traslado, no crear otra compra/entrada externa.

### Ejemplo ilustrativo sin pesos de porción aprobados

Una compra de 100 libras de camarón ingresa una sola vez a la ubicación origen. Se transfiere una cantidad T a cocina; se utiliza una cantidad U, con U ≤ existencia disponible. Sólo U entra al proceso; T−U permanece en cocina si no hubo otros movimientos. El proceso produce porciones con pesos reales, merma y, si corresponde, material recuperable documentado. En una futura venta de una de esas porciones, sólo se descuenta la porción preparada. No se vuelve a descontar U ni una receta automática de camarón.

Para una dimensión de masa homogénea se propone comprobar: **masa usada = masa de salidas útiles + merma + otros destinos físicos identificados**. No confundir el remanente sin usar con una salida nueva. Tolerancias, evaporación, ingredientes añadidos, tara, peso bruto/neto y subproductos se validan antes de imponer una igualdad al proceso real. El rendimiento requiere una fórmula acordada y denominador explícito; no sumar cantidad de piezas con masa.

Si se confirman libra y onza avoirdupois, 1 libra = 16 onzas; no aplicar esa relación a onzas fluidas o volumen. El factor y su versión deben quedar en la operación. No imponer onza como unidad universal a bebidas, envases o ingredientes de otra dimensión.

Dos alternativas a evaluar con el cliente:

- Registro por lote: número de porciones y peso total, con peso objetivo/promedio, si la variación individual es aceptable.
- Registro por porción pesada: identidad/peso individual cuando la venta o trazabilidad dependa de su peso real.

Elegir una alternativa cambia el control actual de porciones enteras. Un número de porciones no prueba cuánto peso queda ni autoriza vender fracciones de porción.

### Mermas y correcciones

Separar merma de preparación, desperdicio de almacenamiento, diferencia de conteo y sobrante de evento. Pueden compartir el libro y permisos, pero no son equivalentes ni deben esconder faltantes como “merma”. Merma es un destino físico del proceso, no una segunda salida duplicada de la materia prima ya consumida. Confirmar umbrales de autorización y justificación; no inventar porcentajes aceptables.

Propuesta técnica: confirmación de transformación atómica, idempotente y con referencias a su origen; estados borrador/confirmado/corregido sujetos a validación. No editar/eliminar cantidades confirmadas. Si una salida ya fue usada, bloquear una reversión ciega y definir corrección compensatoria autorizada. No deshacer ventas ni crear stock recuperado ficticio.

## 6. Catering: propuesta de flujo, no estados aprobados

Secuencia candidata: planificación → eventual reserva/asignación → despacho o preparación → consumo real → cierre y conciliación de sobrantes/mermas. La necesidad del evento está confirmada; sus estados, aprobaciones y efectos exactos no.

| Momento | Propuesta a validar |
|---|---|
| Crear/planificar evento y comensales | Sin movimiento físico automático. Estimaciones separadas de consumo real |
| Destinar materia prima | Decidir si es sólo planificación, reserva lógica o traslado físico a una ubicación de evento |
| Preparar | Transformación vinculada al evento; consume sólo lo usado y genera salidas reales |
| Despachar/servir | Registrar si se mueve producto preparado o se consume; no ejecutar ambos descuentos sobre el mismo importe físico |
| Devolver sobrantes | Registrar ubicación, cantidad, condición y autorización. No devolver automáticamente productos no reutilizables |
| Cerrar | Conciliar lo destinado, preparado, servido/consumido, devuelto, en tránsito y mermado; conservar diferencias sin ocultarlas |

Un evento puede usar las mismas existencias que el servicio habitual. Debe existir una única asignación/consumo físico con referencia de destino, no dos libros independientes que dupliquen el stock. Pedidos del salón de eventos y eventos de catering no son automáticamente el mismo proceso. Evitar inventar facturación, anticipo, caja o reglas de pago de catering en este análisis.

## 7. Responsables y permisos propuestos

Los nombres son personas iniciales indicadas por el cliente, no roles obligatorios ni usuarios creados. No se conocen sus identificadores, contraseñas ni asignaciones finales.

| Persona/responsabilidad comunicada | Propuesta de permisos a discutir |
|---|---|
| Sebastián, responsable operativo | Consultar existencias, registrar recepción/despacho/traslado, consultar su historial dentro de ámbitos asignados |
| Judith, supervisora | Supervisar ubicaciones, revisar movimientos/mermas y autorizar las acciones que el cliente le delegue |
| Chef, cocina y preparación | Recibir en cocina, registrar uso, transformación, porciones/pesos y merma de sus procesos |
| Don Marco, propietario | Supervisión consolidada y movimientos/autoridades que se configuren; no asignar privilegio técnico irrestricto por su nombre |

Catálogo candidato de acciones: consultar por ubicación; registrar entrada; solicitar/despachar/recibir traslado; preparar/confirmar transformación; registrar merma; contar; solicitar/autorizar ajuste; planificar/cerrar catering; administrar ubicaciones; consultar/exportar auditoría. Separar ejecutar y autorizar cuando corresponda. Confirmar alcances por sucursal/ubicación, límites, sustituciones y si un responsable puede aprobar su propia operación.

Se conserva la regla K: diferencias requieren autorización informática gerencial y reporte con firma manuscrita. La excepción aprobada K.7 permite al gerente realizar y autorizar directamente el ajuste; no extiende autoaprobación a todos los roles o a cualquier proceso nuevo. No crear firma electrónica ni escaneo obligatorio.

Todo movimiento debe permitir reconstruir usuario, fecha efectiva y de registro, artículo, cantidad, unidad/conversión, origen/destino cuando aplique, motivo y referencia tipada. Una entrada externa o consumo no tiene necesariamente dos ubicaciones internas: no inventar un destino interno para cuadrar campos. Conservar autor, autorizador, lote/proceso/evento si aplica, clave idempotente, correcciones y resultado confirmado. Nunca guardar credenciales ni tokens en auditoría.

## 8. Mesas por zonas

Confirmadas cuatro zonas de ejemplo: restaurante principal, salón de eventos, piscina grande y piscina pequeña. Proponer catálogo configurable `zonas` con sucursal, nombre y estado, y referencia de cada mesa a su zona. Nombre ilustrativo, no tabla aprobada ni creada.

Conservar vista superior minimalista, Disponible/Ocupada/Reservada, reglas de saldo/liberación, sesiones, uniones y transferencias. Un filtro de zona no modifica ocupación ni reemplaza las restricciones financieras. Validar numeración global por sucursal o repetida por zona; traslado de mesa entre zonas; uniones entre zonas; disponibilidad/limpieza y relación entre reservas de salón y catering. No convertir las cuatro zonas en constantes del código.

## 9. Disponibilidad local y ubicaciones externas

| Situación | Resultado esperado o límite |
|---|---|
| Sin internet, servidor y LAN accesibles | Operación local debe continuar; nube/remoto pendientes |
| Caída de Wi-Fi, con otra conexión válida al servidor | Depende de esa conexión alternativa; no inferir indisponibilidad por perder una interfaz |
| Wi-Fi conectado, servidor o ruta local inaccesibles | No se pueden confirmar operaciones; Wi-Fi no acredita disponibilidad |
| Servidor local caído | Sin confirmación nueva hasta recuperación; no inventar éxito desde tablet |
| Tablet temporalmente desconectada o respuesta perdida | Pendiente de verificación; consultar operación por identificador antes de reintentar |
| Casa fuera de cobertura/ruta al servidor | Pendiente definir conectividad y responsable del registro; no prometer modo autónomo offline |

Se conserva autoridad operativa local, validación de permisos al confirmar, transacciones y reintentos idempotentes. Flutter no implica una base móvil independiente ni sincronización multimáster aprobada. Preparar despliegue, arranque automático, dirección estable, seguridad LAN/HTTPS, protección eléctrica, recuperación y respaldos probados en su fase; no modificar ahora servicios ni exponer la base.

La política aprobada de 1.0 es respaldo físico PostgreSQL cada seis horas y WAL continuo separado, con verificaciones/ensayos/alertas y retención/RPO/RTO aún por concretar. **WAL PostgreSQL no se copia como solución de MySQL.** En 2.0 se propondrá estrategia compatible con MySQL y archivos/configuración, manteniendo objetivos de protección y sometiendo frecuencia/retención/RPO/RTO a confirmación por versión. No afirmar que la demo tiene esos respaldos productivos instalados ni que MongoDB/sincronización los sustituye.

## 10. Versiones y arquitectura: decisión comunicada, sin ejecución

| Versión | Referencia | Estado y límite |
|---|---|---|
| FastRestaurant 1.0 | React/Vite, Node/Express, PostgreSQL; demo con 18 tablas documentadas | Conservar código, prototipos, documentos y datos. No migrar ni sustituir el proyecto actual |
| FastRestaurant 2.0 web | Vue.js/Nuxt.js | Proyecto independiente; alcance/versiones concretas y requisitos universitarios por precisar |
| FastRestaurant 2.0 backend/operaciones | Node.js/Express + MySQL | Decisión comunicada para 2.0; sin crear base, proyecto, modelos ni migraciones hoy |
| Diagnóstico académico opcional | MongoDB aislado | No autoridad de stock, pagos, permisos o auditoría crítica; no dependencia obligatoria del servicio |
| Aplicación móvil 2.0 | Flutter | Cliente con API y permisos, no acceso directo a MySQL ni autonomía offline aprobada |

MongoDB, si se incorpora, sólo recibiría diagnóstico técnico sanitizado y no bloquearía operaciones por estar caído. No duplicar secretos, datos personales innecesarios o libros operativos para cumplir una exigencia académica no confirmada. Precisar si es opcional ante el cliente y qué exige la universidad antes de incluirlo en un hito.

El uso previo de Sequelize no queda automáticamente aprobado como ORM de MySQL para 2.0: deberá evaluarse compatibilidad con la versión elegida, JavaScript/TypeScript y requisitos académicos antes de seleccionar dependencias. La nomenclatura funcional española sin tildes/minúscula/guiones bajos se conserva como convención del proyecto, salvo cambio explícito posterior.

Conservar 1.0 como referencia y respaldo es una instrucción de preservación. **En esta tarea no se creó copia técnica, exportación de base, etiqueta Git ni respaldo verificable.** Proponer después una captura de código/documentación/configuración no secreta, copia de datos y ensayo de recuperación, separando credenciales; sólo tras autorización de esa operación. No elegir ruta/repositorio de 2.0 ni empezar una bifurcación durante este análisis.

## 11. Conflictos y decisiones pendientes

| ID | Conflicto o decisión | Impacto/clasificación | Recomendación para validar; no aprobación |
|---|---|---|---|
| PD01 | I excluye recetas y consumo automático ingrediente-platillo; nuevo pedido solicita evaluar recetas y transformación | Bloqueante para automatizar transformación/recetas | Aprobar un complemento por versión que separe transformación registrada de receta automática y especifique punto único de consumo |
| PD02 | Unidad base, estándar libra/onza, pesos, tara, precisión y tolerancia de porción | Bloqueante para control de peso/consumo | Tomar ejemplos medidos del chef; elegir lote agregado o porción individual y conservar conversión histórica |
| PD03 | Casa y demás sitios: sucursal responsable, red disponible, custodia y registro en tablet | Bloqueante para despliegue/traslados externos | Levantar mapa físico y conectividad; escoger traslado inmediato o despacho/recepción con tránsito |
| PD04 | Reservas, envíos parciales, recepción con diferencias y merma en traslado | Bloqueante para ciclo de traslado | Definir qué saldo baja de origen, dónde queda en tránsito y quién confirma/corrige |
| PD05 | Catering: cuándo se reserva, mueve, transforma, consume y retorna; reutilización de sobrantes | Bloqueante para automatizar catering | Aprobar flujo real con evento de ejemplo; no descontar todo al crearlo |
| PD06 | Qué permisos reciben Sebastián, Judith, Chef y Don Marco; límites/autoaprobación | Bloqueante antes de habilitar acciones sensibles | Aprobar matriz por acción/sucursal/ubicación; no inferir gerente/administrador por nombre o parentesco |
| PD07 | Caja/empaque frente a ubicación; unidades botella/copa/volumen y frascos abiertos | Bloqueante para esos artículos/operaciones | Medir empaque y unidad base; no inferir conversión de copa, caja, botella o volumen a partir del nombre |
| PD08 | Requisitos universitarios y entregables comerciales de 2.0; versiones, ORM, separación de proyectos y eventual importación 1.0 | Bloqueante para iniciar arquitectura física 2.0 | Confirmar rúbrica y alcance mínimo; preparar revisión de diseño antes de crear proyecto o esquema |
| PD09 | Frecuencia/retención/RPO/RTO, almacenamiento y recuperación para MySQL; preservar copia verificable 1.0 | Requerido antes de despliegue/cambio de versión | Planificar backup/restauración específico de motor; no tratar copia de carpeta como respaldo de datos |
| PD10 | Numeración/traslado/unión de mesas entre zonas y reservas de áreas | Pendiente antes del módulo de zonas/mesas | Mantener reglas vigentes y validar sólo ampliaciones que afecten identidad o disponibilidad |
| PD11 | Compras/proveedores, lotes, vencimientos y método de valoración de inventario | Pendiente según alcance de inventario ampliado | Evaluar necesidad con el cliente; no aprobar FIFO/FEFO/costo promedio, impuestos o rentabilidad automáticamente |

Estas preguntas se organizan por módulo: no todas bloquean todo el proyecto. Pueden continuar el levantamiento y diseño conceptual de ubicaciones/identidad sin haber elegido recetas, valoración o facturación. Ninguna alternativa se incorpora unilateralmente al código ni al maestro.

## 12. Entidades y dependencias conceptuales propuestas

Nombres orientativos españoles, no DDL ni conteo aprobado. Reutilizar conceptos existentes siempre que representen el mismo hecho; no duplicar existencias por crear otro módulo.

| Grupo | Conceptos a revisar | Dependencia crítica |
|---|---|---|
| Identidad/ámbito | Restaurante, sucursal, usuario, rol, permiso, autorización | Todas las referencias permanecen dentro de ámbitos autorizados |
| Ubicaciones | Ubicación, ubicación padre, configuración/mínimo por artículo | Jerarquía sin ciclos y hoja física que custodia el saldo |
| Catálogo/unidades | Materia prima, producto servido, preparación intermedia, unidad, conversión, empaque | Dimensión y unidad base explícitas; transformación no equivale a conversión de unidad |
| Compras/recepción | Proveedor, entrada y detalle, lote si se aprueba | Entrada externa distinta de recepción interna de traslado |
| Libro/existencias | Movimiento, saldo por objetivo/ubicación/lote, referencia/corrección | Fuente única, versiones, cantidades exactas y reconstrucción; sin saldo negativo o sobreasignación no autorizados |
| Transferencias | Traslado, detalle, despacho/recepción, custodia en tránsito si procede | Libro y ubicaciones primero; origen y destino compatibles |
| Preparación | Transformación, entradas consumidas, salidas obtenidas, pesos/rendimiento/merma | Unidades, existencias y autorización; consumo y producción confirmados juntos |
| Recetas opcionales | Ficha/versiones, componentes teóricos, rendimientos | Aprobación funcional previa; no sustituir consumo real registrado ni duplicarlo |
| Catering | Evento, planificación, destino/reserva, preparaciones, consumos/devoluciones | Apoyarse en transferencias/transformaciones/libro existentes, no otro stock paralelo |
| Control | Conteo, detalle con corte efectivo, reporte de diferencia, auditoría | Movimiento y autorización trazables; firma manuscrita según K, sin sobrescritura |
| Servicio | Zona, mesa, sesión/pedido, consumo de preparado si se aprueba | Integración posterior con punto de descuento definido; proteger pagos históricos |

Antes de aprobar esquema 2.0 se deberá contrastar cada concepto con los requisitos y recalcular las entidades mínimas y totales. No importar las FK/DDL PostgreSQL tal cual a MySQL: restricciones, exclusiones, índices, tipos, triggers, transacciones y herramientas de migración requieren una revisión específica del motor en su etapa autorizada.

## 13. Plan propuesto por fases: inventario primero

Este orden sustituye la prioridad de trabajo para la planificación futura, no ejecuta ni modifica el plan técnico existente. Cada fase requiere su autorización y las decisiones funcionales que la afecten.

| Fase | Trabajo propuesto | Dependencias y criterio de aceptación futuro |
|---|---|---|
| 0 | Validar el presente contexto con cliente y universidad; documentar decisiones; plan de preservación 1.0 | PD01–PD08 según alcance; dejar claro qué se aprueba, para qué versión y qué queda fuera |
| 1 | Diseñar 2.0 independiente: modelo conceptual/lógico, motor, identidad, permisos, auditoría, instalación local y recuperación | No alterar 1.0; demostrar aislamiento, revocación y diseño de respaldo específico MySQL antes de avanzar a producción |
| 2 | Catálogos de artículos/unidades/empaques y ubicaciones/sububicaciones; entradas, saldos y conteos iniciales | Unidad base y jerarquía validadas; saldo global coincide con ubicaciones hoja, sin doble acumulación |
| 3 | Traslados y reposición casa/cocina, bodega/freezer/exhibidora y vinera | PD03/PD04/PD07; salida/entrada/tránsito concilian, reintentos no duplican y diferencia queda documentada |
| 4 | Porcionado/transformación medidos, rendimiento, mermas y corrección autorizada | PD01/PD02; insumo consumido una vez, salidas/pesos identificados y remanentes conciliados; no receta automática tácita |
| 5 | Supervisión: mínimos por ubicación, conteos durante operación, reportes y revisión por responsables | Permisos aprobados, cortes/movimientos considerados, ajustes gerenciales y firma manuscrita sin destruir historia |
| 6 | Catering y eventos con su ciclo aprobado | PD05; planificación no descuenta stock, consumos y retornos concilian con el mismo libro |
| 7 | Zonas/mesas y pedidos/Cocina integrados al inventario de preparados | PD10 y punto de consumo aprobado; preservar reglas de pagos/servicio previas y evitar doble salida de ingrediente |
| 8 | Flutter y ampliación de acceso por tablet; diagnóstico MongoDB sólo si se requiere | API local estable, ámbitos/errores/desconexión verificados; fallo del diagnóstico no impide operaciones |

El acceso web desde tablet y pruebas de desconexión empiezan al habilitar el primer flujo de inventario: no se posponen hasta Flutter. Seguridad, auditoría, versiones, idempotencia y diseño de recuperación son transversales desde la fase 1. Captura de información y talleres pueden continuar mientras se resuelven decisiones de fases posteriores.

## 14. Registro de entrega y límites de verificación

Se creó este documento y una referencia persistente en AGENTS.md; se añadió un enlace histórico a historial-diseno.md. No se reescribió el maestro ni el catálogo de tablas como si 2.0 estuviera aprobado al detalle.

Verificación realizada: contraste documental de necesidades/precedencia y comprobación de enlaces y archivos modificados. No hubo pruebas funcionales, consultas de base, servicios iniciados/detenidos, instalaciones, migraciones, copias de datos ni cambios de interfaces/código. La existencia de este registro no acredita implementación de ubicaciones, transformación, catering, Nuxt/MySQL/MongoDB/Flutter ni respaldo nuevo de 1.0.
