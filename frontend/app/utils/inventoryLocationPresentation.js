/* Este archivo reúne el funcionamiento de inventario ubicación presentation. */
export function inventoryLocationPresentation(location){
 // La modalidad (bruto/porcionado/mixto) no determina el equipo ni su ícono.
 // Conservación explícita tiene prioridad sobre clases históricas genéricas.
 const conservation=location.tipo_conservacion
 const cold=conservation==='congelado'||conservation!=='refrigerado'&&(
  location.tipo==='freezer'||['freezer','camara_fria'].includes(location.clase_almacenaje))
 const dry=!cold&&conservation!=='refrigerado'&&location.clase_almacenaje!=='refrigerador'&&(
  ['almacen','estante'].includes(location.tipo)||['almacen_seco','bodega','estante'].includes(location.clase_almacenaje))
 return {...location,name:location.nombre,icon:cold?'snowflake':dry?'shelf':'fridge',tone:cold?'blue':dry?'amber':'green',percent:location.total?Math.round(location.normal/location.total*100):0}
}
