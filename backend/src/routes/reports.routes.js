import { Router } from 'express';
import { requireSession, requirePermission } from '../middleware/auth.js';
import { financialReport } from '../repositories/financial-report.repository.js';
import { inventorySupplyReport } from '../repositories/inventory.repository.js';

const router = Router();
router.use(requireSession);

function parseDay(value) {
 if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
 const time = Date.parse(value);
 return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value ? time : NaN;
}

function report(load) {
 return async (req,res,next) => {
  const {desde,hasta} = req.query;
  const start = parseDay(desde), end = parseDay(hasta);
  if (!(start <= end && end - start <= 365 * 86400000)) {
   return res.status(400).json({message:'Selecciona un intervalo válido de hasta 366 días.'});
  }
  try {
   res.set('Cache-Control','no-store').json(await load(req.session,desde,hasta));
  } catch (error) {
   next(error);
  }
 };
}

router.get('/financiero',requirePermission('dashboard.ver'),requirePermission('dashboard.finanzas.ver'),requirePermission('pedidos.ver_sucursal'),report(financialReport));
router.get('/insumos',requirePermission('inventario.ver'),report(inventorySupplyReport));
export default router;
