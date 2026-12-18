import { matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne el registro y la consulta de pérdidas de inventario. */
import {createHash} from 'node:crypto'
import {pool} from '../config/database.js'
import {isUuid, outgoingFail as fail, quantityString, quantityUnits} from '../services/inventory-outgoing.validation.js'
import {inventoryLossReasons, inventoryLossCommentLimit, inventoryLossPortionConversionReason} from '../../../shared/inventory-loss.mjs'

function portionConversionCode(estado, motivo, codigo) {
 if (estado!=='aplicado' || motivo?.split('\n',1)[0]!==inventoryLossPortionConversionReason) return {}
 return {codigo_conversion:'POR-'+codigo.slice('BAJA-'.length)}
}

const approval = 'inventario.ajustes.aprobar'
const directLoss = 'inventario.bajas.aplicar_directa'
const lotFields = `e.id,e.insumo_id,i.nombre,u.codigo unidad,u.dimension,
 l.codigo lote,l.fecha_vencimiento::text vencimiento,l.bloqueado,
 e.cantidad::text fisico,e.cantidad_reservada::text reservado,
 (e.cantidad-e.cantidad_reservada)::text disponible,e.version::text`
const lotJoins = `JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id)
 JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id)
 JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)`

/* Abre una transacción para agrupar los cambios y revertirlos juntos si falla uno de los pasos. */
async function transaction(session, write, run, connection) {
 const client = connection ?? await pool.connect()
 const scope = [session.empresa_id, session.sucursal_id]
 try {
  if (!connection) await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const {rows:[identity]} = await client.query('SELECT current_database() db,current_user usuario')
  if (!matchesCapability('inventory', identity.db, identity.usuario)) fail(403,'Bajas habilitadas para este entorno.')
  const {rows:[access]} = await client.query(`SELECT
   usuario_tiene_permiso($1,$2,$3,'inventario.ver') AS readable,
   usuario_tiene_permiso($1,$2,$3,$4) AS reviewer,
   usuario_tiene_permiso($1,$2,$3,$5) AS direct_loss`, [...scope,session.usuario_id,approval,directLoss])
  if (!access.readable) fail(403,'No tienes permiso para consultar inventario.')
  if (write) {
   await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['inventario-recepcion:'+session.empresa_id])
   await client.query('SET CONSTRAINTS ALL DEFERRED')
  }
  const result = await run(client,scope,access)
  if (!connection) await client.query('COMMIT')
  return result
 } catch (error) {
  if (!connection) await client.query('ROLLBACK')
  throw error
 } finally {
  if (!connection) client.release()
 }
}

export function validateLoss(body) {
 const {operation,location,reason,comment,rows,direct=false} = body ?? {}
 if (typeof direct !== 'boolean') fail(400,'Modalidad de baja inválida.')
 if (!isUuid(operation) || !isUuid(location)) fail(400,'Selecciona una ubicación válida.')
 if (!inventoryLossReasons.includes(reason)) fail(400,'Selecciona un motivo de la baja.')
 if (typeof comment !== 'string' || !comment.trim() || comment.length > inventoryLossCommentLimit) {
  fail(400,`Escribe un comentario de hasta ${inventoryLossCommentLimit} caracteres.`)
 }
 if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) fail(400,'Selecciona entre 1 y 100 lotes por solicitud.')
 const seen = new Set()
 return {direct,operation:operation.toLowerCase(),location:location.toLowerCase(),reason:`${reason}\n${comment.trim()}`,rows:rows.map(row=>{
  if (!isUuid(row?.id) || seen.has(row.id.toLowerCase()) || typeof row.version !== 'string' || !/^[1-9]\d{0,18}$/.test(row.version)) fail(400,'Revisa los lotes seleccionados.')
  const quantity = quantityUnits(row.quantity)
  if (quantity <= 0n) fail(400,'Ingresa una cantidad positiva por lote.')
  seen.add(row.id.toLowerCase())
  return {id:row.id.toLowerCase(),version:row.version,quantity:quantityString(quantity)}
 }).sort((a,b)=>a.id.localeCompare(b.id))}
}

/* Lee los datos que corresponden a ubicación. */
async function readLocation(client,scope,id,lock=false) {
 if (!isUuid(id)) fail(400,'Selecciona una ubicación válida.')
 const {rows:[location]} = await client.query(`SELECT id,nombre FROM ubicaciones_inventario
  WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND activa AND es_hoja AND tipo<>'transito' ${lock?'FOR UPDATE':''}`,[...scope,id])
 if (!location) fail(404,'La ubicación activa no se encontró en esta sucursal.')
 return location
}

export function lossCatalog(session,locationId,connection) {
 return transaction(session,false,async(client,scope,{reviewer,direct_loss})=>{
  const location = await readLocation(client,scope,locationId)
  const {rows:lots} = await client.query(`SELECT ${lotFields},
   l.costo_unitario_base::text AS costo_unitario,
   round(e.cantidad*l.costo_unitario_base,2)::text AS costo_lote,
   lote_inventario_vencido(l.fecha_vencimiento,s.zona_horaria,statement_timestamp()) AS vencido
   FROM existencias e ${lotJoins}
   JOIN sucursales s ON (s.empresa_id,s.id)=(e.empresa_id,e.sucursal_id)
   WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.ubicacion_id=$3 AND e.cantidad>0
   ORDER BY i.nombre,l.fecha_vencimiento NULLS LAST,l.codigo,e.id`,[...scope,locationId])
  const requests = await readLossRequests(client,scope,session.usuario_id,reviewer,locationId)
  return {location,lots,requests,reviewer,directLoss:direct_loss}
 },connection)
}

async function readLossRequests(client,scope,userId,reviewer,locationId=null,appliedOnly=false) {
 const {rows:requests} = await client.query(`SELECT a.id,a.codigo,a.estado,a.motivo,a.motivo_rechazo,a.solicitado_en,a.aplicado_en,a.baja_directa,
    a.solicitado_por=$4 AS propia,u.nombre_completo solicitante,r.nombre_completo supervisor,z.nombre ubicacion,
    jsonb_agg(jsonb_build_object('insumo_id',i.id,'nombre',i.nombre,'lote',l.codigo,'unidad',um.codigo,
     'cantidad',(-d.cantidad_delta)::text,'costo_unitario',l.costo_unitario_base::text,
     'vencimiento',l.fecha_vencimiento) ORDER BY i.nombre,l.codigo) AS lotes
   FROM ajustes_inventario a
   JOIN usuarios u ON (u.empresa_id,u.id)=(a.empresa_id,a.solicitado_por)
   LEFT JOIN usuarios r ON (r.empresa_id,r.id)=(a.empresa_id,a.revisado_por)
   JOIN ajustes_inventario_detalle d ON (d.empresa_id,d.sucursal_id,d.ajuste_id)=(a.empresa_id,a.sucursal_id,a.id)
   JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(d.empresa_id,d.sucursal_id,d.existencia_id)
   JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
   JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id)
   JOIN unidades_medida um ON (um.empresa_id,um.id)=(i.empresa_id,i.unidad_base_id)
   JOIN lotes_insumos l ON (l.empresa_id,l.id)=(e.empresa_id,e.lote_id)
   WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND (NOT $7::boolean OR a.estado='aplicado')
     AND a.codigo='BAJA-'||a.clave_operacion::text AND (
      ($3::uuid IS NOT NULL AND ($5::boolean OR (e.ubicacion_id=$3 AND a.solicitado_por=$4)))
      OR ($3::uuid IS NULL AND (a.solicitado_por=$4 OR
       ($5::boolean AND (a.revisado_por=$4 OR a.estado='solicitado'))))
     )
   GROUP BY a.id,u.nombre_completo,r.nombre_completo,z.nombre
   ORDER BY (a.estado='solicitado') DESC,a.solicitado_en DESC,a.id LIMIT $6`,[...scope,locationId,userId,reviewer,locationId ? 100 : null,appliedOnly])
 return requests.map(request=>({...request,...portionConversionCode(request.estado,request.motivo,request.codigo)}))
}

export function lossRequests(session) {
 return transaction(session,false,async(client,scope,{reviewer})=>({
  reviewer,
  requests:await readLossRequests(client,scope,session.usuario_id,reviewer,null,true)
 }))
}

async function lockLots(client,scope,ids) {
 const {rows} = await client.query(`SELECT ${lotFields},e.ubicacion_id,
  lote_inventario_vencido(l.fecha_vencimiento,s.zona_horaria,statement_timestamp()) AS vencido
  FROM existencias e ${lotJoins}
  JOIN sucursales s ON (s.empresa_id,s.id)=(e.empresa_id,e.sucursal_id)
  WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.id=ANY($3::uuid[]) ORDER BY e.id FOR UPDATE OF e`,[...scope,ids])
 return new Map(rows.map(row=>[row.id,row]))
}

/* Comprueba los datos que corresponden a lote. */
function checkLot(lot,row,location) {
 if (!lot || lot.ubicacion_id!==location || lot.version!==row.version || quantityUnits(row.quantity)>quantityUnits(lot.disponible)) {
  fail(409,'Cambió el saldo o la ubicación de un lote. Revisa las existencias antes de continuar.')
 }
 if (lot.vencido && quantityUnits(row.quantity)!==quantityUnits(lot.fisico)) {
  fail(409,'Los lotes vencidos requieren el retiro completo. Revisa el saldo y las reservas antes de continuar.')
 }
 if ((lot.dimension==='conteo'||lot.unidad==='PORCION') && quantityUnits(row.quantity)%1000000n) fail(400,'Las unidades y porciones se descuentan en cantidades enteras.')
}

async function audit(client,session,operation,reason) {
 await client.query(`SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),
  set_config('app.clave_operacion',$3,true),set_config('app.motivo',$4,true)`,[session.usuario_id,session.id||'',operation,reason])
}

export function requestLoss(session,input,connection) {
 return transaction(session,true,async(client,scope,{direct_loss})=>{
  const code = 'BAJA-'+input.operation
  const {rows:[previous]} = await client.query('SELECT id,codigo,estado,sucursal_id,solicitado_por,motivo,baja_directa FROM ajustes_inventario WHERE empresa_id=$1 AND clave_operacion=$2',[scope[0],input.operation])
  if (previous) {
   if (previous.codigo!==code || previous.sucursal_id!==scope[1] || previous.solicitado_por!==session.usuario_id || previous.motivo!==input.reason || previous.baja_directa!==input.direct) fail(409,'La clave ya se utilizó para otra solicitud.')
   const {rows} = await client.query(`SELECT d.existencia_id AS id,d.version_esperada::text AS version,(-d.cantidad_delta)::text AS quantity,e.ubicacion_id
    FROM ajustes_inventario_detalle d JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(d.empresa_id,d.sucursal_id,d.existencia_id)
    WHERE d.empresa_id=$1 AND d.sucursal_id=$2 AND d.ajuste_id=$3 ORDER BY d.existencia_id`,[...scope,previous.id])
   const matches = rows.length===input.rows.length && rows.every((row,i)=>row.ubicacion_id===input.location&&row.id===input.rows[i].id&&row.version===input.rows[i].version&&row.quantity===input.rows[i].quantity)
   if (!matches) fail(409,'La clave ya se utilizó con otros lotes o cantidades.')
   return {id:previous.id,codigo:code,estado:previous.estado,...portionConversionCode(previous.estado,previous.motivo,code)}
  }
  if (input.direct && !direct_loss) fail(403,'No tienes permiso para aplicar bajas directas.')
  await readLocation(client,scope,input.location,true)
  const lots = await lockLots(client,scope,input.rows.map(row=>row.id))
  for (const row of input.rows) checkLot(lots.get(row.id),row,input.location)
  await audit(client,session,input.operation,input.reason)
  const {rows:[request]} = await client.query(`INSERT INTO ajustes_inventario(empresa_id,sucursal_id,codigo,solicitado_por,motivo,clave_operacion,baja_directa)
   VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,codigo,clave_operacion,motivo`,[...scope,code,session.usuario_id,input.reason,input.operation,input.direct])
  const details = []
  for (const row of input.rows) {
   const {rows:[detail]} = await client.query(`INSERT INTO ajustes_inventario_detalle(empresa_id,sucursal_id,ajuste_id,existencia_id,cantidad_delta,version_esperada)
    VALUES($1,$2,$3,$4,-$5::numeric,$6) RETURNING id AS detalle`,[...scope,request.id,row.id,row.quantity,row.version])
   details.push({detalle:detail.detalle,...row,ubicacion_id:input.location})
  }
  await client.query("UPDATE ajustes_inventario SET estado='solicitado' WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3",[...scope,request.id])
  if (input.direct) await applyLoss(client,scope,session,request,details)
  const estado = input.direct?'aplicado':'solicitado'
  return {id:request.id,codigo:request.codigo,estado,...portionConversionCode(estado,request.motivo,request.codigo)}
 },connection)
}

export function reviewLoss(session,id,body,connection) {
 const {decision,reason} = body ?? {}
 if (!isUuid(id) || !['approve','reject'].includes(decision)) fail(400,'Revisa la decisión de la solicitud.')
 if (decision==='reject' && (typeof reason!=='string'||!reason.trim()||reason.trim().length>500)) fail(400,'Explica el rechazo en hasta 500 caracteres.')
 return transaction(session,true,async(client,scope,{reviewer})=>{
  if (!reviewer) fail(403,'Se requiere permiso de aprobación de bajas.')
  const {rows:[request]} = await client.query(`SELECT * FROM ajustes_inventario WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3
   AND codigo='BAJA-'||clave_operacion::text FOR UPDATE`,[...scope,id])
  if (!request) fail(404,'Solicitud no disponible en esta sucursal.')
  if (request.solicitado_por===session.usuario_id) fail(403,'Otro supervisor debe revisar esta solicitud.')
  const terminal = decision==='approve'?'aplicado':'rechazado'
  if (request.estado===terminal && request.revisado_por===session.usuario_id &&
      (decision==='approve'||request.motivo_rechazo===reason.trim())) return {id,estado:terminal,...portionConversionCode(terminal,request.motivo,request.codigo)}
  if (request.estado!=='solicitado') fail(409,'Esta solicitud ya fue revisada.')
  await audit(client,session,request.clave_operacion,request.motivo)
  if (decision==='reject') {
   await client.query("UPDATE ajustes_inventario SET estado='rechazado',revisado_por=$4,motivo_rechazo=$5 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3",[...scope,id,session.usuario_id,reason.trim()])
   return {id,estado:terminal}
  }
  const {rows} = await client.query(`SELECT d.id detalle,d.existencia_id id,d.version_esperada::text version,(-d.cantidad_delta)::text quantity,e.ubicacion_id
   FROM ajustes_inventario_detalle d JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(d.empresa_id,d.sucursal_id,d.existencia_id)
   WHERE d.empresa_id=$1 AND d.sucursal_id=$2 AND d.ajuste_id=$3 ORDER BY d.existencia_id`,[...scope,id])
  const location = rows[0]?.ubicacion_id
  await readLocation(client,scope,location,true)
  const lots = await lockLots(client,scope,rows.map(row=>row.id))
  for (const row of rows) checkLot(lots.get(row.id),row,location)
  await applyLoss(client,scope,session,request,rows)
  return {id,estado:terminal,...portionConversionCode(terminal,request.motivo,request.codigo)}
 },connection)
}

async function applyLoss(client,scope,session,request,rows) {
 const {id} = request
 await client.query("UPDATE ajustes_inventario SET estado='aprobado',revisado_por=$4 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3",[...scope,id,session.usuario_id])
 const hash = createHash('sha256').update(JSON.stringify({id,rows})).digest('hex')
 for (const [index,row] of rows.entries()) {
  const version = (BigInt(row.version)+1n).toString()
  await client.query(`INSERT INTO movimientos_inventario(empresa_id,sucursal_id,existencia_id,tipo,cantidad_delta,version_saldo,usuario_id,motivo,
   ajuste_detalle_id,clave_operacion,indice_operacion,hash_solicitud)
   VALUES($1,$2,$3,'ajuste',-$4::numeric,$5,$6,$7,$8,$9,$10,$11)`,
   [...scope,row.id,row.quantity,version,session.usuario_id,request.motivo,row.detalle,request.clave_operacion,index+1,hash])
  await client.query('UPDATE existencias SET cantidad=cantidad-$4::numeric,version=$5 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3',[...scope,row.id,row.quantity,version])
 }
 await client.query("UPDATE ajustes_inventario SET estado='aplicado',aplicado_en=clock_timestamp() WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3",[...scope,id])
}
