# FastRestaurant v2 — interfaz web

Nuxt 4, Vue 3 y JavaScript, con las dependencias existentes.

Desde la raíz del proyecto:

```sh
pnpm --dir frontend dev
```

Abrir http://localhost:3001/login. La ruta `/` redirige a `/login`. Si el puerto 3001 está ocupado, el comando se detiene. Usa la instancia existente o detenla con Ctrl+C antes de arrancar otra.

```sh
pnpm --dir frontend build
pnpm --dir frontend preview
```

## Login y dashboard

El login ahora autentica con el backend y PostgreSQL. Después de validar credenciales abre `/dashboard`; esa ruta verifica sesión y las API comprueban permisos actuales. El cierre de sesión la revoca en PostgreSQL. No existen accesos ficticios ni credenciales embebidas en el frontend.

«Recordar usuario» conserva únicamente el identificador bajo `fastrestaurant.remembered-user`; desmarcarlo lo elimina. Contraseñas y tokens no van a localStorage/sessionStorage. La cookie de sesión es HttpOnly; el navegador puede aplicar sus propias preferencias de gestor de contraseñas. Recuperación de contraseña permanece deshabilitada.

Mantener también el backend iniciado en una segunda terminal (`cd backend`, `pnpm dev`, desde la raíz). Nuxt reenvía `/api/**` al backend usando `runtimeConfig.apiBase`, privado. El destino predeterminado es `http://127.0.0.1:3000`; se puede cambiar con `NUXT_API_BASE` en el entorno del servidor Nuxt. No incluye credenciales ni se publica como configuración del navegador. Si cambian puerto o equipo del backend, configurar esa variable y reiniciar Nuxt. El navegador utiliza el mismo origen del frontend, también para pruebas LAN.

El dashboard incluye perfil real, menú adaptable, búsqueda por pedido/cliente/mesa, filtros de estado/tipo, paginación y actualización cada 30 segundos. Los importes dependen del permiso financiero; las consultas del mesero se limitan a pedidos tomados por él. No se crean ventas ni pedidos de demostración. Nuevo pedido abre `/pedidos/nuevo` como vista previa de menú/carrito. La gestión real de mesas, descuentos, notificaciones y recuperación de contraseña se identifican como pendientes y no simulan operaciones.

Se conservan identidad visual y recursos locales del login. La foto WebP pesa aproximadamente 112 KiB. No se añadieron dependencias.

Consultar [autenticación y dashboard](../docs/autenticacion_dashboard_v2.md) para definiciones de indicadores, pruebas y límites de desarrollo.

## Nuevo pedido y edición de productos

Ruta `/pedidos/nuevo`, disponible tras iniciar sesión desde el dashboard o la barra lateral. Incluye catálogo de ejemplo, categorías, búsqueda, modal de opciones/extras/notas y carrito con edición de cantidades, eliminación y confirmaciones. Solo vista previa: sin llamadas de guardado ni cambios en inventario/pagos.

El carrito vive en memoria; recargar o cerrar sesión lo descarta. Los pasos de datos y revisión ya están habilitados para comer aquí, delivery y pickup; el guardado real de pedidos sigue pendiente. No se aplica el impuesto ilustrativo del prototipo.

La estructura común está en `EstructuraSistema.vue`; opciones en `DialogoOpcionesProducto.vue`, catálogo de ejemplo en `app/data/menuPreview.js`, estado en `useOrderPreview.js` y estilos en `order.css`. Las fotografías de alimentos se reutilizan del documento de prototipos, en un recurso WebP local. Detalles y evidencia: [nuevo pedido y carrito](../docs/pantalla_nuevo_pedido_v2.md).

El tipo de pedido se elige en Menú. «Siguiente» abre datos del canal y después Revisión; Atrás/Editar conservan carrito y formularios. Las mesas son ejemplos y «Finalizar vista previa» no envía nada a cocina. El pago se muestra pendiente, sin opción de simular un pago confirmado. Formularios y revisión se comparten mediante `DatosCanalPedido.vue`, `RevisionPedido.vue`, `PasosPedido.vue` y `VistaPreviaPagoPedido.vue`; datos/validación de interfaz en `orderFlowPreview.js` y estilos en `order-flow.css`.

## Mesas

`/mesas` muestra la vista previa del plano: ocho mesas, estados disponible/ocupada/reservada, filtros, búsqueda y detalle. Una disponible permite preparar un carrito local con esa mesa seleccionada; no se crean pedidos ni se alteran mesas reales. Tiempos y horas son ejemplos fijos del prototipo. Ver [módulo de Mesas](../docs/modulo_mesas_v2.md).

Al pulsar una mesa se abre el menú de acciones y sus vistas de reserva, pedido actual, edición, unión y liberación. Son formularios y revisiones locales: Validar reserva/cambios o Revisar unión no guardan nada. Pedido actual utiliza el carrito de esa mesa si existe, sin fabricar consumos; liberar, imprimir, transferir y cancelar pedidos reales siguen pendientes.

## Inventario visual

Rutas `/inventario`, `/inventario/nuevo`, `/inventario/cargar` y `/inventario/resultado`. Resumen/ubicaciones ilustrativos, selección de insumos, filas editables, ingreso de código, cálculo estimado exacto, revisión y resultado de vista previa. El botón «Usar los 8 insumos del prototipo» reproduce las filas de referencia y su total L 2,380.00. No se guardan entradas ni se modifican existencias; PDF y Excel de prueba descargables, marcados como vista previa sin registro real. Formulario completo de insumo, categorías/proveedores locales y foto en memoria; impresión operativa pendiente.

Estado solo en memoria, descartado al recargar/cerrar sesión. La API y permisos de inventario real no están implementados: las pantallas solo requieren permiso para revisar la maqueta, sin otorgar nuevos accesos al inventario operativo. Detalles en [inventario visual](../docs/modulo_inventario_visual_v2.md).

Pruebas de estimación decimal sin dependencias: `node --test frontend/tests/inventoryDecimal.test.mjs` desde la raíz del proyecto.

## Reportes y usuarios/roles (vista previa)

Rutas `/reportes/financiero`, `/reportes/insumos` y `/usuarios`, accesibles desde la navegación tras iniciar sesión. Reportes de ejemplo con fechas, búsqueda, gráficos y CSV de prueba. Personal/roles/sucursales editables solo en memoria; no se crean cuentas ni cambian permisos reales. Detalles en [alcance visual](../docs/reportes_usuarios_visual_v2.md).

## Configuración y dispositivos (vista previa)

Menú del perfil → Configuración (`/configuracion`) → Impresoras y dispositivos (`/configuracion/impresoras`). Filtros y formularios locales, asignaciones de ejemplo y estados ilustrativos. No conecta hardware ni imprime. Más detalles en [configuración visual](../docs/configuracion_dispositivos_visual_v2.md).

## Ocultar la barra lateral

Todas las pantallas que usan EstructuraSistema incluyen un botón de menú en la cabecera para ocultar/mostrar la barra lateral en escritorio. La preferencia `fastrestaurant.sidebar-hidden` se guarda en el navegador; si el almacenamiento está bloqueado funciona en memoria. No modifica sesiones o permisos. En pantallas de hasta 780 px se utiliza el menú modal existente, con cierre por Escape; al volver a escritorio se cierra el modal y se conserva la preferencia de la barra. No se cambia la navegación del login, que no tiene barra lateral.

## Componentes por módulo

`app/components/` está organizado en `comunes`, `navegacion`, `inventario`, `pedidos`, `mesas`, `reportes` y `configuracion`, con nombres en español. Nuxt usa el nombre del archivo sin prefijo de carpeta; mantener nombres únicos. Pantallas y rutas siguen en `app/pages/`. Véase [organización y equivalencias](../docs/organizacion_componentes_v2.md).

## Inventario consultado en PostgreSQL

Resumen `/inventario` y detalle por UUID consultan la API real de la sucursal; permiso `inventario.ver` habilitado solo al administrador de pruebas en test. Se muestran estados de carga/error/vacío y Actualizar. Las cargas/descuentos siguen en vista previa, aunque sus formularios de zona consultan productos/saldos de PostgreSQL. Véase [lectura de inventario](../docs/inventario_lectura_postgresql_v2.md).

## Pruebas en tablet y teléfono por LAN

`pnpm dev` escucha en todas las interfaces (`0.0.0.0`). Con ambos procesos y PostgreSQL encendidos, abrir `http://<IP-local-de-la-Mac>:3001/login` desde un dispositivo en la misma red. Consultar la IP en los ajustes Wi-Fi de macOS; puede cambiar. El backend permanece en loopback y Nuxt reenvía la API, por lo que el dispositivo no necesita acceder al puerto 3000 ni a PostgreSQL. Usar una red de confianza para el servidor de desarrollo. Detener Nuxt con Ctrl+C cierra el acceso web. Para usar un nombre Bonjour en lugar de la IP, agrega `FASTRESTAURANT_LAN_HOSTNAME` al archivo local `frontend/.env` con el nombre de red de la Mac terminado en `.local` y reinicia Nuxt. La Mac debe permanecer encendida y sin suspensión. Esto requiere conectividad con la Mac, aunque la red no tenga salida a internet; no implementa operación sin red.
