/* Este archivo reúne las comprobaciones de inventario almacenamiento modo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleInventoryMode,sortReceiptProducts} from '../app/utils/inventoryStorageMode.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('ubicaciones estrictas excluyen la otra modalidad y los híbridos',()=>{
 for(const storage of ['bruto','porcionado'])for(const product of ['bruto','porcionado','mixto'])assert.equal(compatibleInventoryMode(storage,product),storage===product);
 for(const product of ['bruto','porcionado','mixto'])assert.equal(compatibleInventoryMode('mixto',product),true);
 assert.equal(compatibleInventoryMode(undefined,'bruto'),false);
});
test('ordena en español sin mutar el catálogo',()=>{
 const products=[{nombre:'Zanahoria',codigo:'Z'},{nombre:'Árroz',codigo:'A'},{nombre:'Carne',codigo:'C'}];
 assert.deepEqual(sortReceiptProducts(products).map(p=>p.nombre),['Árroz','Carne','Zanahoria']);
 assert.equal(products[0].nombre,'Zanahoria');
});
