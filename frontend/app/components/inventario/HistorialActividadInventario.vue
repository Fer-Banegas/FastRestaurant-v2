<script setup>
/* Este archivo reúne el funcionamiento de historial actividad inventario. */
import {inventoryTablePdf,inventoryTableXlsx,downloadStatus,printInventoryHtml} from '~/utils/inventoryStatusExport.client'
import {escapeHtml} from '~/utils/inventoryStatusReport'
import {inventoryHistoryLongDate,inventoryHistoryMatcher} from '~/utils/inventoryHistorySearch'
import {receiptQuantity} from '~/utils/inventoryReceiptReport'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({category:{type:String,required:true}})
const {session}=useAuth()
const {data,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario/actividad')
defineExpose({refresh})
const search=ref(''),from=ref(''),to=ref(''),page=ref(1),detailPage=ref(1),detail=ref(null),detailError=ref(''),detailLoading=ref(false),detailDialog=ref(null),busy=ref(false),feedback=ref(''),detailFeedback=ref('')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const isTransfer=computed(()=>props.category==='transferidos')
const pdfDialog=ref(null),pdfUrl=ref('')
function clearPdfPreview(){
 if(pdfUrl.value)URL.revokeObjectURL(pdfUrl.value)
 pdfUrl.value=''
}
onBeforeUnmount(clearPdfPreview)
const listTitle=computed(()=>isTransfer.value?'Últimas transferencias':'Últimas bajas')
const detailActions = [
 { id:'pdf', label:'Generar PDF' },
 { id:'xlsx', label:'Exportar Excel' },
 { id:'print', label:'Imprimir' },
 { id:'share', label:'Compartir' },
]
const detailTitle=computed(()=>isTransfer.value?'Detalle de transferencia':'Detalle de baja')
const title=computed(()=>props.category==='transferidos'?'Inventarios transferidos':'Inventarios dados de baja')
const money=value=>value==null?'Sin costo registrado':new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL'}).format(value)
const listMoney=new Intl.NumberFormat('es-HN',{minimumFractionDigits:2,maximumFractionDigits:2})
/* Prepara los datos de fecha que usa esta operación. */
const date=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
/* Prepara los datos de lista, importe que usa esta operación. */
const listAmount = value => value == null ? 'Sin costo' : 'L ' + listMoney.format(value)
/* Prepara los datos de lista, estado que usa esta operación. */
const listStatus = status => status === 'Destino previsto · sin ingreso automático' ? 'Destino previsto' : status
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const records = computed(() => {
 const matches = inventoryHistoryMatcher(search.value)
 const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa' })
 return (data.value?.records || []).filter(record => {
  if (record.category !== props.category) return false
  const day = dayFormat.format(new Date(record.fecha))
  if ((from.value && day < from.value) || (to.value && day > to.value)) return false
  return matches(
   date(record.fecha), day, inventoryHistoryLongDate(day), record.codigo,
   record.responsable, record.origen, record.destino, record.productos,
   listAmount(record.total), record.total, money(record.total), listStatus(record.estado), record.estado
  )
 })
})
const pages=computed(()=>Math.max(1,Math.ceil(records.value.length/10)))
const visible=computed(()=>records.value.slice((page.value-1)*10,page.value*10))
const detailPages=computed(()=>Math.max(1,Math.ceil((detail.value?.rows.length||0)/15)))
/* Mantiene al día los datos de detalle, filas cuando cambia la información de la que dependen. */
const detailRows=computed(()=>(detail.value?.rows||[]).slice((detailPage.value-1)*15,detailPage.value*15))
const itemsScroll=ref(null)
let swipeStart=null
function iniciarGesto(event){
 swipeStart=null
 if(detailPages.value<=1 || event.touches.length!==1)return
 const touch=event.touches[0]
 const {scrollLeft,scrollWidth,clientWidth}=event.currentTarget
 swipeStart={id:touch.identifier,x:touch.clientX,y:touch.clientY,atStart:scrollLeft<=1,atEnd:scrollWidth-clientWidth-scrollLeft<=1}
}
function cancelarGesto(){swipeStart=null}
function terminarGesto(event){
 const start=swipeStart
 cancelarGesto()
 const touch=event.changedTouches[0]
 if(!start || event.touches.length || touch?.identifier!==start.id)return
 const dx=touch.clientX-start.x
 const dy=touch.clientY-start.y
 if(Math.abs(dx)<48 || Math.abs(dx)<1.5*Math.abs(dy))return
 if(dx<0 && start.atEnd && detailPage.value<detailPages.value)detailPage.value++
 if(dx>0 && start.atStart && detailPage.value>1)detailPage.value--
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(detailPage,()=>{
 if(itemsScroll.value)itemsScroll.value.scrollLeft=0
},{flush:'post'})
watch([()=>props.category,search,from,to],()=>{page.value=1;feedback.value=''})
watch(pages,value=>page.value=Math.min(page.value,value))
let sequence=0
async function open(record) {
 const current = ++sequence
 detail.value = null
 detailError.value = ''
 detailFeedback.value = ''
 detailPage.value = 1
 detailLoading.value = true
 try {
  const result = await $fetch(`/api/inventario/actividad/${record.kind}/${record.id}`)
  if (current === sequence) detail.value = result
 } catch {
  if (current === sequence) detailError.value = 'No se pudo consultar el detalle. Intenta nuevamente.'
 } finally {
  if (current === sequence) detailLoading.value = false
 }
 await nextTick()
 if (current === sequence && detailDialog.value && !detailDialog.value.open) detailDialog.value.showModal()
}
// Invalida cualquier respuesta de detalle pendiente antes de cerrar el diálogo.
function cerrarDetalle() {
 sequence++
 detailLoading.value = false
 detailDialog.value.close()
}
/* Define las opciones de columnas que se usan en esta sección. */
const columns=['Referencia','Fecha y hora','Responsable','Origen','Destino','Productos','Valor (L)','Estado']
/* Exporta los datos que corresponden a lista. */
async function exportList(action){
 const rows=records.value.map(r=>[r.codigo,date(r.fecha),r.responsable,r.origen,r.destino||'—',r.productos,money(r.total),r.estado])
 const metadata=[`Sucursal: ${session.value.sucursal.nombre}`,`Desde: ${from.value||'Sin límite'} · Hasta: ${to.value||'Sin límite'}`,`${rows.length} registros · ${search.value||'Sin búsqueda'}`,'Los documentos SAL conservan el costo registrado; otros movimientos muestran el valor de referencia del lote.']
 await exportReport(action,{title:title.value,metadata,columns,rows,widths:[210,145,160,150,150,70,100,175],name:props.category==='transferidos'?'Inventario-transferido.pdf':'Inventario-bajas.pdf'},feedback)
}
/* Exporta los datos que corresponden a detalle. */
async function exportDetail(action){
 const movement=detail.value
 if(!movement)return
 const r=movement.record
 const quantity=row=>`${Number(row.cantidad).toLocaleString('es-HN',{maximumFractionDigits:6})} ${row.unidad}`
 const rows=movement.rows.map(row=>[row.nombre+(row.motivo?` · ${row.motivo}`:''),row.lote,quantity(row),money(row.costo_unitario),money(row.subtotal)])
 rows.push([r.kind==='salida'?'Costo total de salida':'Valor de referencia','','','',money(r.total)])
 const metadata=[`Referencia: ${r.codigo}`,`Sucursal: ${session.value.sucursal.nombre}`,`Origen: ${r.origen}`,`Destino: ${r.destino||'—'}`,`Responsable: ${r.responsable}`,`Fecha y hora: ${date(r.fecha)}`,`Estado: ${r.estado}`,r.kind==='salida'?'Costo conservado al registrar la salida. El destino previsto no acredita ingreso.':'Valor de referencia calculado con el costo del lote.']
 await exportReport(action==='pdf' && !isTransfer.value?'preview':action,{title:detailTitle.value,metadata,columns:['Insumo','Lote',r.kind==='traslado'?'Cantidad solicitada':'Cantidad','Costo unitario','Valor'],rows,widths:[240,330,150,140,140],name:`Movimiento-${r.codigo}.pdf`},detailFeedback)
}
/* Exporta los datos que corresponden a reporte. */
async function exportReport(action,report,message){
 if(busy.value)return
 busy.value=true;message.value=''
 const {title,metadata,columns,rows,widths,name}=report
 try{
  if(action==='whatsapp'){window.open('https://wa.me/?text='+encodeURIComponent([title,...metadata,...rows.map(r=>r.join(' · '))].join('\n')),'_blank','noopener,noreferrer');return}
  if(action==='print'){const e=escapeHtml;printInventoryHtml(`<html lang="es"><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{font:10px Arial}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:5px;overflow-wrap:anywhere}thead{display:table-header-group}</style><h1>${e(title)}</h1>${metadata.map(v=>`<p>${e(v)}</p>`).join('')}<table><thead><tr>${columns.map(v=>`<th>${e(v)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${e(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></html>`);return}
  if(action==='xlsx'){
   downloadStatus(inventoryTableXlsx([[title],...metadata.map(value=>[value])],columns,rows),name.replace(/\.pdf$/,'.xlsx'))
   return
  }
  const file=await inventoryTablePdf({title,details:metadata,columns,records:rows,widths,archiveSection:isTransfer.value?'inventario-transferencias':'inventario-bajas',footer:'FastRestaurant · Historial de inventario'})
  if(action==='preview'){
   if(!detailDialog.value?.open || !pdfDialog.value)return
   clearPdfPreview()
   pdfUrl.value=URL.createObjectURL(file)
   pdfDialog.value.showModal()
   return
  }
  if(action==='share'){const shareFile=new File([file],name,{type:'application/pdf'});const android=window.FastRestaurantAndroid;if(typeof android?.compartirPdf==='function'){
   const encoded=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=reject
    reader.readAsDataURL(shareFile)
   })
   android.compartirPdf(shareFile.name,encoded)
   return
  }if(navigator.share&&navigator.canShare?.({files:[shareFile]})){await navigator.share({title,files:[shareFile]});return}message.value='PDF descargado. Puedes adjuntarlo en WhatsApp u otra aplicación.'}
  downloadStatus(file,name)
 }catch(e){if(e.name!=='AbortError')message.value='No se pudo preparar el reporte.'}finally{busy.value=false}
}

function dismissShareMenus(event){for(const menu of [detailDialog.value?.closest('.activity-history')].filter(Boolean).flatMap(root=>[...root.querySelectorAll('.history-share-menu[open]')])){if(!menu.contains(event.target))menu.open=false}}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>document.addEventListener('pointerdown',dismissShareMenus))
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>document.removeEventListener('pointerdown',dismissShareMenus))
await initialRead
</script>
<template>
 <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
 <section class="activity-history" :aria-label="title">
  <div class="history-toolbar">
   <div class="history-date-filters">
    <!-- Usa el componente CalendarioVencimiento para el funcionamiento de historial actividad inventario. -->
    <CalendarioVencimiento v-model="from" label="Desde" :max="to" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio />
    <!-- Usa el componente CalendarioVencimiento para el funcionamiento de historial actividad inventario. -->
    <CalendarioVencimiento v-model="to" label="Hasta" :min="from" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio />
    <!-- Botón «Limpiar filtros». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" @click="search='';from='';to=''">Limpiar filtros</button>
   </div>
   <slot name="action" />
   <!-- Usa el componente AccionesHistorialInventario para el funcionamiento de historial actividad inventario. -->
  </div>
  <p v-if="feedback" role="status">{{ feedback }}</p><p v-if="pending && !data" role="status">Consultando movimientos…</p><p v-else-if="error" role="alert">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></p>
  <section v-else class="inventory-list-panel inventory-history-table" :aria-label="listTitle">
   <h3 class="inventory-list-title">{{ listTitle }}</h3>
   <div class="history-search-row">
    <!-- Usa el componente BuscadorHistorialInventario para el funcionamiento de historial actividad inventario. -->
    <BuscadorHistorialInventario v-model="search" />
    <!-- Usa el componente AccionesHistorialInventario para el funcionamiento de historial actividad inventario. -->
    <AccionesHistorialInventario :disabled="busy||!records.length" @exportar="exportList" />
   </div>
   <div class="activity-table history-list-scroll" role="region" :aria-label="listTitle" tabindex="0">
    <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
    <table class="inventory-list-table inventory-list-red-header history-list-table" :class="{ 'activity-transfers-table': isTransfer }">
     <thead><tr>
      <th scope="col">Fecha</th><th scope="col" class="history-code-col">Referencia</th>
      <th scope="col">Responsable</th>
      <th scope="col" :class="{ 'activity-transfer-route': isTransfer }">{{ isTransfer ? 'Origen / destino' : 'Ubicación' }}</th>
      <th scope="col" class="history-code-col" :class="{ 'activity-loss-products': !isTransfer }">Productos</th><th scope="col" class="activity-value history-list-amount">Valor</th><th scope="col" class="activity-state">Estado</th>
     </tr></thead>
     <tbody v-preserve-table-scroll="page">
      <!-- Repite esta fila una vez por cada registro disponible. -->
      <tr v-for="r in visible" :key="r.kind+r.id" class="activity-record-row" @click="open(r)">
       <td><button type="button" class="activity-date-link" :aria-label="`Ver movimiento ${r.codigo}, ${date(r.fecha)}`" @click.stop="open(r)">{{ date(r.fecha) }}</button></td>
       <td class="history-code-col">{{ r.codigo }}</td>
       <td>{{ r.responsable }}</td>
       <td :class="{ 'activity-transfer-route': isTransfer }">
        <span>{{ r.origen }}</span>
        <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
        <template v-if="r.destino">
         <span class="activity-route-arrow" aria-hidden="true"></span>
         <span class="sr-only">Destino:</span>
         <span>{{ r.destino }}</span>
        </template>
       </td>
       <td class="history-code-col" :class="{ 'activity-loss-products': !isTransfer }">{{ r.productos }}</td>
       <td class="activity-value history-list-amount"><span :class="{ 'activity-amount': r.total!=null }">{{ listAmount(r.total) }}</span></td>
       <td class="activity-state" :title="r.estado">{{ listStatus(r.estado) }}</td>
      </tr>
      <tr v-if="!records.length"><td colspan="7">No hay movimientos registrados que coincidan con los filtros.</td></tr>
     </tbody>
    </table>
   </div>
   <!-- Usa el componente PaginacionSistema para el funcionamiento de historial actividad inventario. -->
   <PaginacionSistema v-if="pages>1" v-model="page" :pages="pages" :busy="pending" label="Paginación de movimientos" />
  </section>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="detailDialog" class="inventory-confirm-dialog receipt-history-dialog" aria-labelledby="activity-detail-title" @cancel.prevent="cerrarDetalle">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-modal-heading receipt-detail-heading">
    <div>
     <h2 id="activity-detail-title"><IconoAplicacion v-if="isTransfer" name="list" aria-hidden="true" />{{ detailTitle }}</h2>
     <p v-if="isTransfer">Consulta los datos registrados y los insumos de esta transferencia.</p>
    </div>
    <!-- Botón «Cerrar detalle del movimiento». Cierra los datos que corresponden a detalle. -->
    <button type="button" class="inventory-status-close receipt-detail-close" aria-label="Cerrar detalle del movimiento" @click="cerrarDetalle"><IconoAplicacion name="close" /></button>
   </header>
   <p v-if="detailLoading" role="status">Consultando detalle…</p>
   <p v-else-if="detailError" role="alert">{{ detailError }}</p>
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <template v-if="detail">
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="receipt-detail-data" aria-labelledby="activity-data-title">
     <div class="receipt-data-heading">
      <h3 id="activity-data-title">{{ isTransfer ? 'Datos de la transferencia' : 'Datos de la baja' }}</h3>
      <div class="receipt-export-actions receipt-export-desktop">
       <button v-for="item in detailActions" :key="item.id" type="button" :data-action="item.id"
        :disabled="busy" @click="exportDetail(item.id)">{{ !isTransfer && item.id==='pdf' ? 'Ver PDF' : item.label }}</button>
      </div>
     </div>
     <dl>
      <div><dt>Folio</dt><dd>{{ detail.record.codigo }}</dd></div>
      <div><dt>Responsable</dt><dd>{{ detail.record.responsable }}</dd></div>
      <div><dt>Sucursal</dt><dd>{{ session.sucursal.nombre }}</dd></div>
      <div><dt>Fecha y hora</dt><dd>{{ date(detail.record.fecha) }}</dd></div>
      <div><dt>{{ isTransfer ? 'Origen' : 'Ubicación' }}</dt><dd>{{ detail.record.origen }}</dd></div>
      <div v-if="detail.record.destino"><dt>{{ detail.record.kind==='salida' ? 'Destino previsto' : 'Destino' }}</dt><dd>{{ detail.record.destino }}</dd></div>
      <div><dt>Estado</dt><dd>{{ detail.record.estado }}</dd></div>
     </dl>
    </section>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="inventory-list-panel receipt-items-panel" aria-labelledby="activity-items-title">
     <h3 id="activity-items-title" class="inventory-list-title">{{ isTransfer ? 'Insumos transferidos' : 'Insumos dados de baja' }}</h3>
     <p v-if="detailPages>1" class="receipt-swipe-help">Desliza la tabla desde un extremo para cambiar de página.</p>
     <div ref="itemsScroll" class="receipt-items-scroll" role="region" aria-labelledby="activity-items-title" tabindex="0"
      @touchstart.passive="iniciarGesto" @touchend.passive="terminarGesto" @touchcancel.passive="cancelarGesto">
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="inventory-list-table inventory-list-red-header receipt-items-table activity-items-table">
       <thead><tr><th scope="col">Producto</th><th scope="col">Lote</th><th scope="col">{{ detail.record.kind==='traslado'?'Cantidad solicitada':'Cantidad' }}</th><th scope="col">Costo unitario</th><th scope="col">Subtotal</th><th scope="col">Motivo</th></tr></thead>
       <tbody v-preserve-table-scroll="detailPage"><tr v-for="(r,i) in detailRows" :key="i">
        <th scope="row">{{ r.nombre }}</th><td>{{ r.lote }}</td><td>{{ receiptQuantity(r.cantidad,r.unidad) }}</td>
        <td>{{ money(r.costo_unitario) }}</td><td>{{ money(r.subtotal) }}</td><td>{{ r.motivo || '—' }}</td>
       </tr></tbody>
      </table>
     </div>
     <!-- Usa el componente PaginacionSistema para el funcionamiento de historial actividad inventario. -->
     <PaginacionSistema v-if="detailPages>1" v-model="detailPage" :pages="detailPages" label="Páginas del detalle" />
    </section>
    <div class="receipt-items-total">
     <strong>Insumos: {{ detail.rows.length }}</strong>
     <strong>{{ detail.record.kind==='salida'?'Costo total de salida':'Valor de referencia' }}: {{ money(detail.record.total) }}</strong>
    </div>
    <div class="receipt-export-actions receipt-export-mobile">
     <button v-for="item in detailActions" :key="item.id" type="button" :data-action="item.id"
      :disabled="busy" @click="exportDetail(item.id)">{{ !isTransfer && item.id==='pdf' ? 'Ver PDF' : item.label }}</button>
    </div>
    <p v-if="detailFeedback" role="status">{{ detailFeedback }}</p>
   </template>
  </dialog>
  <dialog ref="pdfDialog" class="inventory-small-dialog activity-pdf-dialog" aria-labelledby="activity-pdf-title" @close="clearPdfPreview">
   <header class="inventory-modal-heading receipt-detail-heading">
    <h2 id="activity-pdf-title">PDF de la baja</h2>
    <button type="button" class="inventory-status-close" aria-label="Cerrar PDF" autofocus @click="pdfDialog.close()"><IconoAplicacion name="close" aria-hidden="true" /></button>
   </header>
   <object v-if="pdfUrl" :data="pdfUrl" type="application/pdf" aria-label="Vista previa del PDF de la baja">
    <a :href="pdfUrl" target="_blank" rel="noopener">Abrir PDF en otra pestaña</a>
   </object>
  </dialog>
 </section>
</template>
<style scoped>
.activity-pdf-dialog {
  width: min(100% - 24px, 960px);
}
.activity-pdf-dialog object {
  display: block;
  width: 100%;
  height: 70dvh;
  margin-top: 12px;
  border: 0;
}
.activity-table .inventory-list-table .activity-loss-products {
  text-align: center;
}
/* Ajusta el tamaño y el espacio de «nota». */
.activity-note {
  font-size: 12px;
  line-height: 1.5;
  opacity: .8;
}
.activity-date-link {
 min-height:44px;
 padding:0;
 border:0;
 background:transparent;
 color:inherit;
 font:inherit;
 text-align:start;
 text-decoration:underline;
 cursor:pointer;
}
.activity-record-row {
  cursor: pointer;
}
/* Ajusta el aspecto de «mesa». */
.activity-table td.activity-transfer-route {
  text-align: center;
}
.activity-transfers-table th.activity-transfer-route {
  text-align: center;
}
.inventory-history-table .activity-transfers-table .activity-value {
 text-align:end;
 padding-inline-end:4px;
}
.inventory-history-table .activity-transfers-table .activity-state {
 padding-inline-start:6px;
}
/* Ajusta el tamaño y el espacio de «mesa». */
.activity-transfers-table .activity-amount {
 white-space:nowrap;
 font-variant-numeric:tabular-nums;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width:1180px), (pointer:coarse) {
 /* Ajusta el tamaño y el espacio de «inventario · historial · mesa». */
 .inventory-history-table .activity-transfers-table th:first-child {
    width: 16%;
  }
 .inventory-history-table .activity-transfers-table th:nth-child(3) {
    width: 19%;
  }
 .inventory-history-table .activity-transfers-table th.activity-transfer-route {
    width: 28%;
  }
 .inventory-history-table .activity-transfers-table th.activity-value {
    width: 22%;
  }
 .inventory-history-table .activity-transfers-table th.activity-state {
    width: 15%;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (min-width:360px) {
 /* Ajusta el aspecto de «mesa». */
 .activity-transfers-table th.activity-transfer-route {
  white-space:nowrap;
  letter-spacing:-0.02em;
 }
}
.activity-route-arrow {
 position:relative;
 display:block;
 width:13.2px;
 height:7.2px;
 margin:5px auto;
 color:#ef1028;
}
.activity-route-arrow::before {
 content:'';
 position:absolute;
 inset:50% 1.2px auto 0;
 height:1.8px;
 background:currentColor;
 transform:translateY(-50%);
}
.activity-route-arrow::after {
 content:'';
 position:absolute;
 top:50%;
 right:1.2px;
 width:4.8px;
 height:4.8px;
 border:solid currentColor;
 border-width:1.8px 1.8px 0 0;
 transform:translateY(-50%) rotate(45deg);
}
 .receipt-items-scroll .activity-items-table {
  table-layout: fixed;
}
 .receipt-items-scroll .activity-items-table :is(th,td) {
  white-space: normal;
  overflow-wrap: anywhere;
}
 .activity-items-table thead th:nth-child(1) {
  width: 21%;
}
 .activity-items-table thead th:nth-child(2) {
  width: 19%;
}
 .activity-items-table thead th:nth-child(3) {
  width: 12%;
}
 .activity-items-table thead th:nth-child(4) {
  width: 14%;
}
 .activity-items-table thead th:nth-child(5) {
  width: 12%;
}
 .receipt-items-panel .activity-items-table tbody td:last-child {
  white-space: pre-line;
}
</style>
<style scoped src="~/assets/css/inventory-movement-detail.css"></style>
