# Seguridad PostgreSQL de producción · Etapa 2B

El perfil se instala mediante el aprovisionador de roles y la migración común 035. La línea base y su manifiesto siguen en 034. El historial registra una instalación de línea base y, por separado, la ejecución real de 035. La rama de DEV/TEST en 035 conserva su perfil actual cuando el ejecutor histórico es el autorizado.

## Matriz de permisos efectivos

| Objeto | Propietario y migrador | Backend | Respaldo | Auditor |
| --- | --- | --- | --- | --- |
| Base y esquema `public` | Propietario sin LOGIN. El migrador inicia sesión y asume explícitamente al propietario durante el mantenimiento. | CONNECT y USAGE | CONNECT y USAGE | USAGE para el trigger, sin LOGIN |
| Tablas operativas | DDL y mantenimiento como propietario | SELECT, INSERT y UPDATE según las listas por tabla de 035. DELETE solo en `insumos_proveedores`. | SELECT | Sin acceso general |
| `usuarios` | Mantenimiento | SELECT de identidad, estado y hash para autenticar | SELECT | SELECT de id, empresa y estado |
| `sesiones_usuario` | Mantenimiento | SELECT de campos de autenticación, INSERT de sesión y UPDATE de revocación | SELECT | SELECT de identidad, ámbito, expiración y revocación |
| `usuarios_sucursales_roles` | Mantenimiento | SELECT | SELECT | SELECT de empresa, sucursal, usuario y estado |
| `existencias` | Mantenimiento | SELECT, INSERT y UPDATE limitado a cantidad, cantidad reservada y versión | SELECT | Sin acceso |
| `movimientos_caja`, `movimientos_inventario` y eventos operativos | Mantenimiento | SELECT e INSERT según 035 | SELECT | Sin acceso |
| `auditoria_eventos` | Mantenimiento | SELECT de metadatos mínimos | SELECT | INSERT desde el trigger |
| `schema_baseline`, `schema_migrations` | Escritura y verificación desde el ejecutor | Sin acceso | SELECT | Sin acceso |
| Vista `v_saldos_cuentas` | Mantenimiento | SELECT | SELECT | Sin acceso |
| Secuencias | Mantenimiento | Sin privilegios directos | SELECT | Sin acceso |
| Funciones y triggers | DDL como propietario | EXECUTE en `usuario_tiene_permiso` y `lote_inventario_vencido`. Los triggers existentes se ejecutan al escribir. | Sin EXECUTE sobre funciones de aplicación | Propiedad de `auditar_cambio` y EXECUTE en `limpiar_auditoria` |

La [migración 035](../migrations/035_seguridad_productiva.sql) contiene la matriz completa por nombre de objeto y columna. Se retiran los privilegios de PUBLIC sobre la base, el esquema, las tablas, las secuencias y las funciones de aplicación existentes. Se retira el EXECUTE predeterminado de PUBLIC para funciones nuevas del propietario. Las tablas y secuencias futuras creadas por el propietario en `public` conceden SELECT a respaldo. Cada migración debe declarar explícitamente el acceso operativo requerido y conservar el modelo de propiedad y membresías.

El trigger de auditoría usa SECURITY DEFINER con propietario dedicado, referencias calificadas y `search_path=pg_catalog,pg_temp`. Verifica el origen del trigger, la cuenta activa y el ámbito del actor. Cuando se proporciona una sesión, verifica su vínculo, vigencia y revocación. La falla de auditoría aborta la escritura en la misma transacción. El backend conserva la responsabilidad de establecer el contexto desde una sesión autenticada. Los parámetros de contexto de PostgreSQL son valores establecidos por la conexión, de modo que proteger la credencial y evitar ejecución SQL arbitraria resulta indispensable. Las rutas heredadas sin identificador de sesión siguen dependiendo de la validación del actor y su ámbito. Los administradores de PostgreSQL y del servidor conservan control privilegiado.

## Instalación autorizada

1. Usar una instancia PostgreSQL 18 dedicada, una base vacía `fastrestaurant_v2_prod` y el OID comprobado mediante el canal administrativo. Restringir en `pg_hba.conf` el acceso a la base y las identidades esperadas, con SCRAM y loopback. Revisar el acceso de esas identidades a otras bases de la instancia.
2. Configurar `FR_SECURITY_HOST`, `FR_SECURITY_PORT`, `FR_SECURITY_DATABASE`, `FR_SECURITY_DATABASE_OID`, `FR_SECURITY_ADMIN` y `FR_SECURITY_PASSWORD` en el proceso privado autorizado. Ejecutar `node database/postgresql/production/roles.mjs --approved-empty-production`. El aprovisionador verifica destino, versión, identidad, OID, ausencia de objetos y ausencia de los roles antes de conceder permisos en una transacción. Gestionar las credenciales individuales mediante el canal administrativo protegido. Guardar la del migrador aparte de la identidad de ejecución.
3. Con la aplicación detenida, configurar el perfil de migraciones y la huella aprobada según el [procedimiento de la línea base](README.md). Ejecutar `migrate.mjs install`, `migrate.mjs apply` y `migrate.mjs verify` con el directorio de la línea base verificada. El ejecutor valida identidad, catálogo, historial y secuencia. Desde 035 conserva también huellas de propiedad y privilegios y comprueba la deriva antes de aplicar cambios. Llevar los cambios legítimos de ACL en SQL versionado.
4. Ejecutar `pg_dump` con el login de respaldo y proteger el archivo como dato comercial, incluidos los hashes de autenticación. Probar `pg_restore` en una base aislada previamente autorizada. Los roles globales y la política de acceso de la base deben aprovisionarse y verificarse por separado. Confirmar propietarios y ACL de objetos restaurados y comparar estructura, historial y datos antes de aceptar el respaldo.

## Ensayo Windows · Etapa 2C pendiente

Tras autorización específica, usar una sesión de Windows sin privilegios administrativos con Node 24, dependencias del backend y binarios PostgreSQL 18 accesibles. Confirmar que el puerto 55434 está libre y que el directorio temporal es privado. El ensayo abre exclusivamente loopback, crea identidades efímeras y elimina su directorio después de detener su instancia. En caso de interrupción, localizar el directorio y detener su propia instancia con `pg_ctl -D` antes de limpiarlo.

```powershell
node --test database/postgresql/production/integrity.test.mjs
node database/postgresql/production/security-rehearsal.mjs --approved-disposable-2b 'RUTA_A_POSTGRESQL_18_BIN' 'database/postgresql/production/baseline-034' '8aa0411a045e673af029fbcd9abf8156bba01644aab9edef12f284476cd33fe4'
```

Registrar versiones, resultados, salida de limpieza y `Get-FileHash -Algorithm SHA256` del manifiesto. El ensayo macOS cubrió autenticación y sesión contra SQL real, una escritura de mesas auditada, negativas de acceso, rollback de auditoría, deriva PUBLIC, una 036 sintética y respaldo/restauración. La cobertura funcional completa del backend queda pendiente.

## Riesgos abiertos

- Algunas consultas usan `FOR UPDATE` o `FOR SHARE` sobre lotes o catálogos de caja que solo necesitan consultar y bloquear. PostgreSQL requiere UPDATE para esos bloqueos. Diseñar funciones estrechas de bloqueo y validación por ámbito antes de habilitar esos flujos. Validar también privilegios de consultas dinámicas, triggers y trabajos en segundo plano a través de cada API.
- La cuenta operativa accede a hashes necesarios para la autenticación y datos de distintas sucursales mediante una misma conexión. La autorización de empresa y sucursal sigue dependiendo del backend y necesita pruebas integrales. Revisar el contexto de auditoría de las tareas sin sesión.
- La cuenta de respaldo puede leer tablas sensibles. El cifrado, retención, custodia externa, administración de credenciales y ensayo de recuperación comercial requieren sus propios controles.
