/* Este archivo reúne las comprobaciones de inventario insumo unidades. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventorySupplyUnits} from '../app/utils/inventorySupplyUnits.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Unidades por modalidad y unión híbrida sin duplicados',()=>{
 const codes=mode=>inventorySupplyUnits(mode).map(([unit])=>unit);
 assert.deepEqual(codes('bruto'),['lb','kg','L','caja','carton','unidad']);
 assert.deepEqual(codes('porcionado'),['oz','g','mg','ml','unidad']);
 const mixed=codes('mixto');
 assert.deepEqual(new Set(mixed),new Set([...codes('bruto'),...codes('porcionado')]));
 assert.equal(mixed.length,new Set(mixed).size);
 assert.deepEqual(codes('otro'),[]);
});
test('Volumen solo Bebidas y cajas disponibles para bebidas porcionadas',()=>{
 for(const mode of ['bruto','porcionado','mixto']){
  assert.ok(inventorySupplyUnits(mode,'carnes').every(([unit])=>!['L','ml'].includes(unit)));
 }
 assert.ok(inventorySupplyUnits('bruto','bebidas').some(([unit])=>unit==='L'));
 assert.ok(inventorySupplyUnits('porcionado','carnes').every(([unit])=>!['caja','carton'].includes(unit)));
 assert.ok(inventorySupplyUnits('mixto','bebidas').some(([unit])=>unit==='L'));
 assert.ok(inventorySupplyUnits('mixto','bebidas').some(([unit])=>unit==='ml'));
 for(const unit of ['ml','caja','carton'])assert.ok(inventorySupplyUnits('porcionado','bebidas').some(([code])=>code===unit));
});
test('Refrescos ofrece solo volumen ML con las presentaciones marcadas',async()=>{
 const {softDrinkVolumes}=await import('../app/utils/softDrinkVolumes.js');
 assert.deepEqual(softDrinkVolumes.map(([volume])=>volume),['354','500','1000','2000','3000']);
 for(const mode of ['bruto','porcionado','mixto'])assert.deepEqual(inventorySupplyUnits(mode,'refrescos'),[['ml','Mililitros']]);
});

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Bebidas alcohólicas separan volumen de la unidad de almacenamiento',async()=>{
 const {isBottledDrinkCategory,drinkVolumeOptions}=await import('../app/utils/softDrinkVolumes.js');
 assert.equal(isBottledDrinkCategory('alcoholicas'),true);assert.equal(isBottledDrinkCategory('carnes'),false);
 assert.ok(drinkVolumeOptions('alcoholicas').some(([v])=>v==='355'));
 assert.deepEqual(inventorySupplyUnits('porcionado','alcoholicas'),[['ml','Mililitros']]);
});
