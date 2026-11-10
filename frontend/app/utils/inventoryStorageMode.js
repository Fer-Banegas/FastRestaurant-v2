export function compatibleInventoryMode(storage,product){
 return ['bruto','porcionado','mixto'].includes(product)&&(storage==='mixto'||(['bruto','porcionado'].includes(storage)&&storage===product))
}
export function sortReceiptProducts(products){
 return [...products].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es',{sensitivity:'base'})||a.codigo.localeCompare(b.codigo,'es'))
}
