/* Este archivo reúne las pruebas de inventario ubicación configuration lock. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const {manageInventoryLocation,listInventoryLocations}=await import('../src/repositories/inventory-locations.repository.js');
const {createSupply}=await import('../src/repositories/inventory-supply.repository.js');
const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
after(()=>pool.end());
for(const mode of ['bruto','porcionado','mixto'])test(`Configuración ${mode}: vacía editable; con recepción solo nombre`,async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const s=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
  const original={name:'QA protección '+randomUUID(),storageClass:'almacen_seco',stockMode:mode,conservationType:'ambiente',weightUnit:mode==='porcionado'?'oz':'lb',portionUnit:mode==='mixto'?'oz':'',address:'QA',comments:'QA'};
  const created=await manageInventoryLocation(s,{...original,action:'create',operation:randomUUID()},c);
  const read=async()=>(await listInventoryLocations(s,c)).locations.find(l=>l.id===created.id);
  let location=await read();assert.equal(location.configuration_locked,false);
  const edit=patch=>({...original,action:'update',operation:randomUUID(),source:created.id,expectedUpdate:location.actualizado_en.toISOString(),...patch});
  await manageInventoryLocation(s,edit({address:'Referencia nueva'}),c);original.address='Referencia nueva';location=await read();
  const product=await createSupply(s,{operation:randomUUID(),category:'Harinas',name:'QA bloqueo '+randomUUID(),unit:mode==='porcionado'?'OZ':'KG',dimension:'masa',stockMode:mode==='porcionado'?'porcionado':'bruto',portionSize:mode==='porcionado'?'8':undefined,minimum:'1',conservationTypes:['ambiente'],provider:'',description:null,perishable:false,prefix:'QA-'},c);
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  await receiveInventory(s,validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:'1',costo:'2',minimo:'',ubicacion:created.id,proveedor:'QA proveedor bloqueo',lote:'',perecedero:false,fabricacion:'',vencimiento:'',sinVencimiento:true,motivoVencimiento:'No perecedero',temperatura:'',condicion:'integro',observaciones:''}]}),c);
  location=await read();assert.equal(location.configuration_locked,true);
  const before=(await c.query('select id,cantidad::text,version::text from existencias where ubicacion_id=$1',[created.id])).rows;
  for(const patch of [{storageClass:'bodega'},{conservationType:'congelado'},{stockMode:mode==='porcionado'?'bruto':'porcionado',weightUnit:mode==='porcionado'?'lb':'oz',portionUnit:''},{weightUnit:mode==='porcionado'?'g':'kg'},{address:'Otra referencia'},{comments:'Otro comentario'}]){
   await c.query('SAVEPOINT protected_edit');
   await assert.rejects(manageInventoryLocation(s,edit(patch),c),e=>e.status===409&&e.message.includes('Solo puedes cambiar su nombre'));
   await c.query('ROLLBACK TO SAVEPOINT protected_edit');
  }
  const rename=edit({name:'Nombre nuevo QA'});
  await manageInventoryLocation(s,rename,c);assert.equal((await manageInventoryLocation(s,rename,c)).repeated,true);
  assert.equal((await read()).codigo,location.codigo);
  assert.deepEqual((await c.query('select id,cantidad::text,version::text from existencias where ubicacion_id=$1',[created.id])).rows,before);
  // A zero balance remains historical inventory, so the configuration stays locked.
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  await c.query('SAVEPOINT empty_balance');
  await c.query('update existencias set cantidad=0 where ubicacion_id=$1',[created.id]);
  assert.equal((await read()).configuration_locked,true);
  await c.query('ROLLBACK TO SAVEPOINT empty_balance');
 }finally{await c.query('ROLLBACK');c.release()}
});
