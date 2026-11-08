import {listSuppliers,saveSupplier} from '../repositories/inventory-supplier.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export async function suppliers(req,res,next){try{res.json(await listSuppliers(req.session))}catch(e){next(e)}}
export async function manageSupplier(req,res,next){
 const input={};const limits={name:120,taxId:40,business:120,phone:30,email:160,contact:120,position:100,address:250,city:100,region:100};
 for(const [key,max] of Object.entries(limits)){if(typeof req.body?.[key]!=='string'||req.body[key].length>max)return res.status(400).json({message:'Revisa los datos del proveedor.'});input[key]=req.body[key].trim()}
 Object.assign(input,{active:req.body.active,operation:req.body.operation,id:req.params.id,version:req.body.version});
 if(!input.name||typeof input.active!=='boolean'||!uuid(input.operation)||(input.id&&(!uuid(input.id)||typeof input.version!=='string'||!Number.isFinite(Date.parse(input.version))))||(input.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))||(input.phone&&!/^[+\d\s().-]{7,30}$/.test(input.phone)))return res.status(400).json({message:'Revisa los datos del proveedor.'});
 try{res.status(input.id?200:201).json(await saveSupplier(req.session,input))}catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message});next(e)}
}
