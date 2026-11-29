/* Este archivo reúne las pruebas de inventario recepción fecha. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateReceiptDateWindow} from '../src/services/inventory-receipt.validation.js';

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recepción permite hoy y hasta tres días atrás, incluidos ambos límites',()=>{
 for(const date of ['2026-11-08','2026-11-07','2026-11-06','2026-11-05'])assert.doesNotThrow(()=>validateReceiptDateWindow(date,'2026-11-08'));
 assert.throws(()=>validateReceiptDateWindow('2026-11-04','2026-11-08'),error=>error.status===400&&error.message.includes('tres días'));
 assert.throws(()=>validateReceiptDateWindow('2026-11-09','2026-11-08'),error=>error.status===400&&error.message.includes('futura'));
});

test('El rango de recepción conserva los tres días al cambiar de mes y de año',()=>{
 assert.doesNotThrow(()=>validateReceiptDateWindow('2026-12-30','2027-01-02'));
 assert.throws(()=>validateReceiptDateWindow('2026-12-29','2027-01-02'));
 assert.doesNotThrow(()=>validateReceiptDateWindow('2028-02-28','2028-03-02'));
 assert.throws(()=>validateReceiptDateWindow('2028-02-27','2028-03-02'));
});
