/* Este archivo reúne las pruebas de inventario ubicación presentation. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventoryLocationPresentation} from '../../frontend/app/utils/inventoryLocationPresentation.js';
for(const modality of ['bruto','porcionado','mixto']){
 test(`Íconos de conservación y clase correctos en modalidad ${modality}`,()=>{
  const base={nombre:'Ubicación QA',tipo:'almacen',clase_almacenaje:'almacen_seco',modalidad_stock:modality,total:3,normal:2};
  for(const [conservation,icon,tone] of [['ambiente','shelf','amber'],['congelado','snowflake','blue'],['refrigerado','fridge','green']]){
   const source={...base,tipo_conservacion:conservation};
   const view=inventoryLocationPresentation(source);
   assert.equal(view.icon,icon);assert.equal(view.tone,tone);assert.equal(view.percent,67);
   assert.deepEqual(source,{...base,tipo_conservacion:conservation});
  }
  for(const storageClass of ['freezer','camara_fria'])assert.equal(inventoryLocationPresentation({...base,tipo:'otra',clase_almacenaje:storageClass}).icon,'snowflake');
  assert.equal(inventoryLocationPresentation({...base,clase_almacenaje:'refrigerador'}).icon,'fridge');
  assert.equal(inventoryLocationPresentation({...base,tipo:'freezer',tipo_conservacion:'refrigerado'}).icon,'fridge');
 });
}
