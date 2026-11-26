// Precios de venta configurados en Extras; nunca costos de inventario.
export function compositionPricing(product,composition,extras=[]){
 const prices=new Map(),ambiguous=new Set()
 for(const extra of extras){
  if(extra.category!=='extras'||extra.active===false||extra.ingredients?.length!==1||extra.ingredients[0].portions!==1||!Number.isSafeInteger(extra.price)||extra.price<0)continue
  const id=extra.ingredients[0].supplyId
  if(prices.has(id)&&prices.get(id)!==extra.price)ambiguous.add(id)
  prices.set(id,extra.price)
 }
 for(const id of ambiguous)prices.delete(id)
 const before=new Map((product.ingredients||[]).map(i=>[i.supplyId,i]))
 const after=new Map((composition??product.ingredients??[]).map(i=>[i.supplyId,i]))
 let delta=0
 const missing=[]
 for(const id of new Set([...before.keys(),...after.keys()])){
  const amount=(after.get(id)?.portions||0)-(before.get(id)?.portions||0)
  if(!amount)continue
  if(!prices.has(id)){missing.push((after.get(id)||before.get(id)).name);continue}
  delta+=amount*prices.get(id)
 }
 const price=missing.length?product.price:product.price+delta
 return {price,delta:missing.length?0:delta,missing,valid:Number.isSafeInteger(price)&&price>=0,prices}
}
