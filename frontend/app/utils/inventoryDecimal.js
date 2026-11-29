// Estimaciones de interfaz en enteros escalados; no sustituye el cálculo de recepción del backend.
/* Este archivo reúne el funcionamiento de inventario decimal. */
const scale=1000000n
/* Interpreta los datos que corresponden a inventario, decimal. */
export function parseInventoryDecimal(value){
 const text=String(value??'').trim()
 if(!/^\d{1,9}(?:\.\d{1,6})?$/.test(text))return null
 const [whole,fraction='']=text.split('.')
 return BigInt(whole)*scale+BigInt(fraction.padEnd(6,'0'))
}
/* Prepara el texto de los datos que corresponden a inventario, decimal. */
export function displayInventoryDecimal(value){
 const whole=value/scale;const fraction=(value%scale).toString().padStart(6,'0').replace(/0+$/,'')
 return whole.toString()+(fraction?'.'+fraction:'')
}
/* Prepara los datos de existencias que usa esta operación. */
export function estimatedStock(current,quantity){
 const a=parseInventoryDecimal(current),b=parseInventoryDecimal(quantity)
 return a===null||b===null?'—':displayInventoryDecimal(a+b)
}
/* Prepara los datos de línea que usa esta operación. */
export function estimatedLineCents(quantity,cost){
 const a=parseInventoryDecimal(quantity),b=parseInventoryDecimal(cost)
 if(a===null||b===null)return null
 // Aproximación visual a centavos para positivos; política definitiva pendiente del backend.
 const divisor=10000000000n
 return (a*b+divisor/2n)/divisor
}
/* Prepara los datos de inventario que usa esta operación. */
export function inventoryMoney(cents){
 if(cents===null||cents===undefined)return '—'
 const integer=new Intl.NumberFormat('es-HN').format(cents/100n)
 return `L ${integer}.${(cents%100n).toString().padStart(2,'0')}`
}
