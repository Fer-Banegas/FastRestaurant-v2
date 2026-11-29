/* Este archivo reúne las pruebas de receta add picker. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../../frontend/app/components/pedidos/GestionMenuPreview.vue',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('async function addIngredient()'),source.indexOf('\nfunction availableSupplies'));
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Agregar insumo abre el selector nuevo y enfoca su búsqueda sin crear filas incompletas duplicadas',async()=>{
 let focused=0,scrolled=0;
 const picker={open:false,querySelector:()=>({focus:()=>focused++}),scrollIntoView:()=>scrolled++};
 const draft={value:{ingredients:[]}},canAddIngredient={value:true};
 const dialog={value:{open:true,querySelector:selector=>{assert.equal(selector,'[data-ingredient-key="0"]');return picker}}};
 const context=vm.createContext({draft,canAddIngredient,dialog,nextIngredientKey:0,nextTick:async()=>{}});
 vm.runInContext(fn,context);await context.addIngredient();
 assert.equal(draft.value.ingredients.length,1);assert.equal(picker.open,true);assert.equal(focused,1);assert.equal(scrolled,1);
 canAddIngredient.value=false;await context.addIngredient();assert.equal(draft.value.ingredients.length,1);
});
