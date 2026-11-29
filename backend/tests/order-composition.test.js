/* Este archivo reúne las pruebas de pedido composición. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compositionChanges} from '../../frontend/app/utils/orderComposition.js';
import {validateOrderDraft} from '../src/services/order-draft.validation.js';
import {emptyOrderDetails} from '../../frontend/app/data/orderFlowPreview.js';
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Personalizar omite, sustituye y añade porciones sin modificar la receta original',()=>{
 const base=[{supplyId:a,name:'Papas',portions:1},{supplyId:b,name:'Arroz',portions:1}];
 const snapshot=JSON.stringify(base);
 const custom=[{supplyId:b,name:'Arroz',portions:2},{supplyId:c,name:'Ensalada',portions:1}];
 assert.deepEqual(compositionChanges(base,custom),['Sin Papas','Extra Arroz (1)','Extra Ensalada (1)']);
 assert.deepEqual(compositionChanges(base,null),[]);assert.deepEqual(compositionChanges(base,base),[]);
 assert.deepEqual(compositionChanges(base,[]),['Sin Papas','Sin Arroz']);assert.equal(JSON.stringify(base),snapshot);
});
test('Borrador conserva la composición por unidad y rechaza duplicados o cantidades inválidas',()=>{
 const data={channel:'local',step:1,details:emptyOrderDetails(),products:[{id:'qa',name:'QA',category:'alimentos',price:12000,options:[],ingredients:[]}],lines:[{id:1,productId:'qa',quantity:1,optionIds:[],notes:'Salsa aparte',basePrice:12000,unitPrice:12000,composition:[{supplyId:a,name:'Papas',portions:2}]}]};
 const validate=composition=>validateOrderDraft({revision:null,data:{...data,lines:[{...data.lines[0],composition}]}});
 assert.deepEqual(validate(data.lines[0].composition).data.lines[0].composition,data.lines[0].composition);
 assert.equal(validate(null).data.lines[0].composition,null);
 assert.deepEqual(validate([]).data.lines[0].composition,[]);
 for(const composition of [[{supplyId:a,name:'Papas',portions:0}],[{supplyId:a,name:'Papas',portions:1.5}],[{supplyId:'otro',name:'Papas',portions:1}],[data.lines[0].composition[0],data.lines[0].composition[0]]])assert.throws(()=>validate(composition),e=>e.status===400);
});
