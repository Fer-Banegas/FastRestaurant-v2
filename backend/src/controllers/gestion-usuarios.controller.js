import { readToken } from '../middleware/auth.js';

const respuestasError = new Map([
  ['22023', [400, 'Los datos administrativos no son válidos o el campo no se puede editar.']],
  ['42501', [403, 'No tienes permiso para esta operación.']],
  ['P0002', [404, 'Usuario no disponible.']],
  ['23505', [409, 'El nombre de usuario o correo ya está registrado.']],
  ['P0038', [409, 'Debe quedar un acceso administrativo válido en esta sucursal.']],
  ['40001', [409, 'La ficha cambió. Vuelve a consultarla antes de guardar.']],
]);

export function crearControladorGestionUsuarios(servicio) {
  function responder(estado, operar) {
    return async (solicitud, respuesta) => {
      const contexto = { token: readToken(solicitud), sucursal: solicitud.session.branch.id };
      try {
        const resultado = await operar(contexto, solicitud);
        return respuesta.status(estado).json(resultado);
      } catch (error) {
        // Nunca se devuelven detalles de PostgreSQL ni datos enlazados a sus sentencias.
        const [codigo, mensaje] = respuestasError.get(error?.code)
          ?? [503, 'La gestión de usuarios no está disponible en este momento.'];
        return respuesta.status(codigo).json({ message: mensaje });
      }
    };
  }

  function modificarAcceso(operacion) {
    return responder(200, (contexto, solicitud) => {
      return servicio.modificarAcceso(contexto, solicitud.params.id, operacion, solicitud.body);
    });
  }

  return {
    consultarAcceso: responder(200, (contexto, solicitud) => servicio.consultarAcceso(contexto, solicitud.params.id)),
    asignarRoles: modificarAcceso('asignar_roles'),
    retirarSucursal: modificarAcceso('retirar_sucursal'),
    prepararActivacion: modificarAcceso('preparar_activacion'),
    desactivar: modificarAcceso('desactivar'),
    listar: responder(200, (contexto, solicitud) => servicio.consultar(contexto, 'lista', null, solicitud.query.pagina)),
    detalle: responder(200, (contexto, solicitud) => servicio.consultar(contexto, 'detalle', solicitud.params.id)),
    roles: responder(200, contexto => servicio.consultar(contexto, 'roles')),
    sucursales: responder(200, contexto => servicio.consultar(contexto, 'sucursales')),
    crear: responder(201, (contexto, solicitud) => servicio.guardar(contexto, null, solicitud.body)),
    editar: responder(200, (contexto, solicitud) => servicio.guardar(contexto, solicitud.params.id, solicitud.body)),
  };
}
