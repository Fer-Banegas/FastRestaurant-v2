/* Este archivo reúne las pruebas de notificación popover posición. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {notificationPopoverPlacement} from '../../frontend/app/utils/notificationPopoverPlacement.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Notificaciones: panel amplio con el borde derecho alineado con la campana',()=>{
 const p=notificationPopoverPlacement({left:1200,right:1244,bottom:70},{width:1600,height:1000});
 assert.equal(p.width,'420px');assert.equal(Number.parseFloat(p.left)+420,1244);assert.equal(p.top,'70px');assert.equal(p.maxHeight,'540px');
});
test('El panel no se sale de pantallas móviles ni crece por encima del límite compacto',()=>{
 for(const width of [280,360,768]){
  const p=notificationPopoverPlacement({left:20,right:64,bottom:70},{width,height:700});
  assert.ok(parseFloat(p.left)>=12);assert.ok(parseFloat(p.left)+parseFloat(p.width)<=width-12);assert.ok(parseFloat(p.maxHeight)<=540);
 }
});

test('El panel permanece en contacto con la campana al cambiar de posición por scroll',()=>{
 for(const bottom of [250,180,70,8]){
  const rect={left:800,right:844,bottom};
  const p=notificationPopoverPlacement(rect,{width:1400,height:900});
  assert.equal(parseFloat(p.top),bottom);
  assert.equal(parseFloat(p.left)+parseFloat(p.width),rect.right);
 }
});
