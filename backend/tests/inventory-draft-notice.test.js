/* Este archivo reúne las pruebas de inventario borrador notice. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryDraftScope,inventoryDraftNotice,inventoryDraftCountdown,writeInventoryDraft,removeInventoryDraft,INVENTORY_DRAFT_TTL} from '../../frontend/app/utils/inventoryDraftStore.js';
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}};
const identity=(user='admin',branch='Centro')=>({empresa:'Restaurante',sucursal:{nombre:branch},usuario:{identificador:user}});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Aviso identifica ubicación y conserva vencimiento al consultar',()=>{
 const storage=memory(),scope=inventoryDraftScope(identity()),now=1000000;
 writeInventoryDraft(storage,scope,{header:{documento:'ABC'},rows:[{ubicacion:'seco1'},{ubicacion:'seco1'}]},now);
 assert.deepEqual(inventoryDraftNotice(storage,scope,now+1000),{expiresAt:now+INVENTORY_DRAFT_TTL,locations:['seco1']});
 assert.equal(inventoryDraftNotice(storage,scope,now+60000).expiresAt,now+INVENTORY_DRAFT_TTL);
 assert.equal(inventoryDraftCountdown(now+INVENTORY_DRAFT_TTL,now+1000),'01:59:59');
});
test('No expone borradores de otro usuario o sucursal y desaparece al eliminar/vencer',()=>{
 const storage=memory(),scope=inventoryDraftScope(identity()),now=1000000;
 const data={header:{},rows:[{ubicacion:'seco1'}]};
 writeInventoryDraft(storage,scope,data,now);
 assert.equal(inventoryDraftNotice(storage,inventoryDraftScope(identity('otro')),now),null);
 assert.equal(inventoryDraftNotice(storage,inventoryDraftScope(identity('admin','Piscina')),now),null);
 removeInventoryDraft(storage,scope);assert.equal(inventoryDraftNotice(storage,scope,now),null);
 writeInventoryDraft(storage,scope,data,now);
 assert.equal(inventoryDraftNotice(storage,scope,now+INVENTORY_DRAFT_TTL),null);
 assert.equal(inventoryDraftCountdown(now,now+1000),'00:00:00');
});
