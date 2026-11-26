import {getTestAccount,addTestConsumption,printTestAccount} from '../repositories/test-accounts.repository.js';
import {listActiveAccounts,getActiveAccount,requestPrebill} from '../repositories/active-accounts.repository.js';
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
 try{res.set('Cache-Control','private, no-store').json(await action(req.session,req.body,req))}
 catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message,...(error.reason?{code:error.reason}:{})});
  next(error);
 }
};
router.get('/cuentas',operational(listActiveAccounts));
router.get('/cuentas/prueba/:id',operational((session,_body,req)=>getTestAccount(session,req.params.id)));
router.post('/cuentas/prueba/:id/precuenta',requireBrowserIntent,operational((session,body,req)=>printTestAccount(session,req.params.id,body)));
router.post('/cuentas/prueba/:id/consumos',requireBrowserIntent,operational((session,body,req)=>addTestConsumption(session,req.params.id,body)));
router.get('/cuentas/:id',operational((session,_body,req)=>getActiveAccount(session,req.params.id)));
router.post('/cuentas/:id/precuenta',requireBrowserIntent,operational((_session,body,req)=>requestPrebill(req.session,req.params.id,body)));
router.put('/operativo/apartado',requireBrowserIntent,operational((session,body)=>holdOrder(session,body)));
router.post('/comandas/imprimir',requireBrowserIntent,operational(requestKitchenPrint));
router.post('/operativo/enviar',requireBrowserIntent,operational((session,body)=>sendOrder(session,body)));
router.post('/operativo/descartar',requireBrowserIntent,operational((session,body)=>discardHeldOrder(session,body)));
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
