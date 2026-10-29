export class ReceiptError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=message=>{throw new ReceiptError(400,message)};
const text=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())fail('Revisa los campos de texto obligatorios y sus longitudes.');return v.trim()};
const decimal=(v,positive=false)=>{if(typeof v!=='string'||!/^\d{1,9}(?:\.\d{1,6})?$/.test(v)||positive&&!/[1-9]/.test(v))fail('Cantidades/costos inválidos: usa valores no negativos y hasta seis decimales.');return v};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T12:00:00Z'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)fail('Fecha inválida.');return v};
export function validateReceipt(body){
 if(!body||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>30||!body.header||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.operation||''))fail('Indica entre 1 y 30 filas y una clave de operación válida.');
 const header={fecha:date(body.header.fecha),documento:text(body.header.documento,100),observaciones:text(body.header.observaciones,1000)};
 const seen=new Set();
 const rows=body.rows.map(r=>{
  if(!r||typeof r!=='object')fail('Fila inválida');
  const existing=Boolean(r.productId);if(existing&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.productId))fail('Producto inválido.');
  const row={productId:existing?r.productId:null,costoUnidad:r.costoUnidad??'base'};if(!['base','lb'].includes(row.costoUnidad))fail('Unidad del costo inválida.');for(const [key,max] of Object.entries({codigo:40,nombre:120,categoria:80,proveedor:120,lote:100}))row[key]=text(existing&&['codigo','nombre','categoria'].includes(key)?String(r[key]||'Existente'):r[key],max,true);
  row.codigo=row.codigo.toUpperCase();if(!/^[A-Z0-9][A-Z0-9_-]*$/.test(row.codigo))fail('Código interno inválido.');
  if(existing)r={...r,tipo:'materia_prima',presentacion:'granel',unidad:'unidad',contenido:'1',minimo:''};
  if(!['materia_prima','preparado','reventa'].includes(r.tipo)||!['granel','porcion','unidad','caja','bote','saco','arroba'].includes(r.presentacion)||!['lb','oz','kg','g','L','ml','unidad'].includes(r.unidad))fail('Tipo, presentación o unidad inválidos.');
  Object.assign(row,{tipo:r.tipo,presentacion:r.presentacion,unidad:r.unidad,contenido:decimal(r.contenido,true),cantidad:decimal(r.cantidad,true),costo:decimal(r.costo),minimo:r.minimo===''?'':decimal(r.minimo)});
  if(['caja','bote','saco','arroba'].includes(row.presentacion)&&Number(row.cantidad)%1!==0||row.unidad==='unidad'&&Number(row.contenido)%1!==0)fail('Los empaques completos y su contenido en unidades deben ser enteros.');
  if(row.presentacion==='arroba'&&(row.unidad!=='lb'||Number(row.contenido)!==25))fail('La arroba definida corresponde a 25 lb.');
  if(row.presentacion==='granel'&&Number(row.contenido)!==1)fail('Para granel registra contenido 1 y cantidad en su unidad de medida.');
  if(row.presentacion==='unidad'&&(row.unidad!=='unidad'||Number(row.contenido)!==1))fail('La presentación unidad contiene una unidad.');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.ubicacion||''))fail('Ubicación inválida');row.ubicacion=r.ubicacion;
  if(typeof r.perecedero!=='boolean'||typeof r.sinVencimiento!=='boolean')fail('Revisa perecedero y vencimiento.');
  row.perecedero=r.perecedero;row.sinVencimiento=r.sinVencimiento;row.motivoVencimiento=text(r.motivoVencimiento,200,r.sinVencimiento);
  row.fabricacion=r.fabricacion?date(r.fabricacion):null;row.vencimiento=r.sinVencimiento?null:date(r.vencimiento);
  if(row.vencimiento&&row.vencimiento<header.fecha||row.fabricacion&&row.fabricacion>header.fecha||row.fabricacion&&row.vencimiento&&row.fabricacion>row.vencimiento)fail('Fechas de fabricación/vencimiento incompatibles con la recepción.');
  if(r.condicion!=='integro')fail('Los empaques con incidencias no se aceptan por esta recepción.');row.condicion=r.condicion;
  if(r.temperatura!==''&&!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(r.temperatura))fail('Temperatura inválida.');row.temperatura=r.temperatura||null;row.observaciones=text(r.observaciones,500);
  const key=(row.productId||row.codigo)+':'+row.lote+':'+row.ubicacion;if(seen.has(key))fail('Producto, lote y ubicación repetidos.');seen.add(key);return row;
 });return {operation:body.operation,header,rows};
}
