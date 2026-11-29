/* Este archivo reúne las comprobaciones de inventario Excel. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {inventoryXlsx} from '../app/utils/inventoryXlsx.js'
async function worksheet(report){
 const data=new Uint8Array(await inventoryXlsx(report).arrayBuffer()),view=new DataView(data.buffer)
 let offset=0
 while(view.getUint32(offset,true)===0x04034b50){
  const size=view.getUint32(offset+18,true),nameSize=view.getUint16(offset+26,true),extraSize=view.getUint16(offset+28,true)
  const name=new TextDecoder().decode(data.slice(offset+30,offset+30+nameSize)),start=offset+30+nameSize+extraSize
  if(name==='xl/worksheets/sheet1.xml')return new TextDecoder().decode(data.slice(start,start+size))
  offset=start+size
 }
 throw Error('Falta la hoja de cálculo')
}
/* Define las opciones de reporte que se usan en esta sección. */
const report={title:'Comprobante',notice:'VISTA PREVIA — SIN REGISTRO REAL',user:'Usuario',roles:'Administrador',date:'2026-10-24',branch:'Sucursal',generated:'24/10/26',locations:1,total:12345n,rows:[{index:1,category:'Verduras',name:'=HYPERLINK("test")',quantity:'123456789.123456',unit:'lb',cost:'0.000001',cents:12345n,previous:'0',estimated:'123456789.123456',location:'Almacén',supplier:'Proveedor & Compañía',notes:'Observación <local>',expiry:''}]}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Exporta XLSX con importes numéricos y textos literales, sin fórmulas',async()=>{
 const xml=await worksheet(report)
 assert.ok(xml.includes('SIN REGISTRO REAL'))
 assert.match(xml,/<c r="G15"[^>]*><v>123.45<\/v><\/c>/)
 assert.match(xml,/<c r="C15"[^>]*t="inlineStr"/)
 assert.ok(xml.includes('=HYPERLINK(&quot;test&quot;)'))
 assert.ok(xml.includes('Proveedor &amp; Compañía'))
 assert.ok(xml.includes('Observación &lt;local&gt;'))
 assert.ok(!xml.includes('<f>'))
})
test('Conserva cantidades que exceden 15 dígitos como texto y limita exportaciones enormes',async()=>{
 const xml=await worksheet({...report,rows:[{...report.rows[0],quantity:'999999999.999999'}]})
 assert.match(xml,/<c r="D15"[^>]*><v>999999999.999999<\/v>/)
 const high=await worksheet({...report,rows:[{...report.rows[0],quantity:'9999999999.999999'}]})
 assert.match(high,/<c r="D15"[^>]*t="inlineStr"/)
 assert.throws(()=>inventoryXlsx({...report,rows:Array(251).fill(report.rows[0])}),/250 filas/)
})
