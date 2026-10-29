import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inventoryProductPresentation as present} from '../app/utils/inventoryProductPresentation.js'
const product={nombre:'Pollo crudo porcionado 180 g',categoria:'Carnes',unidad:'PORCION',fisico:'60.000000',disponible:'58.000000',minimo:'20.000000',estado:'normal'}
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

test('Empaques recibidos: conserva nombre y conteos; muestra contenido sin reinterpretar saldos',()=>{const p=present({...product,nombre:'Arroz',unidad:'ARROBA',presentacion_tipo:'arroba',contenido_presentacion:'25.000000',unidad_contenido:'LB',fisico:'2.000000',disponible:'2.000000',minimo:'1.000000'});assert.equal(p.nombreVisible,'Arroz');assert.equal(p.unidadVisible,'25 lb / arroba');assert.equal(p.etiquetaCantidad,'arrobas');assert.equal(p.fisicoVisible,'2');assert.equal(p.minimoVisible,'1')})
