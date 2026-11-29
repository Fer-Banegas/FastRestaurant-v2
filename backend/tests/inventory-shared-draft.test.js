/* Este archivo reúne las pruebas de inventario shared borrador. */
import {businessFingerprint} from './helpers/businessFingerprint.js';
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const {validateDraft,getReceiptDraft,saveReceiptDraft,listReceiptDrafts}=await import('../src/repositories/inventory-draft.repository.js');
const {manageInventoryLocation}=await import('../src/repositories/inventory-locations.repository.js');
const {createSupply}=await import('../src/repositories/inventory-supply.repository.js');
const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Borrador compartido: recuperación, privacidad, concurrencia, caducidad aislada y confirmación única',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const s=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
  const loc=await manageInventoryLocation(s,{action:'create',operation:randomUUID(),name:'QA borrador '+randomUUID(),storageClass:'almacen_seco',stockMode:'bruto',conservationType:'ambiente',weightUnit:'lb',address:'',comments:''},c);
  const product=await createSupply(s,{operation:randomUUID(),name:'QA borrador '+randomUUID(),category:'Harinas',unit:'KG',dimension:'masa',stockMode:'bruto',minimum:'5',conservationTypes:['ambiente'],provider:'',description:null,perishable:false,prefix:'QA-'},c);
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  const data={header:{fecha,hora:'12:00',documento:'QA',observaciones:''},sharedSupplier:{enabled:true,name:'QA proveedor borrador'},rows:[{id:1,productId:product.id,ubicacion:loc.id,cantidad:'2',costo:'3',proveedor:'QA proveedor borrador',perecedero:false,sinVencimiento:true,motivoVencimiento:'Producto no perecedero',condicion:'integro',vencimiento:'',fabricacion:'',temperatura:'',observaciones:''}]};
  const command=(revision,d=data)=>validateDraft({revision,data:d},loc.id);
  assert.equal((await getReceiptDraft(s,loc.id,c)).draft,null);
  const one=await saveReceiptDraft(s,loc.id,command(null),c);
  assert.deepEqual((await getReceiptDraft({...s},loc.id,c)).draft.data,data);
  assert.equal((await listReceiptDrafts(s,c)).drafts.some(d=>d.ubicacion_id===loc.id),true);
  const unchanged=await saveReceiptDraft(s,loc.id,command(one.revision),c);
  assert.equal(unchanged.revision,one.revision);assert.equal(unchanged.draft.expiresAt,one.draft.expiresAt);
  await assert.rejects(saveReceiptDraft(s,loc.id,command(null),c),e=>e.status===409);
  for(const other of [{...s,usuario_id:randomUUID()},{...s,sucursal_id:randomUUID()},{...s,empresa_id:randomUUID()}]){
   await assert.rejects(getReceiptDraft(other,loc.id,c),e=>e.status===403);
   await assert.rejects(listReceiptDrafts(other,c),e=>e.status===403);
  }
  assert.throws(()=>validateDraft({revision:one.revision,data:{...data,rows:[{...data.rows[0],ubicacion:randomUUID()}]}},loc.id),e=>e.status===400);
  const changed={...data,rows:[{...data.rows[0],cantidad:'4'}]};
  const two=await saveReceiptDraft(s,loc.id,command(one.revision,changed),c);
  assert.equal(two.operation,one.operation);
  await assert.rejects(saveReceiptDraft(s,loc.id,command(one.revision),c),e=>e.status===409);
  const persistentBeforeExpiry=await businessFingerprint(c);
  await c.query('SAVEPOINT expire');
  await c.query("UPDATE borradores_recepcion SET actualizado_en=clock_timestamp()-interval '3 hours',vence_en=clock_timestamp()-interval '1 hour' WHERE ubicacion_id=$1",[loc.id]);
  const expiredRequest=validateReceipt({operation:two.operation,draftVersion:two.revision,header:data.header,rows:changed.rows});
  await assert.rejects(receiveInventory(s,expiredRequest,c),e=>e.status===409);
  assert.equal((await getReceiptDraft(s,loc.id,c)).draft,null);
  assert.deepEqual(await businessFingerprint(c),persistentBeforeExpiry);
  await assert.rejects(saveReceiptDraft(s,loc.id,{...command(two.revision,changed),operation:two.operation},c),e=>e.status===409);
  assert.equal((await listReceiptDrafts(s,c)).drafts.some(d=>d.ubicacion_id===loc.id),false);
  await c.query('ROLLBACK TO SAVEPOINT expire');
  const request=validateReceipt({operation:two.operation,draftVersion:two.revision,header:data.header,rows:changed.rows});
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  const receipt=await receiveInventory(s,request,c);
  assert.equal((await getReceiptDraft(s,loc.id,c)).draft,null);
  assert.equal((await getReceiptDraft(s,loc.id,c,two.operation)).completed,true);
  assert.equal((await receiveInventory(s,request,c)).id,receipt.id);
  assert.equal((await receiveInventory(s,request,c)).repetida,true);
  await assert.rejects(saveReceiptDraft(s,loc.id,{...command(two.revision,changed),operation:two.operation},c),e=>e.status===409&&e.reason==='DRAFT_COMPLETED');
  const count=(await c.query('SELECT count(*)::int n FROM recepciones WHERE empresa_id=$1 AND clave_operacion=$2',[s.empresa_id,two.operation])).rows[0].n;
  assert.equal(count,1);
  const finished=await getReceiptDraft(s,loc.id,c);
  const restarted=await saveReceiptDraft(s,loc.id,command(finished.revision,changed),c);
  assert.notEqual(restarted.operation,two.operation);
  assert.equal((await getReceiptDraft(s,loc.id,c,two.operation)).completed,true);
  assert.equal((await getReceiptDraft(s,loc.id,c,restarted.operation)).completed,false);

 }finally{await c.query('ROLLBACK');c.release()}
});
