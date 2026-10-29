import {pool} from '../config/database.js';
import {createHash,randomUUID} from 'node:crypto';
export class LocationError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new LocationError(status,message)};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fingerprint=rows=>hash(rows.map(r=>[r.id,r.version,r.cantidad,r.cantidad_reservada]));
const scope=s=>[s.empresa_id,s.sucursal_id];
async function authorize(c,s){
 const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
 if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')fail(403,'Gestión habilitada únicamente en test.');
 const permission=await c.query("select public.usuario_tiene_permiso($1,$2,$3,'inventario.ubicaciones.gestionar') allowed",[...scope(s),s.usuario_id]);
 if(!permission.rows[0].allowed)fail(403,'No tienes permiso para gestionar ubicaciones.');
}
async function stocks(c,s,id,lock=false){return(await c.query(`select e.id,e.insumo_id,e.lote_id,e.cantidad::text,e.cantidad_reservada::text,e.version::text,i.codigo,i.nombre,u.codigo unidad from existencias e join insumos i on i.id=e.insumo_id join unidades_medida u on u.id=i.unidad_base_id where e.empresa_id=$1 and e.sucursal_id=$2 and e.ubicacion_id=$3 order by e.id ${lock?'for update of e':''}`,[...scope(s),id])).rows}
export async function listInventoryLocations(s,connection){const c=connection??await pool.connect();try{await authorize(c,s);const locations=(await c.query("select id,codigo,nombre,tipo,direccion_fisica,activa from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and es_hoja and tipo<>'transito' order by nombre",scope(s))).rows;for(const l of locations){const rows=await stocks(c,s,l.id);l.snapshot=fingerprint(rows);l.products=rows.filter(r=>Number(r.cantidad)>0||Number(r.cantidad_reservada)>0)}return {locations}}finally{if(!connection)c.release()}}
export async function manageInventoryLocation(s,body,connection){
 if(!body||!uuid(body.operation)||!['create','deactivate'].includes(body.action))fail(400,'Operación inválida.');
 const c=connection??await pool.connect();const insert=async(table,row)=>{const keys=Object.keys(row);return(await c.query(`insert into ${table}(${keys.join(',')}) values(${keys.map((_,i)=>'$'+(i+1)).join(',')}) returning *`,Object.values(row))).rows[0]};
 try{
 if(!connection)await c.query('begin');await c.query('set constraints all deferred');await authorize(c,s);
 // Compartido con recepciones: impide recibir en el origen durante su cierre.
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+s.empresa_id]);
 const reason=typeof body.reason==='string'?body.reason.trim():'';
 await c.query("select set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo',$3,true),set_config('app.clave_operacion',$4,true)",[s.usuario_id,s.id||'','Gestión de ubicaciones: '+(reason||'Alta'),body.operation]);
 let result;
 if(body.action==='create'){
 const name=typeof body.name==='string'?body.name.trim():'';const code=typeof body.code==='string'?body.code.trim().toUpperCase():'';
 if(!name||name.length>100||!code||!/^[-A-Z0-9_]{1,40}$/.test(code)||!['almacen','cocina','freezer','estante','vinera','exhibidora','externa','otra'].includes(body.type)||typeof body.address!=='string'||body.address.length>200)fail(400,'Revisa nombre, código, tipo y descripción.');
 const existing=(await c.query('select * from ubicaciones_inventario where id=$1',[body.operation])).rows[0];
 if(existing){if(existing.empresa_id!==s.empresa_id||existing.sucursal_id!==s.sucursal_id||existing.nombre!==name||existing.codigo!==code||existing.tipo!==body.type||existing.direccion_fisica!==body.address)fail(409,'La operación ya se utilizó con otros datos.');result={id:existing.id,repeated:true}}
 else {const row=await insert('ubicaciones_inventario',{id:body.operation,empresa_id:s.empresa_id,sucursal_id:s.sucursal_id,codigo:code,nombre:name,tipo:body.type,direccion_fisica:body.address});result={id:row.id}}
 }else{
 if(!uuid(body.source)||!reason||reason.length>300||typeof body.snapshot!=='string')fail(400,'Selecciona la ubicación, revisa sus saldos e indica el motivo.');
 const requestHash=hash({source:body.source,destination:body.destination||'',snapshot:body.snapshot,reason});
 const previous=(await c.query('select id,observaciones from traslados where empresa_id=$1 and clave_operacion=$2',[s.empresa_id,body.operation])).rows[0];
 if(previous){if(previous.observaciones!==requestHash)fail(409,'La operación ya se utilizó con otros datos.');result={id:body.source,transfer:previous.id,repeated:true}}
 else{
 const source=(await c.query('select * from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 for update',[...scope(s),body.source])).rows[0];
 if(!source||!source.es_hoja||source.tipo==='transito')fail(404,'Ubicación no disponible.');
 if(!source.activa)fail(409,'La ubicación ya está inactiva. Actualiza el listado.');
 if((await c.query('select 1 from ubicaciones_inventario where padre_id=$1 limit 1',[source.id])).rowCount)fail(409,'La ubicación tiene sububicaciones.');
 const rows=await stocks(c,s,source.id,true);if(fingerprint(rows)!==body.snapshot)fail(409,'El inventario cambió. Actualiza y revisa antes de confirmar.');
 if(rows.some(r=>Number(r.cantidad_reservada)>0))fail(409,'Hay inventario reservado. Resuelve las reservas antes de inactivar.');
 const pending=(await c.query(`select 1 from traslados_detalle d join traslados t on t.id=d.traslado_id join existencias e on e.id in(d.existencia_origen_id,d.existencia_transito_id,d.existencia_destino_id) where e.ubicacion_id=$1 and t.estado not in('recibido','cancelado') limit 1`,[source.id])).rowCount;
 if(pending)fail(409,'Hay traslados pendientes relacionados con esta ubicación.');
 const counts=(await c.query("select 1 from conteos_inventario where ubicacion_id=$1 and estado in('abierto','en_revision','verificacion_requerida') limit 1",[source.id])).rowCount;
 if(counts)fail(409,'Hay un conteo abierto en esta ubicación.');
 const adjustments=(await c.query("select 1 from ajustes_inventario_detalle d join ajustes_inventario a on a.id=d.ajuste_id join existencias e on e.id=d.existencia_id where e.ubicacion_id=$1 and a.estado in('borrador','solicitado','aprobado') limit 1",[source.id])).rowCount;
 if(adjustments)fail(409,'Hay un ajuste pendiente relacionado con esta ubicación.');
 const positive=rows.filter(r=>Number(r.cantidad)>0);let transfer;
 if(positive.length){
 if(body.confirmReceived!==true)fail(400,'Confirma que todo el inventario fue movido y recibido físicamente en el destino.');
 if(!uuid(body.destination)||body.destination===source.id)fail(400,'Selecciona otra ubicación para trasladar todo el inventario.');
 const dest=(await c.query("select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 and activa and es_hoja and tipo<>'transito' for update",[...scope(s),body.destination])).rows[0];if(!dest)fail(400,'Destino ajeno, inactivo o no disponible.');
 let transit=(await c.query("select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and codigo='SISTEMA-TRANSITO-CIERRE' and tipo='transito' and activa and es_hoja",scope(s))).rows[0];
 if(!transit)transit=await insert('ubicaciones_inventario',{empresa_id:s.empresa_id,sucursal_id:s.sucursal_id,codigo:'SISTEMA-TRANSITO-CIERRE',nombre:'Tránsito de cierre de ubicaciones',tipo:'transito'});
 transfer=await insert('traslados',{empresa_id:s.empresa_id,codigo:'TR-'+body.operation,solicitado_por:s.usuario_id,entregado_por:s.usuario_id,recibido_por:s.usuario_id,estado:'recibido',despachado_en:new Date(),recibido_en:new Date(),clave_operacion:body.operation,observaciones:requestHash});let index=0;
 async function target(r,location){await c.query('insert into existencias(empresa_id,sucursal_id,insumo_id,ubicacion_id,lote_id) values($1,$2,$3,$4,$5) on conflict do nothing',[...scope(s),r.insumo_id,location,r.lote_id]);return(await c.query('select id,version::text from existencias where empresa_id=$1 and sucursal_id=$2 and insumo_id=$3 and ubicacion_id=$4 and lote_id is not distinct from $5 for update',[...scope(s),r.insumo_id,location,r.lote_id])).rows[0]}
 async function move(stock,delta,type,reference){const version=(BigInt(stock.version)+1n).toString();await insert('movimientos_inventario',{empresa_id:s.empresa_id,sucursal_id:s.sucursal_id,existencia_id:stock.id,tipo:type,cantidad_delta:delta,version_saldo:version,usuario_id:s.usuario_id,motivo:reason,...reference,clave_operacion:body.operation,indice_operacion:++index,hash_solicitud:requestHash});await c.query('update existencias set cantidad=cantidad+$1::numeric,version=$2 where id=$3',[delta,version,stock.id]);stock.version=version}
 for(const r of positive){const middle=await target(r,transit.id),destination=await target(r,dest.id);const detail=await insert('traslados_detalle',{empresa_id:s.empresa_id,traslado_id:transfer.id,existencia_origen_id:r.id,existencia_transito_id:middle.id,existencia_destino_id:destination.id,cantidad_solicitada:r.cantidad});const dispatch=await insert('traslados_despachos',{empresa_id:s.empresa_id,traslado_detalle_id:detail.id,cantidad_enviada:r.cantidad,entregado_por:s.usuario_id,enviado_en:new Date(),clave_operacion:randomUUID()});await move(r,'-'+r.cantidad,'traslado_salida',{traslado_despacho_id:dispatch.id});await move(middle,r.cantidad,'traslado_transito_entrada',{traslado_despacho_id:dispatch.id});const reception=await insert('traslados_recepciones',{empresa_id:s.empresa_id,despacho_id:dispatch.id,cantidad_recibida:r.cantidad,recibido_por:s.usuario_id,recibido_en:new Date(),clave_operacion:randomUUID()});await move(middle,'-'+r.cantidad,'traslado_transito_salida',{traslado_recepcion_id:reception.id});await move(destination,r.cantidad,'traslado_entrada',{traslado_recepcion_id:reception.id})}
 }
 await c.query('update ubicaciones_inventario set activa=false where id=$1',[source.id]);result={id:source.id,transfer:transfer?.id};
 }
 }
 await c.query('set constraints all immediate');if(!connection)await c.query('commit');return result;
 }catch(e){if(!connection)await c.query('rollback');throw e}finally{if(!connection)c.release()}
}
