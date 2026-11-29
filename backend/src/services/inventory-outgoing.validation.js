/* Este archivo reúne las salidas de inventario y el registro de sus movimientos. */
export class OutgoingError extends Error {constructor(status,message){super(message);this.status=status}}
/* Prepara los datos de salida que usa esta operación. */
export const outgoingFail=(status,message)=>{throw new OutgoingError(status,message)};
/* Comprueba los datos que corresponden a identificador único. */
export const isUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
/* Prepara los datos de cantidad, unidades que usa esta operación. */
export function quantityUnits(value){
 if(typeof value!=='string'||!/^\d{1,9}(?:\.\d{1,6})?$/.test(value))outgoingFail(400,'Usa cantidades positivas con hasta seis decimales.');
 const [whole,fraction='']=value.split('.');return BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));
}
/* Prepara los datos de cantidad que usa esta operación. */
export function quantityString(value){return `${value/1000000n}.${String(value%1000000n).padStart(6,'0')}`}
export const outgoingReasons = Object.freeze([
 { code: 'porciones', label: 'Para conversión a porciones' },
 { code: 'almacenamiento', label: 'Para cambiar almacenamiento' },
 { code: 'catering', label: 'Para atender catering' },
 { code: 'otros', label: 'Otros (especifique)', requiresComments: true },
].map(reason => Object.freeze({ ...reason, maxComments: 500 - reason.label.length - ' · '.length })));

/* Valida los datos que corresponden a salida. */
export function validateOutgoing(body){
 if(!body||!isUuid(body.operation)||!isUuid(body.source)||!isUuid(body.destination)||body.source===body.destination||typeof body.snapshot!=='string'||!/^[0-9a-f]{64}$/.test(body.snapshot))outgoingFail(400,'Selecciona origen, destino y actualiza el inventario.');
 const option = outgoingReasons.find(reason => reason.code === body.reasonCode);
 if (!option) outgoingFail(400, 'Selecciona el motivo de la salida.');
 if (body.comments !== undefined && typeof body.comments !== 'string') outgoingFail(400, 'Revisa los comentarios de la salida.');
 const comments = body.comments?.trim() ?? '';
 if (option.requiresComments && !comments) outgoingFail(400, 'Escribe un comentario para el motivo Otros.');
 if (comments.length > option.maxComments) outgoingFail(400, `Los comentarios admiten hasta ${option.maxComments} caracteres.`);
 const reason = comments ? `${option.label} · ${comments}` : option.label;
 if(body.confirm!==true)outgoingFail(400,'Confirma la salida física y la rebaja del origen.');
 if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>30)outgoingFail(400,'Selecciona entre 1 y 30 insumos.');
 const seen=new Set();const rows=body.rows.map(row=>{
  if(!row||!isUuid(row.productId)||seen.has(row.productId)||quantityUnits(row.quantity)<=0n)outgoingFail(400,'Revisa insumos repetidos y cantidades positivas.');
  seen.add(row.productId);return {productId:row.productId,quantity:quantityString(quantityUnits(row.quantity))};
 }).sort((a,b)=>a.productId.localeCompare(b.productId));
 return {operation:body.operation,source:body.source,destination:body.destination,snapshot:body.snapshot,reason,confirm:true,rows};
}
// Lots arrive in FEFO order. Never convert units, spend reservations or assume an unknown cost.
/* Prepara los datos de salida que usa esta operación. */
export function allocateOutgoing(rows,lots){
 const allocations=[];
 for(const row of rows){let remaining=quantityUnits(row.quantity);
  for(const lot of lots.filter(l=>l.insumo_id===row.productId)){
   if(!remaining)break;
   if(lot.costo_unitario===null)outgoingFail(409,'El lote necesita un costo registrado antes de generar esta salida.');
   const available=quantityUnits(lot.disponible);const take=remaining<available?remaining:available;
   if(take){if((lot.unidad_dimension==='conteo'||lot.unidad==='UNIDAD')&&take%1000000n)outgoingFail(400,'Las unidades individuales deben ser enteras.');allocations.push({...lot,quantity:quantityString(take)});remaining-=take;}
  }
  if(remaining)outgoingFail(409,'Inventario disponible insuficiente o insumo incompatible. Actualiza la selección.');
 }
 return allocations;
}
