import {Router} from 'express';
import {requireBrowserIntent,requireSession} from '../middleware/auth.js';
import {canDispatchKitchenPilot,dispatchKitchenPilot,pilotProduct} from '../repositories/order-kitchen-pilot.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';

const router=Router();
router.use(requireSession);
router.get('/piloto/estado',(req,res)=>res.json({product:canDispatchKitchenPilot(req.session)?pilotProduct:null}));
router.post('/piloto/enviar',requireBrowserIntent,async(req,res,next)=>{
 try{res.json(await dispatchKitchenPilot(req.session,req.body))}
 catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message});
  next(error);
 }
});
export default router;
