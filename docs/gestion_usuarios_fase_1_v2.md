# Gestión de Usuarios, Fase 1

**Rama consolidada.** La 036 productiva se conserva intacta. Los fundamentos, la API y las asignaciones de Usuarios pasan a 037, 038 y 039. Las numeraciones de los ensayos históricos se conservan en sus ramas originales. La API administrativa queda fuera del servidor comercial.

La candidata es [037_fundamentos_gestion_usuarios.sql](../database/postgresql/migrations/037_fundamentos_gestion_usuarios.sql). La versión anterior es la 035. La fase prepara permisos, integridad de identificadores y un control de acceso de solo lectura. El [servicio de acceso](../backend/src/services/user-administration-access.js) recibe un cliente de PostgreSQL explícito. Ninguna ruta lo invoca y todavía no existe un pool administrativo en ejecución.

## Qué prepara la migración

- Registra los ocho códigos administrativos en el catálogo y en los permisos de las empresas existentes. La migración no añade filas a roles_permisos. Una empresa nueva requerirá registrar estos códigos mediante un flujo autorizado de aprovisionamiento.
- Crea un registro único global de identificadores con lower() de PostgreSQL. El login actual busca por nombre o correo, sin selector de empresa previo. El registro identifica colisiones entre ambos campos y entre empresas. Un usuario puede usar el mismo valor en ambos campos, y puede omitir el correo con NULL. Una cuenta inactiva conserva sus identificadores. Las ediciones de nombre o correo actualizan el registro en la misma transacción que el perfil.
- Bloquea temporalmente las escrituras sobre usuarios mientras verifica y carga los identificadores existentes. Una colisión o un identificador fuera de la forma esperada aborta la migración, sin modificar las cuentas. La comprobación usa el mismo lower() que el login. En la fase de formularios, un correo vacío se representará como NULL y se usarán las comparaciones de PostgreSQL como árbitro de unicidad. Se deben revisar en el entorno autorizado los espacios Unicode y el comportamiento de la intercalación antes de habilitar nuevas altas.
- Incorpora una función de autorización que revalida el token original, la expiración y revocación de sesión, la empresa activa y el permiso efectivo en la sucursal de esa sesión. La función devuelve solo identificadores de contexto. Una sesión de otra sucursal o un permiso ajeno al catálogo administrativo se rechazan. Por ahora cada autorización corresponde a la sucursal de la sesión.

## Límites de privilegios

En el perfil de producción, una conexión dedicada llamada fastrestaurant_v2_users_api debe existir previamente con LOGIN y sin membresías ni capacidades administrativas. El aprovisionamiento y sus credenciales requieren aprobación separada. La candidata comprueba atributos, propietarios y privilegios preexistentes. Una cuenta que ya tenga acceso a tablas, secuencias o rutinas de aplicación queda rechazada. La migración solo agrega CONNECT, USAGE en el esquema y EXECUTE sobre el control de autorización de solo lectura. En dev y test no habilita la conexión dedicada.

El propietario de las dos funciones es el ejecutor de migraciones autorizado, fastrestaurant_v2_owner en producción. Es un propietario sin LOGIN directo en ese perfil y posee más privilegios que la conexión administrativa. Por eso ambos cuerpos usan SQL estático, objetos de aplicación calificados y search_path con pg_catalog y pg_temp al final. La función del disparador verifica su origen y carece de EXECUTE para la conexión administrativa. Ambas funciones revocan EXECUTE de PUBLIC dentro de la misma migración transaccional. El rol habitual no obtiene nuevos permisos de escritura. El rol de respaldo conserva lectura de las tablas nuevas en producción. [Guía de PostgreSQL 18 para funciones SECURITY DEFINER](https://www.postgresql.org/docs/18/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY).

El token viaja como parámetro enlazado al control de acceso y se resume en PostgreSQL. Antes de conectar el pool administrativo, comprobar transporte seguro o socket local autorizado y que el driver, los intermediarios y PostgreSQL no registren su valor ni parámetros sensibles. La aplicación oculta los detalles del error del controlador de base. La verificación de acceso actual no autoriza una escritura posterior por sí sola. Una futura operación deberá revalidar y aplicar sus controles de concurrencia dentro de la transacción que modifica los datos.

La 035 y sus comprobaciones de auditoría permanecen intactas. Quedan para fases posteriores la delegación, la protección del último administrador, las credenciales temporales y la vía auditada para revocar sesiones de terceros. La candidata no concede autoridad para cambiar usuarios ni sesiones.

## Validación propuesta antes de aplicar

1. Revisar los objetos y las ACL esperadas y preparar una copia aislada PostgreSQL 18 con la 035. Verificar la identidad del ejecutor y del propietario. En el ensayo productivo, aprovisionar la conexión dedicada sin acceso a objetos de aplicación previo a la 036. Verificar en el ejecutor productivo que la huella anterior sigue intacta y la nueva incluye las ACL de las funciones y de las tablas nuevas.
2. Probar preexistencia de correos vacíos, espacios, mayúsculas y colisiones entre nombre de usuario y correo, incluida la colisión entre empresas. Confirmar que el fallo no deja tablas parciales. Probar alias iguales del mismo usuario, correo nulo y dos transacciones que intentan registrar el mismo identificador.
3. Probar el rol habitual, PUBLIC y una conexión ajena contra ambas funciones y tablas nuevas. Con la conexión dedicada, usar sesiones vigentes, expiradas, revocadas, de otra sucursal y sin permiso. Verificar que solo se devuelva contexto autorizado. Probar que construir tablas temporales o cambiar el search_path de la sesión no desvía las consultas.
4. Verificar que el login ordinario y su revocación conservan el comportamiento anterior. Confirmar que no cambian usuarios, sesiones ni asignaciones y que las auditorías nuevas no contienen secretos. Revisar el impacto del bloqueo de escritura durante la carga del registro.
5. Presentar resultados del ensayo, incluida la compatibilidad con la huella de seguridad productiva y el aprovisionamiento del rol. Aplicar en test o dev requiere aprobación explícita del destino. La producción queda fuera de esta fase.

## Resultado del ensayo aislado en PostgreSQL 18.4

El [ensayo automatizado](../database/postgresql/production/user-administration-rehearsal.mjs) creó su propio clúster en un puerto efímero de loopback, sin socket Unix compartido y con credenciales aleatorias de prueba. Verificó físicamente el directorio de datos antes de crear las bases sintéticas. La base temporal que usa el nombre histórico de test solo sirve para aplicar 001–034 con las condiciones exigidas por esas migraciones. El candidato productivo se instaló en otra base del mismo clúster desechable. Las bases habituales del restaurante quedaron fuera del ensayo.

| Escenario | Resultado |
| --- | --- |
| Migraciones 001–034 | Aplicadas individualmente. El catálogo resultante coincidió con la huella del artefacto 034. |
| Perfil 035 | Aplicado sobre la línea base y verificado por el ejecutor de producción en el clúster desechable. |
| Migración 036 e historial anterior | Aplicada y verificada por el mismo ejecutor. Se conservó el historial anterior y Git confirmó que los archivos 001–035 no cambiaron. |
| Privilegios del rol habitual | Coincidieron los privilegios efectivos anteriores sobre relaciones, columnas, secuencias y rutinas públicas. El rol habitual carece de acceso a los objetos nuevos. |
| Funciones privilegiadas | Propietario de producto, SECURITY DEFINER y search_path fijo en ambas funciones. PUBLIC carece de EXECUTE. El rol habitual y otro rol de prueba recibieron 42501 al llamar a la autorización. |
| Conexión administrativa | Solo CONNECT, USAGE y EXECUTE sobre la función de autorización en los objetos públicos. Sin membresías, creación de objetos, acceso directo a tablas o secuencias ni permiso para invocar el disparador. En llamadas reales se rechazaron la lectura de hashes y las escrituras directas. |
| Sesión vigente | Con el permiso efectivo solicitado, devuelve solo sesión, empresa, sucursal y actor. |
| Sesión vencida | Rechazo 42501. |
| Sesión revocada | Rechazo 42501. |
| Permisos y credenciales inválidos | Rechazo para un usuario sin permiso, un permiso de otra operación, un código fuera del catálogo, un token desconocido y el intento de usar su hash como token. |
| Empresas y sucursales | No permite consultar otra empresa ni otra sucursal. Un actor asignado a dos sucursales pudo autorizar cada una con su sesión correspondiente. |
| Duplicado concurrente | Una transacción esperó a la otra. Tras el commit de la primera, la segunda recibió 23505. Quedó una sola reserva. |
| Cruces nombre y correo | Rechazo de nombre contra correo, correo contra nombre y nombre contra nombre, también entre empresas. Se probó el cambio de mayúsculas. |
| Correo opcional | NULL admitido. El mismo alias en ambos campos de un usuario genera una sola reserva. |
| Colisión histórica | El ejecutor rechazó la carga y revirtió el DDL, la carga de permisos y el registro de migración. La verificación posterior siguió mostrando solo la 035. |
| Bloqueo y atomicidad de carga | Una escritura concurrente sobre usuarios quedó bloqueada. Otra conexión no pudo ver el registro antes de confirmar la transacción. Tras revertir el ensayo, se desbloqueó la escritura y también se revirtió. |
| Registros y errores | Con registro de sentencias activado y el registro de valores de parámetros deshabilitado, se comprobaron llamadas y errores en la bitácora sin coincidencias con los secretos sintéticos rastreados. El error de autorización solo comunicó el mensaje genérico. |

La corrida final usó el puerto **56817** y el directorio temporal **fr-usuarios-036-m3Diyq**. PostgreSQL se detuvo con parada rápida y espera de salida. El directorio quedó disponible para revisión local. Los ensayos previos también se detuvieron. Pasaron adicionalmente las 12 pruebas automatizadas de integridad y del servicio administrativo.

### Implicación de la unicidad global

El login aún recibe un identificador sin pedir primero la empresa. Con unicidad global, dos restaurantes en empresas distintas no pueden usar ambos, por ejemplo, el nombre de acceso «cajero1». Un correo también queda reservado frente al nombre de otra cuenta. La regla evita resultados ambiguos y conserva las reservas de cuentas inactivas para que la reactivación no genere conflictos. Si se necesita reutilizar nombres entre empresas, el flujo de login tendría que resolver la empresa antes de buscar la cuenta. Eso cambiaría el contrato de autenticación y requeriría revisar web, Android y la recuperación de acceso.

La protección de la bitácora depende de la configuración efectiva del entorno. Antes de conectar un cliente administrativo, repetir el control de valores de parámetros y errores en el destino autorizado. Este ensayo no habilita endpoints ni aplica la 036 a DEV, TEST o producción.
