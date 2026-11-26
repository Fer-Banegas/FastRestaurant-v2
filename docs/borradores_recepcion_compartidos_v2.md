# Borradores privados de recepción entre dispositivos

Autorización del propietario: continuar una recepción iniciada en tablet desde teléfono o escritorio con la misma cuenta, sin requerir actualización visual en tiempo real. Solo en línea contra la API compartida y la base autorizada de test. No implementa autonomía offline ni sincronización de existencias del cliente.

## Persistencia y privacidad

Migración aditiva `019_borradores_recepcion_compartidos.sql`, aplicada primero en test y promovida idéntica a dev, sin copiar datos ni permisos. La capacidad operativa permanece limitada a test como las recepciones existentes. Clave del borrador: empresa, sucursal, usuario y ubicación. Estos tres primeros valores proceden exclusivamente de la sesión autenticada. API protegida por `inventario.ver` e `inventario.recibir`; se vuelven a comprobar permisos vigentes, identidad de base y pertenencia de la ubicación/insumos en el repositorio. No hay concesiones nuevas.

- `GET /api/inventario/borradores-recepcion`: avisos de cargas pendientes de la cuenta actual.
- `GET /api/inventario/borradores-recepcion/:ubicacion`: recuperar borrador y versión.
- `PUT /api/inventario/borradores-recepcion/:ubicacion`: guardar con versión esperada, intención explícita y JSON limitado a 11 MB; máximo 30 filas y adjunto dentro del límite ya existente de 7 MB.

Solo se guardan campos permitidos de recepción, productos y proveedor; no se admiten credenciales ni objetos arbitrarios. El borrador no crea recepción, lote, producto, movimiento ni saldo. El adjunto permanece privado bajo los mismos controles. Las validaciones completas de negocio se ejecutan al confirmar; un borrador admite campos incompletos.

## Recuperación y concurrencia

El formulario consulta el servidor antes de habilitar la edición; la versión remota prevalece sobre la copia local. Un borrador local anterior se importa automáticamente solo si todavía no existe registro remoto para esa cuenta/ubicación. Una versión remota vacía/finalizada impide resucitar una copia local obsoleta.

Las ediciones se guardan con una espera breve de 450 ms y solicitudes serializadas. El estado informa si está guardando, si el servidor confirmó el guardado o si hubo un error. Al cerrar mediante el botón del formulario se espera al guardado. Cerrar forzosamente el navegador o cortar la LAN antes de que termine la solicitud puede impedir guardar la última edición; la interfaz no afirma éxito sin confirmación.

La versión UUID esperada y el bloqueo transaccional evitan que otro dispositivo sobrescriba silenciosamente cambios más recientes. En conflicto se bloquea la edición y se ofrece cargar la versión del servidor, conservando los datos locales hasta que se elige esa acción. No se fusionan filas automáticamente. No se cambian contenidos de una pantalla abierta en segundo plano: se recuperan al abrir la misma carga, según lo solicitado.

Desde el 22/11/2026, por decisión del propietario y migración 021, los borradores no se eliminan por inactividad. Se conservan hasta confirmar o descartar expresamente. No hay autonomía offline.

## Confirmación única

Cada borrador conserva una clave de operación mientras está activo. Al confirmar, la recepción comprueba la versión y la clave bajo bloqueo en la misma transacción que crea los movimientos. Una recepción ya confirmada devuelve su resultado idempotente; otro contenido con esa clave se rechaza. Al confirmar correctamente se vacía el borrador y cambia su versión en esa misma transacción. Se evita así que un dispositivo con una pantalla antigua vuelva a generar la recepción. Las rutas históricas sin borrador mantienen su validación e idempotencia existentes.

## Verificación

- Prueba PostgreSQL en test con rollback: recuperación, lectura desde otra sesión lógica, permisos/ámbito, versión obsoleta, ubicación ajena, vencimiento, confirmación y reintento sin duplicados.
- Pruebas del cliente: dos dispositivos, no renovación al abrir, conflicto y recarga, bloqueo de resurrección de copia finalizada, error de red y reintento de la versión pendiente.
- Build Nuxt y equivalencia de catálogo/historial de test/dev mediante el ejecutor oficial.

No se guardan pedidos ni se amplían flujos de rebajas, traslados o producción por esta función. Las pruebas de base terminan con rollback; no cargan inventario del propietario.

## Comprobación de carga ya finalizada

Antes de abrir la revisión y antes del POST de confirmación, el cliente comprueba el estado de la operación original en el servidor. La consulta queda limitada a empresa, sucursal y usuario, incluso si ya existe un borrador nuevo en la misma ubicación. Una carga terminada bloquea ediciones/guardados y abre un diálogo informativo «Esta carga ya terminó»; «Cerrar» regresa al origen del formulario y descarta la copia local obsoleta. El rechazo de un autosave atrasado también identifica este caso. Si la confirmación compite con otro dispositivo, la respuesta idempotente tampoco habilita una segunda recepción y se muestra el mismo cierre informativo.

La recuperación también restaura el valor interno del selector de proveedor común, además del nombre visible, para que la validación permita revisar en tablet/móvil/escritorio sin volver a seleccionar un proveedor ya fijado. Pruebas específicas cubren finalización entre revisión/confirmación, guardado atrasado, nueva operación posterior y validación del proveedor recuperado.

## Aclaración vigente del propietario: caducidad aislada

El 22/11/2026 el propietario confirmó que sí desea dos horas de inactividad para borradores. La migración 022 sustituye la política sin caducidad de 021, sin modificar migraciones aplicadas. Cada edición confirmada renueva dos horas; abrir el formulario o reenviar contenido idéntico no lo renueva. Al vencer se vacía únicamente el contenido temporal y se conserva el control de versión; no se eliminan ingresos confirmados, existencias, movimientos, fichas, recetas ni pedidos registrados. La pantalla consulta el servidor al vencer para no descartar una versión renovada desde otro dispositivo. Una copia antigua no puede volver a guardar ni confirmar un borrador vencido. El descarte se aplica al acceder al borrador; sin clientes conectados no se ejecuta una tarea programada.

Pruebas PostgreSQL con ROLLBACK comparan las huellas de quince tablas persistentes antes y después de vencer borradores de ambos flujos: idénticas.
