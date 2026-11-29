/* Este archivo reúne las pruebas de inventario summary consistency. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {inventorySummary,inventoryLocation}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Resumen de todas las ubicaciones coincide con sus detalles en una lectura consistente',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const s=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
  assert.ok(s);
  const summary=await inventorySummary(s,c);
  const keys={normal:'normal',bajo:'bajo',sin_stock:'sin_stock',sin_minimo:'sin_minimo'};
  for(const location of summary.locations){
   const detail=await inventoryLocation(s,location.id,c);
   assert.equal(detail.products.length,location.total,location.nombre);
   for(const [key,state] of Object.entries(keys))assert.equal(location[key],detail.products.filter(p=>p.estado===state).length,location.nombre+' '+state);
   assert.equal(location.total,Object.keys(keys).reduce((sum,key)=>sum+location[key],0));
   for(const p of detail.products.filter(p=>p.estado==='sin_minimo')){assert.equal(p.minimo,null);assert.ok(Number(p.disponible)>0)}
  }
  for(const key of ['total',...Object.keys(keys)])assert.equal(summary.summary[key],summary.locations.reduce((sum,l)=>sum+l[key],0));
 }finally{await c.query('ROLLBACK');c.release()}
});
