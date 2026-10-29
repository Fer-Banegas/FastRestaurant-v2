# Modo claro y oscuro

Botón compartido `BotonModoOscuro.vue`, a la derecha de notificaciones en `EstructuraSistema.vue` y en la esquina superior derecha del login. Íconos sol/luna locales, etiqueta accesible dinámica, título, estado pulsado y foco de teclado. Se reutiliza en todas las rutas que utilizan el shell, incluidos los módulos de vista previa.

Preferencia visual `fastrestaurant.theme` en localStorage; solo valores `light` o `dark`, nunca datos de sesión o contraseñas. Sin selección explícita se usa la preferencia del sistema operativo y se siguen sus cambios. Cambiar manualmente conserva la elección; se sincronizan cambios entre pestañas. Si el navegador bloquea almacenamiento, funciona en memoria. El tema se aplica al documento antes del primer pintado con un script de cabecera y se sincroniza al montar Vue.

`app/assets/css/dark.css` complementa los estilos claros sin alterar la composición ni las reglas de negocio. Para regenerarlo tras cambiar colores base: `node frontend/scripts/generate-dark-theme.mjs`. El generador usa APIs nativas de Node y variantes de color de las hojas actuales, conserva media queries y añade correcciones explícitas de superficies, bordes, SVG de mesas y estados. Las nuevas pantallas y colores necesitan revisión visual; la generación no garantiza por sí sola contraste accesible.

No se invierten ni filtran fotografías, logotipos o imágenes de productos. El login adapta la superposición sobre su foto local. SVG usa los colores de la paleta y las mesas tienen superficie/número contrastados. Los gráficos conservan colores semánticos. Los archivos PDF/XLSX/CSV de prueba no cambian por el tema visual; los documentos exportados conservan su diseño de lectura.

Sin dependencias adicionales, cambios en backend, PostgreSQL, credenciales o permisos. El tema permanece al cerrar sesión porque es una preferencia de presentación del navegador.

Verificación: compilación Nuxt, alternancia claro/oscuro, persistencia tras recarga, botón tras notificaciones y ocho rutas en cinco tamaños/orientaciones entre 320 y 1698 px, sin desplazamiento horizontal ni errores JavaScript. Revisión visual de login, dashboard y mesas, corrigiendo contraste de bordes y SVG.

La paleta de fondos se ajustó a la referencia visual posterior del propietario: fondo principal `#15151C`, navegación/superficies `#1D1D26` y capas secundarias `#22222D`/`#2A2A36`. Se conservan colores de texto, botones, íconos, gráficos y estados; el generador distingue sus selectores para no trasladarles el cambio de superficies. La foto del login utiliza una superposición del mismo tono carbón, sin modificar la imagen.

Corrección de contraste de inventario del 27/10/2026: reglas explícitas para las barras azul, verde y ámbar evitan que las clases globales del tema oculten el relleno. La tabla de detalle tiene fondo pizarra diferente del panel, encabezado más claro, filas alternadas, hover y líneas de cuadrícula visibles, conservando el fondo carbón del sistema. El generador conserva estos ajustes al regenerar dark.css. Verificado en navegador: tres rellenos de color distintos, ancho coherente con el porcentaje, colores diferentes entre panel/tabla/filas/encabezado, cinco anchos sin desbordamiento y sin errores JavaScript.
