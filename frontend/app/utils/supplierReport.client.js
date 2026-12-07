/* Este archivo reúne el funcionamiento de proveedor reporte cliente. */
import {inventoryTablePdf,downloadStatus,printInventoryHtml} from './inventoryStatusExport.client'
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
/* Define las opciones de columnas que se usan en esta sección. */
const columns=['Código','Proveedor','RTN / ID fiscal','Contacto','Teléfono','Correo','Estado']
const cells=row=>[row.code,row.name,row.taxId||'—',row.contact||'—',row.phone||'—',row.email||'—',row.active?'Activo':'Inactivo']
/* Prepara los datos de proveedor, reporte que usa esta operación. */
export async function supplierReport(rows,metadata,pdf=false){
 const title='Listado de proveedores',details=[metadata,`Generado: ${new Date().toLocaleString('es-HN')}`,`${rows.length} proveedores · Resultados filtrados completos`]
 if(pdf){const blob=await inventoryTablePdf({title,archiveSection:'inventario-proveedores',details,columns,records:rows.map(cells),widths:[100,190,140,150,130,190,90],footer:'Catálogo de proveedores · FastRestaurant'});downloadStatus(blob,'FastRestaurant-Proveedores.pdf');return}
 printInventoryHtml(`<!doctype html><html lang="es"><meta charset="utf-8"><title>${title}</title><style>@page{size:A4 portrait;margin:14mm}body{font:11px Arial;color:#24344b}h1{font-size:23px}table{width:100%;border-collapse:collapse;table-layout:fixed}th{background:#ed142c;color:white}td,th{padding:7px;border:1px solid #d6dce5;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}</style><h1>FastRestaurant · ${title}</h1>${details.map(d=>`<p>${escape(d)}</p>`).join('')}<table><thead><tr>${columns.map(c=>`<th>${escape(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${cells(row).map(c=>`<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></html>`)
}
