/* Este archivo reúne la sincronización y recuperación de borradores de inventario. */
import {getReceiptDraft,listReceiptDrafts,saveReceiptDraft,validateDraft} from '../repositories/inventory-draft.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
/* Prepara los datos de acción que usa esta operación. */
const action=fn=>async(req,res,next)=>{try{res.set('Cache-Control','private, no-store').json(await fn(req))}catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message,...(e.reason?{code:e.reason}:{})});next(e)}};
export const list=action(req=>listReceiptDrafts(req.session));
export const get=action(req=>getReceiptDraft(req.session,req.params.id,undefined,req.query.operation??null));
export const save=action(req=>saveReceiptDraft(req.session,req.params.id,validateDraft(req.body,req.params.id)));
