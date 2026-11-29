/* Este archivo reúne las pruebas de receta inventario catalog. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {inventoryRecipeCatalog}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recetas solo ofrecen porciones disponibles, con costo de lotes utilizables y ámbito de sucursal',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows:[session]}=await c.query('select empresa_id,id sucursal_id from sucursales where activa order by id limit 1');
  assert.ok(session);
  const {supplies}=await inventoryRecipeCatalog(session,c);
  const expected=(await c.query(`SELECT i.id,sum(x.cantidad-x.cantidad_reservada)::text stock,
   CASE WHEN count(*) FILTER(WHERE l.costo_unitario_base IS NULL)=0 THEN round(100*sum((x.cantidad-x.cantidad_reservada)*l.costo_unitario_base)/sum(x.cantidad-x.cantidad_reservada))::text END cost
   FROM existencias x JOIN insumos i ON (i.empresa_id,i.id)=(x.empresa_id,x.insumo_id)
   JOIN categorias_insumos cat ON (cat.empresa_id,cat.id)=(i.empresa_id,i.categoria_id)
   JOIN unidades_medida m ON (m.empresa_id,m.id)=(i.empresa_id,i.unidad_base_id)
   JOIN ubicaciones_inventario u ON (u.empresa_id,u.sucursal_id,u.id)=(x.empresa_id,x.sucursal_id,x.ubicacion_id)
   JOIN sucursales sc ON (sc.empresa_id,sc.id)=(x.empresa_id,x.sucursal_id)
   JOIN empresas emp ON emp.id=sc.empresa_id
   JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(x.empresa_id,x.insumo_id,x.lote_id)
   WHERE x.empresa_id=$1 AND x.sucursal_id=$2 AND i.activo AND cat.activa AND m.activa AND m.codigo='PORCION'
   AND coalesce(i.modalidad_stock,'porcionado') IN ('porcionado','mixto') AND u.activa AND u.es_hoja AND u.tipo<>'transito'
   AND u.modalidad_stock IN ('porcionado','mixto') AND sc.activa AND emp.activa
   AND x.cantidad>x.cantidad_reservada AND NOT l.bloqueado
   AND (l.fecha_vencimiento IS NULL OR l.fecha_vencimiento>=(clock_timestamp() AT TIME ZONE sc.zona_horaria)::date)
   GROUP BY i.id ORDER BY i.id`,[session.empresa_id,session.sucursal_id])).rows;
  assert.deepEqual(supplies.map(({id,stock,cost})=>({id,stock,cost})).sort((a,b)=>a.id.localeCompare(b.id)),expected);
  for(const item of supplies){assert.ok(Number(item.stock)>0);assert.ok(item.locations.length>0)}
  assert.deepEqual((await inventoryRecipeCatalog({...session,sucursal_id:'00000000-0000-0000-0000-000000000000'},c)).supplies,[]);
 }finally{await c.query('ROLLBACK');c.release()}
});
