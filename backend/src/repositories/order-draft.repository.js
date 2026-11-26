import {buildPrintSnapshot,enqueueKitchenPrint} from './kitchen-print.repository.js';
import {nextKitchenFolio} from './kitchen-folio.repository.js';
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {draftUuid} from '../services/order-draft.validation.js';
const args=s=>[s.empresa_id,s.sucursal_id,s.usuario_id];
const ended=()=>Object.assign(new ReceiptError(409,'Este pedido ya terminó. Se cerrará el formulario.'),{reason:'DRAFT_COMPLETED'});
export const orderDraftView=r=>({revision:r?.revision??null,operation:r?.operacion??null,expired:r?.estado==='vencido',completed:['finalizado','cancelado'].includes(r?.estado),draft:r?.estado==='activo'?{data:r.contenido,updatedAt:new Date(r.actualizado_en).getTime(),expiresAt:r.vence_en?new Date(r.vence_en).getTime():null}:null});
async function ownerLock(c,s){await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`pedido-borrador:${args(s).join(':')}`]);}
async function latest(c,s){return (await c.query("SELECT * FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 ORDER BY (estado='activo') DESC,actualizado_en DESC,operacion LIMIT 1 FOR UPDATE",args(s))).rows[0];}
async function transaction(s,fn,connection,{readOnly=false}={}){
 if(process.env.DB_NAME!=='fastrestaurant_v2_test')throw new ReceiptError(403,'Borradores de pedidos habilitados únicamente en test.');
 const c=connection??await pool.connect();
 try{
  if(!connection)await c.query(readOnly?'BEGIN READ ONLY':'BEGIN');
  const identity=(await c.query('SELECT current_database() db,current_user usuario')).rows[0];
  if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw new ReceiptError(403,'Destino no autorizado.');
  const codes=(await c.query(`SELECT DISTINCT p.codigo FROM usuarios_sucursales_roles a JOIN usuarios u ON (u.empresa_id,u.id)=(a.empresa_id,a.usuario_id) AND u.activo JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id) AND r.activo JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(r.empresa_id,r.id) JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id) WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND a.usuario_id=$3 AND a.activo`,args(s))).rows.map(p=>p.codigo);
  if(!codes.includes('dashboard.ver')||!codes.some(p=>['pedidos.ver_propios','pedidos.ver_sucursal'].includes(p)))throw new ReceiptError(403,'No tienes permiso para preparar pedidos.');
  if(!readOnly){
   await ownerLock(c,s);
   // Vencer un carrito solo vacía su borrador, sin tocar pedidos ni catálogos.
   await c.query("UPDATE borradores_pedido SET contenido=NULL,estado='vencido',revision=gen_random_uuid() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND estado='activo' AND vence_en<=clock_timestamp()",args(s));
  }
  const result=await fn(c);if(!connection)await c.query('COMMIT');return result;
 }catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}
}
export async function getOrderDraft(s,operation=null,connection){
 if(operation!==null&&!draftUuid(operation))throw new ReceiptError(400,'Operación no válida.');
 return transaction(s,async c=>{
  const r=operation?(await c.query('SELECT * FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4',[...args(s),operation])).rows[0]:await latest(c,s);
  return orderDraftView(r);
 },connection);
}
export async function listOrderTables(s) {
 if(process.env.DB_NAME==='fastrestaurant_v2_dev')return {tables:null};
 if(process.env.DB_NAME!=='fastrestaurant_v2_test')throw new ReceiptError(403,'Destino no autorizado.');
 return transaction(s,async c=>{
  const { rows }=await c.query(`
   SELECT m.numero FROM mesas m
   JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
   WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.activa AND a.activa
     AND m.numero ~ '^[1-9][0-9]{0,4}$'
   ORDER BY m.numero::int`,[s.empresa_id,s.sucursal_id]);
  return {tables:rows.map(({numero})=>({id:Number(numero),name:`Mesa ${numero}`}))};
 },undefined,{readOnly:true});
}
export async function saveOrderDraft(s,command,connection){return transaction(s,async c=>{
 const r=await latest(c,s);
 if(command.data){
  const ids=[...new Set(command.data.lines.flatMap(line=>line.composition?.map(i=>i.supplyId)||[]))];
  if(ids.length){
   const allowed=(await c.query('SELECT id,nombre FROM insumos WHERE empresa_id=$1 AND id=ANY($2::uuid[])',[s.empresa_id,ids])).rows;
   if(allowed.length!==ids.length)throw new ReceiptError(400,'La composición contiene insumos ajenos a esta empresa.');
   const names=new Map(allowed.map(i=>[i.id,i.nombre]));
   for(const line of command.data.lines)for(const i of line.composition||[])i.name=names.get(i.supplyId);
  }
 }
 if(command.operation){
  const previous=(await c.query('SELECT estado FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4',[...args(s),command.operation])).rows[0];
  if(['finalizado','cancelado'].includes(previous?.estado))throw ended();
 }
 if((r?.revision??null)!==command.revision||command.operation&&r?.operacion!==command.operation)throw new ReceiptError(409,'El pedido cambió en otro dispositivo. Carga la versión del servidor.');
 if(command.data===null){
  if(r?.estado==='activo')return orderDraftView((await c.query("UPDATE borradores_pedido SET contenido=NULL,estado='cancelado',revision=gen_random_uuid(),actualizado_en=clock_timestamp() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 RETURNING *",[...args(s),r.operacion])).rows[0]);
  return orderDraftView(r);
 }
 if(r?.estado==='activo'){
  const same=(await c.query('SELECT $1::jsonb=$2::jsonb same',[JSON.stringify(r.contenido),JSON.stringify(command.data)])).rows[0].same;
  if(same)return orderDraftView(r);
  return orderDraftView((await c.query("UPDATE borradores_pedido SET contenido=$5::jsonb,revision=gen_random_uuid(),actualizado_en=clock_timestamp(),vence_en=clock_timestamp()+interval '2 hours' WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 RETURNING *",[...args(s),r.operacion,JSON.stringify(command.data)])).rows[0]);
 }
 return orderDraftView((await c.query('INSERT INTO borradores_pedido(empresa_id,sucursal_id,usuario_id,contenido) VALUES($1,$2,$3,$4::jsonb) RETURNING *',[...args(s),JSON.stringify(command.data)])).rows[0]);
},connection)}
export async function lockOrderDraft(c,s,revision,operation){
 if(!draftUuid(revision)||!draftUuid(operation))throw new ReceiptError(400,'Versión de pedido no válida.');
 await ownerLock(c,s);
 const r=(await c.query('SELECT *,vence_en>clock_timestamp() AS vigente FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 FOR UPDATE',[...args(s),operation])).rows[0];
 if(r&&['finalizado','cancelado'].includes(r.estado))throw ended();
 if(!r||r.estado!=='activo'||!r.vigente||r.revision!==revision)throw new ReceiptError(409,'El pedido cambió o venció. Carga la versión del servidor antes de enviarlo.');
 return r;
}
export async function completeOrderDraft(c,s,operation,result,draft){
 const ticket=await buildPrintSnapshot(c,s,draft,result);
 await c.query("UPDATE borradores_pedido SET contenido=NULL,resultado=$5::jsonb,estado='finalizado',revision=gen_random_uuid(),actualizado_en=clock_timestamp() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4",[...args(s),operation,JSON.stringify({...result,impresion:ticket})]);
 result.printQueued=await enqueueKitchenPrint(c,s,operation,'kitchen',operation,ticket);
 result.operation=operation;
}
export async function finishOrderPreview(s,command,connection){return transaction(s,async c=>{
 const r=await lockOrderDraft(c,s,command.revision,command.operation);
 if(r.contenido.accountId)throw new ReceiptError(409,'Los consumos de una cuenta requieren envío operativo a cocina.');
 if(!r.contenido.lines.length)throw new ReceiptError(400,'Agrega productos antes de finalizar la vista previa.');
 const result={number:'PRUEBA-'+r.operacion.toUpperCase(),folio:await nextKitchenFolio(c,s),real:false};
 await completeOrderDraft(c,s,r.operacion,result,r.contenido);return result;
},connection)}
