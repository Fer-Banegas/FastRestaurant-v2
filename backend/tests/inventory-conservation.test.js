import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSupplyConservation} from '../src/services/inventory-conservation.js';
test('Conservación admite entre uno y tres tipos distintos, sin completar selecciones',()=>{
 for(const values of [['ambiente'],['refrigerado','congelado'],['ambiente','refrigerado','congelado']]){
  const copy=[...values];assert.deepEqual(validateSupplyConservation(values),[...values].sort());assert.deepEqual(values,copy);
 }
 for(const values of [[],null,undefined,['ambiente','ambiente'],['ambiente','refrigerado','refrigerado'],['otro'],['ambiente','refrigerado','congelado','otro']])assert.throws(()=>validateSupplyConservation(values),e=>e.status===400);
});
