import { ReceiptError } from './inventory-receipt.validation.js';

const fechaIso = fecha => fecha.toISOString().slice(0, 10);
const fechaCalendario = (anio, mes, dia) => new Date(Date.UTC(anio, mes - 1, dia));

export function orderHistoryBounds({ periodo = 'todos', anio, mes, dia } = {}, zonaHoraria) {
  if (periodo === 'todos') {
    return [null, null];
  }

  // Primero obtiene el día de la sucursal. UTC permite sumar días de calendario sin introducir horas locales.
  const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: zonaHoraria }).format(new Date());
  const [anioActual, mesActual, diaActual] = hoy.split('-').map(Number);
  // El segundo extremo es exclusivo. Los períodos de 7 y 30 días incluyen hoy.
  const periodosRelativos = {
    hoy: [fechaCalendario(anioActual, mesActual, diaActual), fechaCalendario(anioActual, mesActual, diaActual + 1)],
    ayer: [fechaCalendario(anioActual, mesActual, diaActual - 1), fechaCalendario(anioActual, mesActual, diaActual)],
    '7dias': [fechaCalendario(anioActual, mesActual, diaActual - 6), fechaCalendario(anioActual, mesActual, diaActual + 1)],
    '30dias': [fechaCalendario(anioActual, mesActual, diaActual - 29), fechaCalendario(anioActual, mesActual, diaActual + 1)],
    'este-mes': [fechaCalendario(anioActual, mesActual, 1), fechaCalendario(anioActual, mesActual + 1, 1)],
    'mes-anterior': [fechaCalendario(anioActual, mesActual - 1, 1), fechaCalendario(anioActual, mesActual, 1)],
    'este-anio': [fechaCalendario(anioActual, 1, 1), fechaCalendario(anioActual + 1, 1, 1)],
    'anio-anterior': [fechaCalendario(anioActual - 1, 1, 1), fechaCalendario(anioActual, 1, 1)],
  };
  if (typeof periodo === 'string' && Object.hasOwn(periodosRelativos, periodo)) {
    return periodosRelativos[periodo].map(fechaIso);
  }

  const anioValido = typeof anio === 'string' && /^\d{4}$/.test(anio)
    && Number(anio) >= 1000 && Number(anio) <= 9998;
  const mesValido = mes === undefined || (typeof mes === 'string' && /^(?:[1-9]|1[0-2])$/.test(mes));
  const diaValido = dia === undefined || (mes && typeof dia === 'string' && /^(?:[1-9]|[12]\d|3[01])$/.test(dia));

  if (periodo === 'personalizado' && anioValido && mesValido && diaValido) {
    const anioElegido = Number(anio);
    const mesElegido = Number(mes ?? 1);
    const diaElegido = Number(dia ?? 1);
    const inicio = fechaCalendario(anioElegido, mesElegido, diaElegido);
    // Date.UTC normaliza fechas inexistentes. Rechaza el día si terminó en otro mes.
    if (inicio.getUTCMonth() === mesElegido - 1) {
      let fin;
      if (dia) {
        fin = fechaCalendario(anioElegido, mesElegido, diaElegido + 1);
      } else if (mes) {
        fin = fechaCalendario(anioElegido, mesElegido + 1, 1);
      } else {
        fin = fechaCalendario(anioElegido + 1, 1, 1);
      }
      return [fechaIso(inicio), fechaIso(fin)];
    }
  }

  throw new ReceiptError(400, 'Periodo del historial inválido.');
}
