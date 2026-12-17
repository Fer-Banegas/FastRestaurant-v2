// El único consumidor previsto es un repositorio con cliente administrativo dedicado.
// La función SQL vuelve a comprobar sesión, sucursal y permiso. Aquí no se abre una conexión.
export const permisosGestionUsuarios = Object.freeze({
  consultar: 'usuarios.ver',
  crear: 'usuarios.crear',
  editar: 'usuarios.editar',
  asignar: 'usuarios.asignar',
  cambiarEstado: 'usuarios.cambiar_estado',
  restablecerCredencial: 'usuarios.restablecer_credencial',
  revocarSesiones: 'usuarios.revocar_sesiones',
  consultarAuditoria: 'usuarios.ver_auditoria',
});

const formatoToken = /^[0-9a-f]{64}$/;
const formatoSucursal = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function autorizarGestionUsuarios(cliente, token, sucursal, accion) {
  if (typeof accion !== 'string' || !Object.hasOwn(permisosGestionUsuarios, accion)
      || typeof token !== 'string' || token.length !== 64 || !formatoToken.test(token)
      || typeof sucursal !== 'string' || sucursal.length !== 36 || !formatoSucursal.test(sucursal)) {
    return null;
  }

  const permiso = permisosGestionUsuarios[accion];
  try {
    const { rows } = await cliente.query(
      'SELECT sesion_id, empresa_id, sucursal_id, usuario_id FROM public.autorizar_gestion_usuarios($1, $2, $3)',
      [token, sucursal, permiso],
    );
    return rows.length === 1 ? rows[0] : null;
  } catch (error) {
    if (error?.code === '42501') {
      return null;
    }
    // La causa del cliente puede incluir parámetros. No se propaga hacia registros ni respuestas HTTP.
    throw new Error('No se pudo verificar el acceso administrativo.');
  }
}
