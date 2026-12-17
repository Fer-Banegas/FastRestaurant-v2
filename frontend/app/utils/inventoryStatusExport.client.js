/* Este archivo reúne el funcionamiento de inventario estado export cliente. */
import { archiveGeneratedPdf } from './archivePdf.client.js'
import {receiptColumns,receiptSignatureLabels} from './inventoryReceiptReport.js'
import {inventoryMoney} from './inventoryDecimal.js'
import {pdfFromImages,pdfPageSize} from './inventoryPdf.client'
import {zipWorkbook} from './inventoryXlsx'
import {statusColumns,reportCells,logoSvg,statusReportHtml} from './inventoryStatusReport'
/* Descarga los datos que corresponden a estado. */
export function downloadStatus(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
/* Prepara para imprimir los datos que corresponden a estado. */
export function printStatus(report){printInventoryHtml(statusReportHtml(report))}
/* Prepara para imprimir los datos que corresponden a inventario. */
export function printInventoryHtml(html){const frame=document.createElement('iframe');frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;left:0;border:0';frame.title='Impresión de inventario';frame.srcdoc=html;frame.onload=()=>{frame.contentWindow.focus();frame.contentWindow.print()};document.body.append(frame);setTimeout(()=>frame.remove(),120000)}
/* Prepara los datos de estado, PDF que usa esta operación. */
export function statusPdf(report){
 return inventoryTablePdf({
  title:report.title, archiveSection: 'inventario-existencias',
  details:[report.description,`Empresa: ${report.company} · Sucursal: ${report.branch}`,
   `Generado por: ${report.author} · ${report.generated}`,
   `Consulta: ${report.consulted} · Filtro: ${report.filter}`.slice(0,150),
   `${report.rows.length} registros · Todos los resultados filtrados`],
  columns:statusColumns,records:report.rows.map(reportCells),widths:[120,280,270,200,240,240,238],
  footer:'Referencia de reposición; no es orden de compra. Sin cambios de inventario.'
 });
}
/* Prepara los datos de recepción, PDF que usa esta operación. */
export function receiptPdf({title,metadata,records,signer,total}){
 return inventoryTablePdf({
  title,archiveSection: 'inventario-ingresos',details:metadata.map(([label,value])=>label+': '+value),
  columns:receiptColumns,records,widths:[26,133,119,94,68,86,102,87,128,88,135],
  compactReceipt:true,summary:[`Productos ingresados: ${records.length}`,`Total del ingreso: ${total}`],footer:'Detalle de la recepción registrada',
  signatures:[[receiptSignatureLabels.entered,signer],[receiptSignatureLabels.validated,'Nombre: ______________________________']]
 });
}
/* Prepara los datos de recepción, PDF, nombre que usa esta operación. */
export const receiptPdfName=code=>`FastRestaurant-${code.replace(/[^a-z0-9_-]/gi,'-')}.pdf`
/* Descarga los datos que corresponden a recepción, PDF. */
export async function downloadReceiptPdf(report,code){
 downloadStatus(await receiptPdf(report),receiptPdfName(code));
}
/* Prepara los datos de inventario, mesa, PDF que usa esta operación. */
export async function inventoryTablePdf({title,details,columns,records,widths,footer,signatures,sections=[],compactReceipt=false,wrapAllCells=false,summary,summaryCells,centeredColumns=[],detailFontSize=18,archiveSection='inventario-reportes'}){
 const W=pdfPageSize.width*2,H=pdfPageSize.height*2,left=48,tableWidth=W-left*2,pageBottom=H-100;
 const rasterScale=compactReceipt?2:1;
 const totalWidth=widths.reduce((sum,width)=>sum+width,0);
 widths=widths.map(width=>width*tableWidth/totalWidth);
 const images=[],pages=[];const logo=new Image();const logoUrl=URL.createObjectURL(new Blob([logoSvg],{type:'image/svg+xml'}));try{await new Promise((resolve,reject)=>{logo.onload=resolve;logo.onerror=reject;logo.src=logoUrl});let canvas,ctx,y,pageStart;
 function text(v,x,yy,size=19,bold=false,color='#172238',maxWidth){ctx.fillStyle=color;ctx.font=`${bold?'bold ':''}${size}px Arial`;const label=String(v??'');if(maxWidth)ctx.fillText(label,x,yy,maxWidth);else ctx.fillText(label,x,yy)}
 const cellSize=compactReceipt?14:18;
 const lineStep=compactReceipt?19:24;
 const minRowHeight=compactReceipt?32:44;
 const rowHeight=count=>Math.max(minRowHeight,count*lineStep+18);
 function cellText(value,x,y,index,size,bold,color,maxWidth){
  const centered=centeredColumns.includes(index);
  ctx.textAlign=centered?'center':'left';
  text(value,x+(centered?widths[index]/2:6),y,size,bold,color,maxWidth);
  ctx.textAlign='left';
 }
 function wrap(v,w,bold=false,size=cellSize){ctx.font=`${bold?'bold ':''}${size}px Arial`;const result=[];let line='';for(const word of String(v??'').split(/\s+/)){let chunk='';for(const char of word){if(ctx.measureText(chunk+char).width>w){if(line){result.push(line);line=''}result.push(chunk);chunk=''}chunk+=char}if(ctx.measureText(line+' '+chunk).width>w&&line){result.push(line);line=chunk}else line+=(line?' ':'')+chunk}if(line||!result.length)result.push(line);return result}
 function start(showTable=true){canvas=document.createElement('canvas');canvas.width=W*rasterScale;canvas.height=H*rasterScale;ctx=canvas.getContext('2d');ctx.scale(rasterScale,rasterScale);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.drawImage(logo,48,35,64,64);ctx.textBaseline='middle';text('FastRestaurant',130,67,32,true);ctx.textBaseline='alphabetic';text(title,48,145,30,true,'#172238',tableWidth);y=177;for(const detail of details){for(const line of wrap(detail,tableWidth,false,detailFontSize)){text(line,left,y,detailFontSize);y+=detailFontSize+6}y+=6}y+=8;pages.push(canvas);if(!showTable)return;heading()}
 function heading(){const headings=columns.map((label,i)=>compactReceipt?[label]:wrap(label,widths[i]-12));const height=compactReceipt?32:Math.max(42,...headings.map(lines=>lines.length*24+16));
 ctx.fillStyle='#ed142c';ctx.fillRect(left,y,tableWidth,height);
 let x=left;headings.forEach((lines,i)=>{lines.forEach((line,j)=>cellText(line,x,y+(compactReceipt?21:22)+j*lineStep,i,cellSize,true,'#fff',compactReceipt?widths[i]-12:undefined));x+=widths[i]});y+=height;pageStart=y}
 start();
 function drawRecords(records){for(const record of records){
  const lines=record.map((value,i)=>compactReceipt&&!wrapAllCells&&i<10?[value]:wrap(value,widths[i]-12,compactReceipt));
  const lineCount=Math.max(...lines.map(cell=>cell.length));
  if(y+rowHeight(lineCount)>pageBottom&&y>pageStart)start();
  for(let offset=0;offset<lineCount;){
   if(pageBottom-y<rowHeight(1))start();
   const count=Math.min(lineCount-offset,Math.floor((pageBottom-y-18)/lineStep));
   const height=rowHeight(count);
   let x=left;
   lines.forEach((cell,i)=>{
    ctx.strokeStyle='#cbd5e1';ctx.strokeRect(x,y,widths[i],height);
    cell.slice(offset,offset+count).forEach((value,j)=>cellText(value,x,y+(compactReceipt?22:24)+j*lineStep,i,cellSize,compactReceipt,'#172238',compactReceipt?widths[i]-12:undefined));
    x+=widths[i];
   });
   y+=height;offset+=count;
  }
 }}
 drawRecords(records);
 for(const section of sections){
  columns=section.columns;
  const sum=section.widths.reduce((a,b)=>a+b,0);widths=section.widths.map(w=>w*tableWidth/sum);
  if(y+220>pageBottom)start(false);
  y+=42;text(section.title,left,y,23,true);y+=24;
  heading();drawRecords(section.records);
 }
 if(summary||summaryCells){
  if(y+52+(signatures?.length?180:0)>pageBottom)start(false);
  y+=12;
  ctx.fillStyle='#eef1f6';ctx.fillRect(left,y,tableWidth,40);
  if(summaryCells){
   for(const [index,value] of summaryCells){
    const x=left+widths.slice(0,index).reduce((sum,width)=>sum+width,0);
    cellText(value,x,y+26,index,18,true,'#172238',widths[index]-12);
   }
  }else{
   text(summary[0],left+12,y+26,18,true);
   ctx.textAlign='right';text(summary[1],W-left-12,y+26,18,true);ctx.textAlign='left';
  }
  y+=40;
 }
 if(signatures?.length){
  const signingSpace=120;
  if(y+signingSpace+60>pageBottom)start(false);
  const signatureY=y+signingSpace, width=tableWidth/signatures.length;
  signatures.forEach(([label,name],index)=>{
   const x=left+index*width;
   ctx.fillStyle='#526078';ctx.fillRect(x,signatureY,width-80,1);
   text(label,x,signatureY+24,18,true);text(name,x,signatureY+48,17);
  });
 }
 for(let i=0;i<pages.length;i++){const c=pages[i],cx=c.getContext('2d');cx.font='16px Arial';cx.fillStyle='#526078';cx.fillText(`${footer} · Página ${i+1} de ${pages.length}`,48,H-42);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',compactReceipt?.98:.95));if(!blob)throw Error('No se pudo generar el PDF');images.push({width:c.width,height:c.height,bytes:new Uint8Array(await blob.arrayBuffer())});c.width=1;c.height=1}return await archiveGeneratedPdf(pdfFromImages(images),archiveSection)
 }finally{URL.revokeObjectURL(logoUrl)}
}
/* Prepara los datos de inventario, PDF que usa esta operación. */
export function inventoryPdf(report){
 if(report.rows.length>250)throw Error('La exportación de prueba admite hasta 250 filas. Divide la selección.');
 return inventoryTablePdf({
  title:report.title,
  details:[report.notice,report.company,`Sucursal: ${report.branch} · Usuario: ${report.user}`,
   `Revisión: ${report.date} · Generado: ${report.generated}`,
   `${report.rows.length} insumos · ${report.locations} ubicaciones · Total estimado: ${inventoryMoney(report.total)}`],
  columns:['#','Categoría','Insumo','Cantidad','Costo (L)','Subtotal (L)','Stock anterior','Stock estimado','Ubicación','Proveedor'],
  widths:[42,103,205,99,91,100,107,107,112,124],
  records:report.rows.map(row=>[row.index,row.category,
   [row.name,row.notes&&`Obs: ${row.notes}`,row.expiry&&`Vence: ${row.expiry}`].filter(Boolean).join(' · '),
   `${row.quantity} ${row.unit}`,row.cost,inventoryMoney(row.cents),`${row.previous} ${row.unit}`,
   `${row.estimated} ${row.unit}`,row.location,row.supplier]),
  archiveSection:null,footer:'VISTA PREVIA — SIN REGISTRO REAL',
  signatures:[['Preparado por (vista previa)',report.user],['Nombre y firma — sin registro real','']]
 });
}
const xml=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
/* Prepara los datos de estado, Excel que usa esta operación. */
export function statusXlsx(r){
 const metadata=[['FastRestaurant — '+r.title],[r.description],['Empresa',r.company,'Sucursal',r.branch],['Generado por',r.author,'Fecha',r.generated],['Consulta',r.consulted,'Filtro',r.filter],['Registros',r.rows.length]];
 return inventoryTableXlsx(metadata,statusColumns,r.rows.map(reportCells));
}
/* Prepara los datos de inventario, mesa, Excel que usa esta operación. */
export function inventoryTableXlsx(metadata,columns,records){
 const rows=[...metadata,columns,...records],heading=metadata.length+1,lastColumn=String.fromCharCode(64+columns.length);
 const sheet=rows.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>`<c r="${String.fromCharCode(65+j)}${i+1}" s="${i===heading-1?1:0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`).join('')}</row>`).join('');const ns='http://schemas.openxmlformats.org';return zipWorkbook({'[Content_Types].xml':`<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,'_rels/.rels':`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,'xl/workbook.xml':`<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Inventario" sheetId="1" r:id="rId1"/></sheets></workbook>`,'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,'xl/styles.xml':`<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFED142C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0"><alignment wrapText="1"/></xf></cellXfs></styleSheet>`,'xl/worksheets/sheet1.xml':`<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${heading}" topLeftCell="A${heading+1}" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="${columns.length}" width="30" customWidth="1"/></cols><sheetData>${sheet}</sheetData><autoFilter ref="A${heading}:${lastColumn}${rows.length}"/><pageSetup orientation="landscape" fitToWidth="1"/></worksheet>`})}
