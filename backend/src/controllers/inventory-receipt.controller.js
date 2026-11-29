/* Este archivo reúne la recepción de insumos, su validación y la actualización de existencias. */
import {validateReceipt,ReceiptError} from '../services/inventory-receipt.validation.js';
import {receiveInventory} from '../repositories/inventory-receipt.repository.js';
export async function receive(req,res,next){
 try{const result=await receiveInventory(req.session,validateReceipt(req.body));res.status(result.repetida?200:201).json(result)}
 catch(error){if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message});if(error.code==='23505')return res.status(409).json({message:'Un código o lote ya existe. Revisa la recepción sin duplicar registros.'});if(['23514','23503','22003'].includes(error.code))return res.status(400).json({message:'Los datos no cumplen las restricciones del inventario. No se guardó la recepción.'});next(error)}
}
