# Reportes y usuarios/roles: interfaces de vista previa

## Alcance

Solicitud del propietario del 24/10/2026, continuando el alcance visual de las entregas anteriores. Rutas: `/reportes/financiero`, `/reportes/insumos` y `/usuarios`. Se reutilizan EstructuraSistema, sesión y navegación; no se modifican backend, PostgreSQL, migraciones, roles efectivos ni credenciales. No hay cuentas nuevas válidas para el login.

La navegación y las rutas de estas maquetas requieren la sesión y el permiso existente `dashboard.ver`, igual que la maqueta de inventario. Esto permite revisar datos ilustrativos públicos del prototipo, no consultar información financiera ni personal real. La integración operativa necesita permisos específicos, filtros de empresa/sucursal y autorización en cada consulta/operación del backend. No se atribuyen privilegios por el nombre del rol ni por las imágenes.

## Reportes

Resumen financiero con cuatro indicadores, barras de ventas/utilidad, distribución por categoría y tabla de últimas ventas de ejemplo. Reporte de insumos con indicadores ilustrativos, consumo por categoría, entradas/salidas, ranking y detalle. Los ejemplos reproducen la presentación del prototipo de septiembre de 2026 y están marcados como ilustrativos; no son agregaciones del servidor ni de las nuevas filas de inventario.

Fechas inicial/final validables, intervalo vacío, búsqueda, categoría, unidad, serie diaria/semanal y filtro de movimientos. Solo el mes completo de referencia muestra los indicadores y series resumen; otros intervalos no inventan resúmenes, y la tabla de ventas filtra sus fechas de ejemplo. El detalle de insumos corresponde solo al mes completo de referencia; otros intervalos muestran un estado vacío. Los indicadores de los prototipos son independientes de sus tablas reducidas y de sus barras ilustrativas; no sirven para conciliación contable.

Kilogramos y litros se muestran por separado en los gráficos de insumos. No se reproduce el total incompatible «480.5 kg/L». La valoración stock × costo es una estimación visual con Number para datos fijos del prototipo; no establece valoración ni política contable operativa.

«Exportar CSV de prueba» descarga las filas filtradas de la tabla visible, identificadas como VISTA PREVIA — DATOS ILUSTRATIVOS. No exporta un reporte financiero operativo ni un resumen de gráficos. PDF/XLSX del inventario conservan su alcance anterior; esta entrega no presenta botones de PDF/Excel de reportes sin implementación.

## Usuarios, roles y sucursales

Ocho personas de ejemplo, independientes de cuentas de PostgreSQL, con búsqueda y filtros de sucursal, rol y estado. Selección/edición, nuevo usuario local, validación de nombre, identificador único, correo opcional, al menos un rol y una sucursal. Se admiten varios roles y sucursales; las asignaciones locales nunca cambian la sesión autenticada.

Pestañas de información, roles/permisos, sucursales y actividad. El historial muestra un estado vacío honesto; no fabrica auditoría. Contraseña/PIN y eliminación se muestran indisponibles: no se capturan ni almacenan secretos, no se permite cambiar credenciales ni crear accesos reales.

La pestaña principal Roles y permisos permite agregar roles y configurar permisos ilustrativos. Inicialmente no se deducen permisos por nombre de rol; los ejemplos empiezan sin privilegios. La unión de permisos de los roles seleccionados se muestra como permisos heredados de la maqueta, sin autorizaciones reales ni excepciones de usuario. Asignación por sucursal muestra el personal de ejemplo y permite volver a editarlo.

Estado solo en memoria de la pantalla: abandonar la ruta o recargar descarta las ediciones. No se usa localStorage/sessionStorage ni se envían operaciones administrativas al servidor. El futuro módulo operativo requiere revisar asignaciones rol/sucursal, historial, desactivación y autorización antes de confirmar cambios.

## Diseño y ejecución

CSS/SVG locales, sin bibliotecas nuevas. Tablas se transforman en fichas en pantallas pequeñas; formularios, columnas, controles y gráficos se reorganizan por ancho, con áreas seguras y sin desplazamiento horizontal de la página. Ejecutar desde `frontend/` con `pnpm dev`; backend habitual necesario únicamente para la sesión existente.

Componentes: `VistaPreviaReportes.vue`, `GraficoBarras.vue`; páginas de reportes y `usuarios.vue`; ejemplos `managementPreview.js`; estilos `management.css`. Se actualizan navegación y reglas de renderizado/cache Nuxt. No commits ni push.

## Verificación de esta entrega

Compilación de producción Nuxt satisfactoria. Navegador Chrome: financiero, insumos, usuarios, roles y asignaciones en ocho tamaños/orientaciones (320–1698 px), sin desbordamiento horizontal. Se verificaron fechas inválidas/intervalo vacío, agrupación, categoría/unidad, CSV descargado, selección/edición/nuevo usuario local, campos obligatorios y creación/configuración de rol. Sin errores JavaScript ni solicitudes de escritura operativa; solo autenticación existente. No se modificaron permisos efectivos ni se añadieron dependencias.
