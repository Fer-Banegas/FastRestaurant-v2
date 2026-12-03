/* Este archivo reúne el funcionamiento de inventario recepción return. */
export function inventoryReceiptReturn(query,mode){
 if(query.desde==='historial')return {path:'/inventario',query:{historial:'bajas'}}
 const location=typeof query.ubicacion==='string'?query.ubicacion:''
 const selected=['bruto','porcionado','mixto'].includes(query.modalidad)?query.modalidad:mode
 if(query.desde==='detalle'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(location))return {path:`/inventario/ubicaciones/${location}`,...(['bruto','porcionado','mixto'].includes(selected)?{query:{modalidad:selected}}:{})}
 return {path:'/inventario',query:['bruto','porcionado','mixto'].includes(selected)?{modalidad:selected}:{}}
}
