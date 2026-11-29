/* Este archivo reúne las pruebas de inventario recepción almacenamiento modo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateReceiptStorageMode} from '../src/services/inventory-receipt.validation.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('la recepción exige compatibilidad de modalidad en servidor',()=>{
 for(const storage of ['bruto','porcionado','mixto'])for(const product of ['bruto','porcionado','mixto']){
  if(storage==='mixto'||storage===product)assert.doesNotThrow(()=>validateReceiptStorageMode(storage,product));
  else assert.throws(()=>validateReceiptStorageMode(storage,product),{status:400});
 }
 assert.throws(()=>validateReceiptStorageMode(undefined,'bruto'),{status:400});
 assert.throws(()=>validateReceiptStorageMode('mixto',undefined),{status:400});
});
