/* Este archivo reúne las comprobaciones de inventario salida reporte. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {outgoingReport,outgoingPrintHtml,outgoingMoney} from '../app/utils/inventoryOutgoingReport.js';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('costo decimal se expresa correctamente en lempiras',()=>{
 assert.equal(outgoingMoney('1500.00'),'L 1,500.00');assert.equal(outgoingMoney('0.105000'),'L 0.11');assert.equal(outgoingMoney(null),'—');
});
test('comprobante conserva destino previsto y espacios manuales escapando texto',()=>{
 const report=outgoingReport({document:{codigo:'SAL-QA',responsable_nombre:'Chef <script>',origen_nombre:'Bodega',destino_nombre:'Cocina',registrado_en:'2026-11-09T12:00:00Z',motivo:'Preparación'},total:'1500.00',rows:[{codigo_insumo:'C1',nombre_insumo:'Res',unidad:'LB',lote:'1',cantidad:'15.000000',costo_unitario:'100.000000',subtotal:'1500.00'}]},'Sucursal');
 assert.equal(report.records[0][3],'15');assert.equal(report.records[0][6],'L 1,500.00');
 const html=outgoingPrintHtml(report);assert.ok(html.includes('A4 portrait'));assert.ok(html.includes('Registro manual de resultados'));assert.ok(html.includes('no acredita recepción'));assert.ok(!html.includes('Chef <script>'));assert.ok(html.includes('Chef &lt;script&gt;'));
});

test('totaliza cantidades exactamente por unidad sin mezclar pesos y volúmenes',async()=>{
 const {outgoingQuantityTotals}=await import('../app/utils/inventoryOutgoingReport.js');
 assert.deepEqual(outgoingQuantityTotals([{cantidad:'20.000001',unidad:'LB'},{cantidad:'50.000002',unidad:'LB'},{cantidad:'5',unidad:'L'}]),['5 L','70.000003 LB']);
 assert.deepEqual(outgoingQuantityTotals([]),[]);
});

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('revisión FEFO distribuye lotes y calcula costo sin registrar ni mutar datos',async()=>{
 const {outgoingReviewLines}=await import('../app/utils/inventoryOutgoingReport.js');
 const lots=[{insumo_id:'res',codigo:'C1',nombre:'Res',unidad:'LB',lote:'A',disponible:'10',costo_unitario:'90'},{insumo_id:'res',codigo:'C1',nombre:'Res',unidad:'LB',lote:'B',disponible:'20',costo_unitario:'100'}];
 const before=JSON.stringify(lots),result=outgoingReviewLines([{productId:'res',quantity:'15'}],lots);
 assert.equal(result.total,'1400.00');assert.deepEqual(result.rows.map(r=>[r.lote,r.cantidad,r.subtotal]),[['A','10','900.00'],['B','5','500.00']]);assert.equal(JSON.stringify(lots),before);
 assert.throws(()=>outgoingReviewLines([{productId:'res',quantity:'31'}],lots));
});
