/* Este archivo reúne el funcionamiento de inventario producto código. */
const prefixes={carnes:'C',pescados:'C',mariscos:'C',granos:'S',condimentos:'S',panificacion:'S',bebidas:'B',verduras:'V',frutas:'F',lacteos:'L'}
/* Prepara los datos de inventario, código que usa esta operación. */
export function inventoryCodePrefix(category){return prefixes[String(category).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()]||''}
/* Prepara los datos de inventario, producto, código que usa esta operación. */
export function nextInventoryProductCode(category,codes){
 const prefix=inventoryCodePrefix(category)
 if(!prefix)return ''
 const numbers=codes.map(code=>new RegExp('^'+prefix+'(\\d+)$').exec(code||'')).filter(Boolean).map(match=>Number(match[1]))
 return prefix+String(Math.max(0,...numbers)+1).padStart(4,'0')
}
