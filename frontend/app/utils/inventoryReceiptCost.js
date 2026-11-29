/* Este archivo reúne el funcionamiento de inventario recepción costo. */
import {parseInventoryDecimal} from './inventoryDecimal.js'
// Precio por libra convertido a costo por unidad base; redondeo a seis decimales como PostgreSQL.
/* Prepara los datos de recepción, costo que usa esta operación. */
export function receiptBaseCost(value,unit,byPound=false){
 const price=parseInventoryDecimal(value);if(price===null)return null
 if(!byPound)return price
 const ratio={KG:[100000000n,45359237n],G:[100000n,45359237n],OZ:[1n,16n],LB:[1n,1n]}[String(unit).toUpperCase()]
 if(!ratio)return null
 return (price*ratio[0]+ratio[1]/2n)/ratio[1]
}
/* Prepara los datos de recepción, línea que usa esta operación. */
export function receiptLineCents(quantity,cost,unit,byPound=false){
 const q=parseInventoryDecimal(quantity),p=receiptBaseCost(cost,unit,byPound)
 return q===null||p===null?null:(q*p+5000000000n)/10000000000n
}
