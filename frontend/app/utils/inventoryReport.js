/* Este archivo reúne el funcionamiento de inventario reporte. */
import {inventoryLocations} from '~/data/inventoryPreview'
import {estimatedLineCents,estimatedStock} from '~/utils/inventoryDecimal'
/* Prepara los datos de inventario, reporte que usa esta operación. */
export function inventoryReport(result){
 return {title:'Comprobante de inventario',notice:'VISTA PREVIA — SIN REGISTRO REAL',company:result.company||'FastRestaurant',branch:result.branch||'Sucursal de pruebas',user:result.user,roles:result.roles||'',date:result.date,generated:new Intl.DateTimeFormat('es-HN',{timeZone:result.timezone||'America/Tegucigalpa',dateStyle:'short',timeStyle:'short'}).format(new Date()),locations:result.locations,
 rows:result.rows.map((r,index)=>({index:index+1,category:r.product.category,name:r.product.name,quantity:r.quantity,unit:r.product.unit,cost:r.cost,cents:estimatedLineCents(r.quantity,r.cost),previous:r.current,estimated:estimatedStock(r.current,r.quantity),location:inventoryLocations.find(l=>l.id===r.location)?.name||r.location,supplier:r.supplier,notes:r.notes,expiry:r.expiry})),total:BigInt(result.totalCents)}
}
/* Descarga los datos que corresponden a inventario. */
export function downloadInventoryBlob(blob,filename){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
