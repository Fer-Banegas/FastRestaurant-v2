import { Router } from 'express';
import { authenticatePrintAgent, claimKitchenPrint, finishKitchenPrint } from '../repositories/kitchen-print.repository.js';

const router = Router();
router.use((req, res, next) => {
  res.locals.printAgent = authenticatePrintAgent(req.get('Authorization'));
  if (!res.locals.printAgent) return res.sendStatus(401);
  next();
});
router.post('/siguiente', async (_req, res) => {
  const job = await claimKitchenPrint(res.locals.printAgent);
  return job ? res.json(job) : res.sendStatus(204);
});
router.post('/:id/resultado', async (req, res) =>
  res.sendStatus(await finishKitchenPrint(res.locals.printAgent, req.params.id, req.body) ? 204 : 409));
export default router;
