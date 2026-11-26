import {requestKitchenPrint} from '../repositories/kitchen-print.repository.js';
import * as drafts from '../controllers/order-draft.controller.js';
import {Router} from 'express';
import {requireBrowserIntent,requireSession} from '../middleware/auth.js';
import {canDispatchKitchenPilot,dispatchKitchenPilot,pilotProduct} from '../repositories/order-kitchen-pilot.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {holdOrder,sendOrder,discardHeldOrder} from '../repositories/order-kitchen.repository.js';

const router=Router();
router.use(requireSession);
router.get('/borradores/actual',drafts.get);
router.get('/mesas',drafts.tables);
const operational=action=>async(req,res,next)=>{
 try{res.set('Cache-Control','private, no-store').json(await action(req.session,req.body))}
 catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message,...(error.reason?{code:error.reason}:{})});
  next(error);
 }
};
router.put('/operativo/apartado',requireBrowserIntent,operational(holdOrder));
router.post('/comandas/imprimir',requireBrowserIntent,operational(requestKitchenPrint));
router.post('/operativo/enviar',requireBrowserIntent,operational(sendOrder));
router.post('/operativo/descartar',requireBrowserIntent,operational(discardHeldOrder));
router.put('/borradores/actual',requireBrowserIntent,drafts.save);
router.post('/borradores/actual/finalizar',requireBrowserIntent,drafts.finish);
router.get('/piloto/estado',(req,res)=>res.json({product:canDispatchKitchenPilot(req.session)?pilotProduct:null}));
router.post('/piloto/enviar',requireBrowserIntent,async(req,res,next)=>{
 try{res.json(await dispatchKitchenPilot(req.session,req.body))}
 catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message,...(error.reason?{code:error.reason}:{})});
  next(error);
 }
});
export default router;
