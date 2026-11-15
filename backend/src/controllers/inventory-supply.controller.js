import { validateSupplyConservation } from '../services/inventory-conservation.js';
import {supplyUnitDefinitions} from '../services/inventory-supply-units.js';
import {createSupply,editSupply} from '../repositories/inventory-supply.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';

const categories=new Map(Object.entries({
 carnes:'Carnes',mariscos:'Mariscos',lacteos:'Lácteos',verduras:'Verduras',frutas:'Frutas',
 enlatados:'Enlatados',bebidas:'Bebidas',refrescos:'Refrescos',alcoholicas:'Bebidas alcohólicas',granos:'Granos básicos',abarrotes:'Abarrotería',
 condimentos:'Condimentos',panificacion:'Panes y horneados',limpieza:'Limpieza'
}));

export async function registerSupply(req,res,next){
 const body=req.body??{};
 const {operation,perishable}=body;
 const category=categories.get(body.category);
 const unit=typeof body.unit==='string'?body.unit.toUpperCase():'';
 const dimension=supplyUnitDefinitions[unit]?.dimension;
 const name=typeof body.name==='string'?body.name.trim():'';
 const provider=typeof body.provider==='string'?body.provider.trim():'';
 const description=typeof body.description==='string'?body.description.trim():'';
 const conservation=typeof body.conservation==='string'&&perishable?body.conservation.trim():'';
 if(typeof operation!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operation)||
   !category||!dimension||!name||name.length>120||provider.length>120||description.length>500||conservation.length>300||typeof perishable!=='boolean'){
  return res.status(400).json({message:'Revisa los datos de la ficha del insumo.'});
 }
 const prefix='V'+body.category.slice(0,3).toUpperCase()+'-';
 try{
  const product=await createSupply(req.session,{softDrinkVolume:body.softDrinkVolume,packSize:body.packSize,portionSize:body.portionSize,stockMode:body.stockMode,conservationTypes:validateSupplyConservation(body.conservationTypes),minimum:body.minimum,operation,category,unit,dimension,name,provider,perishable,prefix,
   description:[description,conservation&&'Conservación: '+conservation].filter(Boolean).join('\n')||null});
  return res.status(201).json(product);
 }catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message});
  if(error.code==='23505')return res.status(409).json({message:'El código del insumo ya está en uso. Vuelve a intentar.'});
  return next(error);
 }
}

export async function updateSupply(req,res,next){
 const {id}=req.params;
 const {name,description,version,minimum,stockVersion,stockMode,provider,category,perishable,softDrinkVolume,conservationTypes}=req.body??{};
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||
   (category!==undefined&&!categories.has(category))||(perishable!==undefined&&typeof perishable!=='boolean')||
   (provider!==undefined&&(typeof provider!=='string'||provider.length>120))||
   typeof name!=='string'||!name.trim()||name.trim().length>120||
   typeof description!=='string'||description.trim().length>815||
   typeof version!=='string'||!version||version.length>64){
  return res.status(400).json({message:'Revisa el nombre y las observaciones del insumo.'});
 }
 try{
  return res.json(await editSupply(req.session,{id,name:name.trim(),description:description.trim()||null,version,minimum,stockVersion,stockMode,provider,category:category===undefined?undefined:categories.get(category),perishable,softDrinkVolume,conservationTypes:validateSupplyConservation(conservationTypes)}));
 }catch(error){
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message});
  return next(error);
 }
}
