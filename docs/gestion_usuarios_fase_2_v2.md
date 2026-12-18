# Gestión de usuarios · Fase 2

**Rama consolidada.** La 036 productiva se conserva intacta. Los fundamentos, la API y las asignaciones de Usuarios pasan a 037, 038 y 039. Las numeraciones de los ensayos históricos se conservan en sus ramas originales. La API administrativa queda fuera del servidor comercial.

La API consulta cuentas reales de la empresa y sucursal de la sesión. Una cuenta nueva queda preparada en esa sucursal, inactiva y sin roles. El marcador requerido por la columna de contraseña es incompatible con el verificador scrypt. La activación y la entrega de credenciales tienen su propio flujo en fases posteriores.

## Contrato HTTP

Todas las rutas llevan el prefijo `/api/administracion` y requieren la cookie de sesión vigente. POST y PATCH también requieren JSON y el encabezado `X-FastRestaurant-Request: 1`. La sucursal viene de la sesión y no se puede indicar en el cuerpo.

| Método y ruta | Permiso | Respuesta |
| --- | --- | --- |
| GET `/usuarios?pagina=1` | `usuarios.ver` | `200`, objeto con `usuarios`, `pagina` y `hay_mas`. Hasta 25 fichas por página. |
| GET `/usuarios/:id` | `usuarios.ver` | `200`, ficha. |
| GET `/roles` | `usuarios.ver` | `200`, roles activos de la empresa cuyos permisos tiene el actor en su sucursal. |
| GET `/sucursales` | `usuarios.ver` | `200`, arreglo con la sucursal activa de la sesión. |
| POST `/usuarios` | `usuarios.crear` | `201`, ficha del alta inactiva. |
| PATCH `/usuarios/:id` | `usuarios.editar` | `200`, ficha actualizada. |

Ejemplo de cuerpo de alta.

```json
{"nombre_usuario":"personal.ejemplo","nombre_completo":"Persona de ejemplo"}
```

Ejemplo de respuesta `201`.

```json
{
  "id": "00000000-0000-4000-8000-000000000001",
  "nombre_usuario": "personal.ejemplo",
  "nombre_completo": "Persona de ejemplo",
  "correo": null,
  "telefono": null,
  "activo": false,
  "pendiente_alta": true,
  "version": "2026-12-17 18:00:00.123456+00"
}
```

Ejemplo de edición parcial. Enviar el valor exacto de `version` obtenido de la ficha. Un dato omitido se conserva y un `null` explícito borra correo o teléfono. Los identificadores solo se pueden modificar durante el alta pendiente. Una ficha con asignaciones activas en otras sucursales puede ser visible, pero su edición queda fuera del alcance de una sola sucursal.

```json
{"version":"2026-12-17 18:00:00.123456+00","correo":"personal@ejemplo.invalid"}
```

La API responde `400` ante datos inválidos, `401` ante falta de sesión HTTP, `403` ante permiso o ámbito insuficiente, `404` para fichas invisibles, `409` para duplicados o revisiones obsoletas y `503` cuando el acceso administrativo no está disponible. Los conflictos no revelan cuál empresa o cuenta posee el identificador.

## Aislamiento, datos y auditoría

La ruta llama al controlador, el controlador extrae el contexto de sesión y el servicio valida la forma de la solicitud. El repositorio envía parámetros enlazados al rol administrativo dedicado. Cada función SQL vuelve a validar el token, la empresa, la sucursal y el permiso mediante la puerta de la 036.

La migración 037 crea `usuarios_pendientes_alta` y dos funciones privilegiadas con propietario DDL del perfil 035, `search_path` fijo y ejecución explícita para la conexión administrativa. Las funciones auxiliares carecen de acceso público. La conexión administrativa no recibe permisos directos de escritura. La 036 conserva la unicidad de nombres y correos en conjunto, incluso entre empresas. El garante concurrente es la restricción de PostgreSQL, comprobada desde dos conexiones.

La escritura de perfil, la reserva de identificadores, la asociación de alta y la auditoría llevan la misma transacción. El disparador existente registra actor, sesión y motivo, y aplica el filtrado de datos sensibles. El detalle de errores de PostgreSQL se mantiene fuera de HTTP.

Antes de habilitar el perfil real, revisar el aprovisionamiento del rol, TLS con certificado verificable y la política de registros de PostgreSQL. El backend requiere `DB_USERS_ADMIN_PASSWORD` como secreto privado y solo abre la conexión dedicada con el nombre de base del perfil productivo. En la conexión administrativa, verificar `log_parameter_max_length=0` y `log_parameter_max_length_on_error=0`. [Parámetros de registro de PostgreSQL 18](https://www.postgresql.org/docs/18/runtime-config-logging.html).

## Ensayo y dependencias

Desde la raíz, con dependencias instaladas.

```sh
node database/postgresql/production/user-administration-rehearsal.mjs \
  --solo-cluster-temporal /ruta/postgresql18/bin --fase-2
```

El ensayo crea una instancia local temporal, instala 001 a 037, verifica el perfil de privilegios y ejercita las rutas HTTP con usuarios sintéticos. El middleware HTTP real consulta la sesión y sus permisos mediante el rol habitual del clúster temporal. El repositorio administrativo usa otra conexión del mismo clúster para volver a comprobar autorización y ámbito en PostgreSQL. La prueba inspecciona la bitácora y detiene la instancia.

Quedan pendientes la asignación efectiva de roles y sucursales, la activación, la protección del último administrador, las contraseñas temporales y su cambio obligatorio, el restablecimiento, la revocación y la interfaz. Los cambios de ámbito de fases posteriores deben coordinarse con el bloqueo de la ficha, incluyendo reactivaciones de asignaciones existentes. También queda pendiente validar la conexión administrativa con TLS en un entorno aislado con el perfil de instalación.
