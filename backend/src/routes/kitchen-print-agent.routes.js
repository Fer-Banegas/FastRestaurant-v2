/* Este archivo reúne las rutas de comunicación con los agentes de impresión de la red local. */
import { Router } from 'express';
import { authenticatePrintAgent, claimKitchenPrint, finishKitchenPrint } from '../repositories/kitchen-print.repository.js';

const router = Router();
router.use((req, res, next) => {
  res.locals.printAgent = authenticatePrintAgent(req.get('Authorization'));
  if (!res.locals.printAgent) return res.sendStatus(401);
  next();
});
/* Devuelve el trabajo reclamado o 204 cuando no hay trabajo disponible. */
router.post('/siguiente', async (_req, res) => {
  const job = await claimKitchenPrint(res.locals.printAgent);
  return job ? res.json(job) : res.sendStatus(204);
});
/* El resultado describe la entrega al spooler de Windows, no la salida física del papel. */
router.post('/:id/resultado', async (req, res) =>
  res.sendStatus(await finishKitchenPrint(res.locals.printAgent, req.params.id, req.body) ? 204 : 409));
export default router;
