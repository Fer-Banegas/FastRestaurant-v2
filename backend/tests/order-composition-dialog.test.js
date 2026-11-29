/* Este archivo reúne las pruebas de pedido composición ventana. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const {parse,compileTemplate}=require('vue/compiler-sfc');
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('El selector matricial es un diálogo independiente, accesible al cambiar una fila',async()=>{
 const filename=new URL('../../frontend/app/components/pedidos/DialogoOpcionesProducto.vue',import.meta.url);
 const {descriptor,errors}=parse(await readFile(filename,'utf8'));assert.deepEqual(errors,[]);
 const compiled=compileTemplate({source:descriptor.template.content,filename:filename.pathname,id:'qa-composition'});
 assert.deepEqual(compiled.errors,[]);
 const dialogs=compiled.ast.children.filter(n=>n.tag==='dialog');assert.equal(dialogs.length,2);
 const replacement=dialogs.find(n=>n.props.some(p=>p.name==='ref'&&p.value?.content==='replacementDialog'));
 assert.ok(replacement);assert.ok(!replacement.props.some(p=>p.type===7&&p.name==='if'));
});
