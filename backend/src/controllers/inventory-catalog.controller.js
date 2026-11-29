/* Este archivo reúne las consultas y cambios del catálogo de inventario. */
import {catalogTransaction,saveCategory,importPreview} from '../repositories/inventory-catalog.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
/* Prepara los datos de categoría que usa esta operación. */
export async function categoryCommand(req,res,next){
 try{
  const permission=req.body?.id?'inventario.insumos.editar':'inventario.recibir';
  const result=await catalogTransaction(req.session,permission,c=>saveCategory(c,req.session,req.body||{}));
  return res.json(result);
 }catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message});return next(e)}
}
/* Prepara los datos de vista previa que usa esta operación. */
export async function migratePreview(req,res,next){
 try{return res.json(await importPreview(req.session,req.body))}
 catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message});return next(e)}
}

/* Prepara los datos de insumo que usa esta operación. */
export async function supplyState(req,res,next){
 try{
  if(!/^[a-f0-9-]{36}$/i.test(req.params.id)||typeof req.body?.active!=='boolean'||typeof req.body.version!=='string')throw new ReceiptError(400,'Estado o versión inválidos.');
  const result=await catalogTransaction(req.session,'inventario.insumos.editar',async c=>{
   const updated=await c.query('update insumos set activo=$3 where empresa_id=$1 and id=$2 and actualizado_en::text=$4 returning id,activo',[req.session.empresa_id,req.params.id,req.body.active,req.body.version]);
   if(!updated.rowCount)throw new ReceiptError(409,'La ficha cambió. Actualiza antes de reintentar.');
   return updated.rows[0];
  });
  return res.json(result);
 }catch(e){if(e instanceof ReceiptError)return res.status(e.status).json({message:e.message});return next(e)}
}
