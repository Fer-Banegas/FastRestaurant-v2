/* Este archivo reúne la recepción de insumos, su validación y la actualización de existencias. */
export class ReceiptError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=message=>{throw new ReceiptError(400,message)};
/* Prepara los datos de texto que usa esta operación. */
const text=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())fail('Revisa los campos de texto obligatorios y sus longitudes.');return v.trim()};
/* Prepara los datos de decimal que usa esta operación. */
const decimal=(v,positive=false)=>{if(typeof v!=='string'||!/^\d{1,9}(?:\.\d{1,6})?$/.test(v)||positive&&!/[1-9]/.test(v))fail('Cantidades/costos inválidos: usa valores no negativos y hasta seis decimales.');return v};
/* Prepara los datos de fecha que usa esta operación. */
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T12:00:00Z'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)fail('Fecha inválida.');return v};
/* Valida los datos que corresponden a recepción. */
export function validateReceipt(body){
 if(!body||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>30||!body.header||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.operation||''))fail('Indica entre 1 y 30 filas y una clave de operación válida.');
 if(typeof body.header.documento!=='string'||!/^[a-zA-Z0-9]{0,30}$/.test(body.header.documento))fail('La factura debe contener solo letras y números, con un máximo de 30 caracteres.');
 const header={fecha:date(body.header.fecha),documento:body.header.documento,observaciones:text(body.header.observaciones,1000)};
 if(body.header.hora!==undefined){
  if(typeof body.header.hora!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.header.hora))fail('Hora de recepción inválida.');
  header.hora=body.header.hora;
 }
 if(body.header.adjunto){const a=body.header.adjunto;if(!a||!['application/pdf','image/jpeg','image/png','image/heic'].includes(a.tipo)||typeof a.datos!=='string'||a.datos.length>9786712||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.datos))fail('Adjunto inválido o mayor a 7 MB.');const bytes=Buffer.from(a.datos,'base64');const valid=a.tipo==='application/pdf'?bytes.subarray(0,5).toString()==='%PDF-':a.tipo==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):a.tipo==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.subarray(4,8).toString()==='ftyp'&&/heic|heix|hevc|hevx|mif1|msf1/.test(bytes.subarray(8,40).toString());if(!valid||!bytes.length||bytes.length>7340032)fail('El contenido del archivo no coincide con el formato permitido.');header.adjunto={nombre:text(a.nombre,180,true),tipo:a.tipo,datos:a.datos};}
 const seen=new Set();
 const rows=body.rows.map(r=>{
  if(!r||typeof r!=='object')fail('Fila inválida');
  if(r.minimo!==undefined&&r.minimo!=='')fail('El stock mínimo se administra exclusivamente desde Insumos.');
  if(typeof r.cantidad!=='string'||typeof r.costo!=='string'||!/^\d{1,5}(?:\.\d{1,6})?$/.test(r.cantidad)||!/^\d{1,5}(?:\.\d{1,6})?$/.test(r.costo))fail('Cantidad y costo unitario admiten como máximo cinco dígitos enteros y seis decimales.');
  const existing=Boolean(r.productId);if(existing&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.productId))fail('Producto inválido.');
  const row={productId:existing?r.productId:null,costoUnidad:r.costoUnidad??'base'};if(!['base','lb'].includes(row.costoUnidad))fail('Unidad del costo inválida.');for(const [key,max] of Object.entries({codigo:40,nombre:120,categoria:80,proveedor:120}))row[key]=text(existing&&['codigo','nombre','categoria'].includes(key)?String(r[key]||'Existente'):r[key],max,true);
  row.lote=r.lote==null?'':text(r.lote,100);
  row.codigo=row.codigo.toUpperCase();if(!/^[A-Z0-9][A-Z0-9_-]*$/.test(row.codigo))fail('Código interno inválido.');
  if(existing)r={...r,tipo:'materia_prima',presentacion:'granel',unidad:'unidad',contenido:'1',minimo:''};
  if(!['materia_prima','preparado','reventa'].includes(r.tipo)||!['granel','porcion','unidad','caja','bote','saco','arroba'].includes(r.presentacion)||!['lb','oz','kg','g','L','ml','unidad'].includes(r.unidad))fail('Tipo, presentación o unidad inválidos.');
  Object.assign(row,{tipo:r.tipo,presentacion:r.presentacion,unidad:r.unidad,contenido:decimal(r.contenido,true),cantidad:decimal(r.cantidad,true),costo:decimal(r.costo,true),minimo:''});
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
  if(r.temperatura!==''&&!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(r.temperatura))fail('Temperatura inválida.');row.temperatura=r.temperatura||null;row.observaciones=text(r.observaciones,100);
  const productKey = row.productId ? `id:${row.productId.toLowerCase()}` : `code:${row.codigo}`;
  if (seen.has(productKey)) fail('Este producto ya se está ingresando en esta carga. Añade la cantidad en la primera fila de ese producto o selecciona otro.');
  seen.add(productKey);
  return row;
 });
 if(body.draftVersion!==undefined&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.draftVersion))fail('Versión de borrador no válida.');
 return {operation:body.operation,header,rows,...(body.draftVersion?{draftVersion:body.draftVersion}:{})};
}

// Current day is supplied by PostgreSQL using the branch time zone.
/* Valida los datos que corresponden a recepción, fecha. */
export function validateReceiptDateWindow(receiptDate,currentDate){
 const minimum=new Date(Date.parse(currentDate+'T12:00:00Z')-3*86400000).toISOString().slice(0,10);
 if(receiptDate<minimum)fail('La fecha de recepción no puede ser anterior a tres días.');
 if(receiptDate>currentDate)fail('La fecha de recepción no puede ser futura.');
}

/* Valida los datos que corresponden a recepción, almacenamiento, modo. */
export function validateReceiptStorageMode(storage,product){
 if(!['bruto','porcionado','mixto'].includes(product)||!(storage==='mixto'||(['bruto','porcionado'].includes(storage)&&storage===product)))fail('El insumo no corresponde a la modalidad de almacenamiento de esta ubicación.');
}
