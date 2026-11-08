# Catálogo de proveedores v2

Ampliación autorizada el 06/11/2026: listado de ancho completo y formulario modal con fondo difuminado, desplazamiento interno y bloqueo global del fondo. Conserva búsqueda, contactos, estados, orden y paginación de diez registros, modos claro/oscuro y adaptación a pantallas pequeñas.

El catálogo usa ahora `proveedores` de la empresa de la sesión. Los proveedores creados desde Insumos o Recepción también aparecen aquí; los activos registrados aquí aparecen en el catálogo de recepción. No hay listas locales independientes ni copias de proveedores. Los formularios de recepción abiertos en otra pestaña actualizan el catálogo al recuperar el foco. Inactivar no elimina historial ni relaciones; el proveedor deja de ofrecerse para nuevas recepciones.

API `/api/inventario/proveedores`: lectura requiere `inventario.ver`; altas requieren además `inventario.recibir`, consistente con el alta de proveedores existente en recepción. Edición/inactivación requiere `inventario.insumos.editar`, actualmente restringido a los usuarios expresamente autorizados. Las escrituras solo están habilitadas en test, con comprobación de base/usuario y permisos efectivos en backend. No se concedieron permisos nuevos. Incluye bloqueo compartido con las altas de inventario, control de duplicados por nombre/ID fiscal, clave idempotente para altas, versión de concurrencia y auditoría existente con actor/fecha.

Migración aditiva 011, aplicada con el ejecutor primero en test y después en dev: número automático de proveedor y campos giro/cargo/ciudad/departamento. Los códigos se muestran como `PRV-000001` y se asignan también a las altas desde Inventario. La numeración puede contener saltos; no es un folio fiscal. No modifica cantidades, costos, relaciones ni credenciales. Estructura e historial equivalentes verificados; datos de test no se copiaron a dev.

Imprimir listado y Generar PDF incluyen todos los resultados del filtro actual, no solamente la página visible. A4 vertical, encabezado de FastRestaurant, fecha, sucursal, código, proveedor, identificación fiscal, contacto, teléfono, correo y estado. Utiliza las herramientas locales del sistema, sin dependencias externas.

Verificaciones: prueba transaccional de alta, reintento, permisos, aislamiento de empresa, duplicados, edición concurrente, inactivación, catálogo de recepción y auditoría, con ROLLBACK. Pruebas existentes de recepción e Insumos y compilación Nuxt. Validación visual física pendiente.
