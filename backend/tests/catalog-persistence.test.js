/* Este archivo reúne las pruebas de catalog persistence. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile('.env');
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {saveCategory,importCatalogRows}=await import('../src/repositories/inventory-catalog.repository.js');
const {createSupply,editSupply}=await import('../src/repositories/inventory-supply.repository.js');
const {inventorySupplyCatalog,inventoryLocation,inventorySummary}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Catálogo persiste por modalidad sin ubicaciones y no registra existencias',async()=>{
 const c=await pool.connect();
 try{
  const {rows:[identity]}=await c.query('select current_database() as db,current_user as usuario');
  assert.deepEqual(identity,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const {rows:[s]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const before=(await c.query('select count(*)::int n from movimientos_inventario')).rows[0].n;
  const batchName='Importado '+randomUUID();
  const imported=await importCatalogRows(c,s,{categories:[{id:'CAT-N-901',name:batchName,previewMode:'bruto',unit:'lb',conservation:['ambiente'],comments:'Comentario original'}],supplies:[{id:'VISTA-901',name:'Importación '+randomUUID(),category:'CAT-N-901',stockMode:'bruto',unit:'LB',minimum:'12',perishable:true,description:'Descripción original',conservation:'Indicaciones originales',provider:'',conservationTypes:['ambiente']}],overrides:{}});
  assert.equal(imported.categories,1);assert.equal(imported.supplies,1);
  const recovered=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===imported.supplyMap['VISTA-901']);
  assert.equal(recovered.descripcion,'Descripción original');assert.equal(recovered.indicaciones_conservacion,'Indicaciones originales');assert.equal(Number(recovered.stock_minimo),12);
  const name='QA '+randomUUID().replaceAll('-','');
  const cat=await saveCategory(c,s,{name,mode:'bruto',unit:'L',conservation:['ambiente'],comments:''},{importing:true});
  await saveCategory(c,s,{name,mode:'porcionado',unit:'ml',conservation:['ambiente'],comments:''},{importing:true});
  await saveCategory(c,s,{id:cat.id,version:cat.actualizado_en,name,mode:'bruto',unit:'ML',conservation:['refrigerado'],comments:'Categoría editada'});
  assert.equal((await inventorySupplyCatalog(s,c)).categories.find(x=>x.id===cat.id).comentarios,'Categoría editada');
  const {manageInventoryLocation,listInventoryLocations}=await import('../src/repositories/inventory-locations.repository.js');
  const location=await manageInventoryLocation(s,{action:'create',operation:randomUUID(),name:'Ubicación QA persistencia',storageClass:'almacen_seco',stockMode:'bruto',conservationType:'ambiente',weightUnit:'lb',comments:'Creada',address:''},c);
  const original=(await listInventoryLocations(s,c)).locations.find(x=>x.id===location.id);
  await manageInventoryLocation(s,{action:'update',operation:randomUUID(),source:location.id,expectedUpdate:original.actualizado_en.toISOString(),name:'Ubicación QA editada',storageClass:'almacen_seco',stockMode:'bruto',conservationType:'ambiente',weightUnit:'lb',comments:'Edición confirmada',address:''},c);
  const reread=(await listInventoryLocations(s,c)).locations.find(x=>x.id===location.id);
  assert.equal(reread.nombre,'Ubicación QA editada');assert.equal(reread.comentarios,'Edición confirmada');
  const input={operation:randomUUID(),category:name,categoryId:cat.categoria_id,unit:'L',dimension:'volumen',name:'QA Papas '+randomUUID(),provider:'',description:'Comentarios',conservationText:'Indicaciones',perishable:true,minimum:'5',stockMode:'bruto',prefix:'QA-',conservationTypes:['ambiente']};
  const product=await createSupply(s,input,c);
  let catalog=await inventorySupplyCatalog(s,c);
  let item=catalog.products.find(p=>p.id===product.id);
  assert.equal(Number(item.stock_minimo),5);
  assert.equal(item.indicaciones_conservacion,'Indicaciones');
  assert.equal((await c.query('select count(*)::int n from politicas_stock where insumo_id=$1',[product.id])).rows[0].n,0);
  await c.query(`insert into politicas_stock(empresa_id,sucursal_id,insumo_id,ubicacion_id,stock_minimo,stock_objetivo,creado_por,modificado_por) values($1,$2,$3,$4,5,5,$5,$5)`,[s.empresa_id,s.sucursal_id,product.id,location.id,s.usuario_id]);
  assert.equal((await inventoryLocation(s,location.id,c)).products.some(p=>p.id===product.id),false);
  assert.equal((await inventorySummary(s,c)).locations.find(l=>l.id===location.id).total,0);

  assert.equal(catalog.categories.filter(x=>x.nombre===name).length,2);
  await createSupply(s,{...input,operation:randomUUID(),unit:'ML',stockMode:'porcionado',portionSize:'200'},c);
  item=(await inventorySupplyCatalog(s,c)).products.find(p=>p.id===product.id);
  await editSupply(s,{id:item.id,name:item.nombre,description:'Actualizado',minimum:'8',version:item.version,stockVersion:item.stock_version,conservationTypes:['ambiente'],stockMode:'bruto'},c);
  catalog=await inventorySupplyCatalog(s,c);item=catalog.products.find(p=>p.id===product.id);
  assert.equal(Number(item.stock_minimo),8);
  assert.equal(item.descripcion,'Actualizado');
  assert.equal((await c.query('select count(*)::int n from movimientos_inventario')).rows[0].n,before);
 }finally{await c.query('ROLLBACK');c.release()}
});
