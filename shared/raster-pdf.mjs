// PDF portable con imágenes JPEG, sin fuentes remotas ni dependencias.
// MediaBox mide las páginas en puntos. Estas dimensiones corresponden a A4 vertical.
export const pdfPageSize = { width: 595, height: 842 }

const codificador = new TextEncoder()
const codificarTexto = texto => codificador.encode(texto)

function unirBytes(partes) {
  const longitud = partes.reduce((total, parte) => total + parte.length, 0)
  const resultado = new Uint8Array(longitud)
  let posicion = 0
  for (const parte of partes) {
    resultado.set(parte, posicion)
    posicion += parte.length
  }
  return resultado
}

export function pdfFromImages(imagenes) {
  const objetos = []
  objetos.push(codificarTexto('<< /Type /Catalog /Pages 2 0 R >>'))

  // El catálogo y el árbol de páginas ocupan los objetos 1 y 2.
  // Cada página usa tres objetos consecutivos: página, imagen y contenido.
  const referenciasDePaginas = imagenes.map((_, indice) => `${3 + indice * 3} 0 R`).join(' ')
  objetos.push(codificarTexto(`<< /Type /Pages /Count ${imagenes.length} /Kids [${referenciasDePaginas}] >>`))
  imagenes.forEach((imagen, indice) => {
    const { width: ancho, height: alto } = imagen.pageSize ?? pdfPageSize
    const numeroDePagina = 3 + indice * 3
    const numeroDeImagen = numeroDePagina + 1
    const numeroDeContenido = numeroDePagina + 2

    objetos.push(codificarTexto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ancho} ${alto}] /Resources << /XObject << /Im0 ${numeroDeImagen} 0 R >> >> /Contents ${numeroDeContenido} 0 R >>`))
    const encabezadoDeImagen = codificarTexto(`<< /Type /XObject /Subtype /Image /Width ${imagen.width} /Height ${imagen.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imagen.bytes.length} >>\nstream\n`)
    objetos.push(unirBytes([encabezadoDeImagen, imagen.bytes, codificarTexto('\nendstream')]))

    const comandos = codificarTexto(`q ${ancho} 0 0 ${alto} 0 0 cm /Im0 Do Q\n`)
    const encabezadoDeContenido = codificarTexto(`<< /Length ${comandos.length} >>\nstream\n`)
    objetos.push(unirBytes([encabezadoDeContenido, comandos, codificarTexto('endstream')]))
  })

  // La tabla xref apunta al inicio de cada objeto en bytes desde el inicio del PDF.
  const partesDelPdf = [codificarTexto('%PDF-1.4\n%FastRestaurant preview\n')]
  const posiciones = [0]
  let posicion = partesDelPdf[0].length
  objetos.forEach((objeto, indice) => {
    posiciones.push(posicion)
    const bloque = unirBytes([codificarTexto(`${indice + 1} 0 obj\n`), objeto, codificarTexto('\nendobj\n')])
    partesDelPdf.push(bloque)
    posicion += bloque.length
  })

  const inicioDeReferencias = posicion
  const entradas = posiciones.slice(1).map(byte => `${String(byte).padStart(10, '0')} 00000 n \n`).join('')
  partesDelPdf.push(codificarTexto(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${entradas}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioDeReferencias}\n%%EOF\n`))
  return new Blob(partesDelPdf, { type: 'application/pdf' })
}
