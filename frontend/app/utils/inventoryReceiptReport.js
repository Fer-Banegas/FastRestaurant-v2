/* Este archivo reúne el funcionamiento de inventario recepción reporte. */
import {inventoryMoney} from './inventoryDecimal.js'
import {escapeHtml,logoSvg} from './inventoryStatusReport.js'

/* Define las opciones de recepción que se usan en esta sección. */
export const receiptSignatureLabels = {
  entered: 'Firma de quien ingresó inventario',
  validated: 'Firma de quien validó el ingreso'
}

export const receiptReportTitle='Detalle de recepción'
/* Define las opciones de recepción, columnas que se usan en esta sección. */
export const receiptColumns=['#','Producto','Ubicación','Stock anterior','Cantidad','Stock nuevo','Costo unitario','Subtotal','Proveedor','Vencimiento','Observaciones']
const calendarDate=new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeZone:'UTC'})
const expiryDate=new Intl.DateTimeFormat('es-HN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'})
const money=new Intl.NumberFormat('es-HN',{minimumFractionDigits:2,maximumFractionDigits:2})
const currency=value=>`L ${money.format(value)}`
/* Prepara los datos de recepción, cantidad que usa esta operación. */
export function receiptQuantity(value,unit){
 if(value==null)return '—'
 const number=String(value).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
 return `${number} ${unit||''}`.trim()
}
function subtotalCents(value){
 const [whole,fraction='']=String(value).split('.')
 return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'))
}

const storageModes=new Map([['bruto','En bruto'],['porcionado','Porcionado'],['mixto','Mixta']])

/* Prepara los datos de recepción, reporte que usa esta operación. */
export function receiptReport(detail,branch,formatTime){
 const {receipt,rows}=detail
 const modes=[...new Set(rows.map(row=>storageModes.get(row.modalidad_stock)).filter(Boolean))]
 return {
  title:receiptReportTitle,
  signer:receipt.responsable,
  metadata:[
   ['Folio',receipt.codigo],['Usuario responsable',receipt.responsable],['Sucursal',branch],['Modalidad de carga',modes.join(' / ')||'No disponible'],
   ...(receipt.fecha_recepcion ? [['Fecha y hora de recepción', [
    calendarDate.format(new Date(receipt.fecha_recepcion)),
    receipt.hora_recepcion?.slice(0,5)
   ].filter(Boolean).join(' · ')]] : []),
   ['Fecha y hora de registro',formatTime(receipt.recibido_en)],['Factura o documento',receipt.documento_proveedor||'—']
  ],
  total:inventoryMoney(rows.reduce((sum,line)=>sum+subtotalCents(line.subtotal),0n)),
  records:rows.map((line,index)=>[
   index+1,line.nombre,line.ubicacion,receiptQuantity(line.stock_anterior,line.unidad_stock ?? line.unidad),
   receiptQuantity(line.cantidad,line.unidad),receiptQuantity(line.stock_nuevo,line.unidad_stock ?? line.unidad),
   currency(line.costo_unitario),currency(line.subtotal),line.proveedor,
   line.fecha_vencimiento?expiryDate.format(new Date(line.fecha_vencimiento)):'—',line.observaciones||'—'
  ])
 }
}

/* Prepara los datos de recepción, impresión que usa esta operación. */
export function receiptPrintHtml({title,metadata,records,signer,total}){
 const cell=(tag,value)=>`<${tag}>${escapeHtml(value)}</${tag}>`
 const details=metadata.map(([label,value])=>`<div><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</div>`).join('')
 const header=receiptColumns.map(value=>cell('th',value)).join('')
 const body=records.map(row=>`<tr>${row.map(value=>cell('td',value)).join('')}</tr>`).join('')
 return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)} — FastRestaurant</title>
  <style>@page{size:A4 portrait;margin:12mm}body{font:11px Arial;color:#172238}header{display:flex;align-items:center;gap:12px;font-size:24px;font-weight:bold}header svg{width:48px;height:48px}h1{border-bottom:2px solid #ed142c;padding-bottom:8px}
  table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ccd4df;padding:6px;text-align:left;overflow-wrap:anywhere}th,td:nth-child(n+4):nth-child(-n+8),td:nth-child(10){white-space:nowrap}th,td{font-size:8px;padding:4px}tbody td{font-weight:bold}tfoot td{font-size:11px;font-weight:bold}
  th{background:#eef1f6}thead{display:table-header-group}tr{break-inside:avoid}
  footer{display:flex;gap:12%;padding-top:20mm;break-inside:avoid}footer div{flex:1;border-top:1px solid;padding-top:8px}</style></head>
  <body><header>${logoSvg}FastRestaurant</header><h1>${escapeHtml(title)}</h1>${details}<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="11">Productos ingresados: ${records.length} · Total del ingreso: ${escapeHtml(total)}</td></tr></tfoot></table>
  <footer><div><strong>${receiptSignatureLabels.entered}</strong><br>${escapeHtml(signer)}</div><div><strong>${receiptSignatureLabels.validated}</strong><br>Nombre: ______________________________</div></footer></body></html>`
}
