/* Este archivo reúne las comprobaciones de inventario read refresh. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Lectura se actualiza al regresar, conserva datos durante carga e ignora respuestas tras desmontar',async()=>{
 const names=['ref','toValue','useAuth','watch','onMounted','onBeforeUnmount','window','document','$fetch'];
 const previous=new Map(names.map(name=>[name,globalThis[name]]));
 const mounted=[],unmounted=[],requests=[];let scopeChanged;
 try{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.visibilityState='visible';
  globalThis.ref=value=>({value});globalThis.toValue=value=>typeof value==='function'?value():value;
  globalThis.useAuth=()=>({session:{value:{permisos:['inventario.ver']}}});
  globalThis.watch=(_sources,callback,options)=>{scopeChanged=callback;if(options?.immediate)callback()};
  globalThis.onMounted=fn=>mounted.push(fn);globalThis.onBeforeUnmount=fn=>unmounted.push(fn);
  globalThis.$fetch=()=>new Promise(resolve=>requests.push(resolve));
  const {useInventoryRead}=await import('../app/composables/useInventoryRead.js');
  const state=useInventoryRead('/api/inventario');
  const initial={locations:[{normal:0}]};requests[0](initial);await wait(0);
  mounted.forEach(fn=>fn());
  window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));
  await wait(180);
  assert.equal(requests.length,2);assert.equal(state.pending.value,true);assert.equal(state.data.value,initial);
  const updated={locations:[{normal:2}]};requests[1](updated);await wait(0);assert.equal(state.data.value,updated);
  const manual=state.refresh();assert.equal(state.data.value,updated);requests[2](updated);await manual;
  document.visibilityState='hidden';document.dispatchEvent(new Event('visibilitychange'));await wait(180);assert.equal(requests.length,3);
  document.visibilityState='visible';document.dispatchEvent(new Event('visibilitychange'));await wait(180);assert.equal(requests.length,4);
  scopeChanged();assert.equal(state.data.value,null);requests[4](updated);await wait(0);
  unmounted.forEach(fn=>fn());requests[3]({locations:[]});await wait(0);assert.equal(state.data.value,null);
  window.dispatchEvent(new Event('focus'));await wait(180);assert.equal(requests.length,5);
 }finally{for(const [name,value] of previous){if(value===undefined)delete globalThis[name];else globalThis[name]=value}}
});
