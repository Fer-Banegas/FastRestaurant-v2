import { hasCapability, matchesCapability } from '../config/database-profile.js';
import { isHondurasPhone } from '../../../shared/honduras-phone.mjs';
/* Este archivo reúne los borradores de pedido, sus reglas y su recuperación. */
import {tableHeldByOtherDraft,tableReservationBlocked,tableReservationStart} from './table-reservation-window.js';
import {buildPrintSnapshot,enqueueKitchenPrint} from './kitchen-print.repository.js';
import {nextKitchenFolio} from './kitchen-folio.repository.js';
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {draftUuid} from '../services/order-draft.validation.js';
const args=s=>[s.empresa_id,s.sucursal_id,s.usuario_id];
const ended=()=>Object.assign(new ReceiptError(409,'Este pedido ya terminó. Se cerrará el formulario.'),{reason:'DRAFT_COMPLETED'});
/* Prepara los datos de pedido, borrador, vista que usa esta operación. */
export const orderDraftView=r=>({revision:r?.revision??null,operation:r?.operacion??null,expired:r?.estado==='vencido',completed:['finalizado','cancelado'].includes(r?.estado),draft:r?.estado==='activo'?{data:r.contenido,updatedAt:new Date(r.actualizado_en).getTime(),expiresAt:r.vence_en?new Date(r.vence_en).getTime():null}:null});
async function ownerLock(c,s){await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`pedido-borrador:${args(s).join(':')}`]);}
async function latest(c,s){return (await c.query("SELECT * FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 ORDER BY (estado='activo') DESC,actualizado_en DESC,operacion LIMIT 1 FOR UPDATE",args(s))).rows[0];}
/* Abre una transacción para agrupar los cambios y revertirlos juntos si falla uno de los pasos. */
async function transaction(s,fn,connection,{readOnly=false,prepareDraft=!readOnly}={}){
 if(!hasCapability('orders'))throw new ReceiptError(403,'Borradores de pedidos habilitados para este entorno.');
 const c=connection??await pool.connect();
 try{
  if(!connection)await c.query(readOnly?'BEGIN READ ONLY':'BEGIN');
  const identity=(await c.query('SELECT current_database() db,current_user usuario')).rows[0];
  if(!matchesCapability('orders', identity.db, identity.usuario))throw new ReceiptError(403,'Destino no autorizado.');
  const codes=(await c.query(`SELECT DISTINCT p.codigo FROM usuarios_sucursales_roles a JOIN usuarios u ON (u.empresa_id,u.id)=(a.empresa_id,a.usuario_id) AND u.activo JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id) AND r.activo JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(r.empresa_id,r.id) JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id) WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND a.usuario_id=$3 AND a.activo`,args(s))).rows.map(p=>p.codigo);
  if(!codes.includes('dashboard.ver')||!codes.some(p=>['pedidos.ver_propios','pedidos.ver_sucursal'].includes(p)))throw new ReceiptError(403,'No tienes permiso para preparar pedidos.');
  if(prepareDraft){
   await ownerLock(c,s);
   // Vencer un carrito solo vacía su borrador, sin tocar pedidos ni catálogos.
   await c.query("UPDATE borradores_pedido SET contenido=NULL,estado='vencido',revision=gen_random_uuid() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND estado='activo' AND vence_en<=clock_timestamp()",args(s));
  }
  const result=await fn(c,codes);if(!connection)await c.query('COMMIT');return result;
 }catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}
}
/* Obtiene los datos que corresponden a pedido, borrador. */
export async function getOrderDraft(s,operation=null,connection){
 if(operation!==null&&!draftUuid(operation))throw new ReceiptError(400,'Operación no válida.');
 return transaction(s,async c=>{
  const r=operation?(await c.query('SELECT * FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4',[...args(s),operation])).rows[0]:await latest(c,s);
  return orderDraftView(r);
 },connection);
}
/* Prepara los datos de lista, pedido que usa esta operación. */
export async function listOrderTables(s,connection) {
 if(process.env.DB_NAME==='fastrestaurant_v2_dev')return {tables:null};
 if(!hasCapability('orders'))throw new ReceiptError(403,'Destino no autorizado.');
 return transaction(s,async (c,codes)=>{
  const { rows }=await c.query(`
   SELECT m.numero,m.numero_area,m.capacidad,m.area_id,a.nombre AS ubicacion,
     ${tableReservationStart} AS reserva_inicio,${tableHeldByOtherDraft} AS apartada,
     opened.abierta_en,opened.personas,opened.con_pedido,opened.cuenta_id
   FROM mesas m
   JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
   LEFT JOIN LATERAL (
     SELECT sm.abierta_en,sm.personas,EXISTS (
       SELECT 1 FROM pedidos p
       WHERE (p.empresa_id,p.sucursal_id,p.sesion_mesa_id)=(sm.empresa_id,sm.sucursal_id,sm.id)
         AND p.confirmado_en IS NOT NULL AND p.estado<>'cancelado'
     ) AS con_pedido, (
       SELECT p.id FROM pedidos p
       WHERE (p.empresa_id,p.sucursal_id,p.sesion_mesa_id)=(sm.empresa_id,sm.sucursal_id,sm.id)
         AND p.tipo='local' AND p.pedido_cuenta_id IS NULL
         AND p.estado IN ('confirmado','en_preparacion','listo','servido')
         AND ($4::boolean OR $3 IN (p.tomado_por,p.creado_por,p.confirmado_por))
         AND NOT EXISTS (SELECT 1 FROM pedidos_eventos ev
           WHERE (ev.empresa_id,ev.sucursal_id,ev.pedido_id)=(p.empresa_id,p.sucursal_id,p.id)
             AND ev.accion='terminar_servicio_mesa')
       ORDER BY p.confirmado_en,p.id LIMIT 1
     ) AS cuenta_id
     FROM sesiones_mesa_mesas mm
     JOIN sesiones_mesa sm ON (sm.empresa_id,sm.sucursal_id,sm.id)=(mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)
     WHERE (mm.empresa_id,mm.sucursal_id,mm.mesa_id)=(m.empresa_id,m.sucursal_id,m.id)
       AND mm.hasta IS NULL AND sm.cerrada_en IS NULL
     LIMIT 1
   ) opened ON true
   WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.activa AND a.activa
     AND m.numero ~ '^[1-9][0-9]{0,4}$'
   ORDER BY m.numero_area,m.numero::int`,[...args(s),codes.includes('pedidos.ver_sucursal')]);
  const {rows:locations}=await c.query(`
   SELECT id,nombre AS name FROM areas_mesas
   WHERE empresa_id=$1 AND sucursal_id=$2 AND activa ORDER BY nombre,id`,
   [s.empresa_id,s.sucursal_id]);
  return {locations,canManageLocations:codes.includes('mesas.ubicaciones.gestionar'),tables:rows.map(row=>({
   id:Number(row.numero),number:row.numero_area,name:`Mesa ${row.numero_area}`,locationName:row.ubicacion,capacity:row.capacidad,
   locationId:row.area_id,
   status:row.reserva_inicio?'reserved':row.abierta_en||row.apartada?'occupied':'available',
   apartada:Boolean(row.apartada&&!row.abierta_en&&!row.reserva_inicio),hasOrder:Boolean(row.con_pedido),accountId:row.cuenta_id,
   people:row.personas??(row.apartada||row.reserva_inicio?null:0),openedAt:row.abierta_en,reservationAt:row.reserva_inicio,
  }))};
 },connection,{readOnly:true});
}

export async function listUpcomingTableReservations(s,tableId,connection){
 if(!/^[1-9][0-9]{0,4}$/.test(tableId))throw new ReceiptError(400,'Mesa inválida.');
 return transaction(s,async (c,codes)=>{
  if(!codes.includes('mesas.ubicaciones.gestionar'))throw new ReceiptError(403,'No tienes permiso para consultar reservas.');
  const {rows}=await c.query(`SELECT r.id,r.nombre_cliente AS cliente,r.inicio,r.fin,r.personas
    FROM mesas m
    JOIN sucursales sc ON (sc.empresa_id,sc.id)=(m.empresa_id,m.sucursal_id)
    JOIN reservas_mesas rm ON (rm.empresa_id,rm.sucursal_id,rm.mesa_id)=(m.empresa_id,m.sucursal_id,m.id)
    JOIN reservas r ON (r.empresa_id,r.sucursal_id,r.id)=(rm.empresa_id,rm.sucursal_id,rm.reserva_id)
    WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.numero=$3 AND m.activa
      AND r.estado='confirmada' AND r.fin>statement_timestamp()
      AND r.inicio < ((statement_timestamp() AT TIME ZONE sc.zona_horaria)+interval '1 month') AT TIME ZONE sc.zona_horaria
    ORDER BY r.inicio,r.id`,[s.empresa_id,s.sucursal_id,tableId]);
  return {reservations:rows};
 },connection,{readOnly:true});
}

export async function cancelTableReservation(s,tableId,reservationId,connection){
 if(!/^[1-9][0-9]{0,4}$/.test(tableId)||!draftUuid(reservationId))throw new ReceiptError(400,'Reserva o mesa inválida.');
 return transaction(s,async (c,codes)=>{
  if(!codes.includes('mesas.ubicaciones.gestionar'))throw new ReceiptError(403,'No tienes permiso para cancelar reservas.');
  const scope=[s.empresa_id,s.sucursal_id];
  const {rows:[reservation]}=await c.query(`SELECT r.estado,r.fin>statement_timestamp() AS vigente
    FROM reservas r
    JOIN reservas_mesas rm ON (rm.empresa_id,rm.sucursal_id,rm.reserva_id)=(r.empresa_id,r.sucursal_id,r.id)
    JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(rm.empresa_id,rm.sucursal_id,rm.mesa_id)
    WHERE (r.empresa_id,r.sucursal_id,r.id)=($1,$2,$3) AND m.numero=$4 FOR UPDATE OF r`,
    [...scope,reservationId,tableId]);
  if(!reservation)throw new ReceiptError(404,'Reserva no disponible para esta mesa.');
  if(reservation.estado==='cancelada')return {id:reservationId};
  if(reservation.estado!=='confirmada'||!reservation.vigente)throw new ReceiptError(409,'La reserva ya no se puede cancelar.');
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Cancelar reserva de mesa',true)",[s.usuario_id,s.id||'']);
  await c.query(`UPDATE reservas SET estado='cancelada',actualizado_en=clock_timestamp()
    WHERE (empresa_id,sucursal_id,id)=($1,$2,$3)`,[...scope,reservationId]);
  return {id:reservationId};
 },connection,{prepareDraft:false});
}

export async function reserveOrderTable(s,body,connection){
 return transaction(s,async (c,codes)=>{
  if(!codes.includes('mesas.ubicaciones.gestionar'))throw new ReceiptError(403,'No tienes permiso para registrar reservas.');
  const {key,tableId,date,time,minutes=60,people}=body??{};
  const {name,phone='',notes=''}=body??{};
  if(!draftUuid(key)||!Number.isInteger(tableId)||tableId<1||tableId>99999||
    typeof name!=='string'||name.length>70||!/^(?=.*\p{L})[\p{L}\p{M} ]+$/u.test(name.trim())||
    typeof phone!=='string'||(phone&&!isHondurasPhone(phone))||
    typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
    typeof time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||
    !Number.isSafeInteger(minutes)||minutes<1||minutes>2147483647||
    !Number.isInteger(people)||people<1||people>99||typeof notes!=='string'||notes.length>200){
   throw new ReceiptError(400,'Revisa los datos de la reserva.');
  }
  const start=date+'T'+time;
  const parsed=new Date(start+'Z');
  if(date.startsWith('0000')||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,16)!==start){
   throw new ReceiptError(400,'La fecha de reserva no es válida.');
  }
  const scope=args(s);
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`reserva-operacion:${key}`]);
  const {rows:[table]}=await c.query(`SELECT m.id,m.capacidad,sc.zona_horaria FROM mesas m
    JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
    JOIN sucursales sc ON (sc.empresa_id,sc.id)=(m.empresa_id,m.sucursal_id)
    WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.numero=$3 AND m.activa AND a.activa FOR UPDATE OF m`,
    [s.empresa_id,s.sucursal_id,String(tableId)]);
  if(!table)throw new ReceiptError(404,'La mesa ya no está disponible.');
  const params=[...scope,key,table.id,start,table.zona_horaria,minutes,name.trim(),phone||null,people,notes.trim()||null];
  const {rows:[existing]}=await c.query(`SELECT r.creado_por=$3 AND rm.mesa_id=$5 AND
    r.inicio=($6::timestamp AT TIME ZONE $7) AND r.fin=r.inicio+make_interval(mins=>$8) AND
    r.nombre_cliente=$9 AND r.telefono IS NOT DISTINCT FROM $10 AND r.personas=$11 AND
    r.observaciones IS NOT DISTINCT FROM $12 AS matches
    FROM reservas r JOIN reservas_mesas rm
      ON (rm.empresa_id,rm.sucursal_id,rm.reserva_id)=(r.empresa_id,r.sucursal_id,r.id)
    WHERE (r.empresa_id,r.sucursal_id,r.id)=($1,$2,$4)`,params);
  if(existing){
   if(!existing.matches)throw new ReceiptError(409,'La solicitud ya corresponde a otra reserva.');
   return {id:key};
  }
  if(people>table.capacidad)throw new ReceiptError(409,'La cantidad de personas supera la capacidad actual de la mesa.');
  const {rows:[availability]}=await c.query(`SELECT
    $5::timestamp < date_trunc('minute',clock_timestamp() AT TIME ZONE $6) AS pasada,
    ($5::timestamp AT TIME ZONE $6) <= clock_timestamp()+interval '1 hour' AND (
      ${tableHeldByOtherDraft} OR EXISTS (
        SELECT 1 FROM sesiones_mesa_mesas mm
        WHERE (mm.empresa_id,mm.sucursal_id,mm.mesa_id)=(m.empresa_id,m.sucursal_id,m.id) AND mm.hasta IS NULL
      )
    ) AS ocupada
    FROM mesas m WHERE (m.empresa_id,m.sucursal_id,m.id)=($1,$2,$4)`,[...scope,table.id,start,table.zona_horaria]);
  if(availability.pasada)throw new ReceiptError(422,'La fecha y hora de inicio ya pasaron.');
  if(availability.ocupada)throw new ReceiptError(409,'La mesa está en uso o apartada para ese horario.');
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Registrar reserva de mesa',true)",[s.usuario_id,s.id||'']);
  await c.query(`INSERT INTO reservas(id,empresa_id,sucursal_id,creado_por,inicio,fin,nombre_cliente,telefono,personas,observaciones,estado)
    SELECT $4,$1,$2,$3,inicio,inicio+make_interval(mins=>$8),$9,$10,$11,$12,'confirmada'
    FROM (SELECT $6::timestamp AT TIME ZONE $7 AS inicio) horario
    WHERE EXISTS (SELECT 1 FROM mesas WHERE (empresa_id,sucursal_id,id)=($1,$2,$5))`,params);
  try{
   await c.query('INSERT INTO reservas_mesas(empresa_id,sucursal_id,reserva_id,mesa_id) VALUES($1,$2,$3,$4)',[s.empresa_id,s.sucursal_id,key,table.id]);
  }catch(error){
   if(error.code==='23514'&&error.message==='Reserva superpuesta')throw new ReceiptError(409,'La mesa ya tiene una reserva en ese horario.');
   throw error;
  }
  return {id:key};
 },connection,{prepareDraft:false});
}

export async function saveTableLocation(s,body,connection){
 return transaction(s,async (c,codes)=>{
  if(!codes.includes('mesas.ubicaciones.gestionar'))throw new ReceiptError(403,'No tienes permiso para administrar ubicaciones de mesas.');
  const {id,name,tableId}=body??{};
  if(id!=null&&!draftUuid(id))throw new ReceiptError(400,'Ubicación inválida.');
  const scope=[s.empresa_id,s.sucursal_id];
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Administrar ubicaciones de mesas',true)",[s.usuario_id,s.id||'']);
  if(tableId!=null){
   if(!id||!Number.isInteger(tableId)||tableId<1||tableId>99999)throw new ReceiptError(400,'Selecciona una mesa y una ubicación válidas.');
   const result=await c.query(`UPDATE mesas m SET area_id=a.id FROM areas_mesas a
    WHERE (m.empresa_id,m.sucursal_id)=(a.empresa_id,a.sucursal_id)
      AND m.empresa_id=$1 AND m.sucursal_id=$2 AND a.id=$3 AND a.activa AND m.activa AND m.numero=$4
    RETURNING m.numero`,[...scope,id,String(tableId)]);
   if(!result.rowCount)throw new ReceiptError(404,'Mesa o ubicación no disponible.');
   return {id,tableId};
  }
  const label=typeof name==='string'?name.trim():'';
  if(!label||label.length>100)throw new ReceiptError(400,'Escribe un nombre de hasta 100 caracteres.');
  try{
   const {rows:[location]}=id
    ? await c.query('UPDATE areas_mesas SET nombre=$4 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND activa RETURNING id,nombre AS name',[...scope,id,label])
    : await c.query('INSERT INTO areas_mesas(empresa_id,sucursal_id,nombre) VALUES($1,$2,$3) RETURNING id,nombre AS name',[...scope,label]);
   if(!location)throw new ReceiptError(404,'Ubicación no disponible.');
   return location;
  }catch(error){
   if(error.code==='23505')throw new ReceiptError(409,'Ya existe una ubicación con ese nombre.');
   throw error;
  }
 },connection);
}

export async function createOrderTable(s,body,connection){
 return transaction(s,async (c,codes)=>{
  if(!codes.includes('mesas.ubicaciones.gestionar'))throw new ReceiptError(403,'No tienes permiso para crear mesas.');
  const {locationId,number,capacity}=body??{};
  if(!draftUuid(locationId)||!Number.isInteger(number)||number<1||number>99999||
    !Number.isInteger(capacity)||capacity<1||capacity>20){
   throw new ReceiptError(400,'Selecciona una ubicación, un número de mesa entre 1 y 99999 y una capacidad entre 1 y 20.');
  }
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Crear mesa',true)",[s.usuario_id,s.id||'']);
  const scope=[s.empresa_id,s.sucursal_id];
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`mesas-numeracion:${scope.join(':')}`]);
  const {rows:[next]}=await c.query(`SELECT coalesce(max(numero::int),0)+1 AS numero FROM mesas
   WHERE (empresa_id,sucursal_id)=($1,$2) AND numero ~ '^[1-9][0-9]{0,4}$'`,scope);
  if(next.numero>99999)throw new ReceiptError(409,'Se agotaron los identificadores de mesas de la sucursal.');
  const {rows:[table]}=await c.query(`
   INSERT INTO mesas(empresa_id,sucursal_id,area_id,numero,capacidad,numero_area)
   SELECT empresa_id,sucursal_id,id,$4,$5,$6 FROM areas_mesas
   WHERE (empresa_id,sucursal_id,id)=($1,$2,$3) AND activa
   ON CONFLICT ON CONSTRAINT uq_mesas_numero_area DO NOTHING RETURNING id
  `,[...scope,locationId,String(next.numero),capacity,number]);
  if(table)return table;
  const {rowCount}=await c.query('SELECT 1 FROM areas_mesas WHERE (empresa_id,sucursal_id,id)=($1,$2,$3) AND activa',[s.empresa_id,s.sucursal_id,locationId]);
  if(!rowCount)throw new ReceiptError(404,'La ubicación ya no está disponible.');
  throw new ReceiptError(409,'Ya existe una mesa con ese número en esta ubicación.');
 },connection);
}
/* Guarda los datos que corresponden a pedido, borrador. */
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
 const data=command.data;
 const tableId=data.channel==='local'&&!data.accountId&&data.lines.length?data.details.local.tableId:null;
 if(tableId){
  const table=(await c.query(`SELECT id FROM mesas WHERE empresa_id=$1 AND sucursal_id=$2
    AND numero=$3 FOR UPDATE`,[s.empresa_id,s.sucursal_id,String(tableId)])).rows[0];
  if(table){
   const {blocked}=(await c.query(`SELECT (
    ${tableReservationBlocked} OR ${tableHeldByOtherDraft} OR EXISTS (
     SELECT 1 FROM sesiones_mesa_mesas mm
     WHERE (mm.empresa_id,mm.sucursal_id,mm.mesa_id)=(m.empresa_id,m.sucursal_id,m.id) AND mm.hasta IS NULL
    )) AS blocked FROM mesas m WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.id=$4`,
    [...args(s),table.id])).rows[0];
   if(blocked)throw new ReceiptError(422,'La mesa ya no está disponible. Selecciona otra mesa.');
  }
 }
 if(r?.estado==='activo'){
  const same=(await c.query('SELECT $1::jsonb=$2::jsonb same',[JSON.stringify(r.contenido),JSON.stringify(command.data)])).rows[0].same;
  if(same)return orderDraftView(r);
  return orderDraftView((await c.query("UPDATE borradores_pedido SET contenido=$5::jsonb,revision=gen_random_uuid(),actualizado_en=clock_timestamp(),vence_en=clock_timestamp()+interval '2 hours' WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 RETURNING *",[...args(s),r.operacion,JSON.stringify(command.data)])).rows[0]);
 }
 return orderDraftView((await c.query('INSERT INTO borradores_pedido(empresa_id,sucursal_id,usuario_id,contenido) VALUES($1,$2,$3,$4::jsonb) RETURNING *',[...args(s),JSON.stringify(command.data)])).rows[0]);
},connection)}
/* Prepara los datos de pedido, borrador que usa esta operación. */
export async function lockOrderDraft(c,s,revision,operation){
 if(!draftUuid(revision)||!draftUuid(operation))throw new ReceiptError(400,'Versión de pedido no válida.');
 await ownerLock(c,s);
 const r=(await c.query('SELECT *,vence_en>clock_timestamp() AS vigente FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 FOR UPDATE',[...args(s),operation])).rows[0];
 if(r&&['finalizado','cancelado'].includes(r.estado))throw ended();
 if(!r||r.estado!=='activo'||!r.vigente||r.revision!==revision)throw new ReceiptError(409,'El pedido cambió o venció. Carga la versión del servidor antes de enviarlo.');
 return r;
}
/* Prepara los datos de pedido, borrador que usa esta operación. */
export async function completeOrderDraft(c,s,operation,result,draft){
 const ticket=await buildPrintSnapshot(c,s,draft,result);
 await c.query("UPDATE borradores_pedido SET contenido=NULL,resultado=$5::jsonb,estado='finalizado',revision=gen_random_uuid(),actualizado_en=clock_timestamp() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4",[...args(s),operation,JSON.stringify({...result,impresion:ticket})]);
 result.printQueued=await enqueueKitchenPrint(c,s,operation,'kitchen',operation,ticket);
 result.operation=operation;
}
/* Completa los datos que corresponden a pedido, vista previa. */
export async function finishOrderPreview(s,command,connection){return transaction(s,async c=>{
 if (process.env.FASTRESTAURANT_DB_PROFILE === 'production') {
  throw new ReceiptError(403,'La finalización de vistas previas está reservada para pruebas.');
 }
 const r=await lockOrderDraft(c,s,command.revision,command.operation);
 if(r.contenido.accountId)throw new ReceiptError(409,'Los consumos de una cuenta requieren envío operativo a cocina.');
 if(!r.contenido.lines.length)throw new ReceiptError(400,'Agrega productos antes de finalizar la vista previa.');
 const result={number:'PRUEBA-'+r.operacion.toUpperCase(),folio:await nextKitchenFolio(c,s),real:false};
 await completeOrderDraft(c,s,r.operacion,result,r.contenido);return result;
},connection)}
