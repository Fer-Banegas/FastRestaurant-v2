import { archiveGeneratedPdf } from './archivePdf.client.js'
import { kitchenTicketRows } from './kitchenEscPos.js'
import { pdfFromImages, pdfPageSize } from './inventoryPdf.client.js'

export function kitchenTicketDocument(pedido, destino) {
  const lineas = kitchenTicketRows(pedido, destino)
  return ticketDocument(lineas, undefined, {
    archiveSection: pedido.real ? 'comandas' : undefined,
  })
}

export async function ticketDocument(lineas, anchoPapel = 227, { a4 = false, archiveSection } = {}) {
  const margenEnPixeles = a4 ? 102 : 20
  const lineasPorPagina = a4 ? 44 : 90
  const alturaDeLineaEnPixeles = 33
  if (a4) {
    lineas = lineas.flatMap(linea => linea.match(/.{1,58}(?:\s|$)|.{1,58}/gu) ?? [''])
  }

  const paginas = []
  const vistasPrevias = []
  // Limita el tamaño de cada lienzo aunque la orden contenga muchas unidades personalizadas.
  for (let inicio = 0; inicio < lineas.length; inicio += lineasPorPagina) {
    const lineasDePagina = lineas.slice(inicio, inicio + lineasPorPagina)
    const lienzo = document.createElement('canvas')
    lienzo.width = a4 ? pdfPageSize.width * 2 : 640
    lienzo.height = a4 ? pdfPageSize.height * 2 : 40 + lineasDePagina.length * alturaDeLineaEnPixeles
    const contexto = lienzo.getContext('2d')
    contexto.fillStyle = '#fff'
    contexto.fillRect(0, 0, lienzo.width, lienzo.height)
    contexto.fillStyle = '#000'
    const fuente = a4 ? '28px monospace' : '23px monospace'
    contexto.textBaseline = 'top'

    lineasDePagina.forEach((linea, indice) => {
      const posicionVertical = margenEnPixeles + indice * alturaDeLineaEnPixeles
      contexto.font = fuente
      if (typeof linea === 'string') {
        contexto.fillText(linea, margenEnPixeles, posicionVertical)
        return
      }
      const textoNormal = linea.text.slice(0, linea.boldFrom)
      contexto.fillText(textoNormal, margenEnPixeles, posicionVertical)
      const inicioDeNegrita = margenEnPixeles + contexto.measureText(textoNormal).width
      contexto.font = `bold ${fuente}`
      contexto.fillText(linea.text.slice(linea.boldFrom), inicioDeNegrita, posicionVertical)
    })

    const imagen = await new Promise(resolver => lienzo.toBlob(resolver, 'image/jpeg', 0.98))
    if (!imagen) {
      throw new Error('No se pudo generar la comanda PDF.')
    }
    vistasPrevias.push(imagen)
    paginas.push({
      width: lienzo.width,
      height: lienzo.height,
      // Conserva la proporción del lienzo al convertir el tamaño del rollo a puntos del PDF.
      pageSize: a4 ? pdfPageSize : { width: anchoPapel, height: Math.ceil(lienzo.height * anchoPapel / lienzo.width) },
      bytes: new Uint8Array(await imagen.arrayBuffer()),
    })
  }

  return { pdf: await archiveGeneratedPdf(pdfFromImages(paginas), archiveSection), previews: vistasPrevias }
}
