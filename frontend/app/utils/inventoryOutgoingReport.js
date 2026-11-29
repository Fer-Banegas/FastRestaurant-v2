/* Este archivo reúne el funcionamiento de inventario salida reporte. */
import {escapeHtml} from './inventoryStatusReport.js'
import {inventoryMoney,displayInventoryDecimal} from './inventoryDecimal.js'
/* Prepara los datos de salida que usa esta operación. */
export function outgoingMoney(value){
 if(value==null||!/^\d+(?:\.\d{1,6})?$/.test(String(value)))return '—'
 const [whole,fraction='']=String(value).split('.');const scaled=BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));return inventoryMoney((scaled+5000n)/10000n)
}
export const outgoingResultRowCount = 7
/* Define las opciones de salida, columnas que se usan en esta sección. */
export const outgoingColumns=['Código','Insumo','Lote','Cantidad','Unidad','Costo unitario (L)','Costo de salida (L)']
const number=value=>new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(value))
/* Prepara los datos de salida, reporte que usa esta operación. */
export function outgoingReport(detail,branch,timeZone='America/Tegucigalpa'){
 const d=detail.document
 return {title:'Salida de materia prima',signer:d.responsable_nombre,code:d.codigo,
 details:[`Folio: ${d.codigo}`,`Sucursal: ${branch}`,`Origen: ${d.origen_nombre}`,`Destino previsto: ${d.destino_nombre}`,`Registrado por: ${d.responsable_nombre}`,`Fecha: ${new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(d.registrado_en))}`,`Motivo: ${d.motivo}`,`Costo total de la salida: ${outgoingMoney(detail.total)}`],
 records:detail.rows.map(r=>[r.codigo_insumo,r.nombre_insumo,r.lote,number(r.cantidad),r.unidad,number(r.costo_unitario),outgoingMoney(r.subtotal)])}
}
/* Prepara los datos de salida, impresión que usa esta operación. */
export function outgoingPrintHtml(report){
 const e=escapeHtml,table=(head,rows)=>`<table><thead><tr>${head.map(v=>`<th>${e(v)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${e(v)||'&nbsp;'}</td>`).join('')}</tr>`).join('')}</tbody></table>`
 return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${e(report.code)}</title><style>@page{size:A4 portrait;margin:12mm}body{font:11px Arial;color:#172238}h1{font-size:20px;border-bottom:2px solid #ed142c;padding-bottom:8px}p{margin:5px 0}.report-detail{font-size:14px}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}.results td{height:23px}.notice{border:1px solid #cbd5e1;padding:8px;margin:12px 0}footer{display:flex;gap:30px;margin-top:25mm;break-inside:avoid}footer div{flex:1;border-top:1px solid;padding-top:8px}.results{break-inside:avoid}</style></head><body><h1>FastRestaurant · ${e(report.title)}</h1>${report.details.map(v=>`<p class="report-detail">${e(v)}</p>`).join('')}<div class="notice">Salida descontada únicamente del origen. El destino es previsto: este comprobante no acredita recepción, producción ni ingreso de porciones.</div>${table(outgoingColumns,report.records)}<section class="results"><h2>Registro manual de resultados</h2><p>Completar por el comercio. No modifica el inventario del sistema.</p>${table(['Insumo utilizado / cantidad','Producto obtenido','Cantidad / unidad obtenida','Ubicación / fecha de ingreso','Folio de ingreso / sobrante'],Array.from({length:outgoingResultRowCount},()=>['','','','','']))}</section><footer><div>Entregado por: ${e(report.signer)}<br>Firma:</div><div>Recibido por: __________________<br>Fecha y firma:</div></footer></body></html>`
}

/* Prepara los datos de salida, cantidad que usa esta operación. */
export function outgoingQuantityTotals(rows){
 const totals=new Map()
 for(const row of rows){const [whole,fraction='']=String(row.cantidad).split('.');const quantity=BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));totals.set(row.unidad,(totals.get(row.unidad)||0n)+quantity)}
 return [...totals].sort(([a],[b])=>a.localeCompare(b,'es')).map(([unit,value])=>displayInventoryDecimal(value)+' '+unit)
}

// Review uses the same FEFO order supplied by the server. Confirmation revalidates its snapshot.
/* Prepara los datos de salida, líneas que usa esta operación. */
export function outgoingReviewLines(selected,lots){
 const scaled=value=>{const [a,b='']=String(value).split('.');return BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'))}
 const money=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`
 const round=value=>(value+5000000000n)/10000000000n
 const rows=[];let total=0n
 for(const item of selected){let remaining=scaled(item.quantity)
  for(const lot of lots.filter(l=>l.insumo_id===item.productId)){
   if(!remaining)break
   const available=scaled(lot.disponible),take=remaining<available?remaining:available
   if(take&&lot.costo_unitario===null)throw Error('El lote no tiene costo registrado.')
   if(take){const amount=take*scaled(lot.costo_unitario);total+=amount;rows.push({codigo_insumo:lot.codigo,nombre_insumo:lot.nombre,unidad:lot.unidad,lote:lot.lote,cantidad:displayInventoryDecimal(take),costo_unitario:lot.costo_unitario,subtotal:money(round(amount))});remaining-=take}
  }
  if(remaining)throw Error('La cantidad supera el inventario disponible.')
 }
 return {rows,total:money(round(total))}
}
