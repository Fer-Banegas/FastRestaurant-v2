export function inventoryLocationPresentation(location){
 const cold=location.tipo==='freezer',dry=location.tipo==='almacen'||location.tipo==='estante'
 return {...location,name:location.nombre,icon:cold?'snowflake':dry?'shelf':'fridge',tone:cold?'blue':dry?'amber':'green',percent:location.total?Math.round(location.normal/location.total*100):0}
}
