import { hasCapability, matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne la sincronización y recuperación de borradores de inventario. */
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
const scope=s=>[s.empresa_id,s.sucursal_id,s.usuario_id];
/* Prepara los datos de identificador único que usa esta operación. */
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
/* Prepara los datos de error que usa esta operación. */
const completedError=()=>Object.assign(new ReceiptError(409,'Esta carga ya terminó en otro dispositivo. Se cerrará el formulario.'),{reason:'DRAFT_COMPLETED'});
/* Prepara los datos de recepción que usa esta operación. */
async function receiptCompleted(c,s,operation){
 if(!operation)return false;
 return Boolean((await c.query('SELECT 1 FROM recepciones WHERE empresa_id=$1 AND sucursal_id=$2 AND recibido_por=$3 AND clave_operacion=$4',[...scope(s),operation])).rowCount);
}
const rowKeys='id mode productId lookup expanded newRegistered preparedSignature conservacion codigo nombre categoria tipo presentacion contenido unidad cantidad costo minimo ubicacion proveedor lote perecedero fabricacion vencimiento sinVencimiento motivoVencimiento temperatura condicion observaciones'.split(' ');
/* Valida los datos que corresponden a borrador. */
export function validateDraft(body,location){
 if(!uuid(location)||!body||!(body.revision===null||uuid(body.revision)))throw new ReceiptError(400,'Borrador o versión no válidos.');
 if(body.operation!=null&&!uuid(body.operation))throw new ReceiptError(400,'Operación de borrador no válida.');
 const operation=body.operation??null;
 const d=body.data;
 if(d===null)return {revision:body.revision,operation,data:null};
 if(!d||!d.header||typeof d.header!=='object'||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>30)throw new ReceiptError(400,'Indica entre 1 y 30 filas en el borrador.');
 const header={};
 for(const key of ['fecha','hora','documento','observaciones']){
  if(typeof d.header[key]!=='string'||d.header[key].length>1000)throw new ReceiptError(400,'Datos de recepción no válidos.');
  header[key]=d.header[key];
 }
 if(d.header.adjunto){
  const a=d.header.adjunto;
  if(!['application/pdf','image/png','image/jpeg','image/heic'].includes(a.tipo)||typeof a.nombre!=='string'||a.nombre.length>180||typeof a.datos!=='string'||a.datos.length>9786712||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.datos))throw new ReceiptError(400,'Adjunto del borrador no válido.');
  header.adjunto={nombre:a.nombre,tipo:a.tipo,datos:a.datos};
 }
 const rows=d.rows.map(row=>{
  if(!row||row.ubicacion!==location||(row.productId&&!uuid(row.productId)))throw new ReceiptError(400,'Las filas deben pertenecer a esta ubicación.');
  const result={};
  for(const key of rowKeys){const value=row[key];if(value===undefined)continue;if(!['string','boolean','number'].includes(typeof value)||typeof value==='string'&&value.length>2000||typeof value==='number'&&!Number.isSafeInteger(value))throw new ReceiptError(400,'Campo de borrador no válido.');result[key]=value;}
  return result;
 });
 const supplier=d.sharedSupplier;
 if(!supplier||typeof supplier.enabled!=='boolean'||typeof supplier.name!=='string'||supplier.name.length>120)throw new ReceiptError(400,'Proveedor de borrador no válido.');
 return {revision:body.revision,operation,data:{header,rows,sharedSupplier:{enabled:supplier.enabled,name:supplier.name}}};
}
/* Abre una transacción para agrupar los cambios y revertirlos juntos si falla uno de los pasos. */
async function transaction(s,fn,connection){
 if(!hasCapability('inventory'))throw new ReceiptError(403,'Borradores habilitados para este entorno.');
 const c=connection??await pool.connect();
 try{
  if(!connection)await c.query('BEGIN');
  const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
  if(!matchesCapability('inventory', identity.db, identity.usuario))throw new ReceiptError(403,'Destino no autorizado.');
  const permission=await c.query(`SELECT 1 FROM usuarios_sucursales_roles a JOIN usuarios u ON (u.empresa_id,u.id)=(a.empresa_id,a.usuario_id) AND u.activo JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id) AND r.activo JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(r.empresa_id,r.id) JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id) WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND a.usuario_id=$3 AND a.activo AND p.codigo='inventario.recibir'`,scope(s));
  if(!permission.rowCount)throw new ReceiptError(403,'No tienes permiso para gestionar borradores de recepción.');
  // Solo descarta contenido temporal del propietario; nunca ejecuta bajas de inventario.
  await c.query('UPDATE borradores_recepcion SET contenido=NULL,revision=gen_random_uuid() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND contenido IS NOT NULL AND vence_en<=clock_timestamp()',scope(s));
  const value=await fn(c);if(!connection)await c.query('COMMIT');return value;
 }catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}
}
const view=row=>({revision:row?.revision??null,operation:row?.operacion??null,expired:Boolean(row&&!row.contenido&&new Date(row.vence_en).getTime()<=Date.now()),draft:row?.contenido?{data:row.contenido,updatedAt:new Date(row.actualizado_en).getTime(),expiresAt:row.vence_en?new Date(row.vence_en).getTime():null}:null});
/* Obtiene los datos que corresponden a recepción, borrador. */
export async function getReceiptDraft(s,location,connection,operation=null){
 if(!uuid(location)||(operation!==null&&!uuid(operation)))throw new ReceiptError(400,'Ubicación u operación no válida.');
 return transaction(s,async c=>{
  const row=(await c.query(`SELECT revision,operacion,CASE WHEN vence_en>clock_timestamp() THEN contenido END AS contenido,actualizado_en,vence_en FROM borradores_recepcion WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND ubicacion_id=$4`,[...scope(s),location])).rows[0];return {...view(row),completed:await receiptCompleted(c,s,operation||row?.operacion)};
 },connection);
}
/* Prepara los datos de lista, recepción que usa esta operación. */
export async function listReceiptDrafts(s,connection){return transaction(s,async c=>({drafts:(await c.query(`SELECT d.ubicacion_id,d.vence_en FROM borradores_recepcion d JOIN ubicaciones_inventario u ON (u.empresa_id,u.sucursal_id,u.id)=(d.empresa_id,d.sucursal_id,d.ubicacion_id) WHERE d.empresa_id=$1 AND d.sucursal_id=$2 AND d.usuario_id=$3 AND d.contenido IS NOT NULL AND d.vence_en>clock_timestamp() AND u.activa`,scope(s))).rows}),connection)}
/* Guarda los datos que corresponden a recepción, borrador. */
export async function saveReceiptDraft(s,location,command,connection){return transaction(s,async c=>{
 const args=[...scope(s),location];
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`borrador:${args.join(':')}`]);
 const available=await c.query("SELECT 1 FROM ubicaciones_inventario WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND activa AND es_hoja AND tipo<>'transito'",[s.empresa_id,s.sucursal_id,location]);
 if(!available.rowCount)throw new ReceiptError(404,'Ubicación no disponible en esta sucursal.');
 const old=(await c.query('SELECT *,vence_en>clock_timestamp() AS vigente FROM borradores_recepcion WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND ubicacion_id=$4 FOR UPDATE',args)).rows[0];
 if((command.operation||old?.revision!==command.revision)&&await receiptCompleted(c,s,command.operation||old?.operacion))throw completedError();
 if((old?.revision??null)!==command.revision)throw new ReceiptError(409,'El borrador cambió en otro dispositivo. Recarga la versión del servidor antes de continuar.');
 if(command.data&&old?.contenido&&old.vigente&&(await c.query('SELECT $1::jsonb=$2::jsonb AS igual',[JSON.stringify(old.contenido),JSON.stringify(command.data)])).rows[0].igual)return view(old);
 if(command.data){
  const ids=[...new Set(command.data.rows.map(r=>r.productId).filter(Boolean))];
  if(ids.length){const allowed=await c.query('SELECT id FROM insumos WHERE empresa_id=$1 AND id=ANY($2::uuid[]) AND activo',[s.empresa_id,ids]);if(allowed.rowCount!==ids.length)throw new ReceiptError(400,'Un insumo no está disponible en esta empresa.');}
 }
 const row=(await c.query(`INSERT INTO borradores_recepcion(empresa_id,sucursal_id,usuario_id,ubicacion_id,contenido) VALUES($1,$2,$3,$4,$5::jsonb)
 ON CONFLICT(empresa_id,sucursal_id,usuario_id,ubicacion_id) DO UPDATE SET contenido=EXCLUDED.contenido,revision=gen_random_uuid(),operacion=CASE WHEN borradores_recepcion.contenido IS NULL OR borradores_recepcion.vence_en<=clock_timestamp() THEN gen_random_uuid() ELSE borradores_recepcion.operacion END,actualizado_en=clock_timestamp(),vence_en=clock_timestamp()+interval '2 hours' RETURNING *`,[...args,command.data?JSON.stringify(command.data):null])).rows[0];return view(row);
},connection)}
