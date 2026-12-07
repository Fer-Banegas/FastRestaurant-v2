/* Este archivo reúne el funcionamiento de cocina ticket PDF. */
import { archiveGeneratedPdf } from './archivePdf.client.js'
import { kitchenTicketRows } from './kitchenEscPos.js'
import { pdfFromImages, pdfPageSize } from './inventoryPdf.client.js'

/* Prepara los datos de cocina, documento que usa esta operación. */
export const kitchenTicketDocument = (order, destination) => ticketDocument(kitchenTicketRows(order, destination), undefined, { archiveSection: order.real ? 'comandas' : undefined })

/* Prepara los datos de documento que usa esta operación. */
export async function ticketDocument(lines, paperWidth = 227, { a4 = false, archiveSection } = {}) {
  const margin = a4 ? 102 : 20
  const rowsPerPage = a4 ? 44 : 90
  if (a4) lines = lines.flatMap(line => line.match(/.{1,58}(?:\s|$)|.{1,58}/gu) ?? [''])
  const pages = []
  const previews = []
  // Keep each canvas bounded even when an order has many customized units.
  for (let start = 0; start < lines.length; start += rowsPerPage) {
    const rows = lines.slice(start, start + rowsPerPage)
    const canvas = document.createElement('canvas')
    canvas.width = a4 ? pdfPageSize.width * 2 : 640
    canvas.height = a4 ? pdfPageSize.height * 2 : 40 + rows.length * 33
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#000'
    const font = a4 ? '28px monospace' : '23px monospace'
    ctx.textBaseline = 'top'
    rows.forEach((row, i) => {
      const y = margin + i * 33
      ctx.font = font
      if (typeof row === 'string') {
        ctx.fillText(row, margin, y)
        return
      }
      const prefix = row.text.slice(0, row.boldFrom)
      ctx.fillText(prefix, margin, y)
      const x = margin + ctx.measureText(prefix).width
      ctx.font = `bold ${font}`
      ctx.fillText(row.text.slice(row.boldFrom), x, y)
    })
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98))
    if (!image) throw new Error('No se pudo generar la comanda PDF.')
    previews.push(image)
    pages.push({
      width: canvas.width, height: canvas.height,
      pageSize: a4 ? pdfPageSize : { width: paperWidth, height: Math.ceil(canvas.height * paperWidth / canvas.width) },
      bytes: new Uint8Array(await image.arrayBuffer()),
    })
  }
  return { pdf: await archiveGeneratedPdf(pdfFromImages(pages), archiveSection), previews }
}
