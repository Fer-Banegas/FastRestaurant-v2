// Open XML mínimo y portable, sin dependencias ni fórmulas interpretadas desde texto del usuario.
/* Este archivo reúne el funcionamiento de inventario Excel. */
const encoder=new TextEncoder()
const xml=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'')
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0})
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return(crc^0xffffffff)>>>0}
export function zipWorkbook(files){
 const chunks=[],central=[];let offset=0
 for(const[name,text]of Object.entries(files)){
  const filename=encoder.encode(name),body=encoder.encode(text),crc=crc32(body)
  const local=new Uint8Array(30+filename.length),a=new DataView(local.buffer)
  a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);a.setUint16(6,0x800,true);a.setUint16(12,33,true);a.setUint32(14,crc,true);a.setUint32(18,body.length,true);a.setUint32(22,body.length,true);a.setUint16(26,filename.length,true);local.set(filename,30)
  chunks.push(local,body)
  const entry=new Uint8Array(46+filename.length),b=new DataView(entry.buffer)
  b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);b.setUint16(8,0x800,true);b.setUint16(14,33,true);b.setUint32(16,crc,true);b.setUint32(20,body.length,true);b.setUint32(24,body.length,true);b.setUint16(28,filename.length,true);b.setUint32(42,offset,true);entry.set(filename,46);central.push(entry);offset+=local.length+body.length
 }
 const centralSize=central.reduce((sum,c)=>sum+c.length,0),end=new Uint8Array(22),v=new DataView(end.buffer)
 v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true)
 return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
const column=index=>String.fromCharCode(65+index)
/* Prepara los datos de texto que usa esta operación. */
function textCell(address,value,style=0){return `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`}
function numericCell(address,value,style=0){
 const text=String(value)
 // Excel admite 15 dígitos significativos; conservar como texto si excede su precisión.
 if(!/^\d+(\.\d+)?$/.test(text)||text.replace(/^0+|\./g,'').length>15)return textCell(address,text,style)
 return `<c r="${address}" s="${style}"><v>${text}</v></c>`
}
/* Prepara los datos de valor que usa esta operación. */
const centsValue=cents=>`${cents/100n}.${(cents%100n).toString().padStart(2,'0')}`
/* Prepara los datos de inventario, Excel que usa esta operación. */
export function inventoryXlsx(report){
 if(report.rows.length>250)throw Error('La exportación de prueba admite hasta 250 filas. Divide la selección.')
 const rows=[],merges=[]
 const row=(number,cells,height=23)=>rows.push(`<row r="${number}" ht="${height}" customHeight="1">${cells.join('')}</row>`)
 const merged=(range,value,style=0)=>{merges.push(range);return textCell(range.split(':')[0],value,style)}
 row(1,[merged('A1:C2','FastRestaurant',1),merged('D1:K2',report.title,2)],30)
 row(3,[merged('A3:K3',report.notice,3)],26)
 row(5,[merged('A5:F5','Información general',4),merged('G5:K5','Resumen de la revisión',4)])
 const labels=[['N.º de entrada','Sin asignar — no registrada'],['Fecha de revisión',report.date],['Fecha de compra','No indicada'],['Sucursal',report.branch],['Usuario',`${report.user} (${report.roles})`],['Tipo de operación','Revisión de carga, sin movimiento'],['Descripción','Selección local de insumos para vista previa']]
 labels.forEach(([label,value],i)=>row(6+i,[merged(`A${6+i}:B${6+i}`,label,5),merged(`C${6+i}:F${6+i}`,value,0),...(i===0?[merged('G6:H6','Insumos revisados',5),merged('I6:K6',String(report.rows.length),6)]:i===1?[merged('G7:H7','Ubicaciones incluidas',5),merged('I7:K7',String(report.locations),6)]:i===3?[merged('G9:H9','Generado',5),merged('I9:K9',report.generated,0)]:i===4?[merged('G10:H10','Estado',5),merged('I10:K10','SIN REGISTRAR',3)]:[])]))
 const headers=['#','Categoría','Insumo','Cantidad','Unidad','Costo unitario (L)','Subtotal (L)','Stock anterior (ejemplo)','Stock estimado','Almacenamiento','Proveedor']
 row(14,headers.map((h,i)=>textCell(`${column(i)}14`,h,4)),32)
 for(const[rIndex,r]of report.rows.entries()){
  const n=15+rIndex
  row(n,[numericCell(`A${n}`,r.index,0),textCell(`B${n}`,r.category),textCell(`C${n}`,r.name),numericCell(`D${n}`,r.quantity,7),textCell(`E${n}`,r.unit),numericCell(`F${n}`,r.cost,7),numericCell(`G${n}`,centsValue(r.cents),8),textCell(`H${n}`,`${r.previous} ${r.unit}`),textCell(`I${n}`,`${r.estimated} ${r.unit}`),textCell(`J${n}`,r.location),textCell(`K${n}`,r.supplier)],30)
 }
 const bottom=16+report.rows.length
 row(bottom,[merged(`A${bottom}:F${bottom}`,'Observaciones',4),merged(`G${bottom}:I${bottom}`,'Total estimado',9),numericCell(`J${bottom}`,centsValue(report.total),8)],27);merges.push(`J${bottom}:K${bottom}`)
 const notes=report.rows.filter(r=>r.notes||r.expiry).map(r=>`${r.name}: ${r.notes||'Sin observaciones'}${r.expiry?` · Vencimiento ${r.expiry}`:''}`).join('\n')||'Sin observaciones.'
 const noteChunks=notes.split('\n')
 noteChunks.forEach((line,i)=>row(bottom+1+i,[merged(`A${bottom+1+i}:K${bottom+1+i}`,line,0)],Math.min(409,Math.max(28,Math.ceil(line.length/150)*17))))
 row(bottom+noteChunks.length+3,[merged(`A${bottom+noteChunks.length+3}:K${bottom+noteChunks.length+3}`,'Este archivo no registra una entrada ni acredita recepción o actualización de existencias.',3)],28)
 row(bottom+noteChunks.length+5,[merged(`A${bottom+noteChunks.length+5}:E${bottom+noteChunks.length+5}`,`Preparado por: ${report.user}`,5),merged(`G${bottom+noteChunks.length+5}:K${bottom+noteChunks.length+5}`,'Nombre y firma — sin registro real',5)],25)
 const styles=`<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.00####"/><numFmt numFmtId="165" formatCode="&quot;L &quot;#,##0.00"/></numFmts><fonts count="5"><font><sz val="10"/><color rgb="FF344D70"/><name val="Calibri"/></font><font><b/><sz val="20"/><color rgb="FFEF142C"/><name val="Calibri"/></font><font><b/><sz val="17"/><color rgb="FF14284E"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FF9B6825"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF25456D"/><name val="Calibri"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDF4FC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF4DD"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F8EF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="hair"><color rgb="FFE1EAF6"/></left><right style="hair"><color rgb="FFE1EAF6"/></right><top style="hair"><color rgb="FFE1EAF6"/></top><bottom style="hair"><color rgb="FFE1EAF6"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">${[{},{font:1},{font:2},{font:3,fill:3},{font:4,fill:2},{fill:2},{font:2,fill:2},{num:164},{num:165,font:4,fill:4},{font:4,fill:4}].map(s=>`<xf numFmtId="${s.num||0}" fontId="${s.font||0}" fillId="${s.fill||0}" borderId="1" xfId="0" applyAlignment="1" applyNumberFormat="1"><alignment vertical="center" wrapText="1"/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
 const widths=[5,16,25,12,10,18,18,21,20,25,27]
 const sheet=`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="14" topLeftCell="A15" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells><pageMargins left="0.25" right="0.25" top="0.3" bottom="0.3" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddHeader>&amp;C${xml(report.notice)}</oddHeader><oddFooter>&amp;CVista previa — sin registro real · Página &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`
 return zipWorkbook({'[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Vista previa inventario" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet,'xl/styles.xml':styles})
}
