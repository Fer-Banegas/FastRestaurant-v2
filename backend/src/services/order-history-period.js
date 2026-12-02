import { ReceiptError } from './inventory-receipt.validation.js';

const isoDate = date => date.toISOString().slice(0, 10);
const calendarDate = (year, month, day) => new Date(Date.UTC(year, month - 1, day));

export function orderHistoryBounds({ periodo = 'todos', anio, mes, dia } = {}, timeZone) {
  if (periodo === 'todos') return [null, null];
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date());
  const [year, month, day] = today.split('-').map(Number);
  const relative = {
    hoy: [calendarDate(year, month, day), calendarDate(year, month, day + 1)],
    ayer: [calendarDate(year, month, day - 1), calendarDate(year, month, day)],
    '7dias': [calendarDate(year, month, day - 6), calendarDate(year, month, day + 1)],
    '30dias': [calendarDate(year, month, day - 29), calendarDate(year, month, day + 1)],
    'este-mes': [calendarDate(year, month, 1), calendarDate(year, month + 1, 1)],
    'mes-anterior': [calendarDate(year, month - 1, 1), calendarDate(year, month, 1)],
    'este-anio': [calendarDate(year, 1, 1), calendarDate(year + 1, 1, 1)],
    'anio-anterior': [calendarDate(year - 1, 1, 1), calendarDate(year, 1, 1)],
  };
  if (typeof periodo === 'string' && Object.hasOwn(relative, periodo)) return relative[periodo].map(isoDate);
  if (periodo === 'personalizado' && typeof anio === 'string' && /^\d{4}$/.test(anio)
      && Number(anio) >= 1000 && Number(anio) <= 9998
      && (mes === undefined || (typeof mes === 'string' && /^(?:[1-9]|1[0-2])$/.test(mes)))
      && (dia === undefined || (mes && typeof dia === 'string' && /^(?:[1-9]|[12]\d|3[01])$/.test(dia)))) {
    const y = Number(anio);
    const m = Number(mes ?? 1);
    const d = Number(dia ?? 1);
    const start = calendarDate(y, m, d);
    if (start.getUTCMonth() === m - 1) {
      const end = dia ? calendarDate(y, m, d + 1)
        : mes ? calendarDate(y, m + 1, 1) : calendarDate(y + 1, 1, 1);
      return [isoDate(start), isoDate(end)];
    }
  }
  throw new ReceiptError(400, 'Periodo del historial inválido.');
}
