<script setup>
import {inventoryTablePdf,inventoryTableXlsx,downloadStatus,printInventoryHtml} from '~/utils/inventoryStatusExport.client'
import {escapeHtml} from '~/utils/inventoryStatusReport'
import {receiptQuantity} from '~/utils/inventoryReceiptReport'
const props=defineProps({category:{type:String,required:true}})
const {session}=useAuth()
const {data,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario/actividad')
const search=ref(''),from=ref(''),to=ref(''),page=ref(1),detailPage=ref(1),detail=ref(null),detailError=ref(''),detailLoading=ref(false),detailDialog=ref(null),busy=ref(false),feedback=ref(''),detailFeedback=ref('')
const isTransfer=computed(()=>props.category==='transferidos')
const listTitle=computed(()=>isTransfer.value?'Últimas transferencias':'Últimas bajas')
const detailTitle=computed(()=>isTransfer.value?'Detalle de transferencia':'Detalle de baja')
const title=computed(()=>props.category==='transferidos'?'Inventarios transferidos':'Inventarios dados de baja')
const money=value=>value==null?'Sin costo registrado':new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL'}).format(value)
const listMoney=new Intl.NumberFormat('es-HN',{minimumFractionDigits:2,maximumFractionDigits:2})
const date=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase()
const records=computed(()=>(data.value?.records||[]).filter(r=>{
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(r.fecha))
 return r.category===props.category&&(!from.value||day>=from.value)&&(!to.value||day<=to.value)&&normalize([r.codigo,date(r.fecha),r.responsable,r.origen,r.destino,money(r.total),r.estado].join(' ')).includes(normalize(search.value))
}))
const pages=computed(()=>Math.max(1,Math.ceil(records.value.length/10)))
const visible=computed(()=>records.value.slice((page.value-1)*10,page.value*10))
const detailPages=computed(()=>Math.max(1,Math.ceil((detail.value?.rows.length||0)/15)))
const detailRows=computed(()=>(detail.value?.rows||[]).slice((detailPage.value-1)*15,detailPage.value*15))
const itemsScroll=ref(null)
let swipeStart=null
function startSwipe(event){
 swipeStart=null
 if(detailPages.value<=1 || event.touches.length!==1)return
 const touch=event.touches[0]
 const {scrollLeft,scrollWidth,clientWidth}=event.currentTarget
 swipeStart={id:touch.identifier,x:touch.clientX,y:touch.clientY,atStart:scrollLeft<=1,atEnd:scrollWidth-clientWidth-scrollLeft<=1}
}
function cancelSwipe(){swipeStart=null}
function finishSwipe(event){
 const start=swipeStart
 cancelSwipe()
 const touch=event.changedTouches[0]
 if(!start || event.touches.length || touch?.identifier!==start.id)return
 const dx=touch.clientX-start.x
 const dy=touch.clientY-start.y
 if(Math.abs(dx)<48 || Math.abs(dx)<1.5*Math.abs(dy))return
 if(dx<0 && start.atEnd && detailPage.value<detailPages.value)detailPage.value++
 if(dx>0 && start.atStart && detailPage.value>1)detailPage.value--
}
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
function closeDetail(){sequence++;detailLoading.value=false;detailDialog.value.close()}
const columns=['Referencia','Fecha y hora','Responsable','Origen','Destino','Productos','Valor (L)','Estado']
async function exportList(action){
 const rows=records.value.map(r=>[r.codigo,date(r.fecha),r.responsable,r.origen,r.destino||'—',r.productos,money(r.total),r.estado])
 const metadata=[`Sucursal: ${session.value.sucursal.nombre}`,`Desde: ${from.value||'Sin límite'} · Hasta: ${to.value||'Sin límite'}`,`${rows.length} registros · ${search.value||'Sin búsqueda'}`,'Los documentos SAL conservan el costo registrado; otros movimientos muestran el valor de referencia del lote.']
 await exportReport(action,{title:title.value,metadata,columns,rows,widths:[210,145,160,150,150,70,100,175],name:props.category==='transferidos'?'Inventario-transferido.pdf':'Inventario-bajas.pdf'},feedback)
}
async function exportDetail(action){
 const movement=detail.value
 if(!movement)return
 const r=movement.record
 const quantity=row=>`${Number(row.cantidad).toLocaleString('es-HN',{maximumFractionDigits:6})} ${row.unidad}`
 const rows=movement.rows.map(row=>[row.nombre+(row.motivo?` · ${row.motivo}`:''),row.lote,quantity(row),money(row.costo_unitario),money(row.subtotal)])
 rows.push([r.kind==='salida'?'Costo total de salida':'Valor de referencia','','','',money(r.total)])
 const metadata=[`Referencia: ${r.codigo}`,`Sucursal: ${session.value.sucursal.nombre}`,`Origen: ${r.origen}`,`Destino: ${r.destino||'—'}`,`Responsable: ${r.responsable}`,`Fecha y hora: ${date(r.fecha)}`,`Estado: ${r.estado}`,r.kind==='salida'?'Costo conservado al registrar la salida. El destino previsto no acredita ingreso.':'Valor de referencia calculado con el costo del lote.']
 await exportReport(action,{title:detailTitle.value,metadata,columns:['Insumo','Lote',r.kind==='traslado'?'Cantidad solicitada':'Cantidad','Costo unitario','Valor'],rows,widths:[240,330,150,140,140],name:`Movimiento-${r.codigo}.pdf`},detailFeedback)
}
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
  const file=await inventoryTablePdf({title,details:metadata,columns,records:rows,widths,footer:'FastRestaurant · Historial de inventario'})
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

function closeShareMenu(event){const menu=event.currentTarget.closest('details');if(menu){menu.open=false;if(event.type==='keydown')menu.querySelector('summary')?.focus()}}
function leaveShareMenu(event){if(!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false}
function dismissShareMenus(event){for(const menu of [detailDialog.value?.closest('.activity-history')].filter(Boolean).flatMap(root=>[...root.querySelectorAll('.share-dropdown[open]')])){if(!menu.contains(event.target))menu.open=false}}
onMounted(()=>document.addEventListener('pointerdown',dismissShareMenus))
onBeforeUnmount(()=>document.removeEventListener('pointerdown',dismissShareMenus))
await initialRead
</script>
<template>
 <section class="activity-history" :aria-label="title">
  <div class="history-toolbar">
   <div class="history-date-filters">
    <CalendarioVencimiento v-model="from" label="Desde" :max="to" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio />
    <CalendarioVencimiento v-model="to" label="Hasta" :min="from" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio />
    <button type="button" class="inventory-secondary-button" @click="search='';from='';to=''">Limpiar filtros</button>
   </div>
   <div class="history-export-actions">
    <button type="button" class="inventory-secondary-button" :disabled="busy||!records.length" @click="exportList('pdf')">Exportar PDF</button>
    <button type="button" class="inventory-secondary-button" :disabled="busy||!records.length" @click="exportList('print')">Imprimir</button>
    <details class="share-dropdown" @keydown.esc.prevent.stop="closeShareMenu" @focusout="leaveShareMenu">
     <summary class="inventory-primary-button">Compartir</summary>
     <div class="detail-share-options" @click="closeShareMenu">
      <button :disabled="busy||!records.length" @click="exportList('share')">Compartir PDF…</button>
      <button :disabled="busy||!records.length" @click="exportList('whatsapp')">WhatsApp · enviar listado</button>
     </div>
    </details>
   </div>
  </div>
  <p v-if="category==='bajas'" class="activity-note">Bajas registradas por merma, ajuste o consumo manual. Las salidas con destino previsto se consultan en Transferidos. El valor mostrado es una referencia del costo del lote.</p>
  <p v-if="feedback" role="status">{{ feedback }}</p><p v-if="pending && !data" role="status">Consultando movimientos…</p><p v-else-if="error" role="alert">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></p>
  <section v-else class="inventory-list-panel inventory-history-table" :aria-label="listTitle">
   <h3 class="inventory-list-title">{{ listTitle }}</h3>
   <label class="inventory-history-search">
    <span class="sr-only">Buscar en los movimientos</span>
    <input v-model="search" type="search" />
   </label>
   <div class="activity-table">
    <table class="inventory-list-table" :class="{ 'activity-transfers-table': isTransfer }">
     <thead><tr>
      <th scope="col">Fecha</th><th scope="col" class="history-code-col">Referencia</th>
      <th scope="col">Responsable</th>
      <th scope="col" :class="{ 'activity-transfer-route': isTransfer }">{{ isTransfer ? 'Origen / destino' : 'Ubicación' }}</th>
      <th scope="col" class="history-code-col">Productos</th><th scope="col" class="activity-value">Valor</th><th scope="col" class="activity-state">Estado</th>
     </tr></thead>
     <tbody>
      <tr v-for="r in visible" :key="r.kind+r.id" class="activity-record-row" @click="open(r)">
       <td><button type="button" class="activity-date-link" :aria-label="`Ver movimiento ${r.codigo}, ${date(r.fecha)}`" @click.stop="open(r)">{{ date(r.fecha) }}</button></td>
       <td class="history-code-col">{{ r.codigo }}</td>
       <td>{{ r.responsable }}</td>
       <td :class="{ 'activity-transfer-route': isTransfer }">
        <span>{{ r.origen }}</span>
        <template v-if="r.destino">
         <span class="activity-route-arrow" aria-hidden="true"></span>
         <span class="sr-only">Destino:</span>
         <span>{{ r.destino }}</span>
        </template>
       </td>
       <td class="history-code-col">{{ r.productos }}</td>
       <td class="activity-value"><span v-if="r.total!=null" class="activity-amount">L {{ listMoney.format(r.total) }}</span><span v-else>Sin costo</span></td>
       <td class="activity-state" :title="r.estado"><span v-if="r.estado === 'Destino previsto · sin ingreso automático'">Destino previsto</span><template v-else>{{ r.estado }}</template></td>
      </tr>
      <tr v-if="!records.length"><td colspan="7">No hay movimientos registrados que coincidan con los filtros.</td></tr>
     </tbody>
    </table>
   </div>
   <PaginacionSistema v-if="pages>1" v-model="page" :pages="pages" :busy="pending" label="Paginación de movimientos" />
  </section>
  <dialog ref="detailDialog" class="inventory-confirm-dialog activity-detail" aria-labelledby="activity-detail-title" @cancel.prevent="closeDetail">
   <header class="inventory-modal-heading">
    <h2 id="activity-detail-title"><IconoAplicacion name="list" />{{ detailTitle }}</h2>
    <button type="button" class="inventory-status-close" aria-label="Cerrar detalle del movimiento" @click="closeDetail"><IconoAplicacion name="close" /></button>
   </header>
   <p v-if="detailLoading" role="status">Consultando detalle…</p>
   <p v-else-if="detailError" role="alert">{{ detailError }}</p>
   <template v-if="detail">
    <section class="activity-detail-data">
     <h3>Datos del movimiento</h3>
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
    <section class="inventory-list-panel" aria-labelledby="activity-items-title">
     <h3 id="activity-items-title" class="inventory-list-title">{{ isTransfer ? 'Insumos transferidos' : 'Insumos dados de baja' }}</h3>
     <div ref="itemsScroll" class="activity-items-scroll" role="region" aria-labelledby="activity-items-title" tabindex="0"
      @touchstart.passive="startSwipe" @touchend.passive="finishSwipe" @touchcancel.passive="cancelSwipe">
      <table class="inventory-list-table">
       <thead><tr><th scope="col">Producto</th><th scope="col">Lote</th><th scope="col">{{ detail.record.kind==='traslado'?'Cantidad solicitada':'Cantidad' }}</th><th scope="col">Costo unitario</th><th scope="col">Subtotal</th><th scope="col">Motivo</th></tr></thead>
       <tbody><tr v-for="(r,i) in detailRows" :key="i">
        <th scope="row">{{ r.nombre }}</th><td>{{ r.lote }}</td><td>{{ receiptQuantity(r.cantidad,r.unidad) }}</td>
        <td>{{ money(r.costo_unitario) }}</td><td>{{ money(r.subtotal) }}</td><td>{{ r.motivo || '—' }}</td>
       </tr></tbody>
      </table>
     </div>
     <PaginacionSistema v-if="detailPages>1" v-model="detailPage" :pages="detailPages" label="Páginas del detalle" />
    </section>
    <div class="activity-total">
     <strong>Insumos: {{ detail.rows.length }}</strong>
     <strong>{{ detail.record.kind==='salida'?'Costo total de salida':'Valor de referencia' }}: {{ money(detail.record.total) }}</strong>
    </div>
    <div class="detail-actions">
     <button type="button" class="inventory-secondary-button" :disabled="busy" @click="exportDetail('pdf')">Generar PDF</button>
     <button type="button" class="inventory-secondary-button" :disabled="busy" @click="exportDetail('print')">Imprimir</button>
     <button type="button" class="inventory-secondary-button" :disabled="busy" @click="exportDetail('xlsx')">Exportar Excel</button>
     <button type="button" class="inventory-primary-button" :disabled="busy" @click="exportDetail('share')">Compartir</button>
    </div>
    <p v-if="detailFeedback" role="status">{{ detailFeedback }}</p>
   </template>
  </dialog>
 </section>
</template>
<style scoped>
.activity-note { font-size:12px; line-height:1.5; opacity:.8; }
.activity-history .inventory-history-search { width:100%; max-width:none; margin:0 0 8px; }
.activity-history .inventory-history-search input {
 min-height:44px;
 background:transparent;
 color:inherit;
 border-color:var(--border-color,var(--border,#d9e3f1));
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
.activity-record-row { cursor:pointer; }
.activity-table td.activity-transfer-route { text-align:center; }
.activity-transfers-table th.activity-transfer-route { text-align:center; }
.inventory-history-table .activity-transfers-table .activity-value {
 text-align:end;
 padding-inline-end:4px;
}
.inventory-history-table .activity-transfers-table .activity-state {
 padding-inline-start:6px;
}
.activity-transfers-table .activity-amount {
 white-space:nowrap;
 font-variant-numeric:tabular-nums;
}
@media (max-width:1180px), (pointer:coarse) {
 .inventory-history-table .activity-transfers-table th:first-child { width:16%; }
 .inventory-history-table .activity-transfers-table th:nth-child(3) { width:19%; }
 .inventory-history-table .activity-transfers-table th.activity-transfer-route { width:28%; }
 .inventory-history-table .activity-transfers-table th.activity-value { width:22%; }
 .inventory-history-table .activity-transfers-table th.activity-state { width:15%; }
}
@media (min-width:360px) {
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
.activity-detail { width:min(1100px,calc(100% - 24px)); max-height:90dvh; overflow:auto; overscroll-behavior:contain; }
.activity-detail header { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:12px; }
.activity-detail header h2 { display:flex; align-items:center; gap:8px; margin:0; }
.activity-detail header svg { width:20px; height:20px; flex:none; }
.activity-detail header h2 svg { color:#ef1028; }
.activity-detail header button { flex:none; min-width:44px; min-height:44px; }
.activity-detail-data { padding:clamp(12px,2vw,20px); border:1px solid #8794ad55; border-radius:12px; margin-bottom:20px; }
.activity-detail-data h3 { margin:0 0 12px; }
.activity-detail-data dl { display:grid; gap:8px; margin:0; font-size:13px; }
.activity-detail-data dl > div { display:flex; flex-wrap:wrap; gap:4px 8px; }
.activity-detail-data dt { font-weight:700; }
.activity-detail-data dd { margin:0; min-width:0; overflow-wrap:anywhere; }
.activity-items-scroll { overflow-x:auto; overscroll-behavior-inline:contain; }
.activity-items-scroll table { width:max-content; min-width:100%; table-layout:auto; }
.activity-items-scroll :is(th,td) { white-space:nowrap; padding-inline:8px; }
.activity-total { display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px 12px; margin-top:10px; padding:10px 12px; border-radius:8px; background:#7c91b415; }
.detail-actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-top:10px; }
.detail-actions button { min-height:44px; }
@media (max-width:780px), (pointer:coarse) {
 .detail-actions { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; }
 .detail-actions button { min-width:0; padding:5px 2px; font-size:.75rem; line-height:1.2; overflow-wrap:anywhere; }
}
.share-dropdown{position:relative;flex:none}.share-dropdown summary{list-style:none;cursor:pointer}.share-dropdown summary::-webkit-details-marker{display:none}.detail-share-options{position:absolute;top:calc(100% + 6px);right:0;z-index:20;display:grid;width:max-content;min-width:190px;max-width:calc(100vw - 48px);padding:5px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#172238;box-shadow:0 8px 24px #10182726}.detail-share-options button{display:block;width:100%;min-height:40px;margin:0;padding:10px 12px;border:0;border-radius:5px;background:transparent;color:inherit;text-align:left;font:inherit;font-size:13px;cursor:pointer}.detail-share-options button:hover,.detail-share-options button:focus-visible{background:#ed172712;color:#ed1727}.detail-share-options button:disabled{opacity:.5;cursor:default}:global(html[data-theme=dark] .detail-share-options){background:#282c39;color:#e6edf8;border-color:#43516a}
</style>
