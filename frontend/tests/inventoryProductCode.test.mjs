/* Este archivo reúne las comprobaciones de inventario producto código. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {inventoryCodePrefix,nextInventoryProductCode} from '../app/utils/inventoryProductCode.js'
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('nomenclatura por los grupos aprobados',()=>{for(const [category,prefix] of Object.entries({Carnes:'C',Pescados:'C',Mariscos:'C',Granos:'S',Condimentos:'S',Panificación:'S',Bebidas:'B',Verduras:'V',Frutas:'F',Lácteos:'L'}))assert.equal(inventoryCodePrefix(category),prefix)})
test('secuencia compartida del grupo y sin colisión con filas en captura',()=>{assert.equal(nextInventoryProductCode('Mariscos',['C0001','C0012','S0099','C0013']),'C0014');assert.equal(nextInventoryProductCode('Frutas',[]),'F0001')})
test('no inventa nomenclatura para categoría desconocida',()=>assert.equal(nextInventoryProductCode('Sin clasificar',[]),''))
