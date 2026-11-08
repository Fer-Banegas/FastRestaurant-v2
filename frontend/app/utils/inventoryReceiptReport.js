import {escapeHtml} from './inventoryStatusReport.js'

export const receiptReportTitle='Detalle de recepción'
export const receiptColumns=['Código','Producto','Ubicación','Cantidad','Unidad','Costo unitario (L)','Subtotal (L)','Proveedor','Vencimiento','Observaciones']
const calendarDate=new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeZone:'UTC'})

export function receiptReport(detail,branch,formatTime){
 const {receipt,rows}=detail
 return {
  title:receiptReportTitle,
  signer:receipt.responsable,
  metadata:[
   ['Folio',receipt.codigo],['Usuario responsable',receipt.responsable],['Sucursal',branch],
   ['Fecha y hora de registro',formatTime(receipt.recibido_en)],['Factura o documento',receipt.documento_proveedor||'—']
  ],
  records:rows.map(line=>[
   line.codigo,line.nombre,line.ubicacion,line.cantidad,line.unidad,line.costo_unitario,line.subtotal,
   line.proveedor,line.fecha_vencimiento?calendarDate.format(new Date(line.fecha_vencimiento)):'—',line.observaciones||'—'
  ])
 }
}

export function receiptPrintHtml({title,metadata,records,signer}){
 const cell=(tag,value)=>`<${tag}>${escapeHtml(value)}</${tag}>`
 const details=metadata.map(([label,value])=>`<div><strong>${escapeHtml(label)}</strong> ${escapeHtml(value)}</div>`).join('')
 const header=receiptColumns.map(value=>cell('th',value)).join('')
 const body=records.map(row=>`<tr>${row.map(value=>cell('td',value)).join('')}</tr>`).join('')
 return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)} — FastRestaurant</title>
  <style>@page{size:A4 portrait;margin:12mm}body{font:11px Arial;color:#172238}h1{border-bottom:2px solid #ed142c;padding-bottom:8px}
  table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ccd4df;padding:6px;text-align:left;overflow-wrap:anywhere}
  th{background:#eef1f6}thead{display:table-header-group}tr{break-inside:avoid}
  footer{display:flex;gap:12%;padding-top:20mm;break-inside:avoid}footer div{flex:1;border-top:1px solid;padding-top:8px}</style></head>
  <body><h1>FastRestaurant · ${escapeHtml(title)}</h1>${details}<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>
  <footer><div><strong>Firma de quien registró</strong><br>${escapeHtml(signer)}</div><div><strong>Firma de quien recibe</strong><br>Nombre: ______________________________</div></footer></body></html>`
}
