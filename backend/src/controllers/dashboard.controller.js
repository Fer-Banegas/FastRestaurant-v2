import { dashboard } from '../repositories/dashboard.repository.js';

const estadosPermitidos = new Set([
  'todos', 'activos', 'historial', 'borrador', 'confirmado', 'en_preparacion',
  'listo', 'servido', 'pendiente_cobro', 'finalizado', 'cancelado',
]);
const tiposPermitidos = new Set(['todos', 'local', 'delivery', 'pickup']);

export async function summary(solicitud, respuesta) {
  const { search = '', status = 'todos', type = 'todos', page = '1', fecha } = solicitud.query;
  const filtrosInvalidos = typeof search !== 'string' || search.length > 100
    || !estadosPermitidos.has(status) || !tiposPermitidos.has(type)
    || typeof page !== 'string' || !/^\d{1,6}$/.test(page) || Number(page) < 1;
  if (filtrosInvalidos) {
    return respuesta.status(400).json({ message: 'Los filtros de pedidos no son válidos.' });
  }

  if (fecha !== undefined) {
    const formatoValido = typeof fecha === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(fecha);
    const fechaCalendario = formatoValido ? new Date(fecha + 'T00:00:00Z') : null;
    // La fecha debe sobrevivir a la conversión: JavaScript normaliza algunos días inexistentes.
    if (!fechaCalendario || !Number.isFinite(fechaCalendario.getTime()) || fechaCalendario.toISOString().slice(0, 10) !== fecha) {
      return respuesta.status(400).json({ message: 'La fecha de pedidos no es válida.' });
    }
  }

  const filtros = { search, status, type, page: Number(page), fecha };
  respuesta.set('Cache-Control', 'no-store').json(await dashboard(solicitud.session, filtros));
}
