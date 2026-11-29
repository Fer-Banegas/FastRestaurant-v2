/* Este archivo reúne las pruebas de inventario recepción flow. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {createSupply}=await import('../src/repositories/inventory-supply.repository.js');
const {manageInventoryLocation}=await import('../src/repositories/inventory-locations.repository.js');
const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
const {inventoryReceiptCatalog,inventoryLocation}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Primera carga y reposición usan saldo por ubicación; incompatibles no se reciben',async()=>{
 const c=await pool.connect();
 try{
  const {rows:[id]}=await c.query('select current_database() db,current_user usuario');assert.deepEqual(id,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const location=async(type,mode)=>manageInventoryLocation(s,{action:'create',operation:randomUUID(),name:'QA recepción '+randomUUID(),storageClass:'almacen_seco',stockMode:mode,conservationType:type,weightUnit:mode==='bruto'?'lb':'oz',address:'',comments:''},c);
  const origin=await location('ambiente','bruto'),other=await location('ambiente','bruto'),bad=await location('congelado','bruto'),wrongMode=await location('ambiente','porcionado');
  const product=await createSupply(s,{operation:randomUUID(),name:'QA flujo '+randomUUID(),category:'Harinas',unit:'KG',dimension:'masa',stockMode:'bruto',minimum:'5',conservationTypes:['ambiente'],provider:'',description:null,perishable:false,prefix:'QA-'},c);
  const {rows:[clock]}=await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha");
  const request=(where,amount)=>validateReceipt({operation:randomUUID(),header:{fecha:clock.fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:amount,costo:'2',minimo:'',ubicacion:where,proveedor:'QA proveedor recepción',lote:'',perecedero:false,fabricacion:'',vencimiento:'',sinVencimiento:true,motivoVencimiento:'Producto no perecedero',temperatura:'',condicion:'integro',observaciones:''}]});
  assert.equal((await inventoryLocation(s,origin.id,c)).products.length,0);
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  for(const incompatible of [bad.id,wrongMode.id]){
   await c.query('SAVEPOINT incompatible');
   await assert.rejects(receiveInventory(s,request(incompatible,'7'),c),e=>[400,409].includes(e.status));
   await c.query('ROLLBACK TO SAVEPOINT incompatible');
  }
  await receiveInventory(s,request(origin.id,'7'),c);
  const balance=async(where)=>(await inventoryReceiptCatalog(s,c)).balances.find(b=>b.product_id===product.id&&b.ubicacion_id===where)?.cantidad||'0';
  assert.equal(await balance(origin.id),'7.000000');assert.equal(await balance(other.id),'0');
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  await receiveInventory(s,request(origin.id,'2'),c);
  assert.equal(await balance(origin.id),'9.000000');
  assert.equal((await inventoryLocation(s,origin.id,c)).products.find(p=>p.id===product.id).fisico,'9.000000');
 }finally{await c.query('ROLLBACK');c.release()}
});
