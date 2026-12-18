# Gestión de usuarios · Fase 3

**Rama consolidada.** La 036 productiva se conserva intacta. Los fundamentos, la API y las asignaciones de Usuarios pasan a 037, 038 y 039. Las numeraciones de los ensayos históricos se conservan en sus ramas originales. La API administrativa queda fuera del servidor comercial.

## Operaciones

Todas las rutas parten de `/api/administracion/usuarios/:id`. Las escrituras requieren cookie de sesión, cuerpo JSON y `X-FastRestaurant-Request: 1`.

| Método y ruta | Permiso | Operación |
| --- | --- | --- |
| GET `/acceso` | `usuarios.ver` | Consulta la ficha, versión, roles y estado de preparación en la sucursal de la sesión. |
| PUT `/roles` | `usuarios.asignar` | Reemplaza el conjunto de roles de esa sucursal. Reactiva asignaciones históricas y desactiva las que salen del conjunto. |
| DELETE `/acceso` | `usuarios.asignar` | Retira todos los roles de esa sucursal y revoca las sesiones correspondientes. |
| POST `/preparar-activacion` | `usuarios.cambiar_estado` | Marca un alta pendiente con una asignación vigente para acceder al inicio. Conserva la cuenta inactiva. |
| POST `/desactivar` | `usuarios.cambiar_estado` | Inactiva la cuenta y revoca las sesiones de la sucursal. Requiere que no haya asignaciones activas en otra sucursal. |

La sucursal la determina la sesión. Se puede asignar una sucursal a una cuenta preparada allí o restablecer una asignación histórica de esa sucursal. Incorporar cuentas de otras sucursales sin vínculo previo requiere definir un flujo de autorización entre ámbitos. La consulta por ID de acceso incluye el vínculo histórico de la sucursal para poder restablecerlo.

Para asignar roles, enviar la versión devuelta por la consulta y los identificadores de los roles vigentes. Enviar solo la versión en las demás escrituras.

```json
{
  "version": "2026-12-17 18:00:00.123456+00",
  "roles": ["00000000-0000-4000-8000-000000000001"]
}
```

La respuesta `200` incluye la nueva versión y los roles de la sucursal. El servidor devuelve `409` si la ficha cambió o la operación quitaría el último acceso administrativo válido.

## Garantías y alcance

- El servidor comprueba la sesión y PostgreSQL vuelve a verificar sesión, empresa, sucursal y permiso. Un usuario no puede administrar sus propias asignaciones. Para delegar un rol debe tener cada permiso del rol en esa sucursal. Delegar roles con permisos `usuarios.*` también exige `usuarios.cambiar_estado`.
- La protección del último acceso considera una cuenta activa, una credencial con formato admitido y los permisos efectivos `dashboard.ver`, `usuarios.ver`, `usuarios.asignar` y `usuarios.cambiar_estado`. Un bloqueo transaccional por empresa ordena las operaciones concurrentes. Se revalida la autorización tras adquirir el bloqueo y se comprueba el acceso restante antes de confirmar. Las operaciones privilegiadas de esta etapa exigen `READ COMMITTED` para volver a leer después de esperas.
- Las asignaciones retiradas quedan inactivas. El cambio de roles, la preparación o desactivación, las revocaciones asociadas y la auditoría se confirman en la misma transacción. La Fase 3 conserva el disparador de auditoría existente. Registra el cambio de preparación mediante la actualización auditada de la ficha y el motivo `usuarios.preparar_activacion`.
- El disparador de inserción de sesión del rol habitual toma un bloqueo compartido sobre la ficha y vuelve a comprobar `dashboard.ver`. Si el retiro gana la carrera, la apertura se rechaza. Si la apertura gana, el retiro espera y luego revoca la sesión recién creada en esa sucursal. Las solicitudes ya autorizadas y en ejecución conservan el comportamiento de sus operaciones existentes.
- La cuenta nueva permanece inactiva aun después de prepararla. El acceso efectivo, la revocación independiente y el restablecimiento quedan para Fase 4. Antes de una futura reactivación se deben invalidar también las sesiones históricas de la cuenta que correspondan y revalidar roles, ámbito y credencial. El catálogo de roles y permisos conserva sus reglas actuales.
- La Fase 3 no habilita ni cambia la conexión administrativa real. Sigue pendiente la validación de TLS con certificados verificados indicada en la [Fase 2](gestion_usuarios_fase_2_v2.md).

## Ensayo

```sh
node database/postgresql/production/user-administration-rehearsal.mjs \
  --solo-cluster-temporal /ruta/postgresql18/bin --fase-3
```

La opción agrega la 038 al ensayo anterior. Utiliza una instancia temporal y roles, usuarios y sesiones sintéticos. Comprueba permisos y alcance, autoelevación, control de versión, retiro y desactivación, concurrencia, rollback y auditoría. La instancia se detiene al terminar.
