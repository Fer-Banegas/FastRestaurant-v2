/* Este archivo reúne las pruebas de pedido composición pricing. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compositionPricing} from '../../frontend/app/utils/orderCompositionPricing.js';
/* Prepara los datos de ingrediente que usa esta operación. */
const ingredient=(supplyId,name,portions=1)=>({supplyId,name,portions});
/* Define las opciones de producto que se usan en esta sección. */
const product={price:12000,ingredients:[ingredient('camaron','Camarones'),ingredient('papas','Papas')]};
const extras=[{category:'extras',price:7000,ingredients:[ingredient('camaron','Camarones')]},{category:'extras',price:3000,ingredients:[ingredient('papas','Papas')]},{category:'extras',price:4000,ingredients:[ingredient('tostones','Tostones')]}];
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Conserva el precio base al quitar ingredientes y cobra las porciones añadidas',()=>{
 assert.equal(compositionPricing(product,null,extras).price,12000);
 assert.equal(compositionPricing(product,[ingredient('camaron','Camarones')],extras).price,12000);
 assert.equal(compositionPricing(product,[],extras).price,12000);
 assert.equal(compositionPricing(product,[ingredient('camaron','Camarones'),ingredient('tostones','Tostones')],extras).price,16000);
 assert.equal(compositionPricing(product,[...product.ingredients,ingredient('tostones','Tostones',2)],extras).price,20000);
 assert.equal(product.price,12000);assert.equal(product.ingredients.length,2);
});
test('Identifica extras añadidos sin tarifa o con tarifa ambigua',()=>{
 const added=[...product.ingredients,ingredient('tostones','Tostones')];
 const missing=compositionPricing(product,added,[]);
 assert.equal(missing.price,12000);assert.deepEqual(missing.missing,['Tostones']);
 const ambiguous=compositionPricing(product,added,[...extras,{...extras[2],price:3500}]);
 assert.deepEqual(ambiguous.missing,['Tostones']);
});
