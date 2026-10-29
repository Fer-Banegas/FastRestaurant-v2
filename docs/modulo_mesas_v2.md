# Módulo de Mesas: vista previa visual

Referencia: imagen «Módulo de Mesas» proporcionada por el propietario el 24/10/2026. Alcance actual: interfaz adaptable y navegación de prueba, conservando el flujo de carrito local ya autorizado. No se implementan operaciones de mesas en PostgreSQL por deducción del prototipo.

## Pantalla

Ruta `/mesas`, con sesión real y acceso de vista previa según los permisos de lectura ya existentes. Se reutilizan EstructuraSistema, navegación, perfil y cierre de sesión; no se crean pantallas por rol ni permisos nuevos. Mesas queda resaltado en la barra lateral y disponible desde el menú móvil.

La distribución reproduce las ocho mesas del prototipo:

| Estado | Mesas | Información ilustrativa |
| --- | --- | --- |
| Disponible | 1, 3, 5, 8 | Tarjeta azul clara y estado verde |
| Ocupada | 2, 6 | Tarjeta rosa, estado rojo, tiempos 00:28:15 y 01:12:09 |
| Reservada | 4, 7 | Tarjeta lila, estado violeta, horas 07:00 p. m. y 06:30 p. m. |

El dibujo es un SVG local visto desde arriba, con tablero blanco, número y cuatro sillas. Contadores globales 8/4/2/2, filtros Todas/Disponibles/Ocupadas/Reservadas, búsqueda por nombre/número/estado, estado sin coincidencias y restablecimiento. Los filtros no modifican mesas.

Las horas y tiempos son valores fijos del prototipo, identificados como ejemplos, sin reloj simulado ni afirmación de que exista una reserva/pedido real. Las distintas pantallas de prototipos presentan ejemplos de disponibilidad distintos; los datos de esta vista no son una fuente operativa compartida con la selección ilustrativa de Cliente y mesa. La integración real deberá sustituir ambos ejemplos por disponibilidad calculada desde una misma fuente autorizada del backend.

## Interacciones

Pulsar una mesa abre un diálogo accesible con su número/estado y explicación del alcance. En una disponible, Nuevo pedido abre el menú de pedido local, conserva el carrito actual y selecciona esa mesa en los datos del pedido. No ocupa la mesa ni confirma pedido alguno. Las cuatro mesas disponibles de esta referencia también pueden seleccionarse en Cliente y mesa.

Ocupadas y reservadas muestran su información de ejemplo. La ampliación posterior habilita los diálogos de consulta/preparación, sin pedidos o reservas reales: no se inventan clientes, consumos, reservas o datos financieros para llenar el detalle. El botón superior Nuevo pedido abre el flujo local de vista previa, sin descartar automáticamente el carrito existente.

## Recursos y archivos

- `frontend/app/pages/mesas/index.vue`: filtros, tarjetas y diálogo.
- `frontend/app/components/IconoMesaPlano.vue`: plano de mesa con cuatro sillas, distinto del ícono lateral usado en Cliente y mesa.
- `frontend/app/data/tablesPreview.js`: ejemplos identificados, independientes del catálogo operativo.
- `frontend/app/assets/css/tables.css`: colores, proporciones y adaptación.
- Navegación y configuración Nuxt actualizadas para la ruta protegida sin renderizado servidor de datos privados.

Sin imágenes remotas, dependencias nuevas, cambios de backend, credenciales, esquema o migraciones.

## Validación y pendientes

Compilación Nuxt correcta. Navegador: acceso protegido, contadores, cuatro filtros, búsqueda y ausencia de resultados, diálogos/Escape, navegación móvil y selección de mesa disponible al preparar carrito. Diez tamaños/orientaciones entre 320 y 1698 px, con cuatro columnas en escritorio y dos en espacios menores, sin overflow horizontal ni errores JavaScript. No se detectaron solicitudes de escritura salvo autenticación.

Pendientes: disponibilidad real por empresa/sucursal y permisos específicos, pedidos actuales, reservas con sus intervalos, edición/unión/liberación autorizadas y transacciones concurrentes conforme a las [reglas v2](reglas_negocio_v2.md). Un color, temporizador o clic de interfaz no representa confirmación operativa.

## Acciones al pulsar una mesa · ampliación visual

Se implementó un diálogo compartido con seis vistas basadas en las nuevas referencias: opciones de mesa, reservar, pedido actual, editar, unir y liberar. Se conservan sesión, límites de acceso de vista previa y ausencia de escrituras operativas.

- Opciones: estado/tiempo de ejemplo, dibujo de mesa, cantidad de personas y accesos principales; Ver más opciones despliega edición, unión y liberación. Una mesa disponible permite preparar un carrito local conservando la cantidad de personas. Nuevos consumos de ocupadas/reservadas requieren el flujo operativo real y no se habilitan por la imagen.
- Reserva: nombre, teléfono opcional, fecha/hora de sucursal, personas y notas. Validar reserva comprueba campos, teléfono y fecha futura; no crea una reserva ni confirma disponibilidad. Falta definir/verificar duración, intervalos y concurrencia en el backend.
- Edición: número, estado, capacidad, ubicación y descripción. La validación detecta número duplicado de ejemplo y valores inválidos; no cambia el plano ni salta las reglas operativas cambiando el estado de una mesa.
- Unión: selección múltiple de las otras mesas, etiquetas de seleccionadas y eliminación individual. Revisar unión no combina cuentas, pedidos o personas. No se deducen autorizaciones o compatibilidad real de las opciones visibles.
- Pedido actual: muestra el carrito local si coincide con la mesa y el canal local. En caso contrario no inventa consumos, eventos, impuestos ni importes: indica que no hay un pedido real asociado. Editar carrito funciona cuando existe esa selección; imprimir, comprobante, transferencia y cancelación real siguen pendientes. Las notas de esta vista solo viven en el diálogo.
- Liberación: resumen del carrito cuando existe, saldo real no disponible y recordatorio de saldo cero/autorización. Liberar mesa permanece deshabilitado. Se corrige expresamente la referencia histórica que sugería cerrar automáticamente un pedido al liberar: no se altera esa regla vigente.

Los borradores de formularios viven en el componente, sin localStorage/sessionStorage o API de guardado; al abrir otra mesa se reinician. Los tiempos y el estado del plano no cambian al validar formularios. Los límites numéricos de estas maquetas (personas/capacidad 1–99) no fijan una política comercial definitiva.

Componentes nuevos: `DialogoAccionesMesa.vue`, `ResumenAccionMesa.vue`, `SelectorCantidadPersonas.vue`. Se reemplaza el diálogo básico anterior. Formularios y selección tienen teclado, foco, Escape y scroll interno en espacios pequeños. Verificación en navegador: seis vistas por siete tamaños/orientaciones, campos inválidos y correcciones, selección y eliminación de mesas, conservación del plano 4/2/2 y enlace al carrito; sin errores JavaScript ni solicitudes operativas de escritura. Compilación Nuxt correcta. Sin cambios de backend, PostgreSQL, migraciones, credenciales, commits o push.
