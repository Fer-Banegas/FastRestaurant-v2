/* Este archivo reúne las pruebas de inventario recepción state. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptProductCompatible,receiptProjection} from '../../frontend/app/utils/inventoryReceiptState.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Recepción filtra modalidad y conservación, incluso sin existencias previas',()=>{
 const product={modalidad_stock:'bruto',tipos_conservacion:['congelado']};
 assert.equal(receiptProductCompatible({modalidad_stock:'bruto',tipo_conservacion:'congelado'},product),true);
 assert.equal(receiptProductCompatible({modalidad_stock:'porcionado',tipo_conservacion:'congelado'},product),false);
 assert.equal(receiptProductCompatible({modalidad_stock:'bruto',tipo_conservacion:'ambiente'},product),false);
 assert.equal(receiptProductCompatible({modalidad_stock:'mixto',tipo_conservacion:'congelado'},product),true);
 assert.equal(receiptProductCompatible(null,product),false);
});
test('Proyección exacta de primera entrada, reposición, porciones y empaques sin modificar el saldo',()=>{
 assert.equal(receiptProjection('0',['5']),'5');
 assert.equal(receiptProjection('12',['10']),'22');
 assert.equal(receiptProjection('0.1',['0.2']),'0.3');
 assert.equal(receiptProjection('6',['2']),'8');
 assert.equal(receiptProjection('4',[36_000_000n]),'40');
 assert.equal(receiptProjection('12',[null]),'—');
});
