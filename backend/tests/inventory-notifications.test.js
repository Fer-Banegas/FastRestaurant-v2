/* Este archivo reúne las pruebas de inventario notificaciones. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const {inventoryNotifications,inventorySummary,inventoryLocation}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Las notificaciones coinciden con el detalle y respetan empresa/sucursal',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const session=(await c.query("select u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
  assert.ok(session);
  const {notifications}=await inventoryNotifications(session,c);
  const summary=await inventorySummary(session,c);
  assert.equal(notifications.length,summary.summary.bajo);
  for(const notice of notifications){
   const detail=await inventoryLocation(session,notice.ubicacion_id,c);
   const product=detail.products.find(item=>item.id===notice.insumo_id);
   assert.equal(product.estado,'bajo');
   assert.equal(product.disponible,notice.disponible);
   assert.equal(product.minimo,notice.minimo);
   assert.equal(product.nombre,notice.nombre);
   assert.equal(detail.location.nombre,notice.ubicacion_nombre);
  }
  assert.deepEqual((await inventoryNotifications({...session,sucursal_id:randomUUID()},c)).notifications,[]);
  assert.deepEqual((await inventoryNotifications({...session,empresa_id:randomUUID()},c)).notifications,[]);
 }finally{await c.query('ROLLBACK');c.release()}
});
