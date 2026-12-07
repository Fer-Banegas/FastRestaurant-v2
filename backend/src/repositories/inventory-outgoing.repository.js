import { matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne las salidas de inventario y el registro de sus movimientos. */
import { compatibleConservation, conservationEnforced, conservationError } from '../services/inventory-conservation.js';
import { nextInventoryFolio } from './inventory-folio.repository.js';
import {createHash,randomUUID} from 'node:crypto';
import {pool} from '../config/database.js';
import {outgoingFail as fail,isUuid,allocateOutgoing} from '../services/inventory-outgoing.validation.js';
const scope=s=>[s.empresa_id,s.sucursal_id];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function authorize(c,s,write=false){
 const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
 if(!matchesCapability('inventory', identity.db, identity.usuario))fail(403,'Salidas habilitadas para este entorno.');
 const permission=write?'inventario.salidas.registrar':'inventario.ver';
 const allowed=(await c.query('select public.usuario_tiene_permiso($1,$2,$3,$4) allowed',[...scope(s),s.usuario_id,permission])).rows[0].allowed;
 if(!allowed)fail(403,'No tienes permiso para esta operación.');
}
/* Prepara los datos de existencias que usa esta operación. */
async function stock(c,s,source,lock=false){
 return (await c.query(`SELECT e.id,e.insumo_id,e.lote_id,e.version::text,e.cantidad::text,e.cantidad_reservada::text,
 (e.cantidad-e.cantidad_reservada)::text disponible,i.codigo,i.nombre,i.tipos_conservacion,u.codigo unidad,u.dimension unidad_dimension,l.codigo lote,l.costo_unitario_base::text costo_unitario,
 l.fecha_vencimiento::text vencimiento
 FROM existencias e JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id)
 JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id)
 JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
 JOIN sucursales s ON (s.empresa_id,s.id)=(e.empresa_id,e.sucursal_id)
 WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.ubicacion_id=$3 AND i.activo AND u.activa
 AND coalesce(i.modalidad_stock,CASE WHEN i.presentacion_tipo='porcion' OR u.codigo='PORCION' THEN 'porcionado' ELSE 'bruto' END)='bruto'
 AND e.cantidad>e.cantidad_reservada AND NOT l.bloqueado
 AND NOT lote_inventario_vencido(l.fecha_vencimiento,s.zona_horaria,statement_timestamp())
 ORDER BY l.fecha_vencimiento NULLS LAST,l.creado_en,e.id ${lock?'FOR UPDATE OF e,l,i':''}`,[...scope(s),source])).rows;
}
/* Prepara los datos de ubicación que usa esta operación. */
async function sourceLocation(c,s,id,lock=false){
 if(!isUuid(id))fail(400,'Ubicación inválida.');
 const row=(await c.query(`select id,nombre,modalidad_stock,tipo_conservacion from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 and activa and es_hoja and tipo<>'transito' ${lock?'for update':''}`,[...scope(s),id])).rows[0];
 if(!row||row.modalidad_stock!=='bruto')fail(400,'La salida requiere una ubicación activa en bruto.');return row;
}
/* Prepara los datos de salida que usa esta operación. */
export async function outgoingCatalog(s,id,connection){const c=connection??await pool.connect();try{
 await authorize(c,s,true);const source=await sourceLocation(c,s,id);
 const lots=await stock(c,s,id);
 const destinations=(await c.query("select id,nombre,modalidad_stock,tipo_conservacion from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja and tipo<>'transito' and modalidad_stock in('porcionado','mixto') order by nombre,id",scope(s))).rows;
 const minimums=(await c.query(`SELECT insumo_id,stock_minimo::text AS minimo FROM politicas_stock
  WHERE empresa_id=$1 AND sucursal_id=$2 AND ubicacion_id=$3 AND activa`,[...scope(s),id])).rows;
 return {source,destinations,lots,minimums,snapshot:digest(lots),conservationEnforced:conservationEnforced()};
 }finally{if(!connection)c.release()}}
/* Prepara los datos de detalle que usa esta operación. */
async function detail(c,s,id){
 if(!isUuid(id))fail(400,'Comprobante inválido.');
 const document=(await c.query('select * from salidas_materia_prima where empresa_id=$1 and sucursal_id=$2 and id=$3',[...scope(s),id])).rows[0];if(!document)fail(404,'Comprobante no disponible.');
 const rows=(await c.query(`select codigo_insumo,nombre_insumo,unidad,lote,cantidad::text,costo_unitario::text,round(cantidad*costo_unitario,2)::text subtotal from salidas_materia_prima_detalle where empresa_id=$1 and sucursal_id=$2 and salida_id=$3 order by nombre_insumo,lote,id`,[...scope(s),id])).rows;
 const total=(await c.query('select round(sum(cantidad*costo_unitario),2)::text total from salidas_materia_prima_detalle where empresa_id=$1 and sucursal_id=$2 and salida_id=$3',[...scope(s),id])).rows[0].total;
 return {document,rows,total};
}
/* Prepara los datos de salida, detalle que usa esta operación. */
export async function outgoingDetail(s,id,connection){const c=connection??await pool.connect();try{await authorize(c,s);return await detail(c,s,id)}finally{if(!connection)c.release()}}
/* Prepara los datos de salida, historial que usa esta operación. */
export async function outgoingHistory(s,source,connection){const c=connection??await pool.connect();try{
 await authorize(c,s);if(!isUuid(source))fail(400,'Ubicación inválida.');
 return {documents:(await c.query(`select d.id,d.codigo,d.registrado_en,d.responsable_nombre,d.destino_nombre,round(sum(r.cantidad*r.costo_unitario),2)::text total
 from salidas_materia_prima d join salidas_materia_prima_detalle r on (r.empresa_id,r.sucursal_id,r.salida_id)=(d.empresa_id,d.sucursal_id,d.id)
 where d.empresa_id=$1 and d.sucursal_id=$2 and d.origen_id=$3 group by d.id order by d.registrado_en desc,d.id desc`,[...scope(s),source])).rows};
 }finally{if(!connection)c.release()}}
/* Registra los datos que corresponden a salida. */
export async function registerOutgoing(s,input,connection){const c=connection??await pool.connect();const hash=digest(input);try{
 if(!connection)await c.query('begin');await c.query('set constraints all deferred');await authorize(c,s,true);
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+s.empresa_id]);
 const previous=(await c.query('select id,sucursal_id,registrado_por,hash_solicitud from salidas_materia_prima where empresa_id=$1 and clave_operacion=$2',[s.empresa_id,input.operation])).rows[0];
 if(previous){if(previous.sucursal_id!==s.sucursal_id||previous.registrado_por!==s.usuario_id||previous.hash_solicitud!==hash)fail(409,'La clave ya se utilizó con otra salida.');const result=await detail(c,s,previous.id);if(!connection)await c.query('commit');return {...result,repeated:true};}
 const source=await sourceLocation(c,s,input.source,true);
 const destination=(await c.query("select id,nombre,tipo_conservacion from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 and activa and es_hoja and tipo<>'transito' and modalidad_stock in('porcionado','mixto') for update",[...scope(s),input.destination])).rows[0];
 if(!destination)fail(400,'Selecciona un destino activo porcionado o mixto de tu sucursal.');
 const pending=(await c.query(`select 1 from conteos_inventario where empresa_id=$1 and sucursal_id=$2 and ubicacion_id=$3 and estado in('abierto','en_revision','verificacion_requerida')
 UNION ALL select 1 from ajustes_inventario_detalle d join ajustes_inventario a on a.id=d.ajuste_id join existencias e on e.id=d.existencia_id where e.empresa_id=$1 and e.sucursal_id=$2 and e.ubicacion_id=$3 and a.estado in('borrador','solicitado','aprobado')
 UNION ALL select 1 from traslados_detalle d join traslados t on t.id=d.traslado_id join existencias e on e.id in(d.existencia_origen_id,d.existencia_transito_id,d.existencia_destino_id) where e.empresa_id=$1 and e.sucursal_id=$2 and e.ubicacion_id=$3 and t.estado not in('recibido','cancelado') LIMIT 1`,[...scope(s),source.id])).rowCount;
 if(pending)fail(409,'Hay conteos, ajustes o traslados pendientes en el origen. Resuélvelos antes de continuar.');
 const lots=await stock(c,s,source.id,true);if(digest(lots)!==input.snapshot)fail(409,'El inventario o sus costos cambiaron. Actualiza y revisa la salida.');
 const selectedIds=new Set(input.rows.map(row=>row.productId));
 const incompatible=lots.find(lot=>selectedIds.has(lot.insumo_id)&&!compatibleConservation(destination.tipo_conservacion,lot.tipos_conservacion));
 if(incompatible)fail(409,conservationError(incompatible,destination));
 const allocations=allocateOutgoing(input.rows,lots);
 const user=(await c.query('select nombre_completo from usuarios where empresa_id=$1 and id=$2 and activo',[s.empresa_id,s.usuario_id])).rows[0];if(!user)fail(403,'Usuario no disponible.');
 await c.query("select set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo',$3,true),set_config('app.clave_operacion',$4,true)",[s.usuario_id,s.id||'',input.reason,input.operation]);
 const id=randomUUID(),code=await nextInventoryFolio(c,s.empresa_id,'SAL');
 await c.query(`insert into salidas_materia_prima(id,empresa_id,sucursal_id,codigo,origen_id,destino_previsto_id,registrado_por,origen_nombre,destino_nombre,responsable_nombre,motivo,clave_operacion,hash_solicitud) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[id,...scope(s),code,source.id,destination.id,s.usuario_id,source.nombre,destination.nombre,user.nombre_completo,input.reason,input.operation,hash]);
 let index=0;
 for(const lot of allocations){const movement=randomUUID(),version=(BigInt(lot.version)+1n).toString();
  await c.query(`insert into movimientos_inventario(id,empresa_id,sucursal_id,existencia_id,tipo,cantidad_delta,version_saldo,usuario_id,motivo,clave_operacion,indice_operacion,hash_solicitud) values($1,$2,$3,$4,'consumo_manual',-$5::numeric,$6,$7,$8,$9,$10,$11)`,[movement,...scope(s),lot.id,lot.quantity,version,s.usuario_id,code+' · '+input.reason,input.operation,++index,hash]);
  await c.query('update existencias set cantidad=cantidad-$1::numeric,version=$2 where empresa_id=$3 and sucursal_id=$4 and id=$5',[lot.quantity,version,...scope(s),lot.id]);
  await c.query(`insert into salidas_materia_prima_detalle(empresa_id,sucursal_id,salida_id,movimiento_id,codigo_insumo,nombre_insumo,unidad,lote,cantidad,costo_unitario) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[...scope(s),id,movement,lot.codigo,lot.nombre,lot.unidad,lot.lote,lot.quantity,lot.costo_unitario]);
 }
 const result=await detail(c,s,id);if(!connection)await c.query('commit');return result;
 }catch(error){if(!connection)await c.query('rollback');throw error}finally{if(!connection)c.release()}}
