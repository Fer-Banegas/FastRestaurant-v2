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
