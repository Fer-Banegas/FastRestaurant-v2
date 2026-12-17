import { Router } from 'express';
import { requireSession, requirePermission } from '../middleware/auth.js';
import { financialReport } from '../repositories/financial-report.repository.js';
import { inventorySupplyReport } from '../repositories/inventory.repository.js';

const router = Router();
router.use(requireSession);

const milisegundosPorDia = 86400000;
// Ambos extremos se incluyen. La distancia entre ellos puede ser de hasta 365 días.
const distanciaMaximaEntreFechas = 365 * milisegundosPorDia;

function interpretarDiaCalendario(valor) {
  if (typeof valor !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return NaN;
  }
  const instante = Date.parse(valor);
  if (!Number.isFinite(instante) || new Date(instante).toISOString().slice(0, 10) !== valor) {
    return NaN;
  }
  return instante;
}

function prepararConsultaDeReporte(consultarReporte) {
  return async (solicitud, respuesta, siguiente) => {
    const { desde, hasta } = solicitud.query;
    const inicio = interpretarDiaCalendario(desde);
    const fin = interpretarDiaCalendario(hasta);
    const intervaloValido = inicio <= fin && fin - inicio <= distanciaMaximaEntreFechas;
    if (!intervaloValido) {
      return respuesta.status(400).json({ message: 'Selecciona un intervalo válido de hasta 366 días.' });
    }

    try {
      respuesta.set('Cache-Control', 'no-store').json(await consultarReporte(solicitud.session, desde, hasta));
    } catch (error) {
      siguiente(error);
    }
  };
}

router.get('/financiero', requirePermission('dashboard.ver'), requirePermission('dashboard.finanzas.ver'), requirePermission('pedidos.ver_sucursal'), prepararConsultaDeReporte(financialReport));
router.get('/insumos', requirePermission('inventario.ver'), prepararConsultaDeReporte(inventorySupplyReport));
export default router;
