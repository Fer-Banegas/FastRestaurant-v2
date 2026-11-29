/* Este archivo reúne las comprobaciones de inventario decimal. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseInventoryDecimal,estimatedStock,estimatedLineCents,inventoryMoney} from '../app/utils/inventoryDecimal.js'
import {sampleInventoryRows} from '../app/data/inventoryPreview.js'

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Suma cantidades y estima importes sin error binario de Number',()=>{
 assert.equal(estimatedStock('0.1','0.2'),'0.3')
 assert.equal(estimatedLineCents('0.1','0.2'),2n)
 assert.equal(estimatedLineCents('999999999','999999999'),99999999800000000100n)
 assert.equal(inventoryMoney(99999999800000000100n),'L 999,999,998,000,000,001.00')
})
test('Rechaza formatos inválidos y conserva la precisión máxima de la maqueta',()=>{
 for(const value of ['', '-1', '1e3', '1.1234567', 'abc', '1,000'])assert.equal(parseInventoryDecimal(value),null)
 assert.equal(parseInventoryDecimal('1.123456'),1123456n)
 assert.equal(estimatedStock('5',''),'—')
 assert.equal(estimatedLineCents('','28'),null)
 assert.equal(estimatedLineCents('1','0'),0n)
})
test('La estimación por línea y el total del prototipo son reproducibles',()=>{
 assert.equal(estimatedLineCents('1','0.005'),1n)
 const total=sampleInventoryRows().reduce((sum,row)=>sum+estimatedLineCents(row.quantity,row.cost),0n)
 assert.equal(total,238000n)
 assert.equal(inventoryMoney(total),'L 2,380.00')
})
