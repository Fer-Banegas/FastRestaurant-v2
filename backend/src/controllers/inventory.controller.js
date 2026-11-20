import {inventoryReceiptAttachment} from '../repositories/inventory.repository.js';
import {inventoryActivityHistory,inventoryActivityDetail} from '../repositories/inventory-activity.repository.js';
import * as inventory from '../services/inventory.service.js';
export async function summary(req,res){res.json(await inventory.summary(req.session))}
export async function location(req,res){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({message:'La ubicación no es válida.'});
 const result=await inventory.location(req.session,req.params.id);
 if(!result)return res.status(404).json({message:'No encontramos esta ubicación en tu sucursal.'});
 res.json(result);
}

export async function receiptHistory(req,res){res.json(await inventory.receiptHistory(req.session))}

export async function receiptDetail(req,res){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({message:'La recepción no es válida.'});
 const result=await inventory.receiptDetail(req.session,req.params.id);
 if(!result)return res.status(404).json({message:'No encontramos esta recepción en tu sucursal.'});
 res.json(result);
}

export async function receiptAttachment(req, res) {
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
  return res.status(400).json({message:'La recepción no es válida.'});
 }
 const attachment = await inventoryReceiptAttachment(req.session, req.params.id);
 if (!attachment) return res.status(404).json({message:'No hay un adjunto disponible para esta recepción.'});
 res.set('Cache-Control', 'private, no-store').json(attachment);
}

export async function activityHistory(req,res){res.json(await inventoryActivityHistory(req.session))}
export async function activityDetail(req,res){
 if(!['salida','traslado','baja'].includes(req.params.kind)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({message:'Movimiento inválido.'});
 const result=await inventoryActivityDetail(req.session,req.params.kind,req.params.id);if(!result)return res.status(404).json({message:'Movimiento no disponible en tu sucursal.'});res.json(result);
}

export async function notifications(req,res){res.set('Cache-Control','private, no-store').json(await inventory.notifications(req.session))}
