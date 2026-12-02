// Conversión exclusivamente de lectura. Nunca se reutiliza para publicar movimientos.
/* Este archivo reúne el funcionamiento de inventario producto presentation. */
const SCALE=1000000n
function scaled(value){if(value===null||value===undefined)return null;const text=String(value);if(!/^\d+(?:\.\d{1,6})?$/.test(text))return null;const [whole,fraction='']=text.split('.');return BigInt(whole)*SCALE+BigInt(fraction.padEnd(6,'0'))}
/* Prepara los datos de decimal que usa esta operación. */
function decimal(numerator,denominator=SCALE,digits=6){
 const precision=10n**BigInt(digits),rounded=(numerator*precision+denominator/2n)/denominator
 const fraction=(rounded%precision).toString().padStart(digits,'0').replace(/0+$/,'')
 return (rounded/precision).toString()+(fraction?'.'+fraction:'')
}
// Onza de masa avoirdupois: exactamente 28.349523125 g, no onza fluida.
const gramsToOunces=grams=>decimal(grams*1000000000n,SCALE*28349523125n,2)
const plain=value=>value===null?'Sin definir':String(value).replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1')
const normalized=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
/* Prepara los datos de inventario, producto que usa esta operación. */
export function inventoryProductPresentation(product){
 if(product.presentacion_tipo&&product.contenido_presentacion&&product.unidad_contenido){
  if(product.presentacion_tipo==='caja'&&product.unidad?.toUpperCase()==='UNIDAD'&&product.unidad_contenido.toUpperCase()==='UNIDAD')return {...product,nombreVisible:product.nombre,unidadVisible:`Caja/cartón de ${plain(product.contenido_presentacion)} unidades`,fisicoVisible:plain(product.fisico),disponibleVisible:plain(product.disponible),vencidoVisible:plain(product.vencido??null),minimoVisible:plain(product.minimo),esConteo:false,pesoDefinido:true,etiquetaCantidad:'unidades'}
  const suffix=product.unidad_contenido.toLowerCase(),count=product.presentacion_tipo!=='granel'
  return {...product,nombreVisible:product.nombre,unidadVisible:count?`${plain(product.contenido_presentacion)} ${suffix} / ${product.presentacion_tipo}`:suffix,fisicoVisible:plain(product.fisico),disponibleVisible:plain(product.disponible),vencidoVisible:plain(product.vencido??null),minimoVisible:plain(product.minimo),esConteo:false,pesoDefinido:true,etiquetaCantidad:count?({caja:'cajas',bote:'botes',saco:'sacos',arroba:'arrobas',porcion:'porciones',unidad:'unidades'}[product.presentacion_tipo]):suffix}
 }
 const weight=product.nombre.match(/\s+(\d+(?:[.,]\d+)?)\s*g\s*$/i)
 const name=product.nombre.replace(/\s+\d+(?:[.,]\d+)?\s*g\s*$/i,'').replace(/\b(?:porcionad[oa]s?|brut[oa]s?|crud[oa]s?|congelad[oa]s?)\b/gi,'').replace(/\ba granel\b/gi,'').replace(/\s+/g,' ').trim()
 const useOunces=normalized(product.categoria)==='carnes'||/camaron/.test(normalized(product.nombre))
 const base=product.unidad.toUpperCase(),isCount=base==='PORCION'
 let unit=product.unidad,convert=plain
 if(isCount){
  const grams=weight?scaled(weight[1].replace(',','.')):null
  unit=grams===null?'Peso no definido':useOunces?`${gramsToOunces(grams)} oz`:`${decimal(grams)} g`
 }else if(['KG','G','OZ','LB'].includes(base)){
  if(base==='KG'||base==='G'){
   unit=useOunces?'oz':'g'
   convert=value=>{const q=scaled(value);if(q===null)return value===null?'Sin definir':'—';const grams=base==='KG'?q*1000n:q;return useOunces?gramsToOunces(grams):decimal(grams)}
  }else unit=base.toLowerCase()
 }
 return {...product,nombreVisible:name,unidadVisible:unit,fisicoVisible:convert(product.fisico),disponibleVisible:convert(product.disponible),vencidoVisible:convert(product.vencido??null),minimoVisible:convert(product.minimo),esConteo:isCount,pesoDefinido:!isCount||Boolean(weight)}
}
