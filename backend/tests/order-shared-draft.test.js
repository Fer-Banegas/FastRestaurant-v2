/* Este archivo reúne las pruebas de pedido shared borrador. */
import {businessFingerprint} from './helpers/businessFingerprint.js';
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const {getOrderDraft,saveOrderDraft,finishOrderPreview}=await import('../src/repositories/order-draft.repository.js');
const {validateOrderDraft}=await import('../src/services/order-draft.validation.js');
const {dispatchKitchenPilot}=await import('../src/repositories/order-kitchen-pilot.repository.js');
const {emptyOrderDetails}=await import('../../frontend/app/data/orderFlowPreview.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Pedidos: borrador compartido privado, versiones, finalización única y nueva carga',async()=>{
 const c=await pool.connect();
 try{
  assert.deepEqual((await c.query('select current_database() db,current_user usuario')).rows[0],{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  const s=(await c.query("select u.id usuario_id,u.nombre_usuario,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='admin.prueba' and a.activo limit 1")).rows[0];
  s.branch={permisos:['pedidos.ver_sucursal','inventario.ver','inventario.insumos.editar']};
  // Aislar una captura anterior solo dentro de esta transacción; se restaura con ROLLBACK.
  await c.query("UPDATE borradores_pedido SET estado='cancelado',contenido=NULL,revision=gen_random_uuid() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND estado='activo'",[s.empresa_id,s.sucursal_id,s.usuario_id]);
  const before=(await c.query('SELECT (SELECT count(*) FROM pedidos) pedidos,(SELECT count(*) FROM movimientos_inventario) movimientos')).rows[0];
  const details=emptyOrderDetails();details.local.tableId=1;
  const data={channel:'local',step:2,details,lines:[{id:3,productId:'qa-pollo',quantity:1,composition:null,optionIds:[],notes:'',basePrice:12000,unitPrice:12000}],products:[{id:'qa-pollo',name:'Pollo guisado',category:'alimentos',description:'QA',price:12000,code:'QA',recipe:'',active:true,icon:'cutlery',options:[],ingredients:[]}]};
  const initial=await getOrderDraft(s,null,c);
  const other=(await c.query("select u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) where u.nombre_usuario='mesero.prueba' and a.activo limit 1")).rows[0];
  const command=(r,d=data,operation=null)=>validateOrderDraft({revision:r,operation,data:d});
  const one=await saveOrderDraft(s,command(initial.revision),c);
  assert.deepEqual((await getOrderDraft(s,null,c)).draft.data,data);
  assert.ok(other);assert.equal((await getOrderDraft(other,one.operation,c)).draft,null);
  assert.equal((await getOrderDraft(other,one.operation,c)).completed,false);
  const same=await saveOrderDraft(s,command(one.revision,data,one.operation),c);
  assert.equal(same.revision,one.revision);assert.equal(same.draft.expiresAt,one.draft.expiresAt);
  await c.query('SAVEPOINT customization');
  const {readCustomizationSupplies}=await import('../src/repositories/menu.repository.js');
  const supplies=(await readCustomizationSupplies(s,c)).supplies;assert.ok(supplies.length);
  assert.deepEqual(Object.keys(supplies[0]).sort(),['id','name']);
  const custom={...data,lines:data.lines.map(line=>({...line,composition:[{supplyId:supplies[0].id,name:supplies[0].name,portions:2}]}))};
  const modified=await saveOrderDraft(s,command(one.revision,custom,one.operation),c);
  const recovered=await getOrderDraft(s,modified.operation,c);
  assert.equal(recovered.draft.data.lines[0].composition[0].portions,2);
  assert.equal(recovered.draft.data.lines[0].notes,'');
  await assert.rejects(dispatchKitchenPilot(s,{operation:modified.operation,draftVersion:modified.revision,table:1,product:'pollo-guisado-piloto',quantity:1,people:1},c),e=>e.status===409);
  await assert.rejects(saveOrderDraft(s,command(modified.revision,{...data,lines:data.lines.map(line=>({...line,composition:[{supplyId:randomUUID(),name:'Ajeno',portions:1}]}))},modified.operation),c),e=>e.status===400);
  assert.deepEqual((await c.query('SELECT (SELECT count(*) FROM pedidos) pedidos,(SELECT count(*) FROM movimientos_inventario) movimientos')).rows[0],before);
  await c.query('ROLLBACK TO SAVEPOINT customization');
  const changed={...data,step:3};
  const two=await saveOrderDraft(s,command(one.revision,changed,one.operation),c);
  assert.equal(two.operation,one.operation);
  await assert.rejects(saveOrderDraft(s,command(one.revision,data,one.operation),c),e=>e.status===409);
  for(const other of [{...s,usuario_id:randomUUID()},{...s,sucursal_id:randomUUID()},{...s,empresa_id:randomUUID()}])await assert.rejects(getOrderDraft(other,one.operation,c),e=>e.status===403);
  const persistentBeforeExpiry=await businessFingerprint(c);
  await c.query('SAVEPOINT expires');
  await c.query("UPDATE borradores_pedido SET actualizado_en=clock_timestamp()-interval '3 hours',vence_en=clock_timestamp()-interval '1 hour' WHERE operacion=$1",[one.operation]);
  assert.equal((await getOrderDraft(s,one.operation,c)).draft,null);
  assert.deepEqual(await businessFingerprint(c),persistentBeforeExpiry);
  await assert.rejects(saveOrderDraft(s,command(two.revision,changed,two.operation),c),e=>e.status===409);
  await c.query('ROLLBACK TO SAVEPOINT expires');
  const pilot={operation:two.operation,draftVersion:one.revision,table:1,product:'pollo-guisado-piloto',quantity:1,people:1};
  await assert.rejects(dispatchKitchenPilot(s,pilot,c),e=>e.status===409);
  await assert.rejects(dispatchKitchenPilot(s,{...pilot,draftVersion:undefined},c),e=>e.status===400);
  const result=await finishOrderPreview(s,{operation:two.operation,revision:two.revision},c);
  assert.equal(result.real,false);assert.match(result.number,/^PRUEBA-/);
  assert.equal((await getOrderDraft(s,two.operation,c)).completed,true);
  await assert.rejects(finishOrderPreview(s,{operation:two.operation,revision:two.revision},c),e=>e.reason==='DRAFT_COMPLETED');
  await assert.rejects(dispatchKitchenPilot(s,{...pilot,draftVersion:two.revision},c),e=>e.reason==='DRAFT_COMPLETED');
  await assert.rejects(saveOrderDraft(s,command(two.revision,changed,two.operation),c),e=>e.reason==='DRAFT_COMPLETED');
  const ended=await getOrderDraft(s,null,c);
  const next=await saveOrderDraft(s,command(ended.revision),c);
  assert.notEqual(next.operation,two.operation);
  assert.equal((await getOrderDraft(s,two.operation,c)).completed,true);
  assert.equal((await getOrderDraft(s,next.operation,c)).completed,false);
  const after=(await c.query('SELECT (SELECT count(*) FROM pedidos) pedidos,(SELECT count(*) FROM movimientos_inventario) movimientos')).rows[0];
  assert.deepEqual(after,before); // Finalizar la vista previa no crea un pedido ni consume inventario.
 }finally{await c.query('ROLLBACK');c.release()}
});
