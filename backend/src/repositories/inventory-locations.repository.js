import { matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne las operaciones sobre las ubicaciones de inventario. */
import { compatibleConservation, conservationEnforced, conservationError, validConservationType } from '../services/inventory-conservation.js';
import { nextInventoryFolio } from './inventory-folio.repository.js';
import {pool} from '../config/database.js';
import {createHash,randomUUID} from 'node:crypto';
/* Agrupa los datos y operaciones que necesita las operaciones sobre las ubicaciones de inventario. */
export class LocationError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new LocationError(status,message)};
/* Prepara los datos de identificador único que usa esta operación. */
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fingerprint=rows=>hash(rows.map(r=>[r.id,r.version,r.cantidad,r.cantidad_reservada]));
const scope=s=>[s.empresa_id,s.sucursal_id];
async function authorize(c,s){
 const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
 if(!matchesCapability('inventory', identity.db, identity.usuario))fail(403,'Gestión habilitada para este entorno.');
 const permission=await c.query("select public.usuario_tiene_permiso($1,$2,$3,'inventario.ubicaciones.gestionar') allowed",[...scope(s),s.usuario_id]);
 if(!permission.rows[0].allowed)fail(403,'No tienes permiso para gestionar ubicaciones.');
}
async function stocks(c,s,id,lock=false){return(await c.query(`select e.id,e.insumo_id,e.lote_id,e.cantidad::text,e.cantidad_reservada::text,e.version::text,i.codigo,i.nombre,i.tipos_conservacion,u.codigo unidad from existencias e join insumos i on i.id=e.insumo_id join unidades_medida u on u.id=i.unidad_base_id where e.empresa_id=$1 and e.sucursal_id=$2 and e.ubicacion_id=$3 order by e.id ${lock?'for update of e':''}`,[...scope(s),id])).rows}
/* Prepara los datos de lista, inventario que usa esta operación. */
export async function listInventoryLocations(s,connection){const c=connection??await pool.connect();try{await authorize(c,s);const locations=(await c.query(`select z.id,z.codigo,z.nombre,z.tipo,z.direccion_fisica,z.activa,z.clase_almacenaje,z.modalidad_stock,z.tipo_conservacion,z.unidad_pesaje_preferida,z.unidad_porcionado_preferida,z.comentarios,z.creado_en,z.actualizado_en,
 case when a.actor_tipo='sistema' then 'Sistema / carga inicial' else u.nombre_completo end creado_por_nombre
 from ubicaciones_inventario z
 left join lateral (select usuario_id,actor_tipo from auditoria_eventos where empresa_id=z.empresa_id and sucursal_id=z.sucursal_id and entidad='ubicaciones_inventario' and registro_id=z.id and accion='INSERT' order by ocurrido_en,id limit 1) a on true
 left join usuarios u on u.empresa_id=z.empresa_id and u.id=a.usuario_id
 where z.empresa_id=$1 and z.sucursal_id=$2 and z.es_hoja and z.tipo<>'transito' order by z.nombre`,scope(s))).rows;for(const l of locations){const rows=await stocks(c,s,l.id);l.snapshot=fingerprint(rows);l.configuration_locked=rows.length>0;l.products=rows.filter(r=>Number(r.cantidad)>0||Number(r.cantidad_reservada)>0)}return {locations,conservationEnforced:conservationEnforced()}}finally{if(!connection)c.release()}}
/* Prepara los datos de inventario, ubicación que usa esta operación. */
export async function manageInventoryLocation(s,body,connection){
 if(!body||!uuid(body.operation)||!['create','update','deactivate'].includes(body.action))fail(400,'Operación inválida.');
 const c=connection??await pool.connect();const insert=async(table,row)=>{const keys=Object.keys(row);return(await c.query(`insert into ${table}(${keys.join(',')}) values(${keys.map((_,i)=>'$'+(i+1)).join(',')}) returning *`,Object.values(row))).rows[0]};
 try{
 if(!connection)await c.query('begin');await c.query('set constraints all deferred');await authorize(c,s);
 // Compartido con recepciones: impide recibir en el origen durante su cierre.
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+s.empresa_id]);
 const reason=typeof body.reason==='string'?body.reason.trim():'';
 await c.query("select set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo',$3,true),set_config('app.clave_operacion',$4,true)",[s.usuario_id,s.id||'','Gestión de ubicaciones: '+(reason||(body.action==='update'?'Configuración':'Alta')),body.operation]);
 let result;
 if(['create','update'].includes(body.action)){
 const name=typeof body.name==='string'?body.name.trim():'';
 const classes={almacen_seco:['almacen','AS'],freezer:['freezer','FR'],refrigerador:['otra','RF'],bodega:['almacen','BD'],camara_fria:['freezer','CF'],cocina:['cocina','CO'],estante:['estante','ES'],otra:['otra','OT']};
 const kind=body.storageClass||({almacen:'almacen_seco',freezer:'freezer',cocina:'cocina',estante:'estante'}[body.type]||'otra');
 const weightUnit=body.weightUnit==null||body.weightUnit===''?null:body.weightUnit;
 const portionUnit=body.portionUnit==null||body.portionUnit===''?null:body.portionUnit;
 const modality=body.stockMode||'mixto',comments=body.comments||'',address=body.address||'';
 if(!name||name.length>100||/[\u0000-\u001f\u007f]/.test(name)||!(weightUnit===null||(modality==='porcionado'?['oz','g','unidad']:['lb','kg']).includes(weightUnit))||!(portionUnit===null||(modality==='mixto'&&['oz','g','unidad'].includes(portionUnit)))||!Object.hasOwn(classes,kind)||!['bruto','porcionado','mixto'].includes(modality)||typeof comments!=='string'||comments.length>1000||typeof address!=='string'||address.length>200)fail(400,'Revisa nombre, tipo, modalidad y comentarios.');
 const conservationType=body.conservationType;
 if(!validConservationType(conservationType))fail(400,'Selecciona el tipo de conservación de la ubicación.');
 const [type,prefix]=classes[kind];
 const codeFor=async()=>{const matches=(await c.query('select codigo from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2',scope(s))).rows.map(r=>new RegExp('^'+prefix+'[ -]?(\\d+)$').exec(r.codigo)).filter(Boolean);return prefix+' '+String(Math.max(0,...matches.map(m=>Number(m[1])))+1).padStart(2,'0')};
 if(body.action==='create'){
 const existing=(await c.query('select * from ubicaciones_inventario where id=$1',[body.operation])).rows[0];
 if(existing){if(existing.empresa_id!==s.empresa_id||existing.sucursal_id!==s.sucursal_id||existing.nombre!==name||existing.clase_almacenaje!==kind||existing.modalidad_stock!==modality||existing.tipo_conservacion!==conservationType||existing.unidad_pesaje_preferida!==weightUnit||existing.unidad_porcionado_preferida!==portionUnit||existing.comentarios!==comments||existing.direccion_fisica!==address)fail(409,'La operación ya se utilizó con otros datos.');result={id:existing.id,repeated:true}}
 else{const row=await insert('ubicaciones_inventario',{id:body.operation,empresa_id:s.empresa_id,sucursal_id:s.sucursal_id,codigo:await codeFor(),nombre:name,tipo:type,direccion_fisica:address,clase_almacenaje:kind,modalidad_stock:modality,tipo_conservacion:conservationType,unidad_pesaje_preferida:weightUnit,unidad_porcionado_preferida:portionUnit,comentarios:comments});result={id:row.id}}
 }else{
 if(!uuid(body.source)||typeof body.expectedUpdate!=='string')fail(400,'Actualiza y selecciona la ubicación.');
 const old=(await c.query("select * from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 and es_hoja and tipo<>'transito' for update",[...scope(s),body.source])).rows[0];
 if(!old)fail(404,'Ubicación no disponible.');
 const configurationLocked=(await stocks(c,s,old.id,true)).length>0;
 const configurationChanged=old.clase_almacenaje!==kind||old.modalidad_stock!==modality||old.tipo_conservacion!==conservationType||old.unidad_pesaje_preferida!==weightUnit||old.unidad_porcionado_preferida!==portionUnit||old.comentarios!==comments||old.direccion_fisica!==address;
 if(configurationLocked&&configurationChanged)fail(409,'Esta ubicación ya tiene historial de inventario. Solo puedes cambiar su nombre.');

 const unchanged=old.nombre===name&&old.clase_almacenaje===kind&&old.modalidad_stock===modality&&old.tipo_conservacion===conservationType&&old.unidad_pesaje_preferida===weightUnit&&old.unidad_porcionado_preferida===portionUnit&&old.comentarios===comments&&old.direccion_fisica===address;
 if(unchanged&&(configurationLocked||new RegExp('^'+prefix+' \\d{2,}$').test(old.codigo))){result={id:old.id,repeated:true}}
 else{
 if(old.actualizado_en.toISOString()!==body.expectedUpdate)fail(409,'La configuración cambió. Actualiza el listado y revisa nuevamente.');
 const code=configurationLocked||new RegExp('^'+prefix+' \\d{2,}$').test(old.codigo)?old.codigo:await codeFor();
 await c.query('update ubicaciones_inventario set codigo=$1,nombre=$2,tipo=$3,direccion_fisica=$4,clase_almacenaje=$5,modalidad_stock=$6,comentarios=$7,unidad_pesaje_preferida=$8,unidad_porcionado_preferida=$9,tipo_conservacion=$10 where id=$11',[code,name,type,address,kind,modality,comments,weightUnit,portionUnit,conservationType,old.id]);result={id:old.id,codigo:code};
 }
 }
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
 const dest=(await c.query("select id,nombre,tipo_conservacion from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and id=$3 and activa and es_hoja and tipo<>'transito' for update",[...scope(s),body.destination])).rows[0];if(!dest)fail(400,'Destino ajeno, inactivo o no disponible.');
 if(conservationEnforced()){
  const products=(await c.query('SELECT nombre,tipos_conservacion FROM insumos WHERE empresa_id=$1 AND id=ANY($2::uuid[]) ORDER BY nombre',[s.empresa_id,[...new Set(positive.map(row=>row.insumo_id))]])).rows;
  if(!dest.tipo_conservacion)fail(409,conservationError({},dest));
  const incompatible=products.filter(product=>!compatibleConservation(dest.tipo_conservacion,product.tipos_conservacion));
  if(incompatible.length)fail(409,`Insumos incompatibles con «${dest.nombre}»: ${incompatible.map(product=>product.nombre).join(', ')}.`);
 }
 let transit=(await c.query("select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and codigo='SISTEMA-TRANSITO-CIERRE' and tipo='transito' and activa and es_hoja",scope(s))).rows[0];
 if(!transit)transit=await insert('ubicaciones_inventario',{empresa_id:s.empresa_id,sucursal_id:s.sucursal_id,codigo:'SISTEMA-TRANSITO-CIERRE',nombre:'Tránsito de cierre de ubicaciones',tipo:'transito'});
 transfer=await insert('traslados',{empresa_id:s.empresa_id,codigo:await nextInventoryFolio(c,s.empresa_id,'TRA'),solicitado_por:s.usuario_id,entregado_por:s.usuario_id,recibido_por:s.usuario_id,estado:'recibido',despachado_en:new Date(),recibido_en:new Date(),clave_operacion:body.operation,observaciones:requestHash});let index=0;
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
