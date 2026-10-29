// PDF portable con páginas rasterizadas por Canvas: sin fuentes remotas ni dependencias.
import {inventoryMoney} from '~/utils/inventoryDecimal'
const encoder=new TextEncoder()
const ascii=text=>encoder.encode(text)
const join=parts=>{const length=parts.reduce((n,p)=>n+p.length,0);const output=new Uint8Array(length);let offset=0;for(const part of parts){output.set(part,offset);offset+=part.length}return output}
function splitText(ctx,value,width){
 const lines=[]
 for(const paragraph of String(value??'').split('\n')){
  let line=''
  for(const word of paragraph.split(/\s+/)){
   if(ctx.measureText(word).width>width){if(line){lines.push(line);line=''};let segment='';for(const char of word){if(ctx.measureText(segment+char).width>width){lines.push(segment);segment=''}segment+=char}line=segment;continue}
   if(line&&ctx.measureText(`${line} ${word}`).width>width){lines.push(line);line=word}else line=line?`${line} ${word}`:word
  }
  lines.push(line)
 }
 return lines
}
export function pdfFromImages(images){
 const objects=[]
 objects.push(ascii('<< /Type /Catalog /Pages 2 0 R >>'))
 objects.push(ascii(`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`))
 images.forEach((image,index)=>{
  const page=3+index*3,img=page+1,content=page+2
  objects.push(ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`))
  objects.push(join([ascii(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`),image.bytes,ascii('\nendstream')]))
  const commands=ascii('q 842 0 0 595 0 0 cm /Im0 Do Q\n')
  objects.push(join([ascii(`<< /Length ${commands.length} >>\nstream\n`),commands,ascii('endstream')]))
 })
 const chunks=[ascii('%PDF-1.4\n%FastRestaurant preview\n')],offsets=[0];let offset=chunks[0].length
 objects.forEach((object,i)=>{offsets.push(offset);const chunk=join([ascii(`${i+1} 0 obj\n`),object,ascii('\nendobj\n')]);chunks.push(chunk);offset+=chunk.length})
 const xref=offset
 chunks.push(ascii(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`))
 return new Blob(chunks,{type:'application/pdf'})
}
export async function inventoryPdf(report){
 if(report.rows.length>250)throw Error('La exportación de prueba admite hasta 250 filas. Divide la selección.')
 const W=1684,H=1190,pages=[];let canvas,ctx,y
 const font=(size=18,bold=false)=>{ctx.font=`${bold?'600':'400'} ${size}px Arial, Helvetica, sans-serif`}
 const text=(value,x,top,size=18,color='#455e84',bold=false)=>{font(size,bold);ctx.fillStyle=color;ctx.fillText(String(value),x,top)}
 const box=(x,top,width,height,color)=>{ctx.fillStyle=color;ctx.fillRect(x,top,width,height)}
 const right=(value,x,top,width,size=18,color='#455e84',bold=false)=>{font(size,bold);while(size>12&&ctx.measureText(value).width>width)font(--size,bold);ctx.fillStyle=color;ctx.fillText(value,x-ctx.measureText(value).width,top)}
 function page(){
  canvas=document.createElement('canvas');canvas.width=W*1.5;canvas.height=H*1.5;ctx=canvas.getContext('2d');if(!ctx)throw Error('El navegador no permite generar el PDF.')
  ctx.scale(1.5,1.5);box(0,0,W,H,'#ffffff');pages.push(canvas)
  text('Fast',55,88,43,'#193055',true);font(43,true);const word=ctx.measureText('Fast').width;text('Restaurant',55+word,88,43,'#eb1b34',true)
  right(report.company,760,119,705,20,'#6f87a7')
  right(report.title,W-55,85,850,34,'#172c50',true);right('Revisión de insumos · no es una entrada registrada',W-55,118,900,19,'#8193ae')
  box(50,139,W-100,34,'#fff4dd');text(report.notice,70,163,20,'#9a6421',true)
  box(50,192,768,35,'#eaf2fc');text('Información general',67,216,21,'#26466e',true)
  box(838,192,796,35,'#eaf2fc');text('Resumen de la revisión',856,216,21,'#26466e',true)
  box(50,229,768,170,'#f7faff');box(838,229,796,170,'#f7faff')
  const items=[['N.º de entrada:','Sin asignar — no registrada'],['Fecha de revisión:',report.date],['Sucursal:',report.branch],['Usuario:',report.user],['Operación:','Revisión de carga, sin movimiento']]
  items.forEach(([label,value],i)=>{text(label,67,254+i*28,17,'#8499b7');right(value,800,254+i*28,553,17,'#334f77')})
  text('Insumos revisados',861,258,18,'#8196b4');text(report.rows.length,861,296,32,'#23416b',true)
  text('Ubicaciones incluidas',1220,258,18,'#8196b4');text(report.locations,1220,296,32,'#23416b',true)
  text('Generado:',861,343,17,'#8196b4');text(report.generated,1010,343,17,'#415e86');text('Estado:',861,375,17,'#8196b4');text('SIN REGISTRAR',1010,375,18,'#a16e2f',true)
  y=423
 }
 const fractions=[.03,.08,.15,.07,.05,.09,.09,.09,.09,.13,.13],widths=fractions.map(f=>(W-100)*f)
 const headers=['#','Categoría','Insumo','Cantidad','Unidad','Costo unitario','Subtotal','Stock anterior','Stock estimado','Almacenamiento','Proveedor']
 function tableHeader(){let x=50;box(50,y,W-100,43,'#edf4fc');headers.forEach((value,i)=>{font(15,true);splitText(ctx,value,widths[i]-12).forEach((line,n)=>text(line,x+6,y+17+n*17,15,'#6f87a8',true));x+=widths[i]});y+=43}
 page();tableHeader()
 for(const row of report.rows){
  const values=[row.index,row.category,`${row.name}${row.notes?`\nObs: ${row.notes}`:''}${row.expiry?`\nVence: ${row.expiry}`:''}`,row.quantity,row.unit,`L ${row.cost}`,inventoryMoney(row.cents),`${row.previous} ${row.unit}`,`${row.estimated} ${row.unit}`,row.location,row.supplier]
  font(16);const lines=values.map((value,i)=>splitText(ctx,value,widths[i]-12));const height=Math.max(43,...lines.map(cell=>cell.length*21+16))
  if(y+height>960){page();tableHeader()}
  if(height>450)throw Error('Una fila contiene demasiado texto para el comprobante de prueba.')
  let x=50
  lines.forEach((cell,i)=>{ctx.strokeStyle='#e4ecf7';ctx.lineWidth=.8;ctx.strokeRect(x,y,widths[i],height);cell.forEach((line,n)=>text(line,x+6,y+22+n*21,16,i===2?'#334e73':'#617a9d',i===0));x+=widths[i]});y+=height
 }
 if(y+205>1130)page()
 y+=20;box(50,y,905,95,'#eff5fd');text('Observaciones',68,y+27,20,'#365680',true);text('Las notas y vencimientos se muestran con cada insumo.',68,y+57,17,'#8297b4');text('No acredita recepción ni actualización de existencias.',68,y+80,17,'#8297b4')
 box(978,y,656,95,'#eaf8f0');text('Total estimado de la selección',996,y+28,18,'#538c71');right(inventoryMoney(report.total),1613,y+72,605,37,'#12905c',true)
 const sign=y+140;ctx.strokeStyle='#abb9d0';ctx.beginPath();ctx.moveTo(200,sign);ctx.lineTo(680,sign);ctx.moveTo(1000,sign);ctx.lineTo(1480,sign);ctx.stroke();text('Preparado por (vista previa)',270,sign+28,16,'#8296b2');text('Nombre y firma — sin registro real',1050,sign+28,16,'#8296b2')
 const images=[]
 for(let index=0;index<pages.length;index++){
  const current=pages[index],context=current.getContext('2d');context.font='16px Arial';context.fillStyle='#9b7a3d';context.fillText(`VISTA PREVIA — SIN REGISTRO REAL · Página ${index+1} de ${pages.length}`,55,1168)
  const blob=await new Promise(resolve=>current.toBlob(resolve,'image/jpeg',.97));if(!blob)throw Error('No se pudo generar la imagen del PDF.')
  images.push({width:current.width,height:current.height,bytes:new Uint8Array(await blob.arrayBuffer())})
 }
 const output=pdfFromImages(images);for(const current of pages){current.width=1;current.height=1}return output
}
