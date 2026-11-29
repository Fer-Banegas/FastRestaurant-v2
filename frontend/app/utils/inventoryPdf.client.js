// PDF portable con páginas rasterizadas por Canvas: sin fuentes remotas ni dependencias.
/* Este archivo reúne el funcionamiento de inventario PDF cliente. */
export const pdfPageSize={width:595,height:842}
const encoder=new TextEncoder()
const ascii=text=>encoder.encode(text)
const join=parts=>{const length=parts.reduce((n,p)=>n+p.length,0);const output=new Uint8Array(length);let offset=0;for(const part of parts){output.set(part,offset);offset+=part.length}return output}
/* Prepara los datos de PDF que usa esta operación. */
export function pdfFromImages(images){
 const objects=[]
 objects.push(ascii('<< /Type /Catalog /Pages 2 0 R >>'))
 objects.push(ascii(`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`))
 images.forEach((image,index)=>{
  const {width,height}=image.pageSize ?? pdfPageSize
  const page=3+index*3,img=page+1,content=page+2
  objects.push(ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`))
  objects.push(join([ascii(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`),image.bytes,ascii('\nendstream')]))
  const commands=ascii(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q\n`)
  objects.push(join([ascii(`<< /Length ${commands.length} >>\nstream\n`),commands,ascii('endstream')]))
 })
 const chunks=[ascii('%PDF-1.4\n%FastRestaurant preview\n')],offsets=[0];let offset=chunks[0].length
 objects.forEach((object,i)=>{offsets.push(offset);const chunk=join([ascii(`${i+1} 0 obj\n`),object,ascii('\nendobj\n')]);chunks.push(chunk);offset+=chunk.length})
 const xref=offset
 chunks.push(ascii(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`))
 return new Blob(chunks,{type:'application/pdf'})
}
