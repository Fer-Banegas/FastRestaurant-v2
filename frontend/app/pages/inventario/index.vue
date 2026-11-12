<script setup>
import HistorialActividadInventario from '~/components/inventario/HistorialActividadInventario.vue'
import SalidaMateriaPrima from '~/components/inventario/SalidaMateriaPrima.vue'
import AvisoStockMinimo from '~/components/inventario/AvisoStockMinimo.vue'
import ListadoEstadoInventario from '~/components/inventario/ListadoEstadoInventario.vue'
import GestionUbicacionesInventario from '~/components/inventario/GestionUbicacionesInventario.vue'
import {inventoryTablePdf,downloadStatus,downloadReceiptPdf,inventoryTableXlsx,printInventoryHtml} from '~/utils/inventoryStatusExport.client'
import {receiptColumns,receiptReport,receiptPrintHtml} from '~/utils/inventoryReceiptReport'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
definePageMeta({middleware:['auth','inventory-read'],scrollToTop:(to,from)=>!(from.path==='/inventario/insumos'&&from.query.editar)})
useHead({title:'Inventario | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {data,pending,error,refresh}=useInventoryRead('/api/inventario')
const {data:expiry,pending:expiryPending,error:expiryError,refresh:refreshExpiry}=useInventoryRead('/api/inventario/insumos/vencimientos')
const expiryDialog=ref(null), horizon=ref(14)
const expiringLots=computed(()=>(expiry.value?.lots ?? []).filter(lot=>lot.dias<=horizon.value))
function openExpiry(){
 expiryDialog.value.showModal()
 refreshExpiry({preserveData:true})
}
const refreshing=computed(()=>pending.value||historyPending.value||expiryPending.value)
const search=ref(''),locationsDialog=ref(null),entryDialog=ref(null),entryMounted=ref(false),entryKey=ref(0),entryBusy=ref(false),entryLocation=ref(''),entrySaved=ref(false),lowDialog=ref(null),lowLocation=ref('')
const {data:history,pending:historyPending,error:historyError,refresh:refreshHistory}=useInventoryRead('/api/inventario/recepciones')
const route=useRoute()
const supplyReturn=useState('supply-edit-return',()=>null)
const minimumDialog=ref(null),minimumRows=ref([]),minimumLoading=ref(false),minimumError=ref('')
const canEditMinimum=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
let minimumRequest=0
async function openMinimumList(){
 const request=++minimumRequest
 minimumDialog.value.showModal()
 minimumLoading.value=true;minimumError.value=''
 try{
  const results=await Promise.all(allLocations.value.map(async location=>{
   const result=await $fetch(`/api/inventario/ubicaciones/${encodeURIComponent(location.id)}`)
   return result.products.filter(product=>product.estado==='sin_minimo').map(product=>({...product,locationId:location.id,locationName:location.name}))
  }))
  if(request===minimumRequest)minimumRows.value=results.flat()
 }catch{if(request===minimumRequest)minimumError.value='No se pudo consultar el listado. Intenta nuevamente.'}
 finally{if(request===minimumRequest)minimumLoading.value=false}
}
function editMissingMinimum(product){
 supplyReturn.value={path:route.fullPath,minimumList:true,snapshot:data.value,minimumRows:minimumRows.value,search:search.value,locationPages:{...locationPage},historySearch:historySearch.value,historyPage:historyPage.value,scrollY:window.scrollY}
 navigateTo({path:'/inventario/insumos',query:{editar:product.id,campo:'minimo'}})
}
const minimumOrigin=supplyReturn.value
if(minimumOrigin?.returning&&minimumOrigin.minimumList&&minimumOrigin.path===route.fullPath){
 data.value=minimumOrigin.snapshot
 minimumRows.value=minimumOrigin.minimumRows||[]
}
onMounted(async()=>{
 if(!minimumOrigin?.returning||!minimumOrigin.minimumList||minimumOrigin.path!==route.fullPath)return
 search.value=minimumOrigin.search||''
 historySearch.value=minimumOrigin.historySearch||''
 await nextTick()
 Object.assign(locationPage,minimumOrigin.locationPages)
 historyPage.value=minimumOrigin.historyPage||1
 window.scrollTo({top:minimumOrigin.scrollY||0,behavior:'instant'})
 await openMinimumList()
 supplyReturn.value=null
})
onBeforeUnmount(()=>minimumRequest++)
const outgoingForm=ref(null)
const canRegisterOutgoing=computed(()=>session.value?.permisos.includes('inventario.salidas.registrar'))
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const entryForm=ref(null)
const statusList=ref(null),locationManager=ref(null)
const canManageLocations=computed(()=>session.value?.permisos.includes('inventario.ubicaciones.gestionar'))
const receiptDialog=ref(null)
const receiptDetail=ref(null)
const receiptError=ref('')
const receiptExportError=ref('')
const generatingReceiptPdf=ref(false)
const receiptPage=ref(1)
const receiptPageSize=10
const receiptRows=computed(()=>receiptDetail.value?.rows||[])
const receiptPages=computed(()=>Math.max(1,Math.ceil(receiptRows.value.length/receiptPageSize)))
const visibleReceiptRows=computed(()=>receiptRows.value.slice((receiptPage.value-1)*receiptPageSize,receiptPage.value*receiptPageSize))
const currentReceiptReport=computed(()=>receiptDetail.value
 ? receiptReport(receiptDetail.value,session.value.sucursal.nombre,receiptDate)
 : null)
const receiptMetadata=computed(()=>currentReceiptReport.value?.metadata||[])
async function exportReceipt(format){
 receiptExportError.value=''
 const report=currentReceiptReport.value
 const {title,records,metadata}=report
 try{
  const code=receiptDetail.value.receipt.codigo.replace(/[^a-z0-9_-]/gi,'-')
  if(format==='pdf'){
   generatingReceiptPdf.value=true
   await downloadReceiptPdf(report,code)
   return
  }
  if(format==='xlsx'){
   const file=inventoryTableXlsx([['FastRestaurant — '+title],...metadata],receiptColumns,records)
   downloadStatus(file,`FastRestaurant-${code}.xlsx`)
   return
  }
  printInventoryHtml(receiptPrintHtml(report))
 }catch{
  receiptExportError.value='No se pudo preparar el reporte. Intenta nuevamente.'
 }finally{
  if(format==='pdf')generatingReceiptPdf.value=false
 }
}
let receiptRequest=0
async function viewReceipt(id){
 const request=++receiptRequest
 receiptDetail.value=null
 receiptError.value=''
 receiptExportError.value=''
 receiptPage.value=1
 receiptDialog.value.showModal()
 try{
  const detail=await $fetch(`/api/inventario/recepciones/${id}`)
  if(request===receiptRequest)receiptDetail.value=detail
 }catch{
  if(request===receiptRequest)receiptError.value='No se pudo consultar la recepción.'
 }
}
const activityTab=ref('ingresados')
const activityTabs=[{id:'ingresados',label:'Ingresados'},{id:'transferidos',label:'Transferidos'},{id:'bajas',label:'Dadas de baja'}]
function moveActivityTab(event,index){const keys={ArrowRight:1,ArrowLeft:-1};let next;if(event.key in keys)next=(index+keys[event.key]+activityTabs.length)%activityTabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=activityTabs.length-1;else return;event.preventDefault();activityTab.value=activityTabs[next].id;event.currentTarget.parentElement.querySelectorAll('[role=tab]')[next].focus()}
const historyDialog=ref(null)
const historyOpen=ref(false)
async function showHistory(){historyOpen.value=true;await nextTick();historyDialog.value?.focus({preventScroll:true})}
function closeHistory(){historyOpen.value=false}
const historyFrom=ref(''),historyTo=ref(''),historyExportError=ref(''),historyExportBusy=ref(false)
const historySearch=ref('')
const historyPage=ref(1)
const historyTable=ref(null)
const historyTableHeight=ref(0)
async function changeHistoryPage(page){
 const scrollRoot=historyOpen.value?historyDialog.value:document.scrollingElement
 const scrollTop=scrollRoot?.scrollTop
 const table=historyTable.value
 if(table){
  // Reserva el espacio antes de que Vue sustituya las filas de la primera página.
  const height=Math.max(historyTableHeight.value,table.offsetHeight)
  table.style.minHeight=height+'px'
  historyTableHeight.value=height
 }
 historyPage.value=page
 await nextTick()
 if(scrollRoot&&scrollRoot.scrollTop!==scrollTop)scrollRoot.scrollTop=scrollTop
}
async function exportHistory(action){
 if(historyExportBusy.value)return
 historyExportError.value='';historyExportBusy.value=true
 const title='Últimos inventarios ingresados',columns=['Recepción','Fecha y hora','Responsable','Ubicaciones','Productos','Total recibido','Estado']
 const records=recentReceipts.value.map(r=>[r.codigo,receiptDate(r.recibido_en),r.responsable,r.ubicaciones||'Sin detalle',r.productos,money(r.total),r.estado])
 const details=[`Sucursal: ${session.value.sucursal.nombre}`,`Desde: ${historyFrom.value||'Sin límite'} · Hasta: ${historyTo.value||'Sin límite'}`,`Búsqueda: ${historySearch.value||'Todas'} · ${records.length} recepciones`]
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 try{
 if(action==='whatsapp'){window.open('https://wa.me/?text='+encodeURIComponent([title,...details,...records.map(r=>r.join(' · '))].join('\n')),'_blank','noopener,noreferrer');return}
 if(action==='print'){printInventoryHtml(`<html lang="es"><meta charset="utf-8"><style>@page{size:A4 portrait;margin:14mm}body{font:11px Arial}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px;overflow-wrap:anywhere}thead{display:table-header-group}</style><h1>${title}</h1>${details.map(d=>`<p>${escape(d)}</p>`).join('')}<table><thead><tr>${columns.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${records.map(r=>`<tr>${r.map(c=>`<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></html>`);return}
 const blob=await inventoryTablePdf({title,details,columns,records,widths:[230,150,170,160,70,130,100],footer:'FastRestaurant · Historial de recepciones'})
 if(action==='share'&&navigator.canShare?.({files:[new File([blob],'Ingresos-inventario.pdf',{type:'application/pdf'})]})){await navigator.share({title,files:[new File([blob],'Ingresos-inventario.pdf',{type:'application/pdf'})]});return}
 downloadStatus(blob,'Ingresos-inventario.pdf')
 if(action==='share')historyExportError.value='PDF descargado. Puedes adjuntarlo manualmente en WhatsApp u otra aplicación.'
 }catch(e){if(e.name!=='AbortError')historyExportError.value='No se pudo preparar el reporte. Vuelve a intentar.'}finally{historyExportBusy.value=false}
}
const historyPages=computed(()=>Math.max(1,Math.ceil(recentReceipts.value.length/10)))
const visibleReceipts=computed(()=>recentReceipts.value.slice((historyPage.value-1)*10,historyPage.value*10))
watch([historySearch,historyFrom,historyTo],()=>{historyPage.value=1;historyTableHeight.value=0})
const recentReceipts=computed(()=>(history.value?.receipts||[]).filter(r=>{const day=new Intl.DateTimeFormat('sv-SE',{timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(r.recibido_en));return (!historyFrom.value||day>=historyFrom.value)&&(!historyTo.value||day<=historyTo.value)}).filter(r=>normalize([r.codigo,r.responsable,r.ubicaciones,r.documento_proveedor,r.estado,r.total].join(' ')).includes(normalize(historySearch.value.trim()))))
watch(historyPages,n=>{historyPage.value=Math.min(historyPage.value,n)})
const money=value=>new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL'}).format(value)
const calendarDate=new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeZone:'UTC'})
const receiptDate=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
async function openEntry(id=''){if(entrySaved.value||entryLocation.value!==id){entryKey.value++;entrySaved.value=false}entryLocation.value=id;entryMounted.value=true;await nextTick();entryDialog.value.showModal()}
function closeEntry(){if(!entryBusy.value&&entryForm.value?.requestClose()!==false)entryDialog.value.close()}
function registered(){entrySaved.value=true;updateAll()}
async function updateAll(){await Promise.all([refresh({preserveData:true}),refreshHistory({preserveData:true}),refreshExpiry({preserveData:true})])}

const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const allLocations=computed(()=>(data.value?.locations??[]).map(inventoryLocationPresentation))
const locations=computed(()=>allLocations.value)
const storageModes=[
 {id:'bruto',title:'Almacenamiento en bruto'},
 {id:'porcionado',title:'Almacenamiento porcionado'},
 {id:'mixto',title:'Almacenamiento híbrido'}
]
const locationsPerPage=6
const locationPage=reactive({bruto:1,porcionado:1,mixto:1})
const locationSections=computed(()=>storageModes.map(mode=>{
 const items=locations.value.filter(location=>location.modalidad_stock===mode.id)
 const pages=Math.max(1,Math.ceil(items.length/locationsPerPage))
 const start=(Math.min(locationPage[mode.id],pages)-1)*locationsPerPage
 return {...mode,total:items.length,pages,visible:items.slice(start,start+locationsPerPage)}
}))
watch(search,()=>{
 for(const {id} of storageModes)locationPage[id]=1
})
watch(locationSections,sections=>{
 for(const {id,pages} of sections)locationPage[id]=Math.min(locationPage[id],pages)
})

const metrics=computed(()=>{const s=data.value?.summary;return [
 {name:'Stock normal',value:s?.normal,description:'Disponible superior al mínimo',tone:'green',icon:'stock-check',state:'normal'},
 {name:'Stock bajo',value:s?.bajo,description:'Disponible positivo hasta el mínimo',tone:'amber',icon:'stock-low',state:'bajo'},
 {name:'Sin stock',value:s?.sin_stock,description:'Sin cantidad disponible',tone:'red',icon:'stock-empty',state:'sin_stock'}]})
</script>
<template>
 <EstructuraSistema v-if="session" :show-search="false" view="inventario">
  <main v-show="!historyOpen" class="inventory-main inventory-home" :aria-busy="pending">
   <header class="inventory-page-heading"><div><div class="inventory-title-row"><h1>Inventario</h1><button class="inventory-secondary-button inventory-refresh-button" :disabled="refreshing" :aria-busy="refreshing" :aria-label="refreshing?'Actualizando inventario':'Actualizar inventario'" @click="updateAll"><IconoAplicacion name="refresh" :class="{'is-refreshing':refreshing}" /></button></div><p>Resumen de existencias de {{ session.sucursal.nombre }}.</p></div></header>
   <p v-if="pending && !data" role="status" class="management-feedback">Consultando inventario…</p><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <template v-if="data">
    <section class="inventory-stat-grid" aria-label="Indicadores de inventario de la sucursal"><article v-for="m in metrics" :key="m.name" class="inventory-stat-card" role="button" tabindex="0" @click="statusList.open(m.state)" @keydown.enter="statusList.open(m.state)" @keydown.space.prevent="statusList.open(m.state)"><span :class="['inventory-stat-icon',m.tone]"><IconoAplicacion :name="m.icon" /></span><div><h2>{{ m.name }}</h2><strong>{{ m.value }} <span class="inventory-items-label">ítems</span></strong></div></article>
     <button type="button" class="inventory-stat-card inventory-expiry-card" title="Productos a vencer" :aria-label="`Productos a vencer: ${expiry ? expiringLots.length : 'sin datos'}`" @click="openExpiry">
      <span class="inventory-stat-icon amber"><IconoAplicacion name="clock" /></span>
      <div><h2>Productos a vencer</h2><strong>{{ expiry ? expiringLots.length : '—' }} <span v-if="expiry" class="inventory-items-label">{{ expiringLots.length===1 ? 'ítem' : 'ítems' }}</span></strong></div>
     </button>
    </section>
    <AvisoStockMinimo :count="Number(data.summary.sin_minimo||0)" interactive count-link @filter="openMinimumList" /><section class="inventory-storage-panel"><header class="inventory-storage-heading inventory-locations-heading"><div class="inventory-storage-heading-copy"><h2 class="inventory-storage-title"><IconoAplicacion name="fridge" class="inventory-storage-fridge" /><span>Ubicaciones de almacenamiento</span></h2><p>Insumos y disponibilidad por modalidad de almacenamiento.</p></div><div class="inventory-location-actions"><button type="button" class="inventory-secondary-button" aria-label="Últimos ingresos" title="Últimos ingresos" @click="showHistory"><IconoAplicacion name="list" /><span>Últimos ingresos</span></button><button v-if="canManageLocations" type="button" class="inventory-secondary-button inventory-manage-locations" aria-label="Gestionar ubicaciones" title="Gestionar ubicaciones" @click="locationManager.open()"><IconoAplicacion name="settings" /><span>Gestionar ubicaciones</span></button></div></header>
     <section v-for="section in locationSections.filter(group=>group.total)" :key="section.id" class="inventory-location-section" :aria-labelledby="'storage-mode-'+section.id">
      <h3 :id="'storage-mode-'+section.id">{{ section.title }}</h3>
      <div class="inventory-location-grid">
      <article v-for="location in section.visible" :key="location.id" class="inventory-location-card"><header><span :class="['inventory-location-icon',location.tone]"><IconoAplicacion :name="location.icon" /></span><div class="inventory-location-heading-copy"><div class="location-name-state"><h3>{{ location.name }}</h3><span class="inventory-active-tag" :class="{'location-inactive':location.activa===false}">{{ location.activa===false?'Inactivo':'Activo' }}</span></div><p>{{ location.total }} insumos en esta ubicación</p><p class="inventory-location-mode"><strong>Modalidad:</strong> {{ {bruto:'En bruto',porcionado:'Porcionado',mixto:'Híbrida'}[location.modalidad_stock] || 'Sin modalidad definida' }}</p></div><div class="location-card-controls"><button v-if="canManageLocations" type="button" class="inventory-secondary-button location-config-button" :aria-label="`Configurar ${location.name}`" title="Configurar ubicación" @click="locationManager.open(location.id)"><IconoAplicacion name="settings" /></button></div></header><div class="location-stock-heading"><h4>Insumos con stock normal</h4><AvisoStockMinimo :count="Number(location.sin_minimo||0)" compact /></div><div class="inventory-capacity-row"><div class="inventory-capacity-bar" role="progressbar" :aria-label="`Productos con stock normal en ${location.name}`" :aria-valuenow="location.percent" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`${location.normal} de ${location.total} productos con stock normal`"><span :class="location.tone" :style="{width:location.percent+'%'}" /></div><strong>{{ location.percent }}%</strong></div><p class="inventory-capacity-description">{{ location.normal }} de {{ location.total }} insumos con stock normal. La barra depende del stock mínimo, no de la capacidad física.</p><div class="inventory-location-totals"><button @click="statusList.open('normal',location.id)"><span>Stock normal</span><strong>{{ location.normal }}</strong></button><button @click="statusList.open('bajo',location.id)"><span>Stock bajo</span><strong class="inventory-amber-text">{{ location.bajo }}</strong></button><button @click="statusList.open('sin_stock',location.id)"><span>Sin stock</span><strong class="inventory-red-text">{{ location.sin_stock }}</strong></button></div><footer class="inventory-zone-actions" :class="{'has-receive':canReceive,'has-transfer':location.modalidad_stock==='bruto'&&canRegisterOutgoing}">
       <NuxtLink class="inventory-secondary-button inventory-location-details" :to="`/inventario/ubicaciones/${location.id}`" :aria-label="`Ver detalles de ${location.name}`"><IconoAplicacion name="eye" aria-hidden="true" /><span>Ver detalles</span></NuxtLink>
       <NuxtLink v-if="canReceive" class="inventory-primary-button" :aria-label="`Ingresar inventario en ${location.name}`" :to="{path:'/inventario/cargar-zona',query:{ubicacion:location.id}}"><IconoAplicacion name="plus" aria-hidden="true" /><span>Ingresar inventario</span></NuxtLink>
       <NuxtLink class="inventory-secondary-button location-discount-button" :to="{path:'/inventario/descontar',query:{ubicacion:location.id}}" :aria-label="`Descontar inventario de ${location.name}`"><IconoAplicacion name="minus" aria-hidden="true" /><span>Descontar inventario</span></NuxtLink>
       <button v-if="location.modalidad_stock==='bruto'&&canRegisterOutgoing" type="button" class="inventory-secondary-button" :disabled="location.activa===false" @click="outgoingForm.open(location.id)"><IconoAplicacion name="arrow" aria-hidden="true" /><span>Transferir inventario</span></button>
      </footer></article>
      </div>
      <PaginacionSistema v-if="section.pages>1" class="inventory-location-pagination" v-model="locationPage[section.id]" :pages="section.pages" :label="'Paginación de '+section.title.toLowerCase()" />
     </section>

     <button v-if="!allLocations.length && canManageLocations" class="inventory-primary-button" @click="locationManager.open()">Agregar primera ubicación</button>
     <p class="inventory-preview-note">Disponible: saldo menos reservado, excluyendo lotes bloqueados o vencidos. No se suman cantidades de unidades diferentes.</p>
    </section>
   </template>

  </main>
  <main v-show="historyOpen" class="inventory-main inventory-history-main"><section ref="historyDialog" tabindex="-1" class="inventory-status-dialog inventory-history-browser" aria-labelledby="inventory-history-title">
   <section class="inventory-storage-panel inventory-history-panel"><header class="inventory-storage-heading"><div><h2 id="inventory-history-title">Historial de inventario</h2><p>Ingresos, transferencias y bajas de esta sucursal · 10 por página.</p></div><button type="button" class="inventory-secondary-button history-back-button" @click="closeHistory">Volver al inventario</button></header>
    <div class="inventory-activity-tabs" role="tablist" aria-label="Categorías del historial"><button v-for="(item,index) in activityTabs" :id="'inventory-tab-'+item.id" :key="item.id" type="button" role="tab" :aria-selected="activityTab===item.id" :aria-controls="'inventory-panel-'+item.id" :tabindex="activityTab===item.id?0:-1" @click="activityTab=item.id" @keydown="moveActivityTab($event,index)">{{ item.label }}</button></div>
    <div :id="'inventory-panel-'+activityTab" role="tabpanel" :aria-labelledby="'inventory-tab-'+activityTab">
    <template v-if="activityTab==='ingresados'">
    <div class="history-toolbar"><label class="inventory-history-search"><input aria-label="Buscar folio, responsable, ubicación" v-model="historySearch" type="search" placeholder="Buscar folio, responsable, ubicación…" /></label><label>Desde<input v-model="historyFrom" type="date" :max="historyTo||undefined" /></label><label>Hasta<input v-model="historyTo" type="date" :min="historyFrom||undefined" /></label><button class="inventory-secondary-button" @click="historyFrom='';historyTo=''">Limpiar fechas</button><button class="inventory-secondary-button" :disabled="historyExportBusy||!recentReceipts.length" @click="exportHistory('pdf')">Exportar PDF</button><button class="inventory-secondary-button" :disabled="historyExportBusy||!recentReceipts.length" @click="exportHistory('print')">Imprimir</button><details><summary class="inventory-secondary-button">Compartir</summary><button class="inventory-secondary-button" :disabled="historyExportBusy||!recentReceipts.length" @click="exportHistory('share')">Compartir PDF…</button><button class="inventory-secondary-button" :disabled="historyExportBusy||!recentReceipts.length" @click="exportHistory('whatsapp')">WhatsApp · enviar listado</button></details></div><p v-if="historyExportError" role="status">{{ historyExportError }}</p>
    <p v-if="historyPending && !history" role="status">Consultando historial…</p><p v-else-if="historyError" role="alert">{{ historyError }} <button class="inventory-secondary-button" @click="refreshHistory">Reintentar</button></p>
    <div v-else ref="historyTable" class="management-table inventory-history-table" :style="{minHeight:historyTableHeight ? historyTableHeight+'px' : undefined}"><table><thead><tr><th>Recepción</th><th>Fecha y hora</th><th>Responsable</th><th>Ubicaciones</th><th>Productos</th><th>Total recibido</th><th>Estado</th><th>Ver</th></tr></thead><tbody :key="historyPage" class="inventory-history-rows"><tr v-for="r in visibleReceipts" :key="r.id"><td data-label="Recepción">{{ r.codigo }}<small v-if="r.documento_proveedor">{{ r.documento_proveedor }}</small></td><td data-label="Fecha y hora">{{ receiptDate(r.recibido_en) }}</td><td data-label="Responsable">{{ r.responsable }}</td><td data-label="Ubicaciones">{{ r.ubicaciones||'Sin detalle' }}</td><td data-label="Productos">{{ r.productos }}</td><td data-label="Total recibido">{{ money(r.total) }}</td><td data-label="Estado"><span class="management-tag">{{ {confirmada:'Confirmada',borrador:'Borrador',cancelada:'Cancelada'}[r.estado]||r.estado }}</span></td><td data-label="Ver"><button type="button" class="inventory-secondary-button inventory-receipt-view" :aria-label="`Ver recepción ${r.codigo}`" @click="viewReceipt(r.id)"><IconoAplicacion name="eye" /></button></td></tr></tbody></table><p v-if="!recentReceipts.length" class="inventory-preview-note">{{ historySearch?'No hay coincidencias.':'Todavía no hay recepciones registradas en esta sucursal.' }}</p></div>
    <PaginacionSistema v-if="historyPages>1" :model-value="historyPage" @update:model-value="changeHistoryPage" :pages="historyPages" label="Paginación del historial">{{ recentReceipts.length }} recepciones</PaginacionSistema>
    </template><HistorialActividadInventario v-show="activityTab!=='ingresados'" :category="activityTab" />
    </div>
   </section>
  </section></main>
  <GestionUbicacionesInventario v-if="canManageLocations" ref="locationManager" @changed="updateAll" @receive="openEntry" />
 <dialog ref="expiryDialog" class="inventory-status-dialog inventory-status-report inventory-expiry-dialog" aria-labelledby="expiry-title">
  <header class="inventory-dialog-heading">
   <div><h2 id="expiry-title">Productos próximos a vencer</h2><p class="inventory-status-description">Lotes con existencias en la sucursal, ordenados por fecha de vencimiento.</p></div>
   <button class="inventory-status-close" aria-label="Cerrar vencimientos" @click="expiryDialog.close()">×</button>
  </header>
  <label class="expiry-filter">Anticipación
   <select v-model.number="horizon"><option :value="7">7 días</option><option :value="14">14 días</option></select>
  </label>
  <p v-if="expiryPending&&!expiry" role="status">Consultando vencimientos…</p>
  <p v-else-if="expiryError" role="alert">{{ expiryError }} <button class="inventory-secondary-button" @click="refreshExpiry()">Reintentar</button></p>
  <div v-else class="inventory-expiry-table" role="region" aria-label="Lotes próximos a vencer" tabindex="0">
   <table>
    <thead><tr><th>Producto</th><th>Ubicación</th><th>Lote</th><th>Existencia</th><th>Recepción registrada</th><th>Responsable</th><th>Vencimiento</th><th>Días restantes</th></tr></thead>
    <tbody>
     <tr v-for="lot in expiringLots" :key="lot.id">
      <td>{{ lot.nombre }} <small>{{ lot.codigo }}</small></td><td>{{ lot.ubicacion }}</td><td>{{ lot.lote }}</td>
      <td>{{ Number(lot.cantidad).toLocaleString('es-HN',{maximumFractionDigits:6}) }} {{ lot.unidad }}</td>
      <td>{{ lot.recibido_en ? receiptDate(lot.recibido_en) : 'Sin recepción vinculada' }}</td>
      <td>{{ lot.responsable || '—' }}</td><td>{{ lot.fecha_vencimiento }}</td><td>{{ lot.dias === 0 ? 'Vence hoy' : lot.dias }}</td>
     </tr>
     <tr v-if="!expiringLots.length"><td colspan="8" class="inventory-expiry-empty">No hay lotes próximos a vencer en este período.</td></tr>
    </tbody>
   </table>
  </div>
 </dialog>
  <dialog ref="minimumDialog" class="minimum-list-dialog inventory-status-dialog inventory-status-report">
   <header class="inventory-dialog-heading"><div><h2>Insumos sin stock mínimo</h2><p>Selecciona un insumo para definir su mínimo. Al regresar, el listado se actualizará.</p></div><button type="button" class="dialog-close" aria-label="Cerrar listado de mínimos" @click="minimumDialog.close()">×</button></header>
   <p v-if="minimumLoading" role="status">Actualizando listado…</p>
   <p v-if="minimumError" role="alert">{{ minimumError }} <button class="inventory-secondary-button" @click="openMinimumList">Reintentar</button></p>
   <ul v-else class="minimum-list"><li v-for="product in minimumRows" :key="product.id+'-'+product.locationId"><button type="button" :disabled="!canEditMinimum||minimumLoading" @click="editMissingMinimum(product)"><span><strong>{{ product.nombre }}</strong><small>{{ product.codigo }} · {{ product.categoria }}</small></span><span>{{ product.locationName }}</span><span v-if="canEditMinimum" aria-hidden="true">→</span></button></li></ul>
   <p v-if="!minimumLoading&&!minimumError&&!minimumRows.length" role="status">Todos los insumos con existencias tienen stock mínimo definido.</p>
   <p v-if="!canEditMinimum">Tu cuenta puede consultar el listado, pero no editar los mínimos.</p>
  </dialog>
  <ListadoEstadoInventario ref="statusList" :locations="allLocations" />
  <dialog ref="receiptDialog" class="inventory-confirm-dialog receipt-history-dialog" aria-labelledby="receipt-history-title">
   <header class="inventory-modal-heading receipt-detail-heading">
    <div>
     <h2 id="receipt-history-title"><IconoAplicacion name="list" />Detalle de recepción</h2>
     <p>Consulta los datos registrados y los insumos de esta recepción.</p>
    </div>
    <button type="button" class="inventory-status-close receipt-detail-close" aria-label="Cerrar detalle de recepción" @click="receiptDialog.close()"><IconoAplicacion name="close" /></button>
   </header>
   <p v-if="receiptError" role="alert">{{ receiptError }}</p>
   <template v-else-if="receiptDetail">
    <section class="receipt-detail-data" aria-labelledby="receipt-data-title">
     <div class="receipt-data-heading">
      <h3 id="receipt-data-title">Datos de la recepción</h3>
      <div class="receipt-export-actions">
       <button type="button" class="inventory-primary-button" @click="exportReceipt('print')">Imprimir</button>
       <button type="button" class="inventory-secondary-button" :disabled="generatingReceiptPdf" @click="exportReceipt('pdf')">{{ generatingReceiptPdf ? 'Generando…' : 'Generar PDF' }}</button>
       <button type="button" class="inventory-secondary-button" @click="exportReceipt('xlsx')">Exportar Excel</button>
      </div>
     </div>
     <dl>
      <div v-for="[label,value] in receiptMetadata" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
     </dl>
    </section>
    <h3 id="receipt-items-title">Insumos recibidos</h3>
    <p v-if="receiptExportError" role="alert">{{ receiptExportError }}</p>
    <div class="management-table receipt-grid" role="region" aria-labelledby="receipt-items-title" tabindex="0"><table>
     <thead><tr><th>Código</th><th>Producto</th><th>Ubicación</th><th>Cantidad</th><th>Costo unitario</th><th>Subtotal</th><th>Proveedor</th><th>Vencimiento</th><th>Observaciones</th></tr></thead>
     <tbody><tr v-for="(line,index) in visibleReceiptRows" :key="index"><td>{{ line.codigo }}</td><td>{{ line.nombre }}</td><td>{{ line.ubicacion }}</td><td>{{ Number(line.cantidad) }} {{ line.unidad }}</td><td>{{ money(line.costo_unitario) }}</td><td>{{ money(line.subtotal) }}</td><td>{{ line.proveedor }}</td><td>{{ line.fecha_vencimiento ? calendarDate.format(new Date(line.fecha_vencimiento)) : '—' }}</td><td>{{ line.observaciones || '—' }}</td></tr></tbody>
    </table></div>
    <PaginacionSistema v-if="receiptPages>1" v-model="receiptPage" :pages="receiptPages" label="Paginación de insumos recibidos" />
   </template>
   <p v-else role="status">Consultando recepción…</p>
  </dialog>
  <SalidaMateriaPrima ref="outgoingForm" @registered="updateAll" />
  <dialog ref="entryDialog" class="inventory-entry-modal" aria-label="Ingresar inventario" @cancel.prevent="closeEntry"><header class="inventory-modal-heading entry-close-only"><button type="button" class="inventory-secondary-button" :disabled="entryBusy" aria-label="Cerrar ingreso" @click="closeEntry"><IconoAplicacion name="close" />Cerrar</button></header><IngresoInventarioTabla ref="entryForm" v-if="entryMounted" :key="entryKey" embedded :location-id="entryLocation" @registered="registered" @completed="entryDialog.close()" @draft="entrySaved=false" @busy="entryBusy=$event" /></dialog>
  <dialog ref="lowDialog" class="inventory-small-dialog" aria-labelledby="low-title"><header class="inventory-dialog-heading"><h2 id="low-title">Dar de baja inventario</h2><button class="dialog-close" aria-label="Cerrar baja" @click="lowDialog.close()"><IconoAplicacion name="close" /></button></header><p>Selecciona la ubicación para preparar la solicitud de baja.</p><label class="flow-field">Ubicación<select v-model="lowLocation"><option value="">Selecciona…</option><option v-for="l in allLocations" :key="l.id" :value="l.id">{{ l.name }}</option></select></label><p class="inventory-preview-note">Vista previa: no aplica bajas ni modifica saldos. Todo ajuste requiere aprobación de un supervisor distinto del solicitante.</p><NuxtLink v-if="lowLocation" class="inventory-primary-button" :to="{path:'/inventario/descontar',query:{ubicacion:lowLocation}}">Preparar solicitud</NuxtLink></dialog>
  <dialog ref="locationsDialog" class="inventory-small-dialog" aria-labelledby="locations-title"><header class="inventory-dialog-heading"><div><h2 id="locations-title">Ubicaciones de almacenamiento</h2><p>Ubicaciones activas de tu sucursal.</p></div><button class="dialog-close" aria-label="Cerrar ubicaciones" @click="locationsDialog.close()"><IconoAplicacion name="close" /></button></header><div class="inventory-location-list"><div v-for="l in allLocations" :key="l.id"><IconoAplicacion :name="l.icon" /><strong>{{ l.name }}</strong><span class="inventory-active-tag">Activo</span></div></div><p class="inventory-preview-note">Consulta de solo lectura. La edición de ubicaciones y la capacidad física siguen pendientes.</p><button class="inventory-secondary-button" @click="locationsDialog.close()">Cerrar</button></dialog>
 </EstructuraSistema>
</template>

<style scoped>
.inventory-home .inventory-location-grid{align-items:start}
.minimum-list-dialog{width:850px;max-width:calc(100vw - 28px);max-height:calc(100dvh - 28px);overflow:auto;padding:24px;border-radius:16px;color:var(--status-text,inherit);background:var(--status-row,#22232e)}
.minimum-list{list-style:none;padding:0;margin:16px 0}
.minimum-list li+li{border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.minimum-list button{display:flex;align-items:center;gap:16px;width:100%;padding:16px 8px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit}
.minimum-list button>span:first-child{flex:1;min-width:0}
.minimum-list strong{color:#68aaff}.minimum-list small{display:block;margin-top:5px}.minimum-list button:disabled{cursor:default}.minimum-list button:hover{background:color-mix(in srgb,currentColor 6%,transparent)}
@media(max-width:600px){.minimum-list button{flex-wrap:wrap}.minimum-list button>span:first-child{flex-basis:100%}}

.inventory-location-section + .inventory-location-section{margin-top:24px;padding-top:20px;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.inventory-location-section > h3{margin:0 0 12px;font-size:clamp(20.8px,2.6vw,24.7px)}
.inventory-home .inventory-storage-heading > .inventory-manage-locations{min-height:39.1px;padding:8.05px 11.5px;font-size:12.65px}
.inventory-manage-locations :deep(svg){width:19.55px;height:19.55px}
.inventory-home .inventory-history-panel > .inventory-storage-heading h2{font-size:clamp(23px,2.5vw,30px);line-height:1.3}
.inventory-storage-heading .inventory-storage-title{display:flex;align-items:center;gap:12px;font-size:clamp(23px,3vw,32px)}
.inventory-storage-heading-copy > p{padding-inline-start:42px}
.inventory-location-section .inventory-location-pagination{display:flex;justify-content:flex-end}
.inventory-storage-title :deep(.inventory-storage-fridge){width:30px;height:35px;transform:scale(1.1);flex-shrink:0}
.inventory-home .inventory-stat-grid > .inventory-stat-card{min-height:clamp(92px,9vw,118px)}
.inventory-home .inventory-stat-grid .inventory-stat-card h2{font-size:clamp(15px,1.5vw,20px)}
.inventory-home .inventory-stat-grid .inventory-stat-card strong{font-size:clamp(23px,2vw,30px)}
.inventory-home .inventory-stat-grid .inventory-items-label{font-size:clamp(12px,1.1vw,14px)}
.inventory-home .inventory-stat-grid .inventory-stat-card > div{display:grid;gap:5px;min-width:0;flex:1;text-align:center}
.inventory-home .inventory-stat-grid .inventory-stat-icon{background:transparent}
.inventory-home .inventory-stat-grid .inventory-stat-icon :deep(svg){transform:translateX(clamp(6px,1.5vw,5mm)) scale(1.95)}
.inventory-home .inventory-stat-grid .inventory-stat-card h2{min-height:0;margin:0}
.inventory-home .inventory-stat-grid .inventory-expiry-card h2{font-size:clamp(14px,1.3vw,17px)}
.inventory-history-table{overflow-anchor:none}
.inventory-history-panel :deep(.management-table > table > thead > tr > th) {
  background: #ef1028;
  color: #fff;
}

html:not([data-theme="dark"]) .inventory-history-panel :deep(:is(
  .inventory-storage-heading p,
  .activity-note,
  .management-table td,
  .history-toolbar label,
  .activity-toolbar label,
  .history-toolbar input,
  .activity-toolbar input,
  .inventory-secondary-button:not(:disabled)
)) {
  color: #202b3b;
}

html:not([data-theme="dark"]) .inventory-history-panel :deep(input::placeholder) {
  color: #49586b;
  opacity: 1;
}

html:not([data-theme="dark"]) .inventory-history-panel :deep(table > thead > tr > th) {
  font-weight: 700;
}
.inventory-history-rows{animation:none}
@keyframes inventory-history-enter{from{opacity:.45}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.inventory-history-table{overflow-anchor:none}
.inventory-history-rows{animation:none}}
.inventory-expiry-card{text-align:left;cursor:pointer;color:inherit}
.inventory-activity-tabs{display:flex;gap:8px;border-bottom:1px solid #8794ad44;margin:16px 0;overflow-x:auto}.inventory-activity-tabs button{border:0;border-bottom:3px solid transparent;background:transparent;color:inherit;padding:12px 18px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.inventory-activity-tabs button[aria-selected=true]{border-bottom-color:#ed142c;color:#ed142c}.inventory-activity-tabs button:focus-visible{outline:2px solid #ed142c;outline-offset:-2px}
.location-stock-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;height:44px;min-height:44px;margin:8px 0}.inventory-home .inventory-location-card .location-stock-heading h4{margin:0;min-width:0;font-size:13px;line-height:1.35;text-align:left}
.inventory-home .inventory-location-section .inventory-location-card > header{padding-top:0}
.inventory-home .inventory-location-section .inventory-location-card .inventory-active-tag{position:static;margin-inline-start:auto}
.inventory-home .inventory-location-section .inventory-location-card > .inventory-zone-actions {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding-top: 12px;
}
.inventory-home .inventory-location-section .inventory-location-card > .inventory-zone-actions > * {
  display: flex;
  grid-column: auto;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  text-align: center;
  white-space: normal;
}
.inventory-home .inventory-location-section .inventory-zone-actions:not(.has-receive) > .inventory-location-details,
.inventory-home .inventory-location-section .inventory-zone-actions:not(.has-transfer) > .location-discount-button {
  grid-column: 1 / -1;
}
.inventory-home .inventory-location-section .inventory-zone-actions :deep(svg) {
  width: 16px;
  height: 16px;
  flex: none;
}
.inventory-history-table .inventory-receipt-view{width:34px;height:34px;min-height:34px;padding:0;justify-content:center}
.inventory-history-table .inventory-receipt-view :deep(svg){width:16px;height:16px}
@media(pointer:coarse){.inventory-history-table .inventory-receipt-view{width:44px;height:44px}}
.inventory-expiry-dialog{overscroll-behavior:contain}
.expiry-filter{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.expiry-filter select{color:inherit;background:var(--status-row);border:1px solid var(--status-border);border-radius:8px;padding:8px}
.inventory-expiry-table{overflow:auto;border:1px solid var(--status-border);border-radius:10px}
.inventory-expiry-table table{width:100%;min-width:820px;border-collapse:collapse}
.inventory-expiry-table :is(th,td){padding:12px;text-align:left;border-bottom:1px solid var(--status-border);font-size:13px}
.inventory-expiry-table th,.inventory-expiry-table tbody tr:nth-child(even){background:var(--status-row-alt)}
.inventory-expiry-table small{display:block;color:var(--status-muted)}
.inventory-expiry-table .inventory-expiry-empty{text-align:center}
.inventory-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:12px 20px}
.inventory-title-row h1{margin:0}
.inventory-title-row .inventory-refresh-button{flex:0 0 auto;width:36px;min-height:36px;padding:0;justify-content:center;transition:background-color .18s ease,opacity .18s ease}
.inventory-refresh-button :deep(svg){width:16.5px;height:16.5px}
.inventory-refresh-button :deep(.is-refreshing){animation:inventory-refresh-spin .85s linear infinite}
@keyframes inventory-refresh-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.inventory-refresh-button :deep(.is-refreshing){animation:none}.inventory-refresh-button{transition:none}}
</style>

<style scoped>

.entry-close-only{justify-content:flex-end;border-bottom:0;padding-bottom:0}
</style>

<style scoped>

.inventory-entry-modal>.entry-close-only{border:0!important;margin:0!important;padding:0!important;height:0;min-height:0!important;position:relative;top:auto;overflow:visible;z-index:7}.entry-close-only button{position:absolute;right:0;top:0}.inventory-entry-modal :deep(.inventory-page-heading){padding-right:130px}
</style>

<style scoped>

.receipt-history-dialog{width:min(1100px,calc(100% - 24px));max-height:90dvh;overflow:auto}
.receipt-history-dialog{overscroll-behavior:contain}
.receipt-detail-heading{align-items:flex-start;gap:12px;padding-top:0}
.receipt-detail-heading > div{min-width:0}
.receipt-detail-close{display:grid;place-items:center;width:44px;height:44px;flex:none}
.receipt-detail-close :deep(svg){width:20px;height:20px}
.receipt-data-heading,.receipt-export-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.receipt-data-heading{justify-content:space-between;margin-bottom:12px}
.receipt-data-heading h3{margin:0}
.receipt-detail-heading h2{display:flex;align-items:center;gap:12px;margin:0;font-size:clamp(23px,3vw,32px);line-height:1.2}
.receipt-detail-heading h2 :deep(svg){width:1.1em;height:1.1em;flex:none;color:#ef1028}
.receipt-detail-heading p{margin:8px 0 0}
.receipt-detail-data{border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:12px;padding:clamp(12px,2vw,20px);margin-bottom:20px}
.receipt-detail-data h3{margin:0}
.receipt-detail-data dl{display:grid;gap:8px;margin:0;font-size:13px}
.receipt-detail-data dl > div{display:flex;flex-wrap:wrap;gap:4px 8px}
.receipt-detail-data dt{font-weight:700}
.receipt-detail-data dd{margin:0;min-width:0;overflow-wrap:anywhere}
.receipt-history-dialog .receipt-grid{overflow:auto}
.receipt-history-dialog .receipt-grid table{min-width:820px}
</style>

<style scoped>

.inventory-missing-minimum{display:block;text-align:left;margin:8px 0 0;padding:9px 11px;min-height:44px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12px;line-height:1.5;cursor:pointer;overflow-wrap:anywhere}
.inventory-missing-minimum:hover{text-decoration:underline}
</style>

<style scoped>
.inventory-location-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
.inventory-location-actions button{white-space:nowrap}
.inventory-history-main{box-sizing:border-box;min-width:0;width:100%;max-width:none;margin:0;padding:12px}.inventory-history-browser{position:relative;box-sizing:border-box;width:100%;max-width:100%;height:calc(100dvh - 96px);min-height:320px;margin:0;padding:14px;overflow:auto;scrollbar-gutter:stable}
.history-back-button{flex:none;white-space:nowrap;min-height:42px}.inventory-history-browser .inventory-storage-heading{align-items:flex-start;gap:12px;flex-wrap:wrap}
.inventory-history-browser .inventory-history-panel{margin:0}.inventory-history-browser .inventory-history-panel>.inventory-storage-heading{padding-right:0;margin-top:0}.inventory-history-browser .inventory-history-panel h2{margin-top:0}
.inventory-history-browser .inventory-history-panel h2{font-size:clamp(23px,2.5vw,30px);line-height:1.3}
@media(max-width:600px){.inventory-history-browser{padding:8px}}
@media(max-width:600px),(max-width:900px) and (max-height:500px){
  .inventory-home .inventory-locations-heading{
    display:grid;
    grid-template-columns:minmax(0,1fr) auto;
    align-items:start;
    gap:8px 10px;
  }
  .inventory-locations-heading .inventory-storage-heading-copy{display:contents}
  .inventory-locations-heading .inventory-storage-title{
    grid-area:1 / 1;
    align-self:center;
    margin:0;
    gap:8px;
    font-size:clamp(16px,4.6vw,22px);
    overflow-wrap:anywhere;
  }
  .inventory-locations-heading .inventory-storage-fridge{width:20px;height:24px;flex:none}
  .inventory-locations-heading .inventory-storage-heading-copy>p{
    grid-column:1/-1;
    padding-inline-start:0;
  }
  .inventory-locations-heading .inventory-location-actions{
    grid-area:1 / 2;
    gap:6px;
    flex-wrap:nowrap;
  }
  .inventory-locations-heading .inventory-location-actions button{
    width:44px;
    min-height:44px;
    justify-content:center;
    padding:0;
  }
  .inventory-location-actions button>span{display:none}
}
</style>

<style scoped>
.inventory-history-browser .inventory-history-panel{border:0;box-shadow:none;background:transparent;padding:4px}
.history-toolbar{display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px;margin:12px 0 20px}.history-toolbar label{display:grid;gap:5px;font-size:12px}.history-toolbar input{min-height:40px;padding:7px;border:1px solid #8794ad55;border-radius:7px;background:transparent;color:inherit}.history-toolbar details{display:flex}.history-toolbar details button{margin:6px 4px 0 0}.history-toolbar summary{cursor:pointer}
</style>

<style scoped>
.history-toolbar .inventory-history-search{flex:1 1 280px;max-width:380px;margin:0;min-width:180px}
.history-toolbar .inventory-history-search input{width:100%;box-sizing:border-box;min-height:42px}
@media(max-width:600px){.history-toolbar .inventory-history-search{flex-basis:100%;max-width:none;min-width:0}}
</style>

<style scoped>
.location-card-controls{display:flex;align-items:center;gap:6px;flex:none}.location-config-button{min-width:36px;min-height:36px;padding:7px}.location-config-button svg{width:18px;height:18px}.inventory-location-card>header{flex-wrap:wrap}@media(pointer:coarse){.location-config-button{min-width:44px;min-height:44px}}
</style>

<style scoped>
.location-name-state{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.location-name-state h3{margin:0}
.inventory-home .inventory-location-section .inventory-location-card .location-name-state .inventory-active-tag{position:static;margin:0;font-size:9.9px;padding:4.4px 7.7px;flex:none}
.location-name-state .location-inactive{background:#8794ad18;color:var(--color-text-muted,#8191a8)}
</style>

<style scoped>
.inventory-home .inventory-stat-grid{align-items:stretch}
.inventory-home .inventory-stat-grid .inventory-stat-card{padding:12px 15px;min-height:0;gap:12px;flex-direction:row;align-items:center;box-sizing:border-box}
.inventory-home .inventory-stat-grid .inventory-stat-card h2{min-height:0;margin-bottom:4px}
.inventory-home .inventory-stat-grid .inventory-stat-icon{width:38px;height:38px;flex:none}
@media(max-width:560px){.inventory-home .inventory-stat-grid .inventory-stat-card{padding:10px;gap:8px}.inventory-home .inventory-stat-grid .inventory-stat-icon{width:30px;height:30px}}
</style>

<style scoped>
.inventory-home .inventory-location-section .inventory-location-card>header{align-items:flex-start;min-height:0}
.inventory-home .inventory-location-card .inventory-location-heading-copy .inventory-location-mode{font-size:12px;line-height:1.4;margin:5px 0 0}
.inventory-home .inventory-location-card>h4{margin:8px 0 8px;padding-left:0;text-align:left}
.inventory-home .inventory-location-card .inventory-capacity-row{margin-top:0}
.inventory-home .inventory-location-card .inventory-capacity-description{min-height:3em}
.inventory-home .inventory-location-card .inventory-location-totals{margin-top:auto;padding-top:12px;align-items:stretch}
.inventory-home .inventory-location-card .inventory-location-totals>button{display:grid;grid-template-rows:minmax(32px,auto) auto;align-content:start;align-items:end;gap:4px;min-width:0}
.inventory-home .inventory-location-card .inventory-location-totals>button>span{min-height:32px;display:flex;align-items:center;justify-content:center;line-height:1.25}
.inventory-home .inventory-location-card .inventory-location-totals>button>strong{line-height:1.2;margin:0}
</style>

<style scoped>
.inventory-home .inventory-storage-heading-copy>p{font-size:clamp(14px,1.1cqi,17px);line-height:1.5}
.inventory-home .inventory-location-card .inventory-location-heading-copy>p{font-size:clamp(13px,1cqi,16px);line-height:1.5;margin-top:6px}
.inventory-home .inventory-location-card .inventory-location-heading-copy .inventory-location-mode{font-size:clamp(14px,1.1cqi,17px);line-height:1.5;margin-top:6px}
.inventory-home .inventory-location-card .inventory-capacity-description{font-size:clamp(13px,1cqi,16px);line-height:1.5;min-height:3em}
.inventory-home .inventory-location-section .inventory-location-card>header{min-height:0}
</style>
