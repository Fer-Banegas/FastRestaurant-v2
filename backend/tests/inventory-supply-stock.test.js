/* Este archivo reúne las pruebas de las consultas y los cambios de las políticas de existencias. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validateSupplyMinimum} from '../src/repositories/inventory-supply-stock.repository.js';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {createSupply:registerSupply,editSupply}=await import('../src/repositories/inventory-supply.repository.js');
const {inventorySupplyCatalog,inventoryReceiptCatalog,inventoryLocation}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
// Los fixtures declaran su conservación; las validaciones operativas siguen activas.
/* Crea los datos que corresponden a insumo. */
const createSupply=(session,input,c)=>registerSupply(session,{conservationTypes:['ambiente','refrigerado','congelado'],...input},c);

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Mínimo decimal exacto, opcional y sin valores negativos o fuera de precisión',()=>{
 for(const value of [undefined,null,''])assert.equal(validateSupplyMinimum(value),null);
 for(const value of ['0','2.500001','99999999999999.999999'])assert.equal(validateSupplyMinimum(value),value);
 for(const value of [-1,3,'-1','1e3','NaN','1.1234567','100000000000000',' 2 '])assert.throws(()=>validateSupplyMinimum(value),e=>e.status===400);
});

test('Crear y editar mínimos por sucursal conserva existencias, permisos, concurrencia y auditoría',async()=>{
 const c=await pool.connect();
 try{
  const {rows:[identity]}=await c.query('select current_database() db,current_user usuario');
  assert.deepEqual(identity,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[session]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  assert.ok(session);
  const balances=async()=>(await c.query('select id,cantidad::text,cantidad_reservada::text from existencias order by id')).rows;
  const before=await balances();
  await assert.rejects(createSupply(session,{stockMode:'invalido'},c),e=>e.status===400);
  const input={operation:randomUUID(),category:'Carnes',unit:'OZ',dimension:'masa',portionSize:'8',name:'QA mínimo',conservationTypes:['congelado','refrigerado'],provider:'',description:null,perishable:true,prefix:'VCAR-',stockMode:'porcionado',minimum:'20'};
  const product=await createSupply(session,input,c);
  await assert.rejects(
   createSupply(session,{...input,operation:randomUUID(),name:'  qa   MÍNIMO  '},c),
   error=>error.status===409&&error.message==='Ya existe un insumo creado con este nombre.'
  );
  const getProduct=async()=>(await inventorySupplyCatalog(session,c)).products.find(p=>p.id===product.id);
  const policies=async()=>(await c.query('select id,stock_minimo::text,stock_objetivo::text,creado_por,modificado_por from politicas_stock where insumo_id=$1',[product.id])).rows;
  let item=await getProduct();
  assert.ok(item.ubicaciones>0);
  assert.equal(item.stock_minimo,'20.000000');
  assert.equal(item.modalidad_stock,'porcionado');
  assert.deepEqual(item.tipos_conservacion,['congelado','refrigerado']);
  assert.equal(item.modalidad_por_revisar,false);
  assert.equal((await policies()).length,0);
  assert.ok((await policies()).every(p=>p.creado_por===session.usuario_id));
  assert.equal((await inventoryReceiptCatalog(session,c)).minimums.filter(p=>p.product_id===product.id).length,1);
  await createSupply(session,input,c);
  assert.equal((await policies()).length,0);
  const patch={id:product.id,name:input.name,description:null,version:item.version,minimum:'5',stockMode:'mixto',conservationTypes:['ambiente'],stockVersion:item.stock_version};
  assert.equal((await editSupply(session,patch,c)).changed,true);
  await assert.rejects(editSupply(session,patch,c),e=>e.status===409);
  item=await getProduct();
  assert.equal(item.stock_minimo,'5.000000');
  assert.equal(item.modalidad_stock,'mixto');
  assert.deepEqual(item.tipos_conservacion,['ambiente']);
  const saved=await policies();
  assert.ok(saved.every(p=>p.stock_objetivo==='20.000000'));
  assert.equal((await editSupply(session,{...patch,version:item.version,stockVersion:item.stock_version},c)).changed,false);
  await assert.rejects(editSupply({...session,usuario_id:randomUUID()},{...patch,version:item.version},c),e=>e.status===403);
  await assert.rejects(editSupply(session,{...patch,version:item.version,stockVersion:'0'.repeat(32)},c),e=>e.status===409);
  await editSupply(session,{...patch,version:item.version,stockVersion:item.stock_version,minimum:'0'},c);
  item=await getProduct();
  assert.equal(item.stock_minimo,'0.000000');
  assert.ok((await policies()).every(p=>p.stock_objetivo==='20.000000'));
  const zeroPolicies=await policies();
  const rename={...patch,version:item.version,stockVersion:item.stock_version,name:'QA nombre editado'};
  for(const minimum of ['',undefined,null]){
   await assert.rejects(editSupply(session,{...rename,minimum},c),{status:400,message:'Introduce el stock mínimo del insumo.'});
  }
  await editSupply(session,{...rename,minimum:'0'},c);
  assert.deepEqual(await policies(),zeroPolicies);
  const {rows:audit}=await c.query("select usuario_id,datos_anteriores,datos_nuevos from auditoria_eventos where entidad='minimos_catalogo_insumos' and datos_nuevos->>'insumo_id'=$1",[product.id]);
  assert.ok(audit.length>=3);
  assert.ok(audit.every(event=>event.usuario_id===session.usuario_id));
  assert.deepEqual(await balances(),before);
 }finally{
  await c.query('ROLLBACK');
  c.release();
 }
});

test('Caja, cartón y miligramos se registran y reciben con su unidad y dimensión originales',async()=>{
 const c=await pool.connect();
 try{
  assert.equal((await c.query('select current_database() db')).rows[0].db,'fastrestaurant_v2_test');
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const {rows:[location]}=await c.query("select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja and tipo<>'transito' and modalidad_stock='mixto' order by id limit 1",[s.empresa_id,s.sucursal_id]);
  assert.ok(location,'La prueba requiere una ubicación mixta activa.');
  const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
  const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  for(const [unit,dimension,stockMode] of [['CAJA','conteo','bruto'],['CARTON','conteo','mixto'],['MG','masa','porcionado']]){
   const product=await createSupply(s,{operation:randomUUID(),category:'Carnes',unit,dimension,stockMode,minimum:'0',portionSize:stockMode==='porcionado'?'8':undefined,name:'QA '+unit,provider:'',description:null,perishable:false,prefix:'VCAR-'},c);
   const body=validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:'2',costo:'5',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA',lote:'',perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]});
   await c.query('SET CONSTRAINTS ALL DEFERRED');
   const receipt=await receiveInventory(s,body,c);
   const {rows:[detail]}=await c.query('select u.codigo,u.dimension,d.cantidad::text from recepciones_detalle d join unidades_medida u on u.id=d.unidad_id and u.empresa_id=d.empresa_id where d.recepcion_id=$1',[receipt.id]);
   assert.deepEqual(detail,{codigo:stockMode==='porcionado'?'PORCION':unit,dimension:stockMode==='porcionado'?'conteo':dimension,cantidad:'2.000000'});
  }
  await assert.rejects(createSupply(s,{stockMode:'bruto',unit:'MG',dimension:'masa'},c),e=>e.status===400);
 }finally{await c.query('ROLLBACK');c.release()}
});

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Porción de 8 oz: mínimo20 y recepción21 son conteos, no168oz ni160oz',async()=>{
 const c=await pool.connect();
 try{
  const {rows:[identity]}=await c.query('select current_database() db,current_user usuario');
  assert.deepEqual(identity,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const {rows:[location]}=await c.query('select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja limit 1',[s.empresa_id,s.sucursal_id]);
  const input={operation:randomUUID(),category:'Carnes',unit:'OZ',dimension:'masa',stockMode:'porcionado',portionSize:'8',minimum:'20',name:'QA res porción 8oz',provider:'',description:null,perishable:false,prefix:'VCAR-'};
  for(const invalid of [{portionSize:''},{portionSize:'0'},{minimum:'2.5'}])await assert.rejects(createSupply(s,{...input,...invalid},c),e=>e.status===400);
  const product=await createSupply(s,input,c);
  const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
  const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  const body=validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:'21',costo:'12',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA',lote:'',perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]});
  await c.query('SAVEPOINT fractional');
  await assert.rejects(receiveInventory(s,{...body,operation:randomUUID(),rows:[{...body.rows[0],cantidad:'1.5'}]},c),e=>e.status===400);
  await c.query('ROLLBACK TO SAVEPOINT fractional');
  const receipt=await receiveInventory(s,body,c);
  const item=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  assert.equal(item.unidad_base,'PORCION');
  assert.equal(item.unidad_contenido,'OZ');
  assert.equal(item.contenido_presentacion,'8.000000');
  assert.equal(item.stock_minimo,'20.000000');
  const {rows:[detail]}=await c.query('select cantidad::text,costo_unitario::text from recepciones_detalle where recepcion_id=$1',[receipt.id]);
  assert.deepEqual(detail,{cantidad:'21.000000',costo_unitario:'12.000000'});
  const {rows:[balance]}=await c.query('select cantidad::text from existencias where insumo_id=$1 and ubicacion_id=$2',[product.id,location.id]);
  assert.equal(balance.cantidad,'21.000000');
  // El mínimo central sigue disponible aunque la política local esté inactiva.
  await c.query('UPDATE politicas_stock SET activa=false WHERE insumo_id=$1',[product.id]);
  let zone=await inventoryLocation(s,location.id,c);
  const missing=zone.location.sin_minimo;
  assert.equal(zone.products.find(p=>p.id===product.id).estado,'normal');
  const current=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  await editSupply(s,{id:product.id,name:input.name,description:null,version:current.version,minimum:'10',stockVersion:current.stock_version},c);
  zone=await inventoryLocation(s,location.id,c);
  const updated=zone.products.find(p=>p.id===product.id);
  assert.equal(updated.minimo,'10.000000');
  assert.equal(updated.estado,'normal');
  assert.equal(updated.fisico,'21.000000');
  assert.equal(zone.location.sin_minimo,missing);

  const latest=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  await assert.rejects(editSupply(s,{id:product.id,name:input.name,description:null,version:latest.version,minimum:'1.5',stockVersion:latest.stock_version},c),e=>e.status===400);
 }finally{await c.query('ROLLBACK');c.release()}
});

test('Bebidas: volumen restringido y cajas convierten conteos/costos, mínimo50 unidades',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const {rows:[location]}=await c.query('select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja limit 1',[s.empresa_id,s.sucursal_id]);
  for(const unit of ['L','ML'])await assert.rejects(createSupply(s,{category:'Carnes',stockMode:'mixto',unit,dimension:'volumen'},c),e=>e.status===400);
  const input={operation:randomUUID(),category:'Bebidas',stockMode:'porcionado',unit:'CAJA',dimension:'conteo',packSize:'24',minimum:'50',name:'QA cerveza lata',provider:'',description:null,perishable:false,prefix:'VBEB-'};
  for(const invalid of [{packSize:''},{packSize:'1.5'},{minimum:'50.5'}])await assert.rejects(createSupply(s,{...input,...invalid},c),e=>e.status===400);
  const product=await createSupply(s,input,c);
  const item=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  assert.equal(item.unidad_base,'UNIDAD');assert.equal(item.presentacion_tipo,'caja');assert.equal(item.contenido_presentacion,'24.000000');assert.equal(item.stock_minimo,'50.000000');
  const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
  const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  const body=validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:'2',costo:'60',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA',lote:'',perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]});
  const receipt=await receiveInventory(s,body,c);
  const {rows:[detail]}=await c.query('select cantidad::text,costo_unitario::text,presentacion_snapshot from recepciones_detalle where recepcion_id=$1',[receipt.id]);
  assert.equal(detail.cantidad,'48.000000');assert.equal(detail.costo_unitario,'2.500000');assert.equal(detail.presentacion_snapshot.cantidad_empaques,'2');
  assert.equal((await receiveInventory(s,body,c)).repetida,true);
  const {rows:[balance]}=await c.query('select cantidad::text from existencias where insumo_id=$1 and ubicacion_id=$2',[product.id,location.id]);assert.equal(balance.cantidad,'48.000000');
  assert.equal((await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id).stock_minimo,'50.000000');
 }finally{await c.query('ROLLBACK');c.release()}
});

test('Refrescos: cinco volúmenes, base UNIDAD, mínimo entero y recepción por botella/lata',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const {rows:[location]}=await c.query('select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja limit 1',[s.empresa_id,s.sucursal_id]);
  const input={operation:randomUUID(),category:'Refrescos',stockMode:'porcionado',unit:'ML',dimension:'volumen',softDrinkVolume:'500',minimum:'50',name:'QA refresco personal',provider:'',description:null,perishable:false,prefix:'VREF-'};
  for(const invalid of [{minimum:''},{minimum:undefined},{minimum:null},{softDrinkVolume:'600'},{softDrinkVolume:''},{unit:'OZ',dimension:'masa'},{minimum:'1.5'}])await assert.rejects(createSupply(s,{...input,...invalid},c),e=>e.status===400);
  let selected;
  for(const volume of ['354','500','1000','2000','3000']){
   const product=await createSupply(s,{...input,operation:randomUUID(),softDrinkVolume:volume,name:input.name+' '+volume+' ml'},c);
   const item=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
   assert.equal(item.categoria,'Refrescos');assert.equal(item.unidad_base,'UNIDAD');assert.equal(item.unidad_contenido,'ML');assert.equal(Number(item.contenido_presentacion),Number(volume));assert.equal(item.stock_minimo,'50.000000');
   if(volume==='500')selected=product;
  }
  const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
  const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
  const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
  const body=validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:selected.id,cantidad:'12',costo:'25',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA',lote:'',perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]});
  const receipt=await receiveInventory(s,body,c);
  const {rows:[detail]}=await c.query('select u.codigo,d.cantidad::text,d.costo_unitario::text from recepciones_detalle d join unidades_medida u on u.id=d.unidad_id and u.empresa_id=d.empresa_id where d.recepcion_id=$1',[receipt.id]);
  assert.deepEqual(detail,{codigo:'UNIDAD',cantidad:'12.000000',costo_unitario:'25.000000'});
 }finally{await c.query('ROLLBACK');c.release()}
});

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Envases: modalidad forzada, volumen editable antes de recibir e historial protegido',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  for(const category of ['Refrescos','Bebidas alcohólicas']){
   const product=await createSupply(s,{operation:randomUUID(),category,stockMode:'bruto',unit:'ML',dimension:'volumen',softDrinkVolume:'500',minimum:'50',name:'QA envase '+category,provider:'',description:null,perishable:false,prefix:'VQA-'},c);
   const item=async()=>(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
   let current=await item();
   assert.equal(current.modalidad_stock,'porcionado');assert.equal(current.unidad_base,'UNIDAD');
   const patch=()=>({id:product.id,name:'QA envase '+category,description:null,version:current.version,stockMode:'bruto',softDrinkVolume:'3000',minimum:current.stock_minimo,stockVersion:current.stock_version});
   await editSupply(s,patch(),c);current=await item();
   assert.equal(current.contenido_presentacion,'3000.000000');assert.equal(current.stock_minimo,'50.000000');assert.equal(current.modalidad_stock,'porcionado');
   await assert.rejects(editSupply(s,{...patch(),softDrinkVolume:'999'},c),e=>e.status===400);
   const {rows:[location]}=await c.query('select id from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and activa and es_hoja limit 1',[s.empresa_id,s.sucursal_id]);
   const {receiveInventory}=await import('../src/repositories/inventory-receipt.repository.js');
   const {validateReceipt}=await import('../src/services/inventory-receipt.validation.js');
   const fecha=(await c.query("select (clock_timestamp() at time zone 'America/Tegucigalpa')::date::text fecha")).rows[0].fecha;
   const body=validateReceipt({operation:randomUUID(),header:{fecha,documento:'QA',observaciones:''},rows:[{productId:product.id,cantidad:'12',costo:'25',minimo:'',ubicacion:location.id,proveedor:'Proveedor QA',lote:'',perecedero:false,fabricacion:'',vencimiento:'2099-12-31',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''}]});
   await c.query('SET CONSTRAINTS ALL DEFERRED');
   await receiveInventory(s,body,c);current=await item();
   await assert.rejects(editSupply(s,{...patch(),softDrinkVolume:'500'},c),e=>e.status===409);
   assert.equal((await item()).contenido_presentacion,'3000.000000');
   assert.equal((await c.query('select cantidad::text from existencias where insumo_id=$1 and ubicacion_id=$2',[product.id,location.id])).rows[0].cantidad,'12.000000');
  }
 }finally{await c.query('ROLLBACK');c.release()}
});

test('Guardar mínimo con varios proveedores conserva sus vínculos y elimina el pendiente',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const product=await createSupply(s,{operation:randomUUID(),category:'Carnes',unit:'LB',dimension:'masa',stockMode:'bruto',minimum:'0',name:'QA mínimo varios proveedores',provider:'',description:null,perishable:false,prefix:'VCAR-'},c);
  const {rows:providers}=await c.query('INSERT INTO proveedores(empresa_id,nombre) VALUES($1,$2),($1,$3) RETURNING id',[s.empresa_id,'QA referencia A','QA referencia B']);
  for(const provider of providers)await c.query('INSERT INTO insumos_proveedores(empresa_id,insumo_id,proveedor_id) VALUES($1,$2,$3)',[s.empresa_id,product.id,provider.id]);
  await c.query('UPDATE politicas_stock SET activa=false WHERE insumo_id=$1',[product.id]);
  const links=async()=>(await c.query('SELECT * FROM insumos_proveedores WHERE insumo_id=$1 ORDER BY id',[product.id])).rows;
  const before=await links();
  const item=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  assert.equal(item.proveedor,'QA referencia A');
  // Mismo cuerpo que envía el formulario, incluyendo el proveedor visible sin cambios.
  await editSupply(s,{id:product.id,name:item.nombre,description:null,provider:item.proveedor,category:item.categoria,perishable:item.perecedero,stockMode:item.modalidad_stock,version:item.version,stockVersion:item.stock_version,minimum:'50'},c);
  assert.deepEqual(await links(),before);
  const saved=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  assert.equal(saved.stock_minimo,'50.000000');
  const {rows:policies}=await c.query('SELECT stock_minimo::text,activa FROM politicas_stock WHERE insumo_id=$1',[product.id]);
  assert.equal(policies.length,0);
  const central=(await c.query('SELECT minimo::text FROM minimos_catalogo_insumos WHERE insumo_id=$1 AND sucursal_id=$2',[product.id,s.sucursal_id])).rows;
  assert.deepEqual(central,[{minimo:'50.000000'}]);
  assert.ok(policies.every(p=>p.activa&&p.stock_minimo==='50.000000'));
 }finally{await c.query('ROLLBACK');c.release()}
});
