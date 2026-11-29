/* Este archivo reúne las pruebas de receta costo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateRecipeCost} from '../../frontend/app/data/menuRecipePreview.js';
const supplies=new Map([['camaron',{nombre:'Camarones',cost:1200}],['arroz',{nombre:'Arroz',cost:500}],['ensalada',{nombre:'Ensalada',cost:null}],['gratis',{nombre:'Sin cargo',cost:0}]]);
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('El costo suma insumos y cambia al modificar porciones o quitar filas',()=>{
 const rows=[{supplyId:'camaron',portions:1},{supplyId:'arroz',portions:2}];
 assert.equal(calculateRecipeCost(rows,supplies).cost,2200);
 rows[0].portions=3;assert.equal(calculateRecipeCost(rows,supplies).cost,4600);
 rows.pop();assert.equal(calculateRecipeCost(rows,supplies).cost,3600);
});
test('Costos ausentes no se consideran cero y el subtotal conocido se identifica como parcial',()=>{
 const result=calculateRecipeCost([{supplyId:'camaron',portions:2},{supplyId:'ensalada',portions:1}],supplies);
 assert.equal(result.cost,null);assert.equal(result.knownCost,2400);assert.equal(result.complete,false);
 assert.equal(result.missingCosts[0].name,'Ensalada');
 assert.equal(calculateRecipeCost([{supplyId:'ensalada',portions:1}],supplies).pricedRows,0);
 assert.equal(calculateRecipeCost([{supplyId:'gratis',portions:1}],supplies).cost,0);
});
test('Filas incompletas, cantidades inválidas y costos fuera de precisión no generan importes falsos',()=>{
 for(const portions of ['',0,-1,1.5,Number.MAX_SAFE_INTEGER]){
  const result=calculateRecipeCost([{supplyId:'camaron',portions}],supplies);
  assert.equal(result.cost,null);assert.equal(result.incompleteRows,1);
 }
 assert.equal(calculateRecipeCost([{supplyId:'',portions:1}],supplies).cost,null);
});
