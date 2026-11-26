import { kitchenTicketLines } from './kitchenEscPos.js'
import { pdfFromImages } from './inventoryPdf.client.js'

export const kitchenTicketDocument = (order, destination) => ticketDocument(kitchenTicketLines(order, destination))

export async function ticketDocument(lines, paperWidth = 227) {
  const pages = []
  const previews = []
  // Keep each canvas bounded even when an order has many customized units.
  for (let start = 0; start < lines.length; start += 90) {
    const rows = lines.slice(start, start + 90)
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 40 + rows.length * 33
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#000'
    ctx.font = '23px monospace'
    ctx.textBaseline = 'top'
    rows.forEach((line, i) => ctx.fillText(line, 20, 20 + i * 33))
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98))
    if (!image) throw new Error('No se pudo generar la comanda PDF.')
    previews.push(image)
    pages.push({
      width: canvas.width, height: canvas.height,
      pageSize: { width: paperWidth, height: Math.ceil(canvas.height * paperWidth / canvas.width) },
      bytes: new Uint8Array(await image.arrayBuffer()),
    })
  }
  return { pdf: pdfFromImages(pages), previews }
}
