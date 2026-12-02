/* Este archivo reúne las salidas de inventario y el registro de sus movimientos. */
import {outgoingCatalog,outgoingHistory,outgoingDetail,registerOutgoing} from '../repositories/inventory-outgoing.repository.js';
import {validateOutgoing,OutgoingError,outgoingReasons} from '../services/inventory-outgoing.validation.js';
const handle=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(error){if(error.constraint==='lote_inventario_vencido')return res.status(409).json({message:'Un lote venció. Actualiza y revisa la salida.'});if(error instanceof OutgoingError)return res.status(error.status).json({message:error.message});if(['23505','40001','40P01'].includes(error.code))return res.status(409).json({message:'La operación cambió. Actualiza y revisa antes de continuar.'});next(error)}};
export const catalog=handle(async(req,res)=>res.json({ ...await outgoingCatalog(req.session,req.query.origen), reasons: outgoingReasons }));
export const history=handle(async(req,res)=>res.json(await outgoingHistory(req.session,req.query.origen)));
export const document=handle(async(req,res)=>res.json(await outgoingDetail(req.session,req.params.id)));
export const register=handle(async(req,res)=>{const result=await registerOutgoing(req.session,validateOutgoing(req.body));res.status(result.repeated?200:201).json(result)});
