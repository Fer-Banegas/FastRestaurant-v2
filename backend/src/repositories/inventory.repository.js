/* Este archivo reúne las consultas y acciones del módulo de inventario. */
import { conservationEnforced } from '../services/inventory-conservation.js';
import {pool} from '../config/database.js';
import {supplyStockStateSql} from './inventory-supply-stock.repository.js';
// Ámbito tomado exclusivamente de la sesión. Nunca se toma empresa/sucursal del cliente.
const stockSql=`WITH ubicaciones AS (
 SELECT u.id,u.codigo,u.nombre,u.tipo,u.activa,u.clase_almacenaje,u.modalidad_stock,u.unidad_pesaje_preferida,u.unidad_porcionado_preferida,u.tipo_conservacion FROM ubicaciones_inventario u
 JOIN sucursales s ON s.id=u.sucursal_id AND s.empresa_id=u.empresa_id AND s.activa
 JOIN empresas e ON e.id=u.empresa_id AND e.activa
 WHERE u.empresa_id=$1 AND u.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito'
), posiciones AS (
 -- Una posición agotada conserva sus lotes e historial, pero no cuenta como existencia física.
 SELECT DISTINCT insumo_id,ubicacion_id FROM existencias
 WHERE empresa_id=$1 AND sucursal_id=$2 AND cantidad>0
), saldos AS (
 SELECT i.id,i.codigo,i.nombre,i.actualizado_en AS ultima_edicion,i.presentacion_tipo,i.contenido_presentacion,uc.codigo AS unidad_contenido,c.nombre AS categoria,um.codigo AS unidad,u.id AS ubicacion_id,
 coalesce(mc.minimo,p.stock_minimo) AS minimo,coalesce(p.stock_objetivo,mc.minimo) AS objetivo,
 s.costo_unitario,s.valor_inventario,s.proximo_vencimiento,coalesce(s.sin_costo,0) AS sin_costo,
 coalesce(s.fisico,0) AS fisico,coalesce(s.vencido,0) AS vencido,coalesce(s.reservado,0) AS reservado,coalesce(s.disponible,0) AS disponible,
 CASE WHEN coalesce(s.disponible,0)<=0 THEN 'sin_stock'
 WHEN coalesce(mc.minimo,p.stock_minimo) IS NULL THEN 'sin_minimo' WHEN coalesce(s.disponible,0)<=coalesce(mc.minimo,p.stock_minimo) THEN 'bajo' ELSE 'normal' END AS estado
 FROM posiciones k JOIN ubicaciones u ON u.id=k.ubicacion_id
 JOIN insumos i ON i.id=k.insumo_id AND i.empresa_id=$1 AND i.activo
 JOIN categorias_insumos c ON c.id=i.categoria_id AND c.empresa_id=$1
 JOIN unidades_medida um ON um.id=i.unidad_base_id AND um.empresa_id=$1
 LEFT JOIN unidades_medida uc ON uc.id=i.unidad_contenido_id AND uc.empresa_id=$1
 LEFT JOIN minimos_catalogo_insumos mc ON mc.empresa_id=$1 AND mc.sucursal_id=$2 AND mc.insumo_id=i.id
 LEFT JOIN politicas_stock p ON p.empresa_id=$1 AND p.sucursal_id=$2 AND p.insumo_id=i.id AND p.ubicacion_id=u.id AND p.activa
 LEFT JOIN LATERAL (
  SELECT sum(x.cantidad) AS fisico,sum(x.cantidad_reservada) AS reservado,
   count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)::int AS sin_costo,
   CASE WHEN count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)=0
     THEN round(sum(x.cantidad*l.costo_unitario_base)/nullif(sum(x.cantidad),0),6) END AS costo_unitario,
   CASE WHEN count(*) FILTER(WHERE x.cantidad>0 AND l.costo_unitario_base IS NULL)=0
     THEN round(sum(x.cantidad*l.costo_unitario_base),2) END AS valor_inventario,
   min(l.fecha_vencimiento) FILTER(WHERE x.cantidad>0 AND NOT l.bloqueado
    AND NOT lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())) AS proximo_vencimiento,
   sum(x.cantidad) FILTER(WHERE lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())) AS vencido,
   sum(CASE WHEN l.bloqueado OR lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())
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
/* Prepara los datos de inventario que usa esta operación. */
export async function inventorySummary(session,connection){
 return read(session,async(client,scope)=>{
  const locations=(await client.query(`${stockSql} SELECT u.*,${counts},coalesce(array_agg(s.nombre||' '||s.codigo||' '||s.categoria) FILTER(WHERE s.id IS NOT NULL),'{}') AS busqueda FROM ubicaciones u LEFT JOIN saldos s ON s.ubicacion_id=u.id GROUP BY u.id,u.codigo,u.nombre,u.tipo,u.activa,u.clase_almacenaje,u.modalidad_stock,u.unidad_pesaje_preferida,u.unidad_porcionado_preferida,u.tipo_conservacion ORDER BY u.nombre`,scope)).rows;
  const summary=(await client.query(`${stockSql} SELECT ${counts} FROM saldos s`,scope)).rows[0];
  return {locations,summary,consultadoEn:new Date().toISOString()};
 },connection);
}
/* Prepara los datos de inventario, ubicación que usa esta operación. */
export async function inventoryLocation(session,id,connection){
 return read(session,async(client,scope)=>{
  const location=(await client.query(`${stockSql} SELECT u.*,${counts} FROM ubicaciones u LEFT JOIN saldos s ON s.ubicacion_id=u.id WHERE u.id=$3 GROUP BY u.id,u.codigo,u.nombre,u.tipo,u.activa,u.clase_almacenaje,u.modalidad_stock,u.unidad_pesaje_preferida,u.unidad_porcionado_preferida,u.tipo_conservacion`,[...scope,id])).rows[0];
  if(!location)return null;
  const products=(await client.query(`${stockSql} SELECT id,codigo,nombre,ultima_edicion,presentacion_tipo,contenido_presentacion::text,unidad_contenido,categoria,unidad,fisico::text,vencido::text,reservado::text,disponible::text,minimo::text,objetivo::text,costo_unitario::text,valor_inventario::text,sin_costo,proximo_vencimiento::text,estado FROM saldos WHERE ubicacion_id=$3 ORDER BY nombre,id`,[...scope,id])).rows;
  return {location,products,consultadoEn:new Date().toISOString()};
 },connection);
}

/* Prepara los datos de productos que usa esta operación. */
async function catalogProducts(c,companyId,includeDetails=false,branchId){
 const details=includeDetails?`,i.descripcion,i.indicaciones_conservacion,i.actualizado_en::text AS version,stock.stock_minimo,stock.stock_version,stock.ubicaciones,(SELECT p.nombre FROM insumos_proveedores ip
  JOIN proveedores p ON (p.empresa_id,p.id)=(ip.empresa_id,ip.proveedor_id) AND p.activo
  WHERE ip.empresa_id=i.empresa_id AND ip.insumo_id=i.id ORDER BY p.nombre LIMIT 1) AS proveedor`:'';
 return (await c.query(`SELECT i.id,i.categoria_id,i.codigo,i.nombre,i.tipo,i.perecedero,i.tipos_conservacion,coalesce(i.modalidad_stock,CASE WHEN i.presentacion_tipo='porcion' OR u.codigo='PORCION' THEN 'porcionado' ELSE 'bruto' END) AS modalidad_stock,(i.modalidad_stock IS NULL) AS modalidad_por_revisar,c.nombre AS categoria,u.codigo AS unidad_base,i.presentacion_tipo,i.contenido_presentacion::text,uc.codigo AS unidad_contenido${details}
   FROM insumos i JOIN categorias_insumos c ON c.id=i.categoria_id AND c.empresa_id=i.empresa_id JOIN unidades_medida u ON u.id=i.unidad_base_id AND u.empresa_id=i.empresa_id
   LEFT JOIN unidades_medida uc ON uc.id=i.unidad_contenido_id AND uc.empresa_id=i.empresa_id ${includeDetails?`CROSS JOIN LATERAL (${supplyStockStateSql('i.id')}) stock`:''} WHERE i.empresa_id=$1 AND i.activo ORDER BY i.nombre,i.codigo`,includeDetails?[companyId,branchId]:[companyId])).rows;
}

/* Prepara los datos de inventario, insumo que usa esta operación. */
export const inventorySupplyCatalog=(session,connection)=>read(session,async(c,scope)=>({categories:(await c.query('select cfg.*,cat.nombre from configuracion_categorias_insumos cfg join categorias_insumos cat on (cat.empresa_id,cat.id)=(cfg.empresa_id,cfg.categoria_id) where cfg.empresa_id=$1 order by cfg.codigo',[scope[0]])).rows,products:await catalogProducts(c,scope[0],true,scope[1]),suppliers:(await c.query("SELECT id,nombre,'PRV-'||lpad(numero::text,greatest(6,length(numero::text)),'0') AS codigo FROM proveedores WHERE empresa_id=$1 AND activo ORDER BY nombre,id",[scope[0]])).rows}),connection);

/* Prepara los datos de inventario, receta que usa esta operación. */
export const inventoryRecipeCatalog=(session,connection)=>read(session,async(client,scope)=>{
 const {rows}=await client.query(`${stockSql}
  SELECT i.id,i.nombre,i.codigo,c.nombre AS "supplyCategory",sum(x.cantidad-x.cantidad_reservada)::text AS stock,
   sum(floor(x.cantidad-x.cantidad_reservada))::text AS whole_portions,
   array_agg(DISTINCT u.nombre ORDER BY u.nombre) AS locations,
   CASE WHEN count(*) FILTER(WHERE l.costo_unitario_base IS NULL)=0
    THEN round(100*sum((x.cantidad-x.cantidad_reservada)*l.costo_unitario_base)
     /sum(x.cantidad-x.cantidad_reservada))::text END AS cost
  FROM insumos i
  JOIN categorias_insumos c ON (c.empresa_id,c.id)=(i.empresa_id,i.categoria_id) AND c.activa
  JOIN unidades_medida um ON (um.empresa_id,um.id)=(i.empresa_id,i.unidad_base_id) AND um.codigo='PORCION' AND um.activa
  JOIN existencias x ON x.empresa_id=i.empresa_id AND x.insumo_id=i.id AND x.sucursal_id=$2
  JOIN ubicaciones u ON u.id=x.ubicacion_id AND u.modalidad_stock IN ('porcionado','mixto')
  JOIN sucursales sc ON sc.empresa_id=x.empresa_id AND sc.id=x.sucursal_id
  JOIN lotes_insumos l ON l.empresa_id=x.empresa_id AND l.id=x.lote_id AND l.insumo_id=i.id
  WHERE i.empresa_id=$1 AND i.activo
   AND coalesce(i.modalidad_stock,'porcionado') IN ('porcionado','mixto')
   AND x.cantidad>x.cantidad_reservada AND NOT l.bloqueado
   AND NOT lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())
  GROUP BY i.id,c.nombre ORDER BY i.nombre,i.codigo`,scope);
 return {supplies:rows};
},connection);

// Catálogo mínimo para reabastecer; saldos separados por ubicación, nunca por empresa del cliente.
/* Prepara los datos de inventario, recepción que usa esta operación. */
export async function inventoryReceiptCatalog(session,connection){
 return read(session,async(c,scope)=>{
  const products=await catalogProducts(c,scope[0]);
  const balances=(await c.query(`SELECT e.insumo_id AS product_id,e.ubicacion_id,sum(e.cantidad)::text AS cantidad,CASE WHEN count(*) FILTER(WHERE e.cantidad<>0 AND l.costo_unitario_base IS NULL)>0 THEN NULL ELSE round(sum(e.cantidad*coalesce(l.costo_unitario_base,0)),2)::text END AS valor_inventario FROM existencias e JOIN lotes_insumos l ON l.id=e.lote_id AND l.empresa_id=e.empresa_id JOIN ubicaciones_inventario u ON u.id=e.ubicacion_id AND u.empresa_id=e.empresa_id AND u.sucursal_id=e.sucursal_id WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito' GROUP BY e.insumo_id,e.ubicacion_id`,scope)).rows;
  const minimums=(await c.query('SELECT insumo_id AS product_id,NULL::uuid AS ubicacion_id,minimo::text FROM minimos_catalogo_insumos WHERE empresa_id=$1 AND sucursal_id=$2 UNION ALL SELECT insumo_id AS product_id,ubicacion_id,stock_minimo::text AS minimo FROM politicas_stock p WHERE empresa_id=$1 AND sucursal_id=$2 AND activa AND NOT EXISTS(SELECT 1 FROM minimos_catalogo_insumos m WHERE (m.empresa_id,m.sucursal_id,m.insumo_id)=(p.empresa_id,p.sucursal_id,p.insumo_id))',scope)).rows;
  const suppliers=(await c.query(`SELECT id,nombre,'PRV-'||lpad(numero::text,greatest(6,length(numero::text)),'0') AS codigo FROM proveedores WHERE empresa_id=$1 AND activo ORDER BY nombre`,[scope[0]])).rows;
  return {products,balances,minimums,suppliers,conservationEnforced:conservationEnforced()};
 },connection);
}

/* Prepara los datos de inventario, recepción, historial que usa esta operación. */
export async function inventoryReceiptHistory(session,connection){
 return read(session,async(c,scope)=>({receipts:(await c.query(`SELECT r.id,r.codigo,r.recibido_en,r.fecha_recepcion,r.hora_recepcion,r.estado,r.documento_proveedor,u.nombre_completo AS responsable,
 count(d.id)::int AS filas,count(DISTINCT e.insumo_id)::int AS productos,
 coalesce(round(sum(d.cantidad*d.costo_unitario),2),0)::text AS total,
 coalesce(string_agg(DISTINCT z.nombre,', '),'') AS ubicaciones
 FROM recepciones r JOIN usuarios u ON u.id=r.recibido_por AND u.empresa_id=r.empresa_id
 LEFT JOIN recepciones_detalle d ON d.recepcion_id=r.id AND d.empresa_id=r.empresa_id AND d.sucursal_id=r.sucursal_id
 LEFT JOIN existencias e ON e.id=d.existencia_id AND e.empresa_id=r.empresa_id AND e.sucursal_id=r.sucursal_id
 LEFT JOIN ubicaciones_inventario z ON z.id=e.ubicacion_id AND z.empresa_id=r.empresa_id AND z.sucursal_id=r.sucursal_id
 WHERE r.empresa_id=$1 AND r.sucursal_id=$2 GROUP BY r.id,u.nombre_completo ORDER BY r.recibido_en DESC,r.id DESC`,scope)).rows}),connection);
}

/* Prepara los datos de inventario, recepción, detalle que usa esta operación. */
export async function inventoryReceiptDetail(session,id,connection){
 return read(session,async(c,scope)=>{
  const params=[...scope,id];
  const {rows:[receipt]}=await c.query(`SELECT r.id,r.codigo,r.recibido_en,r.fecha_recepcion,r.hora_recepcion,r.estado,r.documento_proveedor,
   r.factura_adjunto->>'nombre' AS adjunto_nombre,u.nombre_completo AS responsable
   FROM recepciones r JOIN usuarios u ON u.empresa_id=r.empresa_id AND u.id=r.recibido_por
   WHERE r.empresa_id=$1 AND r.sucursal_id=$2 AND r.id=$3`,params);
  if(!receipt)return null;
  const {rows}=await c.query(`SELECT i.codigo,i.nombre,z.nombre AS ubicacion,z.modalidad_stock,p.nombre AS proveedor,um.codigo AS unidad,
   d.cantidad::text,d.costo_unitario::text,round(d.cantidad*d.costo_unitario,2)::text AS subtotal,
   l.fecha_vencimiento::text AS fecha_vencimiento,d.observaciones,
   ub.codigo AS unidad_stock,saldos.anterior::text AS stock_anterior,(saldos.anterior+ingreso.cantidad)::text AS stock_nuevo
   FROM recepciones_detalle d
   JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(d.empresa_id,d.sucursal_id,d.existencia_id)
   JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id)
   JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
   JOIN proveedores p ON (p.empresa_id,p.id)=(d.empresa_id,d.proveedor_id)
   JOIN unidades_medida um ON (um.empresa_id,um.id)=(d.empresa_id,d.unidad_id)
   JOIN unidades_medida ub ON (ub.empresa_id,ub.id)=(i.empresa_id,i.unidad_base_id)
   LEFT JOIN lotes_insumos l ON (l.empresa_id,l.id)=(e.empresa_id,e.lote_id)
   LEFT JOIN movimientos_inventario linea ON (linea.empresa_id,linea.sucursal_id,linea.recepcion_detalle_id)=(d.empresa_id,d.sucursal_id,d.id)
   LEFT JOIN LATERAL (
    SELECT min(m.ocurrido_en) AS corte,sum(m.cantidad_delta) AS cantidad
    FROM recepciones_detalle rd
    JOIN existencias re ON (re.empresa_id,re.sucursal_id,re.id)=(rd.empresa_id,rd.sucursal_id,rd.existencia_id)
    JOIN movimientos_inventario m ON (m.empresa_id,m.sucursal_id,m.recepcion_detalle_id)=(rd.empresa_id,rd.sucursal_id,rd.id)
    WHERE (rd.empresa_id,rd.sucursal_id,rd.recepcion_id)=(d.empresa_id,d.sucursal_id,d.recepcion_id)
      AND (re.insumo_id,re.ubicacion_id)=(e.insumo_id,e.ubicacion_id)
   ) ingreso ON linea.id IS NOT NULL
   LEFT JOIN LATERAL (
    SELECT coalesce(sum(m.cantidad_delta),0) AS anterior
    FROM existencias ex
    JOIN movimientos_inventario m ON (m.empresa_id,m.sucursal_id,m.existencia_id)=(ex.empresa_id,ex.sucursal_id,ex.id)
    WHERE (ex.empresa_id,ex.sucursal_id,ex.insumo_id,ex.ubicacion_id)=(e.empresa_id,e.sucursal_id,e.insumo_id,e.ubicacion_id)
      AND m.ocurrido_en<ingreso.corte
   ) saldos ON ingreso.corte IS NOT NULL
   WHERE d.empresa_id=$1 AND d.sucursal_id=$2 AND d.recepcion_id=$3
   ORDER BY linea.indice_operacion NULLS LAST,d.creado_en,d.id`,params);
  return {receipt,rows};
 },connection);
}

/* Prepara los datos de inventario, recepción, adjunto que usa esta operación. */
export function inventoryReceiptAttachment(session, id) {
 return read(session, async (client, scope) => {
  const {rows: [row]} = await client.query(`
   SELECT factura_adjunto AS adjunto
   FROM recepciones
   WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3
  `, [...scope, id]);
  return row?.adjunto ?? null;
 });
}

/* Prepara los datos de inventario, insumos que usa esta operación. */
export function inventoryExpiringSupplies(session,connection) {
 return read(session, async (client, scope) => {
  const {rows} = await client.query(`
   WITH calendario AS (
    SELECT (statement_timestamp() AT TIME ZONE zona_horaria)::date AS hoy
    FROM sucursales WHERE empresa_id=$1 AND id=$2
   )
   SELECT e.id, i.codigo, i.nombre, z.id AS ubicacion_id, z.nombre AS ubicacion, l.codigo AS lote,
     l.fecha_vencimiento::text, l.fecha_vencimiento - calendario.hoy AS dias,
     e.cantidad::text, um.codigo AS unidad, origen.recibido_en, origen.responsable, origen.codigo_entrada
   FROM existencias e
   CROSS JOIN calendario
   JOIN insumos i ON (i.empresa_id,i.id)=(e.empresa_id,e.insumo_id) AND i.activo
   JOIN unidades_medida um ON (um.empresa_id,um.id)=(i.empresa_id,i.unidad_base_id)
   JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
   JOIN lotes_insumos l ON (l.empresa_id,l.id)=(e.empresa_id,e.lote_id)
   LEFT JOIN LATERAL (
     SELECT r.recibido_en, u.nombre_completo AS responsable, r.codigo AS codigo_entrada
     FROM existencias entrada
     JOIN recepciones_detalle d ON (d.empresa_id,d.sucursal_id,d.existencia_id)=(entrada.empresa_id,entrada.sucursal_id,entrada.id)
     JOIN recepciones r ON (r.empresa_id,r.sucursal_id,r.id)=(d.empresa_id,d.sucursal_id,d.recepcion_id)
     JOIN usuarios u ON (u.empresa_id,u.id)=(r.empresa_id,r.recibido_por)
     WHERE (entrada.empresa_id,entrada.sucursal_id,entrada.lote_id)=(e.empresa_id,e.sucursal_id,e.lote_id)
       AND r.estado='confirmada'
     ORDER BY r.recibido_en,r.id LIMIT 1
   ) origen ON true
   WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.cantidad>0
     AND z.activa AND z.es_hoja AND z.tipo<>'transito'
     AND l.fecha_vencimiento <= calendario.hoy + 14
   ORDER BY l.fecha_vencimiento,i.nombre,z.nombre,e.id
  `, scope)
  return {lots: rows.filter(lot=>lot.dias>=0),expiredLots: rows.filter(lot=>lot.dias<0)}
 },connection)
}

// Las alertas comparten exactamente el saldo disponible y mínimo del detalle.
/* Prepara los datos de inventario, notificaciones que usa esta operación. */
export async function inventoryNotifications(session,connection){
 return read(session,async(client,scope)=>{
  const {rows:stock}=await client.query(`${stockSql}
   SELECT s.id AS insumo_id,s.codigo,s.nombre,s.ubicacion_id,u.nombre AS ubicacion_nombre,
    u.modalidad_stock,s.disponible::text,s.minimo::text,s.unidad,s.estado
   FROM saldos s JOIN ubicaciones u ON u.id=s.ubicacion_id
   WHERE s.estado IN ('bajo','sin_stock')
   ORDER BY (s.estado='sin_stock') DESC,u.nombre,s.nombre,s.id`,scope);
  const {lots,expiredLots}=await inventoryExpiringSupplies(session,client);
  const expirationNotice=(lot,tipo)=>({
   id:`${tipo}:${lot.id}:${lot.fecha_vencimiento}`,tipo,nombre:lot.nombre,codigo:lot.codigo,
   ubicacion_id:lot.ubicacion_id,ubicacion_nombre:lot.ubicacion,lote:lot.lote,
   fecha_vencimiento:lot.fecha_vencimiento,dias:lot.dias,
  });
  return {
   notifications:[
    ...expiredLots.map(lot=>expirationNotice(lot,'vencido')),
    ...lots.map(lot=>expirationNotice(lot,'por_vencer')),
    ...stock.map(item=>({...item,id:`${item.estado}:${item.ubicacion_id}:${item.insumo_id}`,tipo:item.estado})),
   ],
   consultadoEn:new Date().toISOString(),
  };
 },connection);
}

export async function inventorySupplyReport(session,from,to,connection){
 return read(session,async(client,scope)=>{
  const {rows}=await client.query(`${stockSql}, stock_actual AS (
   SELECT id,sum(fisico) AS stock,sum(disponible) AS disponible,
    CASE WHEN bool_and(valor_inventario IS NOT NULL) THEN sum(valor_inventario) END AS valor,
    bool_or(estado='bajo') AS bajo
   FROM saldos GROUP BY id
  ), actividad AS (
   SELECT e.insumo_id,
    coalesce(sum(m.cantidad_delta) FILTER(WHERE m.cantidad_delta>0),0) AS entradas,
    coalesce(-sum(m.cantidad_delta) FILTER(WHERE m.cantidad_delta<0),0) AS salidas,
    coalesce(-sum(m.cantidad_delta) FILTER(WHERE m.tipo IN ('consumo_pedido','consumo_manual','consumo_produccion')),0) AS consumo
   FROM movimientos_inventario m
   JOIN existencias e ON (e.empresa_id,e.sucursal_id,e.id)=(m.empresa_id,m.sucursal_id,m.existencia_id)
   JOIN ubicaciones_inventario z ON (z.empresa_id,z.sucursal_id,z.id)=(e.empresa_id,e.sucursal_id,e.ubicacion_id)
   WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND z.tipo<>'transito'
    AND m.fecha_efectiva >= ($3::date::timestamp AT TIME ZONE $5)
    AND m.fecha_efectiva < (($4::date+1)::timestamp AT TIME ZONE $5)
   GROUP BY e.insumo_id
  )
  SELECT i.id,i.codigo,i.nombre AS name,c.nombre AS category,u.codigo AS unit,
   coalesce(s.stock,0)::text AS stock,coalesce(s.disponible,0)::text AS available,
   (CASE WHEN s.id IS NULL THEN 0 ELSE s.valor END)::text AS value,
   round(s.valor/nullif(s.stock,0),6)::text AS cost,coalesce(s.bajo,false) AS low,
   coalesce(a.entradas,0)::text AS entries,coalesce(a.salidas,0)::text AS exits,coalesce(a.consumo,0)::text AS consumption
  FROM stock_actual s FULL JOIN actividad a ON a.insumo_id=s.id
  JOIN insumos i ON i.id=coalesce(s.id,a.insumo_id) AND i.empresa_id=$1
  JOIN categorias_insumos c ON (c.empresa_id,c.id)=(i.empresa_id,i.categoria_id)
  JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id)
  ORDER BY i.nombre,i.id`,[...scope,from,to,session.branch.zona_horaria]);
  return {rows};
 },connection);
}
