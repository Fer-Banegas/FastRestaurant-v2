/* Este archivo reúne el funcionamiento de inventario insumo unidades. */
const bulk=[['lb','Libras'],['kg','Kilogramos'],['L','Litros'],['ml','Mililitros'],['caja','Cajas'],['carton','Cartones'],['unidad','Unidades']]
const portion=[['oz','Onzas'],['g','Gramos'],['mg','Miligramos'],['ml','Mililitros'],['L','Litros'],['unidad','Unidades']]
/* Prepara los datos de inventario, insumo, unidades que usa esta operación. */
export function inventorySupplyUnits(mode,category){
 if(['refrescos','alcoholicas'].includes(category))return [['ml','Mililitros']]
 let options=mode==='bruto'?bulk:mode==='porcionado'?portion:mode==='mixto'?[...bulk,...portion.filter(([unit])=>!bulk.some(([existing])=>existing===unit))]:[]
 if(category==='bebidas'&&mode==='porcionado')options=[...options,['caja','Cajas'],['carton','Cartones']]
 return options
}
