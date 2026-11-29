/* Este archivo reúne las comprobaciones de inventario recepción costo. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {receiptBaseCost,receiptLineCents} from '../app/utils/inventoryReceiptCost.js'
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Precio por libra: costo en unidad histórica, redondeo decimal y subtotal',()=>{assert.equal(receiptBaseCost('100','KG',true),220462262n);assert.equal(receiptLineCents('2','100','KG',true),44092n);assert.equal(receiptBaseCost('80','OZ',true),5000000n);assert.equal(receiptLineCents('5','80','LB',true),40000n);assert.equal(receiptBaseCost('1','L',true),null)})
test('Empaques conservan el costo por presentación',()=>{assert.equal(receiptLineCents('2','500','ARROBA',false),100000n)})
