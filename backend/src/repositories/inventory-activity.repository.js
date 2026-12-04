/* Este archivo reúne la consulta de movimientos y documentos del historial de inventario. */
import {pool} from '../config/database.js';
// Read-only history. All locations and stocks must belong to the active session branch.
async function read(s,fn,connection){const c=connection??await pool.connect();try{if(!connection)await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const result=await fn(c,[s.empresa_id,s.sucursal_id]);if(!connection)await c.query('COMMIT');return result}catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}}
/* Prepara los datos de inventario, historial que usa esta operación. */
export const inventoryActivityHistory=(s,connection)=>read(s,async(c,scope)=>{
 const outgoing=(await c.query(`SELECT d.id,'salida' AS kind,'transferidos' AS category,d.codigo,d.registrado_en fecha,d.responsable_nombre responsable,d.origen_nombre origen,d.destino_nombre destino,
 count(DISTINCT e.insumo_id)::int productos,round(sum(r.cantidad*r.costo_unitario),2)::text total,'Destino previsto · sin ingreso automático' AS estado
 FROM salidas_materia_prima d JOIN salidas_materia_prima_detalle r ON (r.empresa_id,r.sucursal_id,r.salida_id)=(d.empresa_id,d.sucursal_id,d.id)
 JOIN movimientos_inventario m ON (m.empresa_id,m.sucursal_id,m.id)=(r.empresa_id,r.sucursal_id,r.movimiento_id)

 JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(m.empresa_id,m.sucursal_id,m.existencia_id)
 WHERE d.empresa_id=$1 AND d.sucursal_id=$2 GROUP BY d.id`,scope)).rows;
 const transfers=(await c.query(`SELECT t.id,'traslado' AS kind,'transferidos' AS category,t.codigo,coalesce(t.despachado_en,t.solicitado_en) fecha,u.nombre_completo responsable,
 string_agg(DISTINCT z.nombre,', ') origen,string_agg(DISTINCT zd.nombre,', ') destino,count(DISTINCT e.insumo_id)::int productos,
 CASE WHEN bool_and(l.costo_unitario_base IS NOT NULL) THEN round(sum(d.cantidad_solicitada*l.costo_unitario_base),2)::text END total,t.estado
 FROM traslados t JOIN traslados_detalle d ON (d.empresa_id,d.traslado_id)=(t.empresa_id,t.id)
 JOIN existencias e ON (e.empresa_id,e.id)=(d.empresa_id,d.existencia_origen_id) AND e.sucursal_id=$2
 JOIN existencias ed ON (ed.empresa_id,ed.id)=(d.empresa_id,d.existencia_destino_id) AND ed.sucursal_id=$2
 JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
 JOIN ubicaciones_inventario zd ON (zd.empresa_id,zd.sucursal_id,zd.id)=(ed.empresa_id,ed.sucursal_id,ed.ubicacion_id)
 JOIN usuarios u ON (u.empresa_id,u.id)=(t.empresa_id,t.solicitado_por)
 LEFT JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
 WHERE t.empresa_id=$1 GROUP BY t.id,u.nombre_completo`,scope)).rows;
 const losses=(await c.query(`WITH downloads AS (
 SELECT coalesce(a.id,m.id) id,coalesce(a.aplicado_en,min(m.ocurrido_en)) fecha,
 string_agg(DISTINCT u.nombre_completo,', ') responsable,string_agg(DISTINCT z.nombre,', ') origen,
 count(DISTINCT e.insumo_id)::int productos,
 CASE WHEN bool_and(l.costo_unitario_base IS NOT NULL) THEN sum(round(-m.cantidad_delta*l.costo_unitario_base,2))::text END total,
 (coalesce(a.aplicado_en,min(m.ocurrido_en)) AT TIME ZONE s.zona_horaria)::date dia
 FROM movimientos_inventario m JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(m.empresa_id,m.sucursal_id,m.existencia_id)
 JOIN sucursales s ON (s.empresa_id,s.id)=(m.empresa_id,m.sucursal_id)
 JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
 JOIN usuarios u ON (u.empresa_id,u.id)=(m.empresa_id,m.usuario_id)
 LEFT JOIN ajustes_inventario_detalle ad ON (ad.empresa_id,ad.sucursal_id,ad.id)=(m.empresa_id,m.sucursal_id,m.ajuste_detalle_id)
 LEFT JOIN ajustes_inventario a ON (a.empresa_id,a.sucursal_id,a.id)=(ad.empresa_id,ad.sucursal_id,ad.ajuste_id)
 LEFT JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
 WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.cantidad_delta<0 AND m.tipo IN('merma','ajuste','consumo_manual')
 AND NOT EXISTS(SELECT 1 FROM salidas_materia_prima_detalle sd WHERE (sd.empresa_id,sd.sucursal_id,sd.movimiento_id)=(m.empresa_id,m.sucursal_id,m.id))
 GROUP BY coalesce(a.id,m.id),a.aplicado_en,s.zona_horaria
 )
 SELECT id,'baja' AS kind,'bajas' AS category,
 'DESC-'||to_char(dia,'DDMMYYYY')||'-'||row_number() OVER (PARTITION BY dia ORDER BY fecha,id) codigo,
 fecha,responsable,origen,'' AS destino,productos,total,'Aplicado' AS estado
 FROM downloads`,scope)).rows;
 return {records:[...outgoing,...transfers,...losses].sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)||a.id.localeCompare(b.id))};
},connection);
/* Prepara los datos de inventario, detalle que usa esta operación. */
export const inventoryActivityDetail=(s,kind,id,connection)=>read(s,async(c,scope)=>{
 const history=await inventoryActivityHistory(s,c);const record=history.records.find(r=>r.id===id&&r.kind===kind);if(!record)return null;
 const params=[...scope,id];let rows;
 if(kind==='salida')rows=(await c.query(`SELECT nombre_insumo nombre,lote,cantidad::text,unidad,costo_unitario::text,round(cantidad*costo_unitario,2)::text subtotal FROM salidas_materia_prima_detalle WHERE empresa_id=$1 AND sucursal_id=$2 AND salida_id=$3 ORDER BY nombre_insumo,lote,id`,params)).rows;
 else if(kind==='baja')rows=(await c.query(`SELECT i.nombre,coalesce(l.codigo,'Sin lote') lote,(-m.cantidad_delta)::text cantidad,um.codigo unidad,l.costo_unitario_base::text costo_unitario,round(-m.cantidad_delta*l.costo_unitario_base,2)::text subtotal,m.motivo
 FROM movimientos_inventario m JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(m.empresa_id,m.sucursal_id,m.existencia_id)
 LEFT JOIN ajustes_inventario_detalle ad ON (ad.empresa_id,ad.sucursal_id,ad.id)=(m.empresa_id,m.sucursal_id,m.ajuste_detalle_id)
 JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id) JOIN unidades_medida um ON (um.empresa_id,um.id)=(i.empresa_id,i.unidad_base_id)
 LEFT JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
 WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.cantidad_delta<0
 AND m.tipo IN('merma','ajuste','consumo_manual') AND coalesce(ad.ajuste_id,m.id)=$3
 AND NOT EXISTS(SELECT 1 FROM salidas_materia_prima_detalle sd WHERE (sd.empresa_id,sd.sucursal_id,sd.movimiento_id)=(m.empresa_id,m.sucursal_id,m.id))
 ORDER BY i.nombre,l.codigo,m.id`,params)).rows;
 else rows=(await c.query(`SELECT i.nombre,coalesce(l.codigo,'Sin lote') lote,d.cantidad_solicitada::text cantidad,um.codigo unidad,l.costo_unitario_base::text costo_unitario,round(d.cantidad_solicitada*l.costo_unitario_base,2)::text subtotal
 FROM traslados_detalle d JOIN existencias e ON (e.empresa_id,e.id)=(d.empresa_id,d.existencia_origen_id) AND e.sucursal_id=$2
 JOIN existencias ed ON (ed.empresa_id,ed.id)=(d.empresa_id,d.existencia_destino_id) AND ed.sucursal_id=$2
 JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id) JOIN unidades_medida um ON (um.empresa_id,um.id)=(i.empresa_id,i.unidad_base_id)
 LEFT JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(e.empresa_id,e.insumo_id,e.lote_id)
 WHERE d.empresa_id=$1 AND d.traslado_id=$3 ORDER BY i.nombre,l.codigo,d.id`,params)).rows;
 return {record,rows};
},connection);
