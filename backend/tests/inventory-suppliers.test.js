/* Este archivo reúne las pruebas de inventario suppliers. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomInt} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
const {saveSupplier,listSuppliers}=await import('../src/repositories/inventory-supplier.repository.js');
const {inventoryReceiptCatalog}=await import('../src/repositories/inventory.repository.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Proveedores: persistencia, código, permisos, reintento, concurrencia, auditoría y catálogo de recepción',async()=>{
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const {rows:[session]}=await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1");
  const input={operation:randomUUID(),name:'QA Proveedor '+randomUUID(),taxId:'',business:'Insumos',phone:'99991234',email:'qa-'+randomUUID()+'@example.test',contact:'Contacto',position:'Ventas',address:'',city:'',region:'',active:true};
  await assert.rejects(saveSupplier({...session,usuario_id:randomUUID()},input,c),e=>e.status===403);
  const created=await saveSupplier(session,input,c);
  assert.match(created.code,/^PRV-\d{6,}$/);
  assert.equal((await saveSupplier(session,input,c)).id,created.id);
  await assert.rejects(saveSupplier(session,{...input,name:'Otro nombre'},c),e=>e.status===409);
  for(const field of ['name','taxId','phone','email']){
   const original={...input,taxId:String(randomInt(10000000000000,99999999999999))};
   if(field==='taxId'){
    await saveSupplier(session,{...input,id:created.id,version:created.version,taxId:original.taxId,operation:randomUUID()},c);
    const [current]=(await listSuppliers(session,c)).filter(item=>item.id===created.id);
    created.version=current.version;
   }
   const candidate={...input,operation:randomUUID(),name:'QA distinto '+randomUUID(),taxId:'',phone:'88881234',email:'otro-'+randomUUID()+'@example.test'};
   candidate[field]=field==='taxId'?original.taxId:input[field];
   await assert.rejects(saveSupplier(session,candidate,c),error=>error.status===409&&error.fields.includes(field));
  }
  assert.ok((await listSuppliers(session,c)).some(s=>s.id===created.id));
  assert.ok((await inventoryReceiptCatalog(session,c)).suppliers.some(s=>s.id===created.id&&s.codigo===created.code));
  await assert.rejects(saveSupplier(session,{...input,operation:randomUUID()},c),e=>e.status===409);
  const changed=await saveSupplier(session,{...input,id:created.id,version:created.version,active:false,operation:randomUUID()},c);
  assert.equal(changed.code,created.code);
  assert.equal(changed.active,false);
  assert.ok(!(await inventoryReceiptCatalog(session,c)).suppliers.some(s=>s.id===created.id));
  await assert.rejects(saveSupplier(session,{...input,id:created.id,version:created.version,operation:randomUUID()},c),e=>e.status===409);
  assert.equal((await listSuppliers({...session,empresa_id:randomUUID()},c)).length,0);
  const audit=await c.query("SELECT count(*)::int total FROM auditoria_eventos WHERE entidad='proveedores' AND registro_id=$1 AND usuario_id=$2",[created.id,session.usuario_id]);
  assert.ok(audit.rows[0].total>=2);
 }finally{await c.query('ROLLBACK');c.release()}
});
