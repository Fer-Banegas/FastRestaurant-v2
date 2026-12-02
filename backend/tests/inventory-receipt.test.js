/* Este archivo reúne las pruebas de la recepción de insumos, su validación y la actualización de existencias. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
after(()=>pool.end());
async function fixture(fn){const c=await pool.connect();try{/* Inicia una transacción para que los cambios de esta operación se guarden juntos. */ await c.query('BEGIN');const identity=(await c.query('select current_database() as db')).rows[0];assert.equal(identity.db,'fastrestaurant_v2_test');const session=(await c.query(`select u.id as usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1`)).rows[0];const location=(await c.query('select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja limit 1',[session.empresa_id,session.sucursal_id])).rows[0];const row={codigo:'QA-'+randomUUID().slice(0,8),nombre:'Arroz QA',categoria:'Granos',tipo:'materia_prima',presentacion:'arroba',contenido:'25',unidad:'lb',cantidad:'2',costo:'500',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA '+randomUUID().slice(0,8),lote:'QA-'+randomUUID(),perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:'Prueba con rollback'};const body={operation:randomUUID(),header:{fecha:(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha,documento:'QA',observaciones:''},rows:[row]};await fn(c,session,body)}finally{await c.query('ROLLBACK');c.release()}}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recepción: lote, costo, vencimiento, movimiento sin crear mínimos y reintento idempotente',()=>fixture(async(c,s,body)=>{const input=validateReceipt(body),result=await receiveInventory(s,input,c);assert.match(result.codigo,/^ENT-\d{8}-[1-9]\d*-ADM$/);assert.equal(result.productos,1);const r=(await c.query(`select e.cantidad::text,l.costo_unitario_base::text,l.fecha_vencimiento::text,i.contenido_presentacion::text,i.presentacion_tipo,p.stock_minimo::text from recepciones_detalle d join existencias e on e.id=d.existencia_id join lotes_insumos l on l.id=e.lote_id join insumos i on i.id=e.insumo_id left join politicas_stock p on p.insumo_id=i.id and p.ubicacion_id=e.ubicacion_id where d.recepcion_id=$1`,[result.id])).rows[0];assert.equal(r.cantidad,'2.000000');assert.equal(r.stock_minimo,null);assert.equal(r.costo_unitario_base,'500.000000');assert.equal(r.fecha_vencimiento,'2099-12-31');assert.equal(r.presentacion_tipo,'arroba');assert.equal((await receiveInventory(s,input,c)).repetida,true);assert.equal((await c.query('select count(*)::int as n from movimientos_inventario where recepcion_detalle_id in(select id from recepciones_detalle where recepcion_id=$1)',[result.id])).rows[0].n,1);await assert.rejects(receiveInventory(s,{...input,header:{...input.header,documento:'Diferente'}},c),e=>e.status===409)}));
test('Sin permiso y ubicaciones ajenas se rechazan; fallo posterior revierte toda la recepción',()=>fixture(async(c,s,body)=>{await assert.rejects(receiveInventory({...s,usuario_id:randomUUID()},validateReceipt(body),c),e=>e.status===403);await c.query('SAVEPOINT fallo');const before=(await c.query('select count(*)::int n from recepciones')).rows[0].n;body.rows.push({...body.rows[0],codigo:'QA-'+randomUUID().slice(0,8),ubicacion:randomUUID()});await assert.rejects(receiveInventory(s,validateReceipt(body),c),e=>e.status===400);await c.query('ROLLBACK TO SAVEPOINT fallo');assert.equal((await c.query('select count(*)::int n from recepciones')).rows[0].n,before)}));
test('Validación: empaques fraccionados, caducidad, contenidos y cantidades inválidos',()=>fixture(async(c,s,body)=>{for(const patch of [{cantidad:'0'},{cantidad:'1.5'},{contenido:'30'},{costo:'-1'},{vencimiento:'2020-01-01'},{condicion:'danado'},{vencimiento:'2027-02-30'}])assert.throws(()=>validateReceipt({...body,rows:[{...body.rows[0],...patch}]}));}));

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('La transacción propia revierte altas si una fila posterior apunta fuera del ámbito',()=>fixture(async(c,s,body)=>{const before=(await c.query('select count(*)::int n from insumos')).rows[0].n;body.rows.push({...body.rows[0],codigo:'QA-'+randomUUID().slice(0,8),ubicacion:randomUUID()});await assert.rejects(receiveInventory(s,validateReceipt(body)),e=>e.status===400);assert.equal((await c.query('select count(*)::int n from insumos')).rows[0].n,before)}));

test('Reabastece un producto existente sin duplicar ficha ni cambiar su unidad; nuevo lote y saldo agregado',()=>fixture(async(c,s,body)=>{
 const firstReceipt=await receiveInventory(s,validateReceipt({...body,operation:randomUUID()}),c);await c.query('SET CONSTRAINTS ALL DEFERRED');
 const original=(await c.query(`select i.id,i.codigo,i.unidad_base_id,i.presentacion_tipo,sum(e.cantidad)::text as saldo from insumos i join existencias e on e.insumo_id=i.id and e.empresa_id=i.empresa_id where i.empresa_id=$1 and e.sucursal_id=$2 and e.ubicacion_id=$3 and i.codigo=$4 group by i.id order by i.codigo limit 1`,[s.empresa_id,s.sucursal_id,body.rows[0].ubicacion,body.rows[0].codigo.toUpperCase()])).rows[0];
 await c.query("update insumos set tipos_conservacion=ARRAY[(select tipo_conservacion from ubicaciones_inventario where id=$2)] where id=$1",[original.id,body.rows[0].ubicacion]);
 const before=(await c.query('select count(*)::int n from insumos')).rows[0].n;
 body.rows[0]={...body.rows[0],productId:original.id,nombre:'No debe sobrescribir',codigo:'NO-SOBRESCRIBIR',cantidad:'3',costo:'10',lote:'REAB-'+randomUUID()};
 const result=await receiveInventory(s,validateReceipt(body),c);
 const firstCode=firstReceipt.codigo.split('-'), secondCode=result.codigo.split('-');
 assert.equal(secondCode[1],body.header.fecha.split('-').reverse().join(''));
 assert.equal(Number(secondCode[2]),Number(firstCode[2])+1);
 assert.equal(secondCode[3],firstCode[3]);
 assert.equal((await c.query('select count(*)::int n from insumos')).rows[0].n,before);
 const after=(await c.query('select codigo,unidad_base_id,presentacion_tipo from insumos where id=$1',[original.id])).rows[0];assert.equal(after.codigo,original.codigo);assert.equal(after.unidad_base_id,original.unidad_base_id);assert.equal(after.presentacion_tipo,original.presentacion_tipo);
 const delta=(await c.query('select (sum(cantidad)-$1::numeric)::text n from existencias where insumo_id=$2 and ubicacion_id=$3 and sucursal_id=$4',[original.saldo,original.id,body.rows[0].ubicacion,s.sucursal_id])).rows[0].n;assert.equal(Number(delta),3);assert.equal(result.productos,1);
 const {inventoryReceiptDetail}=await import('../src/repositories/inventory.repository.js');
 const first=(await inventoryReceiptDetail(s,firstReceipt.id,c)).rows[0];
 const second=(await inventoryReceiptDetail(s,result.id,c)).rows[0];
 assert.deepEqual([first.stock_anterior,first.stock_nuevo],['0','2.000000']);
 assert.deepEqual([second.stock_anterior,second.stock_nuevo],['2.000000','5.000000']);
}));

test('Precio por libra se convierte a costo base KG sin cambiar cantidades históricas',()=>fixture(async(c,s,body)=>{
 await receiveInventory(s,validateReceipt({...body,operation:randomUUID(),rows:[{...body.rows[0],presentacion:'granel',contenido:'1',unidad:'kg'}]}),c);await c.query('SET CONSTRAINTS ALL DEFERRED');
 const product=(await c.query(`select i.id,e.ubicacion_id from insumos i join unidades_medida u on u.id=i.unidad_base_id join existencias e on e.insumo_id=i.id and e.empresa_id=i.empresa_id where i.empresa_id=$1 and e.sucursal_id=$2 and u.codigo='KG' and i.codigo=$3 limit 1`,[s.empresa_id,s.sucursal_id,body.rows[0].codigo.toUpperCase()])).rows[0];
 await c.query("update insumos set tipos_conservacion=ARRAY[(select tipo_conservacion from ubicaciones_inventario where id=$2)] where id=$1",[product.id,product.ubicacion_id]);
 body.rows[0]={...body.rows[0],productId:product.id,ubicacion:product.ubicacion_id,cantidad:'2',costo:'100',costoUnidad:'lb',lote:'LB-'+randomUUID()};
 const result=await receiveInventory(s,validateReceipt(body),c);const row=(await c.query('select cantidad::text,costo_unitario::text,presentacion_snapshot from recepciones_detalle where recepcion_id=$1',[result.id])).rows[0];assert.equal(row.cantidad,'2.000000');assert.equal(row.costo_unitario,'220.462262');assert.equal(row.presentacion_snapshot.unidad_costo,'lb');assert.equal(row.presentacion_snapshot.costo_ingresado,'100');
}));

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Historial de recepciones: datos reales, importe y aislamiento por sucursal/empresa',()=>fixture(async(c,s,body)=>{
 const {inventoryReceiptHistory}=await import('../src/repositories/inventory.repository.js');
 const receipt=await receiveInventory(s,validateReceipt(body),c);const history=await inventoryReceiptHistory(s,c);const row=history.receipts.find(r=>r.id===receipt.id);assert.ok(row);assert.equal(row.productos,1);assert.equal(row.total,'1000.00');assert.equal(row.estado,'confirmada');assert.ok(history.receipts.length<=20);
 assert.equal((await inventoryReceiptHistory({...s,sucursal_id:randomUUID()},c)).receipts.length,0);assert.equal((await inventoryReceiptHistory({...s,empresa_id:randomUUID()},c)).receipts.length,0);
}));

test('Lote del proveedor opcional: identificación interna y reintento sin duplicados',()=>fixture(async(c,s,body)=>{
 const identity=(await c.query('select current_user as usuario')).rows[0];assert.equal(identity.usuario,'fastrestaurant_v2_app');
 body.rows[0].lote='';
 body.rows.push({...body.rows[0],codigo:'LOTEQA-'+randomUUID().slice(0,8),nombre:body.rows[0].nombre+' segundo'});
 const input=validateReceipt(body),result=await receiveInventory(s,input,c);
 const {rows:lots}=await c.query('SELECT l.codigo,l.observaciones FROM recepciones_detalle d JOIN existencias e ON e.id=d.existencia_id JOIN lotes_insumos l ON l.id=e.lote_id WHERE d.recepcion_id=$1',[result.id]);
 const dateCode=body.header.fecha.split('-').reverse().join('');
 assert.equal(lots.length,2);
 for(const lot of lots){assert.match(lot.codigo,new RegExp(`^LOTE-${dateCode}-[1-9][0-9]*$`));assert.match(lot.observaciones,/no declarado/);}
 const numbers=lots.map(lot=>Number(lot.codigo.split('-').at(-1))).sort((a,b)=>a-b);
 assert.equal(numbers[1],numbers[0]+1);
 assert.equal((await receiveInventory(s,input,c)).repetida,true);
}));

test('Factura opcional: valida contenido, conserva adjunto y reintento; rechaza fecha fuera de semana',()=>fixture(async(c,s,body)=>{
 const adjunto={nombre:'factura.png',tipo:'image/png',datos:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4X8AAAAASUVORK5CYII='};
 body.header.adjunto=adjunto;
 const sevenMb=Buffer.alloc(7*1024*1024);Buffer.from(adjunto.datos,'base64').copy(sevenMb);
 assert.doesNotThrow(()=>validateReceipt({...body,header:{...body.header,adjunto:{...adjunto,datos:sevenMb.toString('base64')}}}));
 assert.throws(()=>validateReceipt({...body,header:{...body.header,adjunto:{...adjunto,datos:Buffer.concat([sevenMb,Buffer.from([0])]).toString('base64')}}}),e=>e.status===400);

 assert.throws(()=>validateReceipt({...body,header:{...body.header,adjunto:{...adjunto,datos:Buffer.from('archivo falso').toString('base64')}}}));
 const result=await receiveInventory(s,validateReceipt(body),c);
 assert.deepEqual((await c.query('SELECT factura_adjunto FROM recepciones WHERE id=$1',[result.id])).rows[0].factura_adjunto,adjunto);
 assert.equal((await receiveInventory(s,validateReceipt(body),c)).repetida,true);
 await assert.rejects(receiveInventory(s,validateReceipt({...body,operation:randomUUID(),header:{...body.header,fecha:'2020-01-01'}}),c),e=>e.status===400);
}));


/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recepción rechaza mínimos enviados por clientes anteriores o peticiones manipuladas',()=>fixture(async(c,s,body)=>{
 for(const minimo of ['0','12.5']){
  assert.throws(()=>validateReceipt({...body,rows:[{...body.rows[0],minimo}]}),e=>e.status===400);
  await assert.rejects(receiveInventory(s,{...validateReceipt(body),rows:[{...validateReceipt(body).rows[0],minimo}]},c),e=>e.status===400);
 }
}));

test('La hora de recepción se valida y se guarda separada de la hora de registro',()=>fixture(async(c,s,body)=>{
 body.header.hora='24:00';
 assert.throws(()=>validateReceipt(body),/Hora de recepción inválida/);
 body.header.hora='07:35';
 const result=await receiveInventory(s,validateReceipt(body),c);
 const {rows:[receipt]}=await c.query(
  'SELECT hora_recepcion::text AS hora, recibido_en FROM recepciones WHERE id=$1',[result.id]
 );
 assert.equal(receipt.hora,'07:35:00');
 assert.deepEqual(receipt.recibido_en,result.recibido_en);
}));

test('Una recepción antigua no puede crear otra ficha con el mismo nombre y distinto código',()=>fixture(async(c,s,body)=>{
 await receiveInventory(s,validateReceipt(body),c);
 const duplicate={...body,operation:randomUUID(),rows:[
  {...body.rows[0],codigo:'QA-'+randomUUID().slice(0,8),nombre:'  arroz   QA  '}
 ]};
 await assert.rejects(receiveInventory(s,validateReceipt(duplicate),c),
  error=>error.status===409&&error.message==='Ya existe un insumo creado con este nombre.');
}));

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('La recepción valida conservación antes de cambiar el saldo',()=>fixture(async(c,s,body)=>{
 const initial=await receiveInventory(s,validateReceipt({...body,operation:randomUUID()}),c);
 await c.query('SET CONSTRAINTS ALL DEFERRED');
 const {rows:[product]}=await c.query('SELECT e.insumo_id FROM recepciones_detalle d JOIN existencias e ON e.id=d.existencia_id WHERE d.recepcion_id=$1',[initial.id]);
 await c.query("UPDATE ubicaciones_inventario SET tipo_conservacion='congelado' WHERE id=$1",[body.rows[0].ubicacion]);
 await c.query("UPDATE insumos SET tipos_conservacion=ARRAY['refrigerado'] WHERE id=$1",[product.insumo_id]);
 const input=validateReceipt({...body,rows:[{...body.rows[0],productId:product.insumo_id,lote:randomUUID()}]});
 const previous=process.env.INVENTORY_ENFORCE_CONSERVATION;
 process.env.INVENTORY_ENFORCE_CONSERVATION='true';
 try{
  await c.query('SAVEPOINT incompatible_receipt');
  await assert.rejects(receiveInventory(s,input,c),error=>error.status===409 && /tipo de conservación/.test(error.message));
  await c.query('ROLLBACK TO SAVEPOINT incompatible_receipt');
  assert.equal((await c.query('SELECT count(*)::int n FROM recepciones WHERE clave_operacion=$1',[input.operation])).rows[0].n,0);
  await c.query("UPDATE insumos SET tipos_conservacion=ARRAY['congelado','refrigerado'] WHERE id=$1",[product.insumo_id]);
  assert.equal((await receiveInventory(s,input,c)).productos,1);
 }finally{
  if(previous===undefined)delete process.env.INVENTORY_ENFORCE_CONSERVATION;
  else process.env.INVENTORY_ENFORCE_CONSERVATION=previous;
 }
}));
