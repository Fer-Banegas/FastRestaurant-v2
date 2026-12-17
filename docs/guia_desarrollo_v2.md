# Guía de desarrollo y mantenimiento de FastRestaurant v2

Consulta primero el [estándar del proyecto](../AGENTS.md). Los nombres de rutas, campos y archivos se muestran tal como existen para que puedas buscarlos en el editor.

## Estructura del proyecto

| Carpeta | Qué contiene |
| --- | --- |
| `frontend/app/pages` | Pantallas web. Nuxt deriva su dirección de la ruta del archivo. Por ejemplo, `inventario/insumos.vue` corresponde a `/inventario/insumos`. |
| `frontend/app/components` | Componentes de interfaz, organizados por módulo. Una pantalla los instancia en su plantilla Vue. |
| `frontend/app/composables`, `utils` y `middleware` | Estado y lógica reutilizable, utilidades y controles de navegación. Los permisos de interfaz ayudan a mostrar las acciones disponibles. |
| `frontend/app/assets/css` y `frontend/server/api` | Estilos compartidos y proxy de Nuxt hacia la API Express. Los componentes también pueden tener estilos locales en `<style scoped>`. |
| `backend/src` | Express. `app.js` monta los módulos en `routes`. Según el flujo, las rutas usan controladores o llaman a la lógica de aplicación. Los servicios y repositorios contienen reglas y consultas. `config/database.js` configura el acceso a PostgreSQL. |
| `database/postgresql` | Migraciones, semillas y herramientas de validación. El [modelo físico](modelo_fisico_v2.md) sirve para consultar tablas y columnas. |
| `mobile/lib` y `mobile/android` | App Flutter y código nativo de Android. Las vistas integradas reutilizan la web mediante WebView. |
| `shared`, `ops` y `docs` | Funciones compartidas, herramientas operativas y documentación. |

## Mapa por módulos

| Módulo | Entrada para orientarte |
| --- | --- |
| Inicio de sesión y permisos | `frontend/app/pages/login.vue`, `backend/src/routes/auth.routes.js` y `backend/src/middleware/auth.js`. |
| Dashboard y reportes | `frontend/app/pages/dashboard.vue` y `pages/reportes` dentro de `frontend/app`. La API tiene rutas de dashboard y de reportes. |
| Inventario | `frontend/app/pages/inventario` agrupa existencias, ubicaciones, categorías, proveedores, recepciones y bajas. Los formularios reutilizables están en `frontend/app/components/inventario`. La entrada de la API es `backend/src/routes/inventory.routes.js`. |
| Pedidos, recetas y mesas | `frontend/app/pages/pedidos` contiene el menú, el carrito, pedidos activos, historial y recetas. `frontend/app/pages/mesas/index.vue` muestra el plano. Revisa `kitchen-pilot.routes.js` y `menu.routes.js` para seguir las solicitudes. |
| Caja | `frontend/app/pages/caja.vue` coordina precuentas, cobros y consultas. Los turnos tienen su componente en `frontend/app/components/caja`. En el backend, consulta las rutas de Caja dentro de `kitchen-pilot.routes.js`. |
| Notificaciones | `frontend/app/pages/notificaciones.vue` y `frontend/app/components/navegacion` contienen la página, la campana y la navegación. |
| Usuarios y configuración | Las vistas están en `frontend/app/pages/usuarios.vue` y `frontend/app/pages/configuracion`. Comprueba las etiquetas de vista previa y la fuente de datos antes de asumir que se guardan cambios. |
| App móvil | `mobile/lib/modulos` contiene el acceso, la conexión y el inicio. `mobile/lib/compartido/conexion/vista_web_integrada.dart` es la entrada al puente con las vistas web de Android. |

Las rutas cortas del mapa, como `kitchen-pilot.routes.js`, se encuentran en `backend/src/routes`. El [índice de documentación](README.md) enlaza las reglas de negocio y el alcance de cada módulo.

## Cómo localizar y cambiar una pantalla

1. Parte de la dirección del navegador o busca el texto visible en el editor. Para Categorías, busca `Listado de categorías` en `frontend/app`.
2. En el archivo Vue, revisa `<template>` para ver qué se dibuja, `<script setup>` para seguir el estado y los eventos, y `<style>` para el aspecto. Sigue el nombre del componente cuando la pantalla delegue una sección.
3. Para cambiar un color o un espacio, busca la clase del elemento tanto en el componente como en `assets/css`. Comprueba la variable del tema y los estados de foco, selección y desactivación. El inspector del navegador muestra qué regla gana cuando coinciden varias.
4. Para agregar un campo de interfaz, localiza primero el estado del formulario y su enlace, normalmente `v-model`. Comprueba el valor inicial, el reinicio, los mensajes de error y el dato que se envía. Para un campo persistente que aún no exista en el contrato, define su alcance antes de tocar la API o la base.
5. Para cambiar una validación, sigue el evento de envío hasta la función que revisa el dato. La interfaz da respuesta inmediata y el servidor aplica las reglas que protegen los datos. Al reorganizar código, comprueba que los mismos casos se acepten o rechacen en cada capa.

## Cómo seguir una solicitud hasta PostgreSQL

Un ejemplo de lectura es `GET /api/dashboard`.

1. **Vue** presenta la pantalla en [dashboard.vue](../frontend/app/pages/dashboard.vue). Busca `useFetch('/api/dashboard'` para encontrar la llamada y los filtros.
2. **Nuxt** resuelve la pantalla y [reenvía la solicitud](../frontend/server/api/%5B...path%5D.js) a Express. El navegador recibe la respuesta por el mismo origen.
3. **Express** monta el módulo en [app.js](../backend/src/app.js). La [ruta de Dashboard](../backend/src/routes/dashboard.routes.js) comprueba sesión y permiso. El [controlador](../backend/src/controllers/dashboard.controller.js) valida los parámetros.
4. El [repositorio](../backend/src/repositories/dashboard.repository.js) usa el conjunto de conexiones de `pg` y consulta **PostgreSQL** con el alcance de la sesión. Para interpretar una tabla o columna, vuelve al modelo físico.
5. Express devuelve JSON y la pantalla decide cómo mostrarlo. Si un dato se ve mal, revisa en orden el valor recibido, la transformación y el formato visual.

Para un cambio local en Categorías, empieza con las pruebas web existentes mediante `node --test frontend/tests/*.test.mjs`. Revisa además la búsqueda con acentos, la apertura de una categoría, la paginación y el aspecto en ambos temas. Para saber qué comprueba la validación del repositorio, consulta [el flujo de CI](../.github/workflows/validacion.yml).
