/* Este archivo reúne los borradores de pedido, sus reglas y su recuperación. */
import {getOrderDraft,saveOrderDraft,finishOrderPreview,listOrderTables,saveTableLocation,createOrderTable} from '../repositories/order-draft.repository.js';
import {validateOrderDraft} from '../services/order-draft.validation.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
/* Prepara los datos de acción que usa esta operación. */
const action=fn=>async(req,res,next)=>{try{res.set('Cache-Control','private, no-store').json(await fn(req))}catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message,...(e.reason?{code:e.reason}:{})});next(e)}};
export const get=action(req=>getOrderDraft(req.session,req.query.operation??null));
export const tables=action(req=>listOrderTables(req.session));
export const createTable=action(req=>createOrderTable(req.session,req.body));
export const saveLocation=action(req=>saveTableLocation(req.session,req.body));
export const save=action(req=>saveOrderDraft(req.session,validateOrderDraft(req.body)));
export const finish=action(req=>finishOrderPreview(req.session,req.body??{}));
