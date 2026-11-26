# FastRestaurant móvil

Cliente Flutter/Dart para Android y posteriormente iOS. Comparte la API, la base PostgreSQL y las autorizaciones de la web. Nunca contiene credenciales PostgreSQL ni accede directamente a la base.

## Ejecutar en el emulador Android

Desde esta carpeta, con PostgreSQL, backend y web ya encendidos:

```sh
flutter run -d emulator-5554 --dart-define-from-file=config/emulador.example.json
```

El archivo de ejemplo apunta a `http://10.0.2.2:3001`: dirección especial del equipo anfitrión desde el emulador Android. El puerto 3001 es el proxy `/api` existente en Nuxt, que reenvía al backend. No es una IP de instalación ni se usa como valor predeterminado dentro del código.

La pantalla provisional permite comprobar API, iniciar sesión con una cuenta existente, seleccionar sucursal si corresponde, consultar la sesión y cerrarla. No crea cuentas ni registra inventario. El diseño definitivo vendrá con las referencias web del propietario.

## Teléfono físico por USB

Con backend y Nuxt encendidos en el Mac, conecta el teléfono por USB y ejecuta desde esta carpeta:

```sh
adb reverse tcp:3001 tcp:3001
flutter run --dart-define-from-file=config/telefono-usb.example.json
```

El túnel USB conecta el puerto 3001 del teléfono con Nuxt en el Mac. La app puede usar la misma dirección aunque el Mac cambie de red. Si el teléfono se desconecta, vuelve a ejecutar `adb reverse tcp:3001 tcp:3001` al reconectarlo. Si hay varios dispositivos, selecciona el teléfono con `adb -s SERIAL` y `flutter run -d SERIAL`.

Para restaurar el túnel automáticamente durante las pruebas, consulta el identificador con `adb devices` y deja una terminal abierta con `sh config/reconectar-usb.sh SERIAL 3001`. El script espera al teléfono indicado y recrea el túnel tras cada reconexión. Si ADB no está en el PATH, pasa su ruta mediante la variable `ADB`. Si la app ya mostró un error de conexión, usa «Reintentar sesión guardada» cuando el túnel esté disponible.

## Teléfono físico en la LAN

Proporcionar el origen accesible desde el teléfono al ejecutar, por ejemplo sustituyendo SERVIDOR y PUERTO por los valores de la instalación:

```sh
flutter run --dart-define=API_BASE_URL=http://SERVIDOR:PUERTO
```

Debe ser un origen sin `/api`, consultas ni credenciales. Puede ser el proxy web existente o el backend si la instalación ya lo expone de forma autorizada. `localhost` en el teléfono se refiere al propio teléfono. No abrir PostgreSQL a los dispositivos ni cambiar el firewall automáticamente.

HTTP está habilitado solo en Android **debug** para las pruebas LAN. Release requiere HTTPS válido; no se deshabilita la verificación de certificados. iOS, sus permisos LAN y su transporte se validarán en la etapa correspondiente. No se afirma compatibilidad iOS probada.

## Organización

- `lib/app/`: arranque y configuración visual de la aplicación.
- `lib/compartido/conexion/`: transporte HTTP, cookie de sesión y errores de red.
- `lib/modulos/autenticacion/`: llamadas de login, sesión y logout.
- `lib/modulos/conexion/`: pantalla técnica provisional para validar la integración.
- `config/`: ejemplos públicos de configuración, sin secretos.
- `test/`: pruebas del cliente y pantalla inicial.
- `android/` e `ios/`: proyectos nativos de Flutter.

Los módulos futuros se organizan por función; las acciones dependen de permisos efectivos, sin duplicar pantallas por rol.

## Sesiones y límites

En Android, la cookie opaca se guarda cifrada con una clave de Android Keystore, separada por origen del servidor. Al abrir la app, el backend valida la sesión antes de mostrar el dashboard. Cerrar sesión la revoca y borra del dispositivo. Una sesión expirada se descarta. Si falla la conexión, puedes reintentar la sesión guardada. En iOS, la sesión se conserva en memoria durante la ejecución.

No hay reintentos automáticos de escrituras, almacenamiento offline ni sincronización. Wi-Fi sin internet funciona cuando el servidor es accesible por LAN. Sin LAN no se confirma ninguna operación. Tener una API compartida no actualiza automáticamente pantallas abiertas.

```sh
flutter analyze
flutter test
```

## Validación realizada (09/11/2026)

APK debug compilada, instalada y ejecutada en el emulador Android 16. Botón de comprobación probado desde Android: API disponible (401 esperado sin sesión). Identidad PostgreSQL comprobada en lectura: `fastrestaurant_v2_test`, usuario `fastrestaurant_v2_app`. Pendiente: login con credenciales del propietario, teléfono físico y prueba sin WAN. No se modificaron cuentas, permisos ni inventario.

## Login móvil

La entrada principal ahora es `lib/modulos/autenticacion/pantallas/pantalla_login.dart`, con marca reutilizable en `lib/compartido/componentes/logotipo.dart` y temas en `lib/app/aplicacion.dart`. La imagen de presentación es una copia local del recurso web, sin CDN. Diseño de una columna en teléfono y dos columnas desde 900 píxeles lógicos; formulario desplazable al abrir el teclado.

Login real, selector de sucursal cuando lo exige el backend, visibilidad de contraseña, errores y cierre de sesión conservan la API existente. Después del acceso se abre el dashboard móvil con datos reales de la API. Recuperación de contraseña informa que aún no está disponible. La casilla del login recuerda el identificador. En Android la sesión se conserva por separado con almacenamiento cifrado. El selector de tema se conserva durante la ejecución de la app.

La pantalla técnica anterior permanece en `modulos/conexion/` como diagnóstico, fuera de la navegación principal.


## Dashboard y corrección de acceso (09/11/2026)

`lib/modulos/inicio/pantallas/pantalla_dashboard.dart` consulta sesión y `/api/dashboard`, muestra indicadores según permisos actuales, pedidos reales, búsqueda, filtros, paginación, actualización manual y cada 30 segundos mientras la app está activa. No genera operaciones de ejemplo. Un fallo de consulta muestra error sin presentar datos anteriores como actuales. Una sesión expirada devuelve al login.

En teléfonos usa Drawer; desde 1000 píxeles lógicos conserva menú lateral. Las opciones móviles aún no implementadas se muestran deshabilitadas según acceso. El login ahora usa la imagen local como fondo también en teléfonos.

Corrección: GET no envía Content-Type JSON sin cuerpo; los POST envían JSON con longitud explícita, incluido logout. La combinación anterior fallaba en la consulta de sesión mediante el proxy. Se verificaron login, sesión, dashboard y logout contra el backend existente y entrada real desde el emulador Android. Cinco pruebas aprobadas, incluidas adaptación del dashboard a cinco tamaños/orientaciones y ocultación de finanzas sin permiso. No se cambiaron contraseñas, permisos ni inventario. El dispositivo físico y la prueba sin WAN siguen pendientes.

### Ajustes de presentación y navegación

Tarjetas alineadas por fila con alturas compartidas y espacio consistente para títulos/detalles. El contenido tiene controlador de scroll, barra indicadora, margen inferior seguro y admite arrastre de ratón en desarrollo además de gestos táctiles. El perfil a la derecha del tema muestra nombre/roles y abre detalles completos y cierre de sesión; textos largos se abrevian en la cabecera.

Menú equivalente a las opciones actuales de la web: Inicio, Nuevo pedido, Mesas, Pedidos (activos/historial), Inventario (inventario/insumos/proveedores), Descuentos (otorgar), Reportes (financiero/insumos), Usuarios y roles; Configuración también queda preparada. Las opciones sin implementación móvil están deshabilitadas. Se mantienen las condiciones de permisos del menú web y no se conceden accesos nuevos.

Validado en el emulador: desplazamiento hasta el final del dashboard y del menú lateral, perfil y tarjetas. Pruebas comprueban igualdad de bordes por fila y desplazamiento real hasta el estado vacío, además de seis tamaños/orientaciones y permisos financieros.


### Recordar usuario y cerrar menú

El login incluye «Recordar usuario». Guarda solo el identificador en SharedPreferences privado de Android y UserDefaults de iOS mediante un canal nativo acotado, sin paquetes nuevos. Desmarcar elimina la preferencia de usuario. El almacenamiento cifrado de sesión de Android es independiente de esa casilla. La implementación iOS queda pendiente de validación en dispositivo, conforme al orden Android/iOS. En plataformas sin canal disponible el acceso sigue funcionando y se informa si no puede guardarse la preferencia.

En Android, el acceso con Flutter abre Inicio en el visor web, tanto al iniciar sesión como al restaurar una sesión guardada. Inicio y los demás módulos usan la barra lateral de Nuxt. En espacios compactos se abre como diálogo. En pantallas amplias se puede ocultar y recuperar desde la cabecera.

## Inventario en Android

Inventario, Insumos y Proveedores reutilizan las pantallas de Nuxt dentro del visor nativo Android, con la misma sesión que Inicio y los demás módulos. La navegación aplica los permisos de la web. Es necesario mantener el servidor web y su proxy de API disponibles en la LAN. `API_BASE_URL` debe apuntar a ese origen.

Resumen, detalle, ubicaciones, catálogos, recepciones, salidas, historiales y vistas previas conservan permisos, reglas y confirmaciones de la web. Incluye elección de adjuntos y destino de descargas del sistema. Ver [alcance y validación](../docs/inventario_movil_android_v2.md). La integración iOS queda pendiente.

### Configuración local del teléfono por Wi-Fi

Guardar el origen accesible del servidor en `config/telefono-lan.local.json` (excluido de Git), con la clave `API_BASE_URL`. La dirección pertenece a la instalación, no al código fuente. Compilar desde `mobile/`:

```sh
flutter build apk --debug --dart-define-from-file=config/telefono-lan.local.json
```

Instalar la APK resultante sobre la app existente sin desinstalarla. Una vez instalada, el cable puede retirarse: el teléfono y el servidor deben permanecer en la misma LAN, con Nuxt y backend encendidos. Al cambiar del origen USB al origen LAN se requiere iniciar sesión nuevamente, porque las sesiones del dispositivo se separan por origen. Para evitar que cambie la dirección del servidor, reservar su IP mediante DHCP en el router; esa configuración se realiza por instalación. Si cambia, actualizar el archivo local y recompilar. La instalación de desarrollo usa HTTP solo en debug; producción requiere el despliegue HTTPS definido para esa instalación.
