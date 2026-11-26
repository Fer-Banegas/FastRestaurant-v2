import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compositionPricing} from '../../frontend/app/utils/orderCompositionPricing.js';
const ingredient=(supplyId,name,portions=1)=>({supplyId,name,portions});
const product={price:12000,ingredients:[ingredient('camaron','Camarones'),ingredient('papas','Papas')]};
const extras=[{category:'extras',price:7000,ingredients:[ingredient('camaron','Camarones')]},{category:'extras',price:3000,ingredients:[ingredient('papas','Papas')]},{category:'extras',price:4000,ingredients:[ingredient('tostones','Tostones')]}];
test('Usa tarifas de venta de Extras para quitar, sustituir y añadir ingredientes',()=>{
 assert.equal(compositionPricing(product,null,extras).price,12000);
 assert.equal(compositionPricing(product,[ingredient('camaron','Camarones')],extras).price,9000);
 assert.equal(compositionPricing(product,[ingredient('camaron','Camarones'),ingredient('tostones','Tostones')],extras).price,13000);
 assert.equal(compositionPricing(product,[...product.ingredients,ingredient('tostones','Tostones',2)],extras).price,20000);
 assert.equal(product.price,12000);assert.equal(product.ingredients.length,2);
});
test('No inventa precios si faltan tarifas y rechaza importes negativos o tarifas ambiguas',()=>{
 const missing=compositionPricing(product,[ingredient('camaron','Camarones')],[]);
 assert.equal(missing.price,12000);assert.deepEqual(missing.missing,['Papas']);
 const ambiguous=compositionPricing(product,[ingredient('camaron','Camarones')],[...extras,{...extras[1],price:3500}]);
 assert.deepEqual(ambiguous.missing,['Papas']);
 assert.equal(compositionPricing(product,[],extras.map(e=>({...e,price:20000}))).valid,false);
});
