/* Este archivo reúne las pruebas de inventario selector posición. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryDropdownPlacement as place} from '../../frontend/app/utils/inventoryDropdownPlacement.js';
const viewport={top:0,left:0,width:1200,height:780};
const rect=(top,left=100)=>({top,bottom:top+34,left,right:left+200,width:200,height:34});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Lista larga aprovecha espacio inferior parcial sin abrir arriba',()=>{
 const p=place(rect(470),viewport,1000);
 assert.equal(p.top,'38px');
 assert.equal(p.maxHeight,'264px');
});
test('Zona intermedia con poco espacio inferior abre al costado derecho',()=>{
 const p=place(rect(580),viewport,1000);
 assert.equal(p.left,'204px');
 assert.ok(parseFloat(p.top)+580>=8);
});
test('Cerca del borde inferior abre arriba; cerca del superior abre abajo',()=>{
 assert.ok(parseFloat(place(rect(710),viewport).top)<0);
 assert.equal(place(rect(30),viewport).top,'38px');
});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recalcula al desplazarse y mantiene límites y ancho en pantallas estrechas',()=>{
 for(const height of [400,780])for(const y of [20,height/2,height-50]){
  const r=rect(y,50),v={...viewport,width:320,height},p=place(r,v,1000);
  assert.equal(p.width,'200px');
  assert.ok(r.top+parseFloat(p.top)>=8);
  assert.ok(r.top+parseFloat(p.top)+parseFloat(p.maxHeight)<=height-8);
 }
});
