import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {manageInventoryLocation}=await import('../src/repositories/inventory-locations.repository.js');
const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
const {outgoingCatalog,registerOutgoing,outgoingDetail,outgoingHistory}=await import('../src/repositories/inventory-outgoing.repository.js');
const {validateOutgoing,allocateOutgoing}=await import('../src/services/inventory-outgoing.validation.js');
after(()=>pool.end());
async function fixture(fn){const c=await pool.connect();try{
 await c.query('begin');const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];assert.deepEqual(identity,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
 const s=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
 const create=stockMode=>manageInventoryLocation(s,{action:'create',operation:randomUUID(),name:'QA salida '+randomUUID(),storageClass:'freezer',stockMode,weightUnit:stockMode==='bruto'?'lb':'oz'},c);
 const source=(await create('bruto')).id,destination=(await create('porcionado')).id;
 await c.query('set constraints all deferred');
 const today=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
 const code='QA-'+randomUUID().slice(0,8);
 await receiveInventory(s,validateReceipt({operation:randomUUID(),header:{fecha:today,documento:'123',observaciones:''},rows:[{codigo:code,nombre:'Materia prima QA',categoria:'Granos',tipo:'materia_prima',presentacion:'granel',contenido:'1',unidad:'lb',cantidad:'30',costo:'100',minimo:'',ubicacion:source,proveedor:'Proveedor QA '+randomUUID().slice(0,8),lote:'QA-'+randomUUID(),perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]}),c);
 const catalog=await outgoingCatalog(s,source,c);assert.equal(catalog.lots.length,1);
 const input=validateOutgoing({operation:randomUUID(),source,destination,snapshot:catalog.snapshot,reason:'Entrega física para preparación manual',confirm:true,rows:[{productId:catalog.lots[0].insumo_id,quantity:'15'}]});
 await fn(c,s,input,catalog);
 }finally{await c.query('rollback');c.release()}}
test('salida real: solo rebaja origen, costo histórico, conciliación e idempotencia',()=>fixture(async(c,s,input,catalog)=>{
 const destinationBefore=(await c.query('select * from existencias where ubicacion_id=$1',[input.destination])).rows;
 const result=await registerOutgoing(s,input,c);assert.equal(result.total,'1500.00');assert.equal(result.rows[0].cantidad,'15.000000');
 assert.equal((await c.query('select cantidad::text from existencias where id=$1',[catalog.lots[0].id])).rows[0].cantidad,'15.000000');
 assert.deepEqual((await c.query('select * from existencias where ubicacion_id=$1',[input.destination])).rows,destinationBefore);
 assert.equal((await registerOutgoing(s,input,c)).repeated,true);
 assert.equal((await c.query('select count(*)::int n from movimientos_inventario where clave_operacion=$1',[input.operation])).rows[0].n,1);
 assert.equal((await outgoingHistory(s,input.source,c)).documents[0].id,result.document.id);
 assert.equal((await outgoingDetail(s,result.document.id,c)).total,'1500.00');
 await assert.rejects(outgoingDetail({...s,sucursal_id:randomUUID()},result.document.id,c),e=>e.status===403);
 await c.query('savepoint protected_history');
 await assert.rejects(c.query('update salidas_materia_prima set motivo=$1 where id=$2',['Reescribir',result.document.id]),e=>e.code==='23514');
 await c.query('rollback to savepoint protected_history');
 await c.query('set constraints all immediate');
 await assert.rejects(registerOutgoing(s,{...input,reason:'Otro motivo'},c),e=>e.status===409);
}));
test('rechaza exceso, origen porcionado, destino bruto, cambio concurrente y falta de permiso',()=>fixture(async(c,s,input,catalog)=>{
 await assert.rejects(registerOutgoing(s,{...input,rows:[{...input.rows[0],quantity:'31.000000'}]},c),e=>e.status===409);
 await assert.rejects(registerOutgoing(s,{...input,source:input.destination,destination:input.source},c),e=>e.status===400);
 await assert.rejects(registerOutgoing(s,{...input,destination:input.source},c),e=>e.status===400);
 await assert.rejects(registerOutgoing(s,{...input,snapshot:'a'.repeat(64)},c),e=>e.status===409);
 await assert.rejects(outgoingCatalog({...s,usuario_id:randomUUID()},input.source,c),e=>e.status===403);
 await assert.rejects(registerOutgoing({...s,usuario_id:randomUUID()},input,c),e=>e.status===403);
 assert.equal((await c.query('select cantidad::text from existencias where id=$1',[catalog.lots[0].id])).rows[0].cantidad,'30.000000');
}));
test('reserva, costo desconocido y aislamiento del comprobante',()=>fixture(async(c,s,input,catalog)=>{
 await c.query('update existencias set cantidad_reservada=20 where id=$1',[catalog.lots[0].id]);
 const changed=await outgoingCatalog(s,input.source,c);
 await assert.rejects(registerOutgoing(s,{...input,snapshot:changed.snapshot},c),e=>e.status===409);
 await c.query('update existencias set cantidad_reservada=0 where id=$1',[catalog.lots[0].id]);
 await c.query('update lotes_insumos set costo_unitario_base=null where id=$1',[catalog.lots[0].lote_id]);
 const unknown=await outgoingCatalog(s,input.source,c);
 await assert.rejects(registerOutgoing(s,{...input,snapshot:unknown.snapshot},c),e=>e.status===409&&e.message.includes('costo'));
}));
test('validación exacta y asignación FEFO sin redondear unidades',()=>{
 const product=randomUUID(),lot=(id,available,cost)=>({id,insumo_id:product,disponible:available,costo_unitario:cost,unidad:'LB'});
 assert.deepEqual(allocateOutgoing([{productId:product,quantity:'2.100001'}],[lot('1','2.000000','5'),lot('2','4.000000','7')]).map(r=>r.quantity),['2.000000','0.100001']);
 assert.throws(()=>allocateOutgoing([{productId:product,quantity:'1'}],[lot('1','1',null)]),{status:409});
 assert.throws(()=>validateOutgoing({}),{status:400});
});

test('excluye lotes bloqueados y vencidos de la disponibilidad',()=>fixture(async(c,s,input,catalog)=>{
 await c.query('update lotes_insumos set bloqueado=true where id=$1',[catalog.lots[0].lote_id]);
 assert.equal((await outgoingCatalog(s,input.source,c)).lots.length,0);
 await c.query("update lotes_insumos set bloqueado=false,fecha_vencimiento='2020-01-01' where id=$1",[catalog.lots[0].lote_id]);
 assert.equal((await outgoingCatalog(s,input.source,c)).lots.length,0);
 await assert.rejects(registerOutgoing(s,input,c),e=>e.status===409);
}));


test('historial clasifica salidas, traslados y bajas sin duplicar ni exponer otra sucursal',()=>fixture(async(c,s,input,catalog)=>{
 const {inventoryActivityHistory,inventoryActivityDetail}=await import('../src/repositories/inventory-activity.repository.js');
 const {listInventoryLocations}=await import('../src/repositories/inventory-locations.repository.js');
 const outgoing=await registerOutgoing(s,input,c);
 const stock=(await c.query('select version::text from existencias where id=$1',[catalog.lots[0].id])).rows[0];
 const operation=randomUUID(),movement=randomUUID(),version=String(BigInt(stock.version)+1n);
 await c.query(`insert into movimientos_inventario(id,empresa_id,sucursal_id,existencia_id,tipo,cantidad_delta,version_saldo,usuario_id,motivo,clave_operacion,indice_operacion,hash_solicitud) values($1,$2,$3,$4,'consumo_manual',-1,$5,$6,'Baja QA reversible',$7,1,$8)`,[movement,s.empresa_id,s.sucursal_id,catalog.lots[0].id,version,s.usuario_id,operation,'a'.repeat(64)]);
 await c.query('update existencias set cantidad=cantidad-1,version=$1 where id=$2',[version,catalog.lots[0].id]);
 const source=(await listInventoryLocations(s,c)).locations.find(l=>l.id===input.source);
 const transfer=await manageInventoryLocation(s,{action:'deactivate',operation:randomUUID(),source:input.source,destination:input.destination,snapshot:source.snapshot,reason:'Traslado QA reversible',confirmReceived:true},c);
 const {records}=await inventoryActivityHistory(s,c);
 assert.equal(records.find(r=>r.id===outgoing.document.id).category,'transferidos');
 assert.equal(records.find(r=>r.id===transfer.transfer).kind,'traslado');
 assert.equal(records.find(r=>r.id===movement).category,'bajas');
 assert.equal(records.filter(r=>r.id===outgoing.document.id).length,1);
 const detail=await inventoryActivityDetail(s,'salida',outgoing.document.id,c);assert.equal(detail.rows[0].cantidad,'15.000000');assert.equal(detail.record.total,'1500.00');
 assert.equal((await inventoryActivityDetail(s,'baja',movement,c)).rows[0].cantidad,'1.000000');
 assert.equal((await inventoryActivityDetail(s,'traslado',transfer.transfer,c)).rows[0].cantidad,'14.000000');
 const outside={...s,sucursal_id:randomUUID()};assert.deepEqual((await inventoryActivityHistory(outside,c)).records,[]);assert.equal(await inventoryActivityDetail(outside,'salida',outgoing.document.id,c),null);
 assert.deepEqual((await inventoryActivityHistory({...s,empresa_id:randomUUID()},c)).records,[]);
}));
