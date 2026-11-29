/* Este archivo reúne el funcionamiento de inventario recepción state. */
import {compatibleInventoryMode} from './inventoryStorageMode.js'
import {parseInventoryDecimal,displayInventoryDecimal} from './inventoryDecimal.js'
/* Prepara los datos de recepción, producto que usa esta operación. */
export function receiptProductCompatible(location,product){
 if(!location||!product)return false
 const mode=product.modalidad_stock||(product.presentacion_tipo==='porcion'||product.unidad_base==='PORCION'?'porcionado':'bruto')
 return compatibleInventoryMode(location.modalidad_stock,mode)&&Boolean(location.tipo_conservacion&&product.tipos_conservacion?.includes(location.tipo_conservacion))
}
/* Prepara los datos de recepción que usa esta operación. */
export function receiptProjection(current,incoming){
 let total=parseInventoryDecimal(current)
 if(total===null)return '—'
 for(const value of incoming){
  const quantity=typeof value==='bigint'?value:parseInventoryDecimal(value)
  if(quantity===null)return '—'
  total+=quantity
 }
 return displayInventoryDecimal(total)
}
