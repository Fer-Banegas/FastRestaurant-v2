/* Este archivo reúne las comprobaciones de inventario producto presentation. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inventoryProductPresentation as present} from '../app/utils/inventoryProductPresentation.js'
/* Define las opciones de producto que se usan en esta sección. */
const product={nombre:'Pollo crudo porcionado 180 g',categoria:'Carnes',unidad:'PORCION',fisico:'60.000000',disponible:'58.000000',minimo:'20.000000',estado:'normal'}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Porcionados: peso individual en oz y cantidades enteras sin cambiar estado/base',()=>{
 const p=present(product);assert.equal(p.nombreVisible,'Pollo');assert.equal(p.unidadVisible,'6.35 oz');assert.equal(p.fisicoVisible,'60');assert.equal(p.disponibleVisible,'58');assert.equal(p.minimoVisible,'20');assert.equal(p.unidad,'PORCION');assert.equal(p.estado,'normal')
 const shrimp=present({...product,nombre:'Camarón crudo porcionado 120 g',categoria:'Mariscos'});assert.equal(shrimp.unidadVisible,'4.23 oz')
})
test('Secos: gramaje individual y conteos originales, sin peso inventado',()=>{
 const p=present({...product,nombre:'Arroz crudo porcionado 100 g',categoria:'Granos'});assert.equal(p.nombreVisible,'Arroz');assert.equal(p.unidadVisible,'100 g');assert.equal(p.fisicoVisible,'60')
 const missing=present({...product,nombre:'Producto nuevo'});assert.equal(missing.unidadVisible,'Peso no definido')
})
test('A granel: convierte todos los saldos/mínimo de kg a oz o g con aritmética decimal',()=>{
 const p=present({...product,nombre:'Pechuga de pollo bruta',unidad:'KG',fisico:'24.500000',disponible:'24.000000',minimo:'8.000000'});assert.equal(p.nombreVisible,'Pechuga de pollo');assert.equal(p.unidadVisible,'oz');assert.equal(p.fisicoVisible,'864.21');assert.equal(p.disponibleVisible,'846.58');assert.equal(p.minimoVisible,'282.19')
 const vegetable=present({...product,nombre:'Brócoli congelado a granel',categoria:'Verduras',unidad:'KG',fisico:'16.000000',minimo:null});assert.equal(vegetable.nombreVisible,'Brócoli');assert.equal(vegetable.unidadVisible,'g');assert.equal(vegetable.fisicoVisible,'16000');assert.equal(vegetable.minimoVisible,'Sin definir')
})

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Empaques recibidos: conserva nombre y conteos; muestra contenido sin reinterpretar saldos',()=>{const p=present({...product,nombre:'Arroz',unidad:'ARROBA',presentacion_tipo:'arroba',contenido_presentacion:'25.000000',unidad_contenido:'LB',fisico:'2.000000',disponible:'2.000000',minimo:'1.000000'});assert.equal(p.nombreVisible,'Arroz');assert.equal(p.unidadVisible,'25 lb / arroba');assert.equal(p.etiquetaCantidad,'arrobas');assert.equal(p.fisicoVisible,'2');assert.equal(p.minimoVisible,'1')})
test('Bebidas en caja mantienen saldos y mínimos en unidades individuales',()=>{
 const p=present({nombre:'Cerveza lata',categoria:'Bebidas',unidad:'UNIDAD',presentacion_tipo:'caja',contenido_presentacion:'24.000000',unidad_contenido:'UNIDAD',fisico:'48.000000',disponible:'48.000000',minimo:'50.000000'});
 assert.equal(p.etiquetaCantidad,'unidades');
 assert.equal(p.fisicoVisible,'48');assert.equal(p.minimoVisible,'50');
 assert.equal(p.unidadVisible,'Caja/cartón de 24 unidades');
});

test('Volumen por envase separado de cantidades y mínimos en unidades',()=>{
 for(const categoria of ['Refrescos','Bebidas alcohólicas']){
  const p=present({nombre:'Envase 500 ml',categoria,unidad:'UNIDAD',presentacion_tipo:'unidad',contenido_presentacion:'500.000000',unidad_contenido:'ML',fisico:'50.000000',disponible:'48.000000',minimo:'20.000000'});
  assert.equal(p.unidadVisible,'500 ml / unidad');assert.equal(p.etiquetaCantidad,'unidades');assert.equal(p.fisicoVisible,'50');assert.equal(p.disponibleVisible,'48');assert.equal(p.minimoVisible,'20');
 }
 const legacy=present({nombre:'Coca Cola 3 litros',categoria:'Bebidas',unidad:'L',fisico:'200.000000',disponible:'200.000000',minimo:null});
 assert.equal(legacy.unidadVisible,'L');assert.equal(legacy.fisicoVisible,'200');
});
