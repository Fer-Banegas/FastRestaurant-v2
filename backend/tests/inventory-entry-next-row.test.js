/* Este archivo reúne las pruebas de inventario entrada next fila. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../../frontend/app/components/inventario/IngresoInventarioTabla.vue',import.meta.url),'utf8');
const enterRow=source.match(/async function enterRow\(row\)\{[^\n]+\}/)[0];
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Agregar un insumo prepara la siguiente fila sin enfocar ni abrir su selector',async()=>{
 const row={id:1,productId:'insumo',expanded:true};
 const rows={value:[row]},activeProduct={value:1};let focusCalls=0;
 const context=vm.createContext({rows,activeProduct,canEnter:()=>true,validateRows:()=>({}),errors:{value:{}},rowSignature:()=> 'preparado',snapshot:{value:{}},blankRow:r=>!r.productId,fresh:()=>({id:2,productId:''}),nextTick:async()=>{},isDesktopReceipt:()=>true,document:{querySelector:()=>({focus:()=>focusCalls++})}});
 vm.runInContext(enterRow,context);await context.enterRow(row);
 assert.equal(rows.value.length,2);assert.equal(row.preparedSignature,'preparado');
 assert.equal(activeProduct.value,null);assert.equal(focusCalls,0);
 await context.enterRow(row);assert.equal(rows.value.length,2);
});
