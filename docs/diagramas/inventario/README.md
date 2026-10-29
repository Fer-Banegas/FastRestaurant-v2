# Diagrama visual de inventario de FastRestaurant v2

Estructura física consultada en `fastrestaurant_v2_test` el 27/10/2026: **40 tablas, 494 campos y 163 claves foráneas dentro del alcance**. Incluye 32 tablas de inventario y 8 referencias directas de otros módulos. No contiene registros de negocio ni valores de credenciales.

## Mapa completo

- [SVG ampliable](inventario_completo.svg): abrir en el navegador y ampliar para leer los campos.
- [Imagen PNG](inventario_completo.png).
- [Archivo editable para diagrams.net / draw.io](inventario_completo.drawio).
- [Listado exacto de relaciones y claves compuestas](relaciones.md).
- [Metadatos de origen](esquema_fuente.json).

## Vistas por área

| Área | Diagrama vectorial | Imagen |
|---|---|---|
| Catálogos y proveedores | [SVG](01_modulo.svg) | [PNG](01_modulo.png) |
| Existencias y movimientos | [SVG](02_modulo.svg) | [PNG](02_modulo.png) |
| Compras y recepciones | [SVG](03_modulo.svg) | [PNG](03_modulo.png) |
| Traslados y catering | [SVG](04_modulo.svg) | [PNG](04_modulo.png) |
| Conteos y ajustes | [SVG](05_modulo.svg) | [PNG](05_modulo.png) |
| Recetas y producción | [SVG](06_modulo.svg) | [PNG](06_modulo.png) |
| Contexto y referencias externas | [SVG](07_modulo.svg) | [PNG](07_modulo.png) |

## Lectura y alcance

PK identifica claves primarias; FK identifica campos de claves foráneas. `N` junto al tipo indica que admite NULL. Las flechas van de tabla hija a tabla padre. Las líneas discontinuas indican una FK con campos opcionales; las cardinalidades describen restricciones físicas, no todas las reglas del negocio.

Las relaciones de empresa/sucursal aparecen atenuadas para distinguir el ámbito común. En claves compuestas, la línea se ancla a un campo representativo; los campos completos se conservan en `relaciones.md` y en el archivo editable. Las vistas por área muestran las relaciones internas de su bloque; las relaciones entre bloques están en el mapa completo.

Referencias externas incluidas: `empresas`, `sucursales`, `usuarios`, `productos_menu`, `pedidos_detalle`, `documentos`, `productos_estaciones` y `eventos_catering`. Estos módulos no se expanden recursivamente a todo el sistema. La auditoría transversal con referencias lógicas no se representa como una FK inexistente. Para el modelo general, consultar [relaciones físicas v2](../../diagrama_entidad_relacion_v2.md).

El diagrama muestra la estructura instalada; no significa que todos los flujos operativos estén implementados. Se consultaron metadatos en modo de solo lectura, sin modificar estructura ni datos. El [Mermaid resumido](../../diagrama_inventario_v2.md) se conserva como vista del núcleo.
