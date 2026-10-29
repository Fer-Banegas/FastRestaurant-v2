import {pool} from '../config/database.js';
// Ámbito tomado exclusivamente de la sesión. Nunca se toma empresa/sucursal del cliente.
const stockSql=`WITH ubicaciones AS (
 SELECT u.id,u.codigo,u.nombre,u.tipo,u.activa FROM ubicaciones_inventario u
 JOIN sucursales s ON s.id=u.sucursal_id AND s.empresa_id=u.empresa_id AND s.activa
 JOIN empresas e ON e.id=u.empresa_id AND e.activa
 WHERE u.empresa_id=$1 AND u.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito'
), posiciones AS (
 SELECT insumo_id,ubicacion_id FROM existencias WHERE empresa_id=$1 AND sucursal_id=$2
 UNION SELECT insumo_id,ubicacion_id FROM politicas_stock WHERE empresa_id=$1 AND sucursal_id=$2 AND activa
), saldos AS (
 SELECT i.id,i.codigo,i.nombre,i.actualizado_en AS ultima_edicion,i.presentacion_tipo,i.contenido_presentacion,uc.codigo AS unidad_contenido,c.nombre AS categoria,um.codigo AS unidad,u.id AS ubicacion_id,
 p.stock_minimo AS minimo,p.stock_objetivo AS objetivo,
 s.costo_unitario,s.valor_inventario,s.proximo_vencimiento,coalesce(s.sin_costo,0) AS sin_costo,
 coalesce(s.fisico,0) AS fisico,coalesce(s.reservado,0) AS reservado,coalesce(s.disponible,0) AS disponible,
 CASE WHEN coalesce(s.disponible,0)<=0 THEN 'sin_stock'
 WHEN p.stock_minimo IS NULL THEN 'sin_minimo' WHEN coalesce(s.disponible,0)<=p.stock_minimo THEN 'bajo' ELSE 'normal' END AS estado
 FROM posiciones k JOIN ubicaciones u ON u.id=k.ubicacion_id
 JOIN insumos i ON i.id=k.insumo_id AND i.empresa_id=$1 AND i.activo
 JOIN categorias_insumos c ON c.id=i.categoria_id AND c.empresa_id=$1
 JOIN unidades_medida um ON um.id=i.unidad_base_id AND um.empresa_id=$1
 LEFT JOIN unidades_medida uc ON uc.id=i.unidad_contenido_id AND uc.empresa_id=$1
 LEFT JOIN politicas_stock p ON p.empresa_id=$1 AND p.sucursal_id=$2 AND p.insumo_id=i.id AND p.ubicacion_id=u.id AND p.activa
 LEFT JOIN LATERAL (
  SELECT sum(x.cantidad) AS fisico,sum(x.cantidad_reservada) AS reservado,
   count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)::int AS sin_costo,
   CASE WHEN count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)=0
     THEN round(sum(x.cantidad*l.costo_unitario_base)/nullif(sum(x.cantidad),0),6) END AS costo_unitario,
   CASE WHEN count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)=0
     THEN round(sum(x.cantidad*l.costo_unitario_base),2) END AS valor_inventario,
   min(l.fecha_vencimiento) FILTER(WHERE x.cantidad>0) AS proximo_vencimiento,
   sum(CASE WHEN l.bloqueado OR (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento<(clock_timestamp() AT TIME ZONE sc.zona_horaria)::date)
       THEN 0 ELSE x.cantidad-x.cantidad_reservada END) AS disponible
  FROM existencias x JOIN sucursales sc ON sc.id=x.sucursal_id AND sc.empresa_id=x.empresa_id
  LEFT JOIN lotes_insumos l ON l.id=x.lote_id AND l.empresa_id=x.empresa_id AND l.insumo_id=x.insumo_id
  WHERE x.empresa_id=$1 AND x.sucursal_id=$2 AND x.insumo_id=i.id AND x.ubicacion_id=u.id
 ) s ON true
)`;
const counts=`count(s.id)::int AS total,count(s.id) FILTER(WHERE s.estado='normal')::int AS normal,
 count(s.id) FILTER(WHERE s.estado='bajo')::int AS bajo,count(s.id) FILTER(WHERE s.estado='sin_stock')::int AS sin_stock,count(s.id) FILTER(WHERE s.estado='sin_minimo')::int AS sin_minimo`;
async function read(session,fn,connection){
 const client=connection??await pool.connect();
 try{
  if(!connection)await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const result=await fn(client,[session.empresa_id,session.sucursal_id]);
  if(!connection)await client.query('COMMIT');
  return result;
 }catch(error){if(!connection)await client.query('ROLLBACK');throw error}finally{if(!connection)client.release()}
}
export async function inventorySummary(session,connection){
 return read(session,async(client,scope)=>{
  const locations=(await client.query(`${stockSql} SELECT u.*,${counts},coalesce(array_agg(s.nombre||' '||s.codigo||' '||s.categoria) FILTER(WHERE s.id IS NOT NULL),'{}') AS busqueda FROM ubicaciones u LEFT JOIN saldos s ON s.ubicacion_id=u.id GROUP BY u.id,u.codigo,u.nombre,u.tipo,u.activa ORDER BY u.nombre`,scope)).rows;
  const summary=(await client.query(`${stockSql} SELECT ${counts} FROM saldos s`,scope)).rows[0];
  return {locations,summary,consultadoEn:new Date().toISOString()};
 },connection);
}
export async function inventoryLocation(session,id,connection){
 return read(session,async(client,scope)=>{
  const location=(await client.query(`${stockSql} SELECT u.*,${counts} FROM ubicaciones u LEFT JOIN saldos s ON s.ubicacion_id=u.id WHERE u.id=$3 GROUP BY u.id,u.codigo,u.nombre,u.tipo,u.activa`,[...scope,id])).rows[0];
  if(!location)return null;
  const products=(await client.query(`${stockSql} SELECT id,codigo,nombre,ultima_edicion,presentacion_tipo,contenido_presentacion::text,unidad_contenido,categoria,unidad,fisico::text,reservado::text,disponible::text,minimo::text,objetivo::text,costo_unitario::text,valor_inventario::text,sin_costo,proximo_vencimiento::text,estado FROM saldos WHERE ubicacion_id=$3 ORDER BY nombre,id`,[...scope,id])).rows;
  return {location,products,consultadoEn:new Date().toISOString()};
 },connection);
}

// Catálogo mínimo para reabastecer; saldos separados por ubicación, nunca por empresa del cliente.
export async function inventoryReceiptCatalog(session){
 return read(session,async(c,scope)=>{
  const products=(await c.query(`SELECT i.id,i.codigo,i.nombre,i.tipo,i.perecedero,c.nombre AS categoria,u.codigo AS unidad_base,i.presentacion_tipo,i.contenido_presentacion::text,uc.codigo AS unidad_contenido
   FROM insumos i JOIN categorias_insumos c ON c.id=i.categoria_id AND c.empresa_id=i.empresa_id JOIN unidades_medida u ON u.id=i.unidad_base_id AND u.empresa_id=i.empresa_id
   LEFT JOIN unidades_medida uc ON uc.id=i.unidad_contenido_id AND uc.empresa_id=i.empresa_id WHERE i.empresa_id=$1 AND i.activo ORDER BY i.nombre,i.codigo`,[scope[0]])).rows;
  const balances=(await c.query(`SELECT e.insumo_id AS product_id,e.ubicacion_id,sum(e.cantidad)::text AS cantidad FROM existencias e JOIN ubicaciones_inventario u ON u.id=e.ubicacion_id AND u.empresa_id=e.empresa_id AND u.sucursal_id=e.sucursal_id WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito' GROUP BY e.insumo_id,e.ubicacion_id`,scope)).rows;
  return {products,balances};
 });
}

export async function inventoryReceiptHistory(session,connection){
 return read(session,async(c,scope)=>({receipts:(await c.query(`SELECT r.id,r.codigo,r.recibido_en,r.fecha_recepcion,r.estado,r.documento_proveedor,u.nombre_completo AS responsable,
 count(d.id)::int AS filas,count(DISTINCT e.insumo_id)::int AS productos,
 coalesce(round(sum(d.cantidad*d.costo_unitario),2),0)::text AS total,
 coalesce(string_agg(DISTINCT z.nombre,', '),'') AS ubicaciones
 FROM recepciones r JOIN usuarios u ON u.id=r.recibido_por AND u.empresa_id=r.empresa_id
 LEFT JOIN recepciones_detalle d ON d.recepcion_id=r.id AND d.empresa_id=r.empresa_id AND d.sucursal_id=r.sucursal_id
 LEFT JOIN existencias e ON e.id=d.existencia_id AND e.empresa_id=r.empresa_id AND e.sucursal_id=r.sucursal_id
 LEFT JOIN ubicaciones_inventario z ON z.id=e.ubicacion_id AND z.empresa_id=r.empresa_id AND z.sucursal_id=r.sucursal_id
 WHERE r.empresa_id=$1 AND r.sucursal_id=$2 GROUP BY r.id,u.nombre_completo ORDER BY r.recibido_en DESC,r.id DESC LIMIT 20`,scope)).rows}),connection);
}
