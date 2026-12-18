/* Este archivo reúne las pruebas de pedido borrador cliente. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {compositionPricing} from '../../frontend/app/utils/orderCompositionPricing.js';
import {emptyOrderDetails} from '../../frontend/app/data/orderFlowPreview.js';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const {ref,computed,watch}=require('vue');
const source=(await readFile(new URL('../../frontend/app/composables/useOrderPreview.js',import.meta.url),'utf8')).replace(/^import [^\r\n]*\r?\n/gm,'').replace('export function useOrderPreview','function useOrderPreview');
function device(){
 const states=new Map();
 const session=ref({empresa:'QA',sucursal:{nombre:'Sucursal QA'},usuario:{identificador:'cuenta.qa'}});
 const context=vm.createContext({ref,computed,watch,compositionPricing,useAuth:()=>({session}),useMenuCatalog:()=>({menu:ref([])}),useState:(key,initial)=>{if(!states.has(key))states.set(key,ref(initial()));return states.get(key)},previewProducts:[],previewRecipes:{},previewSuppliesById:new Map(),emptyOrderDetails,formatPreviewMenuCode:i=>`QA-${i}`});
 vm.runInContext(source,context);return context.useOrderPreview();
}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Otro dispositivo recupera productos, opciones, precios de vista previa y datos por canal',()=>{
 const tablet=device(),phone=device();
 tablet.menu.value=[{id:'qa',name:'Platillo QA',photo:{src:'data:image/jpeg;base64,'+'A'.repeat(300000)},code:'QA-1',category:'alimentos',description:'Ejemplo',price:12000,active:true,icon:'cutlery',recipe:'',ingredients:[],options:[{id:'extra',label:'Extra',price:1000}]}];
 assert.equal(tablet.configure('qa',2,['extra'],'Sin cebolla'),true);
 tablet.channel.value='delivery';tablet.details.value.delivery.receiver='Cliente QA';tablet.details.value.delivery.address='Dirección QA';tablet.details.value.local.tableId=1;tablet.step.value=3;
 const stored=tablet.draftData();assert.equal(stored.products[0].photo,undefined);phone.restoreDraft(stored);
 assert.equal(phone.channel.value,'delivery');assert.equal(phone.step.value,3);
 assert.equal(phone.productFor('qa').name,'Platillo QA');
 assert.equal(phone.lines.value[0].quantity,2);assert.equal(phone.lines.value[0].notes,'Sin cebolla');
 assert.equal(phone.total.value,26000);assert.equal(phone.details.value.delivery.address,'Dirección QA');
 assert.equal(phone.details.value.local.tableId,1);
 assert.equal(phone.configure('qa',1,[],'Nueva unidad'),true);
 assert.equal(phone.lines.value[1].id,2);assert.equal(tablet.lines.value.length,1);
 phone.restoreDraft(null);assert.equal(phone.lines.value.length,0);assert.equal(phone.details.value.delivery.address,'');
});

test('Personalización por unidad se recupera en otro dispositivo sin alterar la receta ni las otras unidades',()=>{
 const tablet=device(),phone=device();
 const ingredient={supplyId:'10000000-0000-4000-8000-000000000001',name:'Papas',portions:1};
 const secondIngredient={supplyId:'10000000-0000-4000-8000-000000000002',name:'Ensalada',portions:1};
 tablet.menu.value=[{id:'plato',name:'Plato',price:12000,options:[],ingredients:[ingredient,secondIngredient]}];
 tablet.configure('plato',2,[],'');
 assert.equal(tablet.configure('plato',1,[],'Sin sal',tablet.lines.value[0].id,0,[]),false);
 assert.equal(tablet.configure('plato',1,[],'Sin sal',tablet.lines.value[0].id,0,[ingredient]),true);
 assert.equal(tablet.lines.value.length,2);
 assert.equal(tablet.lines.value[0].composition.length,1);
 assert.equal(tablet.lines.value[1].composition,null);
 assert.equal(tablet.menu.value[0].ingredients[0].name,'Papas');
 phone.restoreDraft(tablet.draftData());
 assert.equal(phone.lines.value[0].notes,'Sin sal');assert.equal(phone.lines.value[0].composition.length,1);
 assert.equal(phone.lines.value[1].composition,null);assert.equal(phone.total.value,24000);
});

test('El precio ajustado por Extra queda en el borrador y se recupera con la composición',()=>{
 const first=device(),second=device();
 const papas={supplyId:'10000000-0000-4000-8000-000000000001',name:'Papas',portions:1};
 const tostones={supplyId:'10000000-0000-4000-8000-000000000002',name:'Tostones',portions:1};
 first.menu.value=[{id:'plato',name:'Plato',category:'alimentos',price:12000,options:[],ingredients:[papas]},{id:'extra-papas',name:'Papas',category:'extras',price:3000,options:[],ingredients:[papas]},{id:'extra-tostones',name:'Tostones',category:'extras',price:4000,options:[],ingredients:[tostones]}];
 assert.equal(first.configure('plato',1,[],'',null,null,[tostones]),true);
 assert.equal(first.lines.value[0].unitPrice,16000);assert.equal(first.total.value,16000);
 second.restoreDraft(first.draftData());assert.equal(second.total.value,16000);assert.equal(second.lines.value[0].composition[0].name,'Tostones');
});
