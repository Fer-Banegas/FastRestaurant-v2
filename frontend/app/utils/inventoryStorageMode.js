/* Este archivo reúne el funcionamiento de inventario almacenamiento modo. */
export function compatibleInventoryMode(storage,product){
 return ['bruto','porcionado','mixto'].includes(product)&&(storage==='mixto'||(['bruto','porcionado'].includes(storage)&&storage===product))
}
/* Ordena los datos que corresponden a recepción, productos. */
export function sortReceiptProducts(products){
 return [...products].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es',{sensitivity:'base'})||a.codigo.localeCompare(b.codigo,'es'))
}
