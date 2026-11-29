/* Este archivo reúne las comprobaciones de inventario borrador store. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readInventoryDraft,writeInventoryDraft,removeInventoryDraft,clearInventoryDrafts,INVENTORY_DRAFT_TTL,draftKey} from '../app/utils/inventoryDraftStore.js'
/* Prepara los datos de almacenamiento que usa esta operación. */
const storage=()=>{const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
/* Define las opciones de datos que se usan en esta sección. */
const data={header:{fecha:'2026-10-30',documento:'F-1'},rows:[{nombre:'Arroz',cantidad:'25'}],requestBody:{operation:'same-operation'}}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Borrador conserva datos/clave de operación, vence a las dos horas y aísla al propietario',()=>{const s=storage();assert.equal(writeInventoryDraft(s,'A',data,1000),true);assert.deepEqual(readInventoryDraft(s,'A',1001).data,data);assert.equal(readInventoryDraft(s,'B',1001),null);assert.ok(readInventoryDraft(s,'A',1000+INVENTORY_DRAFT_TTL-1));assert.equal(readInventoryDraft(s,'A',1000+INVENTORY_DRAFT_TTL),null);assert.equal(s.getItem(draftKey('A')),null)})
test('Editar renueva vencimiento; eliminar borrador y cerrar sesión no borran otras preferencias',()=>{const s=storage();writeInventoryDraft(s,'A',data,1000);writeInventoryDraft(s,'A',data,2000);assert.ok(readInventoryDraft(s,'A',1000+INVENTORY_DRAFT_TTL));s.setItem('tema','dark');writeInventoryDraft(s,'B',data,3000);removeInventoryDraft(s,'A');assert.equal(readInventoryDraft(s,'A',3000),null);clearInventoryDrafts(s);assert.equal(s.getItem('tema'),'dark');assert.equal(s.length,1)})
test('Datos corruptos, fechas futuras o almacenamiento bloqueado no rompen el formulario',()=>{const s=storage();s.setItem(draftKey('A'),'{no');assert.equal(readInventoryDraft(s,'A'),null);writeInventoryDraft(s,'A',data,9000);assert.equal(readInventoryDraft(s,'A',1000),null);assert.equal(writeInventoryDraft({setItem(){throw Error('quota')}},'A',data),false)})
