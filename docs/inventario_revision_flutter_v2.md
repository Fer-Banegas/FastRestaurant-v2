# Inventario de revisión de la aplicación móvil

La refactorización se limita al cliente móvil. El riesgo describe el efecto que podría tener un cambio en el archivo. Las rutas, nombres de canales, claves y contratos nativos se conservan.

| Archivo o grupo | Riesgo | Resultado de la revisión |
| --- | --- | --- |
| [aplicacion.dart](../mobile/lib/app/aplicacion.dart) | Bajo | Refactorizado. Se nombró la construcción del tema y el color del borde se calcula por separado. |
| [logotipo.dart](../mobile/lib/compartido/componentes/logotipo.dart) | Bajo | Conservado. Widget visual pequeño con una responsabilidad clara. |
| [main.dart](../mobile/lib/main.dart) | Bajo | Conservado. Delega el arranque a Aplicacion. |
| [pantalla_dashboard.dart](../mobile/lib/modulos/inicio/pantallas/pantalla_dashboard.dart) | Medio | Refactorizado. El estado de filtros y consultas sigue en la pantalla. Se nombraron los umbrales de diseño, los intervalos, el formato de importes y la aplicación de la búsqueda. |
| [pantalla_conexion.dart](../mobile/lib/modulos/conexion/pantalla_conexion.dart) | Medio | Conservado. Es una pantalla de diagnóstico fuera de la navegación principal. |
| [pantalla_login.dart](../mobile/lib/modulos/autenticacion/pantallas/pantalla_login.dart) y [servicio_autenticacion.dart](../mobile/lib/modulos/autenticacion/servicio_autenticacion.dart) | Alto | Documentados en la guía. Se conservan formulario, selección de sucursal, restauración, estados de carga y cierre de sesión. |
| [cliente_api.dart](../mobile/lib/compartido/conexion/cliente_api.dart) y [usuario_recordado.dart](../mobile/lib/compartido/preferencias/usuario_recordado.dart) | Alto | Documentados en la guía. Se mantienen el transporte, el origen de sesión, la gestión de cookies y la preferencia del identificador. |
| [vista_web_integrada.dart](../mobile/lib/compartido/conexion/vista_web_integrada.dart) | Alto | Documentado en la guía. Se conservan la comprobación previa, las rutas y la entrega de la cookie al mismo origen. |
| [MainActivity.kt](../mobile/android/app/src/main/kotlin/com/example/mobile/MainActivity.kt) y [SesionSegura.kt](../mobile/android/app/src/main/kotlin/com/example/mobile/SesionSegura.kt) | Alto | Documentados en la guía. Se conservan los canales, el resultado de la actividad y el almacenamiento Android. |
| [VistaWebActivity.kt](../mobile/android/app/src/main/kotlin/com/example/mobile/VistaWebActivity.kt) y [DialogoConfirmacion.kt](../mobile/android/app/src/main/kotlin/com/example/mobile/DialogoConfirmacion.kt) | Alto | Documentados en la guía. Se conservan navegación, sesión, adjuntos, control de origen y salida de la vista integrada. |
| [Configuración Android](../mobile/android), [iOS](../mobile/ios), [dependencias Flutter](../mobile/pubspec.yaml), imágenes y [ejemplos de arranque](../mobile/config) | Alto para compilación y compatibilidad | Conservados. La etapa se acota a Dart y al análisis del puente nativo existente. |
| [Pruebas móviles](../mobile/test) | Bajo | Conservadas. Cubren API, Dashboard, vista integrada, usuario recordado y login. |

## Pendientes de integración

El Dashboard solicita persistir la expansión de sus grupos con `leerGruposSidebar` y `guardarGruposSidebar`. El puente Kotlin actual contempla las preferencias de usuario recordado. Ante un método de preferencias no disponible, la pantalla mantiene la selección en memoria. Conviene confirmar el comportamiento deseado de los grupos tras reiniciar la app antes de ampliar el canal.

Ver el [registro central de pruebas](pruebas_funcionales_pendientes_v2.md) para la matriz de dispositivos, conectividad, regresión de sesión y pruebas del puente Android.
