import {getOrderDraft,saveOrderDraft,finishOrderPreview,listOrderTables} from '../repositories/order-draft.repository.js';
import {validateOrderDraft} from '../services/order-draft.validation.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
const action=fn=>async(req,res,next)=>{try{res.set('Cache-Control','private, no-store').json(await fn(req))}catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message,...(e.reason?{code:e.reason}:{})});next(e)}};
export const get=action(req=>getOrderDraft(req.session,req.query.operation??null));
export const tables=action(req=>listOrderTables(req.session));
export const save=action(req=>saveOrderDraft(req.session,validateOrderDraft(req.body)));
export const finish=action(req=>finishOrderPreview(req.session,req.body??{}));
