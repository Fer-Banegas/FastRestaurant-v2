// Diagnóstico de solo lectura: no exporta credenciales ni datos de acceso.
/* Este archivo reúne la comprobación de los datos que permanecen guardados en PostgreSQL. */
import assert from 'node:assert/strict';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.ok(['fastrestaurant_v2_test','fastrestaurant_v2_dev'].includes(process.env.DB_NAME));
assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const c=await pool.connect();
try{
 const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
 assert.equal(identity.db,process.env.DB_NAME);assert.equal(identity.usuario,'fastrestaurant_v2_app');
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const settings=(await c.query("select name,setting from pg_settings where name in ('fsync','synchronous_commit','full_page_writes','wal_level','archive_mode','data_checksums') order by name")).rows;
 const tables=['categorias_insumos','insumos','ubicaciones_inventario','recepciones','recepciones_detalle','lotes_insumos','existencias','movimientos_inventario','salidas_materia_prima','productos_menu','recetas','recetas_ingredientes','producciones','pedidos','borradores_recepcion','borradores_pedido'];
 const summary={};
 for(const table of tables){
  const {rows:[{count,fingerprint}]}=await c.query(`select count(*)::int count,md5(coalesce(string_agg(row_to_json(t)::text,E'\n' order by row_to_json(t)::text),'')) fingerprint from ${table} t`);
  summary[table]={count,fingerprint};
 }
 const locations=(await c.query(`select u.codigo,u.nombre,u.modalidad_stock,u.activa,s.nombre sucursal,count(distinct x.insumo_id)::int productos,count(x.id)::int posiciones from ubicaciones_inventario u join sucursales s on s.id=u.sucursal_id left join existencias x on (x.empresa_id,x.sucursal_id,x.ubicacion_id)=(u.empresa_id,u.sucursal_id,u.id) group by u.id,s.nombre order by u.codigo`)).rows;
 const receipts=(await c.query(`select r.codigo,r.estado,r.creado_en,r.recibido_en,count(d.id)::int filas,string_agg(distinct i.nombre,', ' order by i.nombre) productos,string_agg(distinct u.nombre,', ' order by u.nombre) ubicaciones from recepciones r left join recepciones_detalle d on d.recepcion_id=r.id left join existencias x on x.id=d.existencia_id left join insumos i on i.id=x.insumo_id left join ubicaciones_inventario u on u.id=x.ubicacion_id group by r.id order by r.creado_en`)).rows;
 const alitas=(await c.query(`select i.codigo,i.nombre,i.modalidad_stock,u.nombre ubicacion,x.cantidad::text,x.cantidad_reservada::text,l.costo_unitario_base::text from insumos i left join existencias x on x.insumo_id=i.id and x.empresa_id=i.empresa_id left join ubicaciones_inventario u on u.id=x.ubicacion_id left join lotes_insumos l on l.id=x.lote_id where lower(i.nombre) like '%alita%' order by i.codigo`)).rows;
 const reconciliation=(await c.query(`select x.id,x.cantidad::text saldo,coalesce(sum(m.cantidad_delta),0)::text movimientos from existencias x left join movimientos_inventario m on (m.empresa_id,m.sucursal_id,m.existencia_id)=(x.empresa_id,x.sucursal_id,x.id) group by x.id having x.cantidad<>coalesce(sum(m.cantidad_delta),0)`)).rows;
 const orphanReceiptDetails=(await c.query(`select d.id from recepciones_detalle d join recepciones r on r.id=d.recepcion_id left join movimientos_inventario m on m.recepcion_detalle_id=d.id and m.empresa_id=d.empresa_id where r.estado='confirmada' group by d.id having count(m.id)<>1`)).rows;
 const durability=(await c.query(`select c.relname,c.relpersistence from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relpersistence<>'p'`)).rows;
 const drafts=(await c.query(`select ubicacion_id,revision,actualizado_en,vence_en,jsonb_array_length(coalesce(contenido->'rows','[]'::jsonb)) filas from borradores_recepcion`)).rows;
 console.log(JSON.stringify({identity,settings,summary,locations,receipts,alitas,nonPermanentTables:durability,reconciliation,orphanReceiptDetails,drafts},null,2));
 await c.query('COMMIT');
}finally{c.release();await pool.end()}
