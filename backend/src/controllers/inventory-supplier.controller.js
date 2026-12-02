import { hondurasPhoneError, isHondurasPhone } from '../../../shared/honduras-phone.mjs';
/* Este archivo reúne las operaciones sobre los proveedores de inventario. */
import {listSuppliers,saveSupplier} from '../repositories/inventory-supplier.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
/* Prepara los datos de identificador único que usa esta operación. */
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export async function suppliers(req,res,next){try{res.json(await listSuppliers(req.session))}catch(e){next(e)}}
/* Prepara los datos de proveedor que usa esta operación. */
export async function manageSupplier(req,res,next){
 const input={};const limits={name:150,taxId:14,business:120,phone:8,email:160,contact:70,position:100,address:150,city:50,region:50};
 for(const [key,max] of Object.entries(limits)){if(typeof req.body?.[key]!=='string'||req.body[key].length>max)return res.status(400).json({message:'Revisa los datos del proveedor.'});input[key]=req.body[key].trim()}
 if(input.taxId&&!/^[0-9]+$/.test(input.taxId))return res.status(400).json({message:'El RTN debe contener únicamente números.'});
 if(input.phone&&!isHondurasPhone(input.phone))return res.status(400).json({message:hondurasPhoneError});
 if([input.contact,input.city,input.region].some(value=>/\p{N}/u.test(value)))return res.status(400).json({message:'La persona de contacto, ciudad y departamento no admiten números.'});
 Object.assign(input,{active:req.body.active,operation:req.body.operation,id:req.params.id,version:req.body.version});
 if(!input.name||typeof input.active!=='boolean'||!uuid(input.operation)||(input.id&&(!uuid(input.id)||typeof input.version!=='string'||!Number.isFinite(Date.parse(input.version))))||(input.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)))return res.status(400).json({message:'Revisa los datos del proveedor.'});
 try{res.status(input.id?200:201).json(await saveSupplier(req.session,input))}catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message,...(e.fields?{fields:e.fields}:{})});next(e)}
}
