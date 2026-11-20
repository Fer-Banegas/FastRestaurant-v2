# Nuevo pedido: interfaz y carrito de vista previa

Alcance autorizado por el propietario: «Primero interfaz y carrito, sin guardar pedidos». Referencias principales: pantalla de Nuevo pedido con catálogo/carrito y modal de personalización adjuntos a la solicitud; contraste con `Prototipos FastRestaurant.docx` y su [inventario visual](analisis-prototipos.md).

## Acceso y componentes compartidos

Ruta `/pedidos/nuevo`, protegida por la sesión real existente. Acceso desde «Nuevo pedido» en el dashboard y la navegación. Encabezado, perfil, salida de sesión, barra lateral y menú móvil compartidos mediante `EstructuraSistema.vue`; no se crean páginas distintas según el nombre de rol.

La vista previa exige los permisos actuales `dashboard.ver` y alguno de `pedidos.ver_propios` o `pedidos.ver_sucursal`. Es una entrada de lectura y edición local, no un permiso para crear pedidos, confirmar ventas o cobrar. No se concedieron permisos nuevos ni se alteraron roles. La autorización de escrituras futuras deberá implementarse en backend con permisos específicos.

## Comportamiento implementado

- Categorías Alimentos, Bebidas, Postres y Extras; búsqueda por nombre/descripción, tolerante a mayúsculas y tildes; estado sin coincidencias y restablecimiento.
- Catálogo de ejemplo separado en `app/data/menuPreview.js`, identificado visualmente como tal. No representa disponibilidad, precios ni productos publicados en PostgreSQL.
- Modal nativo accesible: imagen, descripción, cantidad, opciones aplicables a ese producto, extras con precio y observaciones de hasta 200 caracteres. Cierra con Escape o Cancelar y conserva el carrito anterior si no se guarda la edición.
- El diálogo indica si agrega una selección o edita una línea. Cada selección conserva sus opciones y notas; diferentes personalizaciones pueden coexistir como líneas separadas.
- Cantidad limitada a 1–99 para la interacción de esta maqueta; no constituye una regla comercial definitiva. Las opciones de ejemplo incompatibles «Sin queso/Extra queso» y «Sin hielo/Poco hielo» son excluyentes en la vista previa y requieren configuración real al implementar el catálogo.
- Carrito con cantidades, edición, eliminación individual, conteo de unidades y sumas en centavos enteros. Los extras se suman por unidad una sola vez.
- Vaciar y cancelar requieren confirmación cuando hay productos. Cancelar vacía la selección y vuelve al dashboard. Al cerrar sesión se limpia; otra cuenta no recibe el carrito anterior.
- Estado solo en memoria del frontend: se conserva en navegación SPA de la misma sesión, sin localStorage/sessionStorage, y desaparece al recargar. No es un borrador persistido ni una operación confirmada.

## Recursos y diseño

Se reutilizan estilos y SVG locales. Las seis fotografías de alimentos proceden de la imagen del menú del documento de prototipos proporcionado por el usuario; el recurso completo se convirtió a WebP (aproximadamente 170 KiB) y se encuadra por SVG sin deformar las fotos al mostrarlas en tarjetas, miniaturas o modal. Bebida, postre y extra utilizan identificadores SVG de categoría mientras no exista fotografía de catálogo aprobada. No se descargan imágenes remotas ni se añaden bibliotecas.

Catálogo en tres columnas en escritorio, dos en espacios menores, carrito lateral cuando cabe y debajo en móvil. Diálogos con tamaño máximo respecto al viewport, desplazamiento interno, controles de teclado y áreas táctiles adaptadas. Se contempla reducción de movimiento y áreas seguras.

## Límites explícitos

El propietario autorizó después completar los pasos de datos y revisión para local, delivery y pickup. «Siguiente» se habilita con un carrito no vacío; al avanzar desde datos se validan sus campos. El cierre es «Finalizar vista previa» y aclara que no hubo guardado, cobro ni envío a cocina. No se implementa «Procesar venta» o «Guardar orden» como si existiera el flujo final.

No se usa el impuesto del 15 % de una de las imágenes como regla aprobada; el total de ejemplo es la suma de productos y extras. No se guardan pedidos, envían comandas, reservan existencias, descuentan ingredientes, generan pagos, imprimen documentos ni crean productos de ejemplo en la base de datos.

No se modifican backend, credenciales, migraciones o PostgreSQL. El login y el dashboard siguen usando su integración real; esta nueva pantalla es exclusivamente interfaz y carrito local. Los flujos reales requieren definir confirmación, cliente/mesa/canal, catálogo/opciones, impuestos y transacciones de cocina e inventario conforme a las [reglas vigentes](reglas_negocio_v2.md).

## Verificación

- Compilación Nuxt de producción correcta.
- Navegador: sesión obligatoria, entrada desde dashboard, categorías/búsqueda y estados vacíos.
- Carrito: hamburguesa con queso extra a L 195.00 más dos tacos a L 120.00 = L 435.00; edición, cantidades, omisiones, notas, eliminación y confirmaciones verificadas.
- Diálogo: cantidad inválida rechazada, edición cancelada con Escape sin cambios y opciones restauradas al editar.
- Nueve tamaños/orientaciones entre 320 y 1698 px, incluidos móvil horizontal y tableta; pantalla/modal sin desbordamiento horizontal.
- Navegador sin errores JavaScript y sin solicitudes de escritura salvo autenticación; otra cuenta comienza con carrito vacío.
- Regresión del login/dashboard y permisos de los tres roles comprobada tras compartir la estructura visual.

## Flujo de datos y revisión por canal

Una sola ruta `/pedidos/nuevo` y componentes compartidos resuelven comer en restaurante, delivery y pickup; se elige el canal en el paso Menú. También se puede abrir con `?tipo=local`, `?tipo=delivery` o `?tipo=pickup`. La opción predeterminada de un carrito nuevo es comer en restaurante. Cambiar canal conserva productos y datos separados de cada formulario, sin mezclar el destinatario de delivery con quien retira un pickup.

- Local: nombre opcional, cantidad de personas y selección obligatoria de mesa disponible. Las ocho mesas y sus estados son ejemplos visuales, no consultas ni reservas reales. Incluye observaciones del cliente e indicaciones adicionales.
- Delivery: empresa/repartidor/teléfono opcionales, destinatario y teléfono, ciudad/dirección obligatorios, referencia e instrucciones; entrega lo antes posible o programada. El formulario se basa en la perspectiva documentada en los prototipos, sin introducir integraciones con repartidores.
- Pickup: solicitante y teléfono, misma persona u otra que retira, datos alternativos cuando corresponden, retiro inmediato o programado e instrucciones.
- La revisión muestra valores ingresados, productos/opciones/notas, cantidades, precios y total del carrito, usuario real que atiende y acciones para editar datos o volver al menú. Ver detalles expande las descripciones y el desglose de extras.
- Atrás y pasos completados conservan lo escrito. Recargar o cerrar sesión descarta el flujo, incluidos los datos de contacto, porque solo se guarda en memoria.

Las validaciones son de interfaz: campos requeridos según canal, teléfono de 7–15 dígitos con formato habitual y fecha/hora programada futura. No establecen reglas definitivas de contratación, entrega, capacidad o planificación. Las horas se muestran y comparan como hora local de la sucursal, no según la zona del equipo.

El estado financiero permanece «Pendiente de cobro» con indicación de que no existe un pago para esta vista previa. La referencia «Pagado por el cliente» se muestra como indisponible; un selector manual no puede crear un pago confirmado. No se añaden impuestos, descuentos, reservas, movimientos de inventario o comandas.

### Verificación de la ampliación del flujo

Se comprobaron local, delivery y pickup en nueve tamaños/orientaciones cada uno, tanto en datos como en revisión, entre 320 y 1698 px. Se verificaron campos obligatorios, mesas ocupadas no seleccionables, cantidad de personas, teléfonos, otra persona que recoge, fecha pasada rechazada, hora de sucursal y conservación al editar/regresar/cambiar canal. Los mensajes de validación se actualizan al corregir los datos. Se comprobó además que cerrar sesión elimina contactos y carrito y que el siguiente usuario empieza vacío. No hubo errores JavaScript ni solicitudes de escritura de pedidos; compilación Nuxt correcta.

### Ajuste visual de Cliente y mesa · 24/10/2026

Se aproximaron las proporciones a la referencia aprobada: mesas con sillas en SVG local, tarjetas compactas y uniformes en cuatro columnas de escritorio/dos de móvil, estados azul claro/rosa/rojo, candado y confirmación circular, datos del cliente y personas alineados, márgenes y navegación más compactos. No se precargan nombre o mesa: el estado seleccionado depende del usuario. Observaciones e indicaciones se conservan en un apartado desplegable; Editar desde revisión lo abre automáticamente. Se verificaron diez tamaños/orientaciones, selección única, bloqueo de ocupadas, personas, conservación/edición de notas y continuidad de delivery/pickup. Solo ajustes de interfaz, sin escrituras de pedido ni cambios de backend o PostgreSQL.

## Piloto de envío a cocina con consumo de inventario

El propietario autorizó el envío real en `fastrestaurant_v2_test` para `admin.prueba`, exclusivamente para Pollo guisado en Mesa 1. La confirmación registra el pedido y la comanda, y consume una porción de Arroz 8oz (VALI-001), Pollo 8oz (VALI-002) y Ensalada (VALI-003) por platillo desde Freezer cocina. Se eligen los lotes elegibles por vencimiento, excluyendo unidades reservadas, bloqueadas o vencidas. La falta de cualquier ingrediente rechaza el pedido completo. El reintento con la misma clave y datos recupera el pedido registrado.

La primera confirmación exitosa crea el menú, receta, estación y mesa del piloto si hacen falta. La capacidad inicial de Mesa 1 corresponde a la cantidad de personas de ese primer pedido. El precio del piloto es L 120.00 por platillo. El consumo queda asociado a una producción directa y la comanda queda pendiente en PostgreSQL. Los envíos de prueba anteriores conservan su historial local.
