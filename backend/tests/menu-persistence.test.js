/* Este archivo reúne las pruebas de menú persistence. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {readMenu,saveMenuProduct,validateMenuProduct}=await import('../src/repositories/menu.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Platillos guardan precio/estado en PostgreSQL, reintentan sin duplicar y rechazan ediciones antiguas',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const s=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];assert.ok(s);
  const input={id:randomUUID(),name:'QA platillo '+randomUUID().replaceAll('-',''),category:'entradas',price:12345,active:true,description:'Descripción persistente',recipe:'',ingredients:[],version:null};
  const saved=await saveMenuProduct(s,input,c),first=saved.products.find(p=>p.id===input.id);
  assert.equal(first.isvRate,null);assert.equal(first.price,12345);assert.equal(first.description,input.description);assert.equal(first.version,1);
  const repeated=await saveMenuProduct(s,input,c);assert.equal(repeated.products.find(p=>p.id===input.id).version,1);
  assert.equal((await readMenu(s,c)).products.find(p=>p.id===input.id).name,input.name);
  const update={...input,name:input.name+' editado',category:'alimentos',version:first.version,active:false,isvRate:15};
  const changed=(await saveMenuProduct(s,update,c)).products.find(p=>p.id===input.id);assert.equal(changed.version,2);assert.equal(changed.active,false);assert.equal(changed.category,'alimentos');
  assert.equal((await readMenu(s,c)).products.find(p=>p.id===input.id).category,'alimentos');
  assert.equal((await readMenu(s,c)).products.find(p=>p.id===input.id).isvRate,15);
  assert.equal((await saveMenuProduct(s,update,c)).products.find(p=>p.id===input.id).version,changed.version);
  assert.throws(()=>validateMenuProduct({...input,isvRate:12}),{status:400});

  await assert.rejects(saveMenuProduct(s,{...input,version:first.version},c),e=>e.status===409);
  const {inventoryRecipeCatalog}=await import('../src/repositories/inventory.repository.js');
  const available=(await inventoryRecipeCatalog(s,c)).supplies;assert.ok(available.length);
  const recipeInput={...update,isvRate:undefined,version:changed.version,recipe:'Preparar al momento',ingredients:[{supplyId:available[0].id,portions:2}]};
  const withRecipe=(await saveMenuProduct(s,recipeInput,c)).products.find(p=>p.id===input.id);
  assert.equal(withRecipe.isvRate,15);
  assert.equal(withRecipe.recipe,recipeInput.recipe);assert.equal(withRecipe.ingredients[0].portions,2);
  const recipeCount=async()=>(await c.query('select count(*)::int n from recetas where empresa_id=$1 and producto_id=$2',[s.empresa_id,input.id])).rows[0].n;
  assert.equal(await recipeCount(),1);
  await saveMenuProduct(s,recipeInput,c);assert.equal(await recipeCount(),1);
  const historyInput={...recipeInput,version:withRecipe.version,ingredients:[{supplyId:available[0].id,portions:3}]};
  const latest=(await saveMenuProduct(s,historyInput,c)).products.find(p=>p.id===input.id);
  assert.equal(latest.ingredients[0].portions,3);assert.equal(await recipeCount(),2);
  assert.equal((await c.query('select count(*)::int n from recetas_ingredientes ri join recetas r on r.id=ri.receta_id where r.producto_id=$1',[input.id])).rows[0].n,2);
  const photo={name:'platillo.png',src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXZkAAAAASUVORK5CYII='};
  const withPhotoInput={...historyInput,version:latest.version,photo};
  const withPhoto=(await saveMenuProduct(s,withPhotoInput,c)).products.find(p=>p.id===input.id);
  assert.deepEqual(withPhoto.photo,photo);
  assert.deepEqual((await readMenu(s,c)).products.find(p=>p.id===input.id).photo,photo);
  assert.equal((await saveMenuProduct(s,withPhotoInput,c)).products.find(p=>p.id===input.id).version,withPhoto.version);
  const unchangedPhoto=(await saveMenuProduct(s,{...historyInput,version:withPhoto.version,name:input.name+' foto conservada'},c)).products.find(p=>p.id===input.id);
  assert.deepEqual(unchangedPhoto.photo,photo);
  const removed=(await saveMenuProduct(s,{...historyInput,version:unchangedPhoto.version,photo:null,isvRate:null},c)).products.find(p=>p.id===input.id);
  assert.equal(removed.photo,null);
  assert.equal(removed.isvRate,null);
  const extraInput={...input,id:randomUUID(),name:'QA extra '+randomUUID(),category:'extras',price:1500,ingredients:[{supplyId:available[0].id,portions:1}],version:null};
  await saveMenuProduct(s,extraInput,c);
  const {readCustomizationSupplies}=await import('../src/repositories/menu.repository.js');
  const picker=(await readCustomizationSupplies(s,c)).extras.find(p=>p.id===extraInput.id);
  assert.equal(picker.price,1500);assert.equal(picker.available,true);assert.equal(picker.ingredients[0].supplyId,available[0].id);
  assert.equal(picker.cost,undefined);
  const audit=(await c.query("select count(*)::int n from auditoria_eventos where registro_id=$1 and usuario_id=$2",[input.id,s.usuario_id])).rows[0];assert.ok(audit.n>=2);
  await assert.rejects(readMenu({...s,usuario_id:randomUUID()},c),e=>e.status===403);
  assert.throws(()=>validateMenuProduct({...input,price:1.23}),e=>e.status===400);
  assert.equal(validateMenuProduct({...input,name:'Ñ'.repeat(50),price:999900}).price,999900);
  assert.throws(()=>validateMenuProduct({...input,price:999901}),{status:400});
  assert.throws(()=>validateMenuProduct({...input,name:'A'.repeat(51)}),{status:400});
  assert.throws(()=>validateMenuProduct({...input,name:'Entrada #1'}),{status:400});

  assert.throws(()=>validateMenuProduct({...input,ingredients:[{supplyId:randomUUID(),portions:0}]}),e=>e.status===400);
 }finally{await c.query('ROLLBACK');c.release()}
});
