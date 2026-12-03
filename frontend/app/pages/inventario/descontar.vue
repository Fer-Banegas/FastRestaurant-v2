<script setup>
/* Este archivo reúne el funcionamiento de descontar. */
import {inventoryDraftScope,readInventoryDraft,writeInventoryDraft,removeInventoryDraft,INVENTORY_DRAFT_TTL} from '~/utils/inventoryDraftStore.js'
import {inventoryReceiptReturn} from '~/utils/inventoryReceiptReturn.js'
import {parseInventoryDecimal, displayInventoryDecimal, estimatedLineCents, inventoryMoney} from '~/utils/inventoryDecimal'
import {operationUuid} from '~/utils/operationUuid'
import {inventoryLossReasons as lossReasons, inventoryLossCommentLimit} from '../../../../shared/inventory-loss.mjs'

/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read'],key:route=>route.fullPath})
/* Define el título que muestra el navegador. */
const route = useRoute()
const showingHistory = route.query.vista === 'mis-bajas'
const lossHistoryTitle = 'Mis Bajas'
useHead({title:`${showingHistory ? lossHistoryTitle : 'Rebajar inventario'} | FastRestaurant`})
const lossPath = '/inventario/descontar'
const lossQuery = {...route.query}
delete lossQuery.vista
const lossHistoryRoute = {path:lossPath,query:{...lossQuery,vista:'mis-bajas'}}
const {session} = useAuth()
const locationId = String(route.query.ubicacion ?? '')
const bulkExpired = route.query.desde === 'vencidos' && route.query.todos === '1'
const bulkOverview = bulkExpired && !locationId
const bulkSelectionRoute = { path:'/inventario/descontar', query:{desde:'vencidos',todos:'1'} }
const expiredStockId = route.query.desde==='vencidos' ? String(route.query.existencia ?? '') : ''
/* Mantiene al día los datos de inventario cuando cambia la información de la que dependen. */
const inventoryReturn=computed(()=>showingHistory && (locationId || bulkOverview) ? {path:lossPath,query:lossQuery}
 : bulkExpired && locationId ? bulkSelectionRoute : expiredStockId || bulkExpired
 ? {path:'/inventario',query:{vencimientos:'vencido'}}
 : inventoryReceiptReturn(route.query))
const {data, pending, error, refresh} = useInventoryRead(
 () => showingHistory
  ? '/api/inventario/bajas/solicitudes'
  : bulkOverview
  ? '/api/inventario/insumos/vencimientos'
  : '/api/inventario/bajas/catalogo?ubicacion=' + encodeURIComponent(locationId)
)
const canApplyDirectLoss = computed(() => data.value?.directLoss === true)
const expiredLocations = computed(() => {
 const locations = new Map()
 for (const lot of data.value?.expiredLots ?? []) {
  const location = locations.get(lot.ubicacion_id) ?? { id:lot.ubicacion_id, name:lot.ubicacion, count:0 }
  location.count++
  locations.set(location.id, location)
 }
 return [...locations.values()].sort((a,b) => a.name.localeCompare(b.name,'es-HN'))
})
const quantities = reactive({})
const search = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const reason = ref('')
const comment = ref('')
const hasLossDetails = computed(() => lossReasons.includes(reason.value) && Boolean(comment.value.trim()) &&
 comment.value.length <= inventoryLossCommentLimit)
const expanded = reactive(new Set())
const page = ref(1)
const pageSize = 12
const lotCostFormat = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const reviewDialog = ref(null)
const confirmationDialog = ref(null)
const action = ref(null)
const rejection = ref('')
const submitting = ref(false)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const message = ref('')
const actionError = ref('')
const selectedVersions = new Map()
let requestPayload
// Separate scope from receipts and from other locations; returning never renews expiry.
/* Mantiene al día los datos de borrador cuando cambia la información de la que dependen. */
const lossDraftScope=computed(()=>session.value
 ? inventoryDraftScope(session.value)+':loss:'+locationId+(bulkExpired ? ':expired' : expiredStockId ? ':'+expiredStockId : '')
 : '')
let lossDraftReady=false,lossDraftUpdatedAt=0,lossDraftTimer
/* Prepara los datos de borrador, almacenamiento que usa esta operación. */
function lossDraftStorage(){try{return window.localStorage}catch{return null}}
/* Limpia los datos que corresponden a borrador. */
function clearLossDraft(){removeInventoryDraft(lossDraftStorage(),lossDraftScope.value);clearTimeout(lossDraftTimer)}
/* Vence los datos que corresponden a borrador. */
function expireLossDraft(){
 if(submitting.value){lossDraftTimer=setTimeout(expireLossDraft,1000);return}
 lossDraftReady=false
 for(const key of Object.keys(quantities))delete quantities[key]
 selectedVersions.clear();reason.value='';comment.value='';requestPayload=null;action.value=null
 confirmationDialog.value?.close()
 reviewDialog.value?.close();clearLossDraft()
 message.value='El borrador de descuento venció tras dos horas sin editar.'
 nextTick(()=>{lossDraftReady=true})
}
/* Prepara los datos de borrador que usa esta operación. */
function persistLossDraft(){
 if(!lossDraftReady||!lossDraftScope.value)return
 if(!Object.keys(quantities).length&&!reason.value&&!comment.value.trim()){clearLossDraft();return}
 const ok=writeInventoryDraft(lossDraftStorage(),lossDraftScope.value,{
  header:{reason:reason.value,comment:comment.value,location:locationId},
  rows:Object.keys(quantities).length?Object.entries(quantities).map(([id,quantity])=>({id,quantity:String(quantity),version:selectedVersions.get(id)})):[{pending:true}],
  requestPayload
 },lossDraftUpdatedAt||Date.now())
 if(!ok){message.value='No se pudo guardar el borrador de descuento en este navegador.';return}
 clearTimeout(lossDraftTimer)
 lossDraftTimer=setTimeout(expireLossDraft,Math.max(0,lossDraftUpdatedAt+INVENTORY_DRAFT_TTL-Date.now()))
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([quantities,reason,comment],()=>{if(lossDraftReady){lossDraftUpdatedAt=Date.now();persistLossDraft()}},{deep:true,flush:'post'})
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 if(bulkOverview || showingHistory)return
 const draft=readInventoryDraft(lossDraftStorage(),lossDraftScope.value)
 if(draft&&draft.data.header.location===locationId){
  const restoreDraft = catalog => {
   if(!catalog || lossDraftReady)return
   if(draft.expiresAt<=Date.now()){
    expireLossDraft()
    return
   }
   const activeLotIds = new Set(catalog.lots.filter(lot=>bulkExpired ? lot.vencido : !lot.vencido).map(lot=>lot.id))
   const header = draft.data.header
   reason.value=lossReasons.includes(header.reason)?header.reason:''
   const savedComment=typeof header.comment==='string'?header.comment:
    typeof header.reason==='string' && !reason.value && header.reason!=='Baja de inventario' ? header.reason : ''
   comment.value=savedComment.slice(0,inventoryLossCommentLimit)
   for(const row of draft.data.rows){
    if(!activeLotIds.has(row.id)||typeof row.quantity!=='string'||typeof row.version!=='string')continue
    quantities[row.id]=row.quantity;selectedVersions.set(row.id,row.version)
   }
   requestPayload=draft.data.requestPayload||null
   lossDraftUpdatedAt=draft.updatedAt
   lossDraftTimer=setTimeout(expireLossDraft,Math.max(0,draft.expiresAt-Date.now()))
   nextTick(()=>{lossDraftReady=true})
  }
  watch(data,restoreDraft,{immediate:true,flush:'sync'})
 }else{
  lossDraftReady=true
 }
 window.addEventListener('pagehide',persistLossDraft)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{persistLossDraft();clearTimeout(lossDraftTimer);window.removeEventListener('pagehide',persistLossDraft)})


/* Prepara los datos de decimal que usa esta operación. */
function decimal(value) {
 return parseInventoryDecimal(String(value ?? '').trim().replace(',', '.'))
}
/* Muestra los datos que corresponden a cantidad. */
function showQuantity(value) {
 const units = decimal(value)
 return units===null ? value : displayInventoryDecimal(units)
}
const groups = computed(()=>{
 const products = new Map()
 for (const lot of eligibleLots.value) {
  if (!products.has(lot.insumo_id)) products.set(lot.insumo_id,{id:lot.insumo_id,nombre:lot.nombre,unidad:lot.unidad,lots:[]})
  products.get(lot.insumo_id).lots.push(lot)
 }
 const query = search.value.trim().toLocaleLowerCase()
 return [...products.values()].filter(product=>!query||product.nombre.toLocaleLowerCase().includes(query)||
  product.lots.some(lot=>lot.lote.toLocaleLowerCase().includes(query)))
})
const eligibleLots = computed(() => {
 const lots = data.value?.lots ?? []
 return bulkExpired ? lots.filter(lot => lot.vencido)
  : expiredStockId ? lots.filter(lot => lot.id===expiredStockId && lot.vencido) : lots
})
watch(() => eligibleLots.value[0]?.insumo_id, id => {
 if(expiredStockId && id)expanded.add(id)
}, {immediate:true})
/* Mantiene al día los datos de páginas cuando cambia la información de la que dependen. */
const pages = computed(()=>Math.max(1,Math.ceil(groups.value.length/pageSize)))
const visible = computed(()=>groups.value.slice((page.value-1)*pageSize,page.value*pageSize))
const showLotCosts = computed(() => visible.value.some(product => expanded.has(product.id)))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,()=>{page.value=1})
watch(pages,value=>{page.value=Math.min(page.value,value)})

/* Prepara los datos de total, existencias que usa esta operación. */
function totalStock(product) {
 return displayInventoryDecimal(product.lots.reduce((total,lot)=>total+(decimal(lot.fisico) ?? 0n),0n))
}
const selectable = lot => (decimal(lot.disponible) ?? 0n)>0n && (!lot.vencido || decimal(lot.reservado)===0n)
/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selectableExpiredLots = computed(() => bulkExpired ? eligibleLots.value.filter(selectable) : [])
const unselectedExpiredLots = computed(() => selectableExpiredLots.value.filter(lot => !(lot.id in quantities)))
function selectExpiredLots() {
 const remaining = Math.max(0,100-selected.value.length)
 for (const lot of unselectedExpiredLots.value.slice(0,remaining)) toggleLot(lot,true)
}
const selected = computed(()=>eligibleLots.value.filter(lot=>(lot.id in quantities)))
const selectedCost = computed(() => {
 let total = 0n
 for (const lot of selected.value) {
  if (lotQuantityError(lot)) return null
  const quantity = displayInventoryDecimal(decimal(quantities[lot.id]))
  const cost = estimatedLineCents(quantity, lot.costo_unitario)
  if (cost === null) return null
  total += cost
 }
 return total
})
/* Prepara los datos de lote, cantidad, error que usa esta operación. */
function lotQuantityError(lot) {
 if (!(lot.id in quantities)) return ''
 if (selectedVersions.get(lot.id)!==lot.version) return 'El saldo cambió. Vuelve a seleccionar el lote.'
 const amount = decimal(quantities[lot.id])
 if (!amount || amount<=0n || amount>decimal(lot.disponible)) return 'Ingresa una cantidad positiva dentro del saldo disponible.'
 if (lot.vencido && amount!==decimal(lot.fisico)) return 'Vuelve a seleccionar el lote vencido para retirar su saldo completo.'
 if ((lot.dimension==='conteo'||lot.unidad==='PORCION') && amount%1000000n) return 'Ingresa una cantidad entera.'
 return ''
}
const issue = computed(()=>{
 if (!selected.value.length) return 'Selecciona al menos un lote.'
 if (selected.value.length>100) return 'Selecciona un máximo de 100 lotes.'
 if (selected.value.some(lot=>lotQuantityError(lot))) return 'Revisa las cantidades seleccionadas.'
 return ''
})
/* Alterna los datos que corresponden a lote. */
function toggleLot(lot, enabled) {
 if (enabled && selectable(lot)) {
  selectedVersions.set(lot.id,lot.version)
  quantities[lot.id]=showQuantity(lot.disponible)
 } else {
  selectedVersions.delete(lot.id)
  delete quantities[lot.id]
 }
}
/* Alterna los datos que corresponden a producto. */
function unselectedProductLots(product) {
 return product.lots.filter(lot => selectable(lot) && !(lot.id in quantities))
}
function selectProductLots(product) {
 expanded.add(product.id)
 for (const lot of unselectedProductLots(product)) toggleLot(lot,true)
}
function toggleExpanded(product) {
 if (expanded.has(product.id)) expanded.delete(product.id)
 else expanded.add(product.id)
}

async function openReview(kind, request = null) {
 if (submitting.value || (kind==='request' && (issue.value || pending.value || error.value))) return
 actionError.value=''
 rejection.value=''
 action.value={kind,request,direct:kind==='request' && canApplyDirectLoss.value}
 await nextTick()
 if (reviewDialog.value && !reviewDialog.value.open) reviewDialog.value.showModal()
}

const reviewBlocked = computed(() => submitting.value || !action.value ||
 (action.value.kind==='request' && (!hasLossDetails.value || Boolean(issue.value) || pending.value || Boolean(error.value))) ||
 (action.value.kind==='reject' && !rejection.value.trim()))
const appliesLoss = computed(() => action.value?.direct || action.value?.kind==='approve')
const confirmationLotCount = computed(() => action.value?.request?.lotes?.length ?? selected.value.length)
const confirmationLocation = computed(() => action.value?.request?.ubicacion ?? data.value?.location?.nombre)

function submitReview() {
 if (reviewBlocked.value) return
 if (appliesLoss.value) {
  actionError.value=''
  confirmationDialog.value.showModal()
 } else {
  void confirm()
 }
}

async function confirm() {
 if (reviewBlocked.value || (appliesLoss.value && !confirmationDialog.value?.open)) return
 const current = action.value
 submitting.value=true
 actionError.value=''
 try {
  const options={method:'POST',headers:{'X-FastRestaurant-Request':'1'}}
  if (current.kind==='request') {
   const body={location:locationId,...(current.direct ? {direct:true} : {}),reason:reason.value,comment:comment.value.trim(),rows:selected.value.map(lot=>({
    id:lot.id,version:lot.version,quantity:displayInventoryDecimal(decimal(quantities[lot.id]))
   }))}
   const signature=JSON.stringify(body)
   if (requestPayload?.signature!==signature) requestPayload={signature,operation:operationUuid()}
   persistLossDraft()
   const result = await $fetch('/api/inventario/bajas',{...options,body:{...body,operation:requestPayload.operation}})
   for (const id of Object.keys(quantities)) delete quantities[id]
   selectedVersions.clear()
   reason.value=''
   comment.value=''
   requestPayload=null
   clearLossDraft()
   message.value=result.estado==='aplicado' ? 'Baja aplicada. Se actualizaron las existencias.' : 'Solicitud registrada. Queda pendiente de aprobación.'
  } else {
   await $fetch('/api/inventario/bajas/'+current.request.id+'/revision',{
    ...options,body:{decision:current.kind,reason:rejection.value.trim()}
   })
   message.value=current.kind==='approve'?'Solicitud aprobada y baja aplicada.':'Solicitud rechazada.'
  }
  confirmationDialog.value?.close()
  reviewDialog.value.close()
  await refresh()
 } catch (err) {
  actionError.value=err.data?.message || 'No se pudo completar la operación. Intenta nuevamente.'
 } finally {
  submitting.value=false
 }
}
/* Define las opciones de estado que se usan en esta sección. */
const status = {solicitado:'Pendiente de aprobación',aplicado:'Aplicada',rechazado:'Rechazada'}
/* Prepara los datos de fecha que usa esta operación. */
const date = value=>new Intl.DateTimeFormat('es-HN',{
 dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'
}).format(new Date(value))

const historyLotPages = reactive({})
const historyLotPageSize = 10
const historyLotPage = request => Math.min(historyLotPages[request.id] ?? 1, Math.max(1, Math.ceil(request.lotes.length / historyLotPageSize)))
const visibleHistoryLots = request => {
 const page = historyLotPage(request)
 return request.lotes.slice((page - 1) * historyLotPageSize, page * historyLotPageSize)
}
const { page: reviewLotPage, pages: reviewLotPages, visible: reviewLotRows } = usePagedList(() => action.value?.kind === 'request' ? selected.value : action.value?.request?.lotes ?? [], 10, [action])
const requests = computed(() => data.value?.requests ?? [])
const { page: requestsPage, pages: requestsPages, visible: visibleRequests } = usePagedList(requests, 10)
const firstPendingRequest = computed(() => requests.value.find(request => request.estado === 'solicitado')?.id)
const requestIcons = {solicitado:'clock',aplicado:'check',rechazado:'close'}
const historyMetrics = computed(() => {
 const latest = requests.value.reduce((time, request) => Math.max(time, Date.parse(request.solicitado_en) || 0), 0)
 return [
  {label:'Total de bajas',value:requests.value.length,icon:'receipt',tone:'red'},
  {label:'Pendientes',value:requests.value.filter(request => request.estado==='solicitado').length,icon:'clock',tone:'amber'},
  {label:'Aplicadas',value:requests.value.filter(request => request.estado==='aplicado').length,icon:'check',tone:'green'},
  {label:'Última solicitud',value:latest ? date(latest) : '—',icon:'calendar',tone:'blue'},
 ]
})
</script>

<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de descontar. -->
 <EstructuraSistema v-model:search="search" view="inventario" :show-search="!bulkOverview && !showingHistory" search-placeholder="Buscar insumo o lote…" search-label="Buscar insumo o lote">
  <main class="inventory-main loss-main">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-page-heading loss-heading">
    <div v-if="showingHistory" class="loss-history-heading">
     <span class="loss-history-icon" data-tone="red"><IconoAplicacion name="box" /></span>
     <div><h1>{{ lossHistoryTitle }}</h1><p>Solicitudes y bajas de inventario registradas.</p></div>
    </div>
    <h1 v-else>Rebajar Inventario<template v-if="data?.location"> - {{ data.location.nombre }}</template></h1>
    <div class="loss-heading-actions">
     <NuxtLink v-if="!showingHistory" class="inventory-secondary-button" :to="lossHistoryRoute">
      <IconoAplicacion name="list" aria-hidden="true" />{{ lossHistoryTitle }}
     </NuxtLink>
     <BotonRegresarInventario :to="inventoryReturn" />
    </div>
   </header>
   <p v-if="pending && !data" class="management-feedback" role="status">{{ showingHistory ? 'Consultando bajas…' : 'Consultando lotes de inventario…' }}</p>
   <p v-else-if="error" class="inventory-validation-banner" role="alert">{{ error }} <button type="button" class="inventory-secondary-button" @click="refresh()">Reintentar</button></p>
   <p v-if="message" role="status" class="inventory-list-summary">{{ message }}</p>
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <section v-if="!showingHistory && bulkOverview && data" class="inventory-list-panel">
    <h2>Lotes vencidos por ubicación</h2>
    <p>Selecciona una ubicación para revisar sus lotes y preparar la baja.</p>
    <ul v-if="expiredLocations.length" class="loss-expired-locations">
     <li v-for="location in expiredLocations" :key="location.id">
      <NuxtLink class="loss-expired-location"
       :to="{...bulkSelectionRoute,query:{...bulkSelectionRoute.query,ubicacion:location.id}}">
       <span class="loss-expired-location-icon" aria-hidden="true"><IconoAplicacion name="pin" /></span>
       <span class="loss-expired-location-copy">
        <strong>{{ location.name }}</strong>
        <span>{{ location.count }} {{ location.count === 1 ? 'lote vencido' : 'lotes vencidos' }}</span>
       </span>
       <span class="loss-expired-location-arrow" aria-hidden="true"><IconoAplicacion name="chevron" /></span>
      </NuxtLink>
     </li>
    </ul>
    <p v-else>No hay lotes vencidos con existencias.</p>
   </section>
   <template v-else-if="!showingHistory && data && !bulkOverview">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form class="inventory-list-panel loss-form" @submit.prevent="openReview('request')">
     <div class="loss-intro">
      <div><h2>{{ canApplyDirectLoss ? 'Baja de inventario' : 'Solicitud de Baja' }}</h2><p>Selecciona los lotes e indica la cantidad a retirar. {{ canApplyDirectLoss ? 'La baja se aplica al confirmar.' : 'Otro supervisor debe aprobar la baja.' }}</p></div>
     </div>
     <div class="inventory-list-panel loss-products">
      <div class="loss-table-heading">
       <h2 id="loss-products-title" class="inventory-list-title">Insumos y Lotes</h2>
       <div class="loss-table-tools">
        <input v-model="search" type="search" aria-label="Buscar insumo o lote" placeholder="Buscar insumo o lote…" />
        <button v-if="bulkExpired && unselectedExpiredLots.length" type="button" class="inventory-secondary-button"
         :disabled="pending || selected.length >= 100" @click="selectExpiredLots">
         {{ selectableExpiredLots.length > 100 ? 'Seleccionar hasta 100 lotes vencidos' : 'Seleccionar todos los vencidos' }}
        </button>
       </div>
       <template v-if="bulkExpired">
        <p v-if="eligibleLots.length > selectableExpiredLots.length">Los lotes con saldo reservado requieren liberar la reserva antes de solicitar su baja.</p>
        <p v-if="selectableExpiredLots.length > 100">Cada solicitud admite hasta 100 lotes. Cuando se aplique esta baja, puedes preparar la siguiente.</p>
       </template>
      </div>
      <div class="loss-table-scroll" role="region" aria-labelledby="loss-products-title" tabindex="0">
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="inventory-list-table loss-table">
       <colgroup><col class="loss-col-item"><col class="loss-col-balance"><col v-if="showLotCosts" class="loss-col-cost"><col></colgroup>
       <thead><tr><th scope="col">Insumo y lote</th><th scope="col">Saldo actual</th><th v-if="showLotCosts" scope="col">Costo del lote</th><th scope="col">Cantidad a retirar</th></tr></thead>
       <tbody v-preserve-table-scroll="page">
        <template v-for="product in visible" :key="product.id">
         <tr class="loss-product">
          <th scope="row">
           <button type="button" class="loss-lots-toggle" :aria-controls="`loss-lots-${product.id}`" :aria-expanded="expanded.has(product.id)" @click="toggleExpanded(product)">
            <span class="loss-product-label">
             <strong>{{ product.nombre }}</strong>
             <small v-if="!expanded.has(product.id) && product.lots.some(lot => lot.vencido)" class="loss-expired-badge">Lotes vencidos</small>
            </span>
            <span class="loss-lots-caption"><IconoAplicacion name="chevron" /> Lotes ({{ product.lots.length }})</span>
           </button>
          </th>
          <td>{{ totalStock(product) }} {{ product.unidad }}</td>
          <td v-if="showLotCosts"></td>
          <td>
           <button v-if="product.lots.some(lot => selectable(lot) || lot.id in quantities)" type="button"
            class="inventory-blue-button inventory-location-blue-action loss-select-all"
            :class="{ 'loss-selection-hidden': !unselectedProductLots(product).length }"
            :aria-label="'Seleccionar todos los lotes de '+product.nombre"
            @click="selectProductLots(product)">Seleccionar todos</button>
          </td>
         </tr>
         <tr class="loss-lots-row">
          <td :colspan="showLotCosts ? 4 : 3">
           <div :id="`loss-lots-${product.id}`" class="loss-lots-panel" :class="{ 'is-expanded': expanded.has(product.id) }" :inert="!expanded.has(product.id)">
            <div class="loss-lots-clip">
             <table class="inventory-list-table loss-table" :aria-label="`Lotes de ${product.nombre}`">
              <colgroup><col class="loss-col-item"><col class="loss-col-balance"><col v-if="showLotCosts" class="loss-col-cost"><col></colgroup>
              <thead class="sr-only"><tr><th scope="col">Lote</th><th scope="col">Saldo actual</th><th v-if="showLotCosts" scope="col">Costo del lote</th><th scope="col">Cantidad a retirar</th></tr></thead>
              <tbody>
               <tr v-for="lot in product.lots" :key="lot.id" class="loss-lot">
                <th scope="row">
                 <label class="loss-lot-check"><input type="checkbox" :checked="(lot.id in quantities)" :disabled="!selectable(lot)" @change="toggleLot(lot,$event.target.checked)" /><span>{{ lot.lote }}</span></label>
                 <small :class="{ 'loss-expired': lot.vencido }">{{ lot.vencimiento ? (lot.vencido?'Venció el ':'Vence ')+lot.vencimiento.split('-').reverse().join('/') : 'Sin vencimiento' }}</small>
                 <small v-if="lot.bloqueado">Bloqueado</small>
                </th>
                <td>{{ showQuantity(lot.fisico) }} {{ lot.unidad }}<small v-if="decimal(lot.reservado)>0n">{{ showQuantity(lot.reservado) }} reservadas</small></td>
                <td v-if="showLotCosts">{{ lot.costo_lote == null ? 'Sin costo definido' : lotCostFormat.format(lot.costo_lote) }}</td>
                <td class="loss-lot-quantity-cell">
                 <div class="loss-lot-quantity-slot">
                 <div v-if="(lot.id in quantities) && (!lot.vencido || selectable(lot))" class="loss-quantity"
                  :style="{ '--quantity-length': String(lot.vencido ? showQuantity(lot.fisico) : quantities[lot.id]).length }">
                  <input v-if="lot.vencido" type="text" :value="showQuantity(lot.fisico)" readonly
                   :aria-label="'Cantidad fija del lote '+lot.lote+' en '+lot.unidad" />
                  <input v-else v-model.trim="quantities[lot.id]" type="text" :inputmode="lot.dimension==='conteo'?'numeric':'decimal'" :aria-label="'Cantidad del lote '+lot.lote+' en '+lot.unidad" :aria-invalid="Boolean(lotQuantityError(lot))" />
                  <span aria-hidden="true">{{ lot.unidad }}</span>
                 </div>
                 <small v-if="lotQuantityError(lot)" class="field-error">{{ lotQuantityError(lot) }}</small>
                 <small v-else-if="lot.vencido && !(lot.id in quantities)" class="loss-quantity-hint">{{ selectable(lot) ? '—' : 'Saldo reservado' }}</small>
                 <small v-else-if="!lot.vencido && selectable(lot)" class="loss-quantity-hint">{{ showQuantity(lot.disponible) }} {{ lot.unidad }} máx.</small>
                 </div>
                </td>
               </tr>
              </tbody>
             </table>
            </div>
           </div>
          </td>
         </tr>
        </template>
        <tr v-if="!visible.length"><td :colspan="showLotCosts ? 4 : 3">{{ expiredStockId && !eligibleLots.length ? 'El lote vencido ya no tiene existencias en esta ubicación o dejó de estar vencido.' : 'No hay lotes para mostrar.' }}</td></tr>
       </tbody>
      </table>
      </div>
      <!-- Usa el componente PaginacionSistema para el funcionamiento de descontar. -->
      <PaginacionSistema v-if="pages>1" v-model="page" :pages="pages" label="Páginas de insumos">{{ groups.length }} insumos</PaginacionSistema>
     </div>
     <div class="loss-selection-bar">
      <div>
       <strong>{{ selected.length }} {{ selected.length===1 ? 'lote seleccionado' : 'lotes seleccionados' }}</strong>
       <p v-if="issue" id="loss-issue">{{ issue }}</p>
      </div>
      <p v-if="selected.length" class="loss-selection-total">Costo total a retirar: <strong>{{ inventoryMoney(selectedCost) }}</strong></p>
      <button type="submit" class="inventory-primary-button" :disabled="Boolean(issue)||pending||Boolean(error)" :aria-describedby="issue?'loss-issue':undefined">{{ canApplyDirectLoss ? 'Continuar' : 'Enviar solicitud' }}</button></div>
    </form>
   </template>

    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <dl v-if="showingHistory && data" class="loss-history-metrics">
     <div v-for="metric in historyMetrics" :key="metric.label" class="loss-history-metric" :data-tone="metric.tone">
      <span class="loss-history-icon"><IconoAplicacion :name="metric.icon" /></span>
      <div class="loss-history-metric-copy"><dt>{{ metric.label }}</dt><dd>{{ metric.value }}</dd></div>
     </div>
    </dl>
    <section v-if="showingHistory && data" class="inventory-list-panel loss-requests" aria-labelledby="loss-history-list-title">
     <h2 id="loss-history-list-title" class="inventory-list-title loss-history-list-title"><IconoAplicacion name="list" />Solicitudes y bajas de inventario</h2>
     <p v-if="!requests.length">No hay bajas ni solicitudes para mostrar en esta sucursal.</p>
     <details v-for="request in visibleRequests" :key="request.id" class="loss-request" :data-status="request.estado"
      :open="request.id===firstPendingRequest">
      <summary>
       <span class="loss-request-summary">
        <span class="loss-request-status" :data-status="request.estado"><IconoAplicacion :name="requestIcons[request.estado]" />{{ status[request.estado] }}</span>
        <span class="loss-request-meta">
         <span><IconoAplicacion name="calendar" /><time :datetime="request.solicitado_en">{{ date(request.solicitado_en) }}</time></span>
         <span><IconoAplicacion name="user" />{{ request.solicitante }}</span>
         <span><IconoAplicacion name="pin" />{{ request.ubicacion }}</span>
        </span>
       </span>
       <IconoAplicacion name="chevron" aria-hidden="true" />
      </summary>
      <div class="loss-request-body">
       <dl>
        <template v-if="lossReasons.some(option => request.motivo.startsWith(option + '\n'))">
         <div><dt>Motivo de la Baja</dt><dd>{{ request.motivo.split('\n', 1)[0] }}</dd></div>
         <div><dt>Comentario</dt><dd>{{ request.motivo.slice(request.motivo.indexOf('\n') + 1) }}</dd></div>
        </template>
        <div v-else><dt>Motivo de la Baja</dt><dd>{{ request.motivo }}</dd></div>
        <div v-if="request.supervisor"><dt>{{ request.baja_directa ? 'Aplicó la baja directa' : 'Revisó' }}</dt><dd>{{ request.supervisor }}</dd></div>
        <div v-if="request.motivo_rechazo"><dt>Motivo del rechazo</dt><dd>{{ request.motivo_rechazo }}</dd></div>
       </dl>
       <div class="loss-review-table-wrap">
        <table class="inventory-list-table inventory-list-red-header loss-review-table loss-history-table" aria-label="Lotes de la solicitud">
         <thead><tr><th scope="col">#</th><th scope="col">Insumo y lote</th><th scope="col">{{ request.estado === 'aplicado' ? 'Cantidad retirada' : 'Cantidad solicitada' }}</th></tr></thead>
         <tbody v-preserve-table-scroll="historyLotPage(request)">
          <tr v-for="(lot,i) in visibleHistoryLots(request)" :key="i">
           <td>{{ (historyLotPage(request)-1)*historyLotPageSize+i+1 }}</td>
           <th scope="row">{{ lot.nombre }}<small>{{ lot.lote }}</small></th>
           <td>{{ showQuantity(lot.cantidad) }} {{ lot.unidad }}</td>
          </tr>
         </tbody>
        </table>
       </div>
       <PaginacionSistema v-if="request.lotes.length > historyLotPageSize" :model-value="historyLotPage(request)" :pages="Math.ceil(request.lotes.length / historyLotPageSize)" label="Paginación de lotes de la solicitud" @update:model-value="historyLotPages[request.id] = $event" />
      </div>
      <div v-if="data.reviewer && !request.propia && request.estado==='solicitado'" class="loss-actions">
       <!-- Botón «Rechazar». Permite usar esta acción con el ratón o el teclado. -->
       <button type="button" class="inventory-secondary-button" @click="openReview('reject',request)">Rechazar</button>
       <!-- Botón «Revisar y aprobar». Permite usar esta acción con el ratón o el teclado. -->
       <button type="button" class="inventory-primary-button" @click="openReview('approve',request)">Revisar y aprobar</button>
      </div>
     </details>
     <PaginacionSistema v-if="requestsPages>1" v-model="requestsPage" :pages="requestsPages" label="Paginación de bajas" />
    </section>

   <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
   <dialog ref="reviewDialog" class="inventory-small-dialog loss-dialog" aria-labelledby="loss-dialog-title" @cancel="submitting && $event.preventDefault()">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form v-if="action" @submit.prevent="submitReview">
     <header class="loss-dialog-heading">
      <div>
       <h2 id="loss-dialog-title">{{ {request:action.direct ? 'Revisar baja de inventario' : 'Revisar solicitud de Baja',approve:'Aprobar Baja de inventario',reject:'Rechazar solicitud'}[action.kind] }}<template v-if="confirmationLocation"> - {{ confirmationLocation }}</template></h2>
      </div>
      <button type="button" class="inventory-status-close" :disabled="submitting" aria-label="Cerrar revisión" @click="reviewDialog.close()"><IconoAplicacion name="close" /></button>
     </header>
     <dl v-if="action.request?.motivo" class="loss-review-reason"><dt>Motivo de la Baja</dt><dd>{{ action.request.motivo }}</dd></dl>
     <section v-if="action.kind==='request'" class="loss-review-fields" aria-label="Datos de la baja">
      <label class="flow-field">
       <span>Motivo de la Baja *</span>
       <select v-model="reason" required :disabled="submitting">
        <option disabled value="">Selecciona un motivo</option>
        <option v-for="option in lossReasons" :key="option">{{ option }}</option>
       </select>
      </label>
      <label v-if="lossReasons.includes(reason)" class="flow-field">
       <span>Comentario *</span>
       <textarea v-model="comment" required :maxlength="inventoryLossCommentLimit" rows="3" :disabled="submitting" aria-describedby="loss-comment-count" placeholder="Describe la razón de esta baja" />
       <small id="loss-comment-count" class="loss-comment-count">{{ comment.length }} / {{ inventoryLossCommentLimit }} caracteres</small>
      </label>
     </section>
     <div class="loss-review-table-wrap" role="region" aria-label="Lotes de la solicitud" tabindex="0">
      <table class="inventory-list-table inventory-list-red-header loss-review-table">
       <thead><tr><th scope="col">Insumo y lote</th><th v-if="action.kind==='request'" scope="col">Saldo actual</th><th v-if="action.kind==='request'" scope="col">Costo del lote</th><th scope="col">Cantidad a retirar</th></tr></thead>
       <tbody v-preserve-table-scroll="reviewLotPage">
        <tr v-for="(lot, index) in reviewLotRows" :key="lot.id ?? index">
         <th scope="row">{{ lot.nombre }}<small>{{ lot.lote }}</small></th>
         <td v-if="action.kind==='request'">{{ showQuantity(lot.fisico) }} {{ lot.unidad }}</td>
         <td v-if="action.kind==='request'">{{ lot.costo_lote == null ? 'Sin costo definido' : lotCostFormat.format(lot.costo_lote) }}</td>
         <td>{{ action.kind==='request' ? quantities[lot.id] : showQuantity(lot.cantidad) }} {{ lot.unidad }}</td>
        </tr>
       </tbody>
      </table>
     </div>
     <PaginacionSistema v-if="reviewLotPages > 1" v-model="reviewLotPage" :pages="reviewLotPages" label="Paginación de lotes a retirar" />
     <p v-if="action.kind==='request'" class="loss-review-note">{{ action.direct ? 'Al confirmar, se descontarán estas cantidades de los lotes indicados.' : 'El inventario se actualizará cuando otro supervisor apruebe la solicitud.' }}</p>
     <label v-if="action.kind==='reject'" class="flow-field"><span>Motivo del rechazo *</span><textarea v-model="rejection" maxlength="500" rows="3" required /></label>
     <p v-else-if="action.kind==='approve'">Al confirmar, se descontarán estas cantidades de los lotes indicados.</p>
     <p v-if="actionError" class="inventory-validation-banner" role="alert">{{ actionError }}</p>
     <div class="loss-actions">
      <!-- Usa el componente BotonRegresarInventario para el funcionamiento de descontar. -->
      <BotonRegresarInventario  :disabled="submitting" @click="reviewDialog.close()">Volver</BotonRegresarInventario>
      <button class="inventory-primary-button" :disabled="reviewBlocked" type="submit">
       {{ submitting ? 'Guardando…' : {request:action.direct ? 'Confirmar' : 'Enviar a aprobación',approve:'Aprobar y descontar',reject:'Confirmar rechazo'}[action.kind] }}
      </button>
     </div>
    </form>
   </dialog>
   <dialog ref="confirmationDialog" class="inventory-small-dialog loss-confirmation-dialog"
    role="alertdialog" aria-labelledby="loss-confirmation-title" aria-describedby="loss-confirmation-description"
    @cancel="submitting && $event.preventDefault()">
    <h2 id="loss-confirmation-title">¿Confirmar la baja de inventario?</h2>
    <p id="loss-confirmation-description">
     Se descontarán las cantidades indicadas en
     <strong>{{ confirmationLotCount }} {{ confirmationLotCount===1 ? 'lote' : 'lotes' }}</strong><template v-if="confirmationLocation"> de <strong>{{ confirmationLocation }}</strong></template>.
     La baja quedará registrada en el historial.
    </p>
    <p v-if="actionError" class="inventory-validation-banner" role="alert">{{ actionError }}</p>
    <p v-else-if="reviewBlocked && !submitting" role="status">Vuelve a la revisión para comprobar los datos de la baja.</p>
    <div class="loss-actions">
     <button type="button" class="inventory-secondary-button" :disabled="submitting" autofocus @click="confirmationDialog.close()">Volver a revisar</button>
     <button type="button" class="inventory-primary-button" :disabled="reviewBlocked" @click="confirm">{{ submitting ? 'Guardando…' : 'Sí, aplicar baja' }}</button>
    </div>
   </dialog>
  </main>
 </EstructuraSistema>
</template>

<style scoped>
.loss-expired-locations {
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(min(100%, 15rem),1fr));
  gap:12px;
  margin:18px 0 0;
  padding:0;
  list-style:none;
}
.loss-expired-location {
  display:grid;
  grid-template-columns:auto minmax(0,1fr) auto;
  align-items:center;
  gap:12px;
  min-height:76px;
  height:100%;
  padding:12px;
  border:1px solid var(--loss-line);
  border-radius:12px;
  background:var(--loss-surface);
  color:inherit;
  text-decoration:none;
  transition:border-color 160ms ease, background-color 160ms ease;
}
.loss-expired-location:hover, .loss-expired-location:focus-visible { border-color:var(--loss-blue); }
.loss-expired-location:focus-visible { outline:2px solid var(--loss-blue); outline-offset:2px; }
.loss-expired-location-icon {
  display:grid;
  place-items:center;
  width:38px;
  height:38px;
  border-radius:10px;
  color:var(--loss-blue);
  background:color-mix(in srgb,var(--loss-blue) 12%,transparent);
}
.loss-expired-location-icon svg { width:20px; height:20px; }
.loss-expired-location-copy { display:grid; gap:4px; overflow-wrap:anywhere; }
.loss-expired-location-copy strong { font-size:15px; line-height:1.3; }
.loss-expired-location-copy > span { color:var(--loss-warning); font-size:13px; }
.loss-expired-location-arrow { display:grid; color:var(--loss-muted); transform:rotate(-90deg); }
.loss-expired-location-arrow svg { width:16px; height:16px; }
@media (prefers-reduced-motion:reduce) {
  .loss-expired-location { transition:none; }
}
.loss-selection-hidden { visibility:hidden; }

.loss-main {
  --loss-muted: #526681;
  --loss-line: #dce4ef;
  --loss-surface: #f4f7fb;
  --loss-blue: #285a93;
  --loss-warning: #a31b34;
  max-width: 1240px;
}

.loss-confirmation-dialog { width: min(100% - 24px, 480px); }
.loss-confirmation-dialog h2 { margin: 0; font-size: clamp(20px, 2.5vw, 24px); line-height: 1.25; }
.loss-confirmation-dialog > p { line-height: 1.55; overflow-wrap: anywhere; }
.loss-heading, .loss-actions, .loss-selection-bar, .loss-dialog-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.loss-main .loss-heading h1 { min-width: 0; font-size: clamp(26.1px, 3.15vw, 36px); line-height: 1.15; overflow-wrap: anywhere; }
.loss-heading-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.loss-intro p, .loss-dialog-heading p, .loss-review-note {
  color: var(--loss-muted);
  font-size: 15px;
  line-height: 1.5;
}
.loss-form, .loss-requests { display: grid; gap: 16px; margin-bottom: 16px; }
.loss-form p, .loss-requests p { margin: 0; }
.loss-intro h2, .loss-table-heading h2 { margin: 0 0 5px; font-size: clamp(20px, 2.1vw, 24px); }
.loss-intro h2 { font-size: clamp(22px, 2.31vw, 26.4px); }
.loss-table-heading input, .loss-lot td input {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 9px 11px;
  border: 1px solid var(--loss-line);
  border-radius: 8px;
  color: inherit;
  background: var(--loss-surface);
  font: inherit;
  font-size: 16px;
}
.loss-table-heading input { width: min(100%, 360px); }
.loss-table-heading { display:grid; gap:6px; margin-bottom:10px; }
.loss-table-tools { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.loss-table-tools button { max-width:100%; white-space:normal; }
.loss-table-scroll, .loss-review-table-wrap { overflow: auto; overscroll-behavior-inline: contain; }
.loss-products { min-width: 0; border-color: var(--loss-line); }
.loss-table { min-width: 590px; table-layout: fixed; }
.loss-col-item { width: 38%; }
.loss-col-balance, .loss-col-cost { width: 19%; }
.loss-table :is(th,td):is(:nth-child(2), :nth-child(3)) { text-align: center; }

.loss-table .loss-lots-row > td { padding: 0; border: 0; }
.loss-lots-panel { display: grid; grid-template-rows: minmax(0, 0fr); opacity: 0; visibility: hidden; }
.loss-lots-panel.is-expanded { grid-template-rows: minmax(0, 1fr); opacity: 1; visibility: visible; }
.loss-lots-clip { min-height: 0; overflow: hidden; }
@media (prefers-reduced-motion: no-preference) {
 .loss-lots-panel { transition: grid-template-rows 200ms ease, opacity 200ms ease, visibility 200ms ease; }
 .loss-lots-toggle svg { transition: transform 200ms ease; }
}
.loss-table :is(th,td), .loss-review-table :is(th,td) {
  padding: 10px 9px;
  vertical-align: middle;
  overflow-wrap: anywhere;
  font-size: 14px;
}
.loss-table thead th { background: var(--loss-surface); }
.loss-table :is(th,td):nth-child(-n+3), .loss-table .loss-quantity-hint, .loss-lot td input { font-size: 16.1px; }
.loss-lot input[readonly] { cursor: default; background: transparent; }
.loss-table small { display: block; margin-top: 4px; }
.loss-lots-toggle { display: grid; width: 100%; gap: 5px; text-align: start; border: 0; padding: 0; background: transparent; color: inherit; font: inherit; min-height: 44px; }
.loss-product-label { display: grid; grid-template-columns: minmax(0, min(52%, 10rem)) auto; align-items: start; justify-items: start; gap: 8px; }
.loss-lots-toggle .loss-expired-badge {
  margin: 0;
  align-self: center;
  padding: 2px 7px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--loss-warning) 12%, transparent);
  color: var(--loss-warning);
  font-size: 12px;
  font-weight: 700;
}
.loss-lots-caption { display: flex; align-items: center; gap: 4px; color: var(--loss-blue); font-size: 15px; }
.loss-lots-toggle svg { width: 14px; height: 14px; }
.loss-lots-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }
.loss-lot { background: color-mix(in srgb, var(--loss-surface) 75%, transparent); }
.loss-lot-check { display: flex; gap: 8px; align-items: start; min-height: 30px; }
.loss-lot-check input { flex: none; width: 20px; height: 20px; accent-color: #ed142c; }
.loss-lot .loss-expired { color: var(--loss-warning); font-size: 14px; }
.loss-quantity { display: flex; align-items: center; gap: 8px; font-size: 16.1px; }
.loss-lot .loss-quantity input {
  width: max(52px, calc(var(--quantity-length) * 1ch + 24px));
  min-width: 0;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.loss-select-all { min-height: 34px; padding: 5px 9px; font-size: 12px; }
@media (any-pointer: coarse) {
 .loss-select-all { min-height: 44px; }
}
.loss-lot-quantity-slot { display:grid; align-content:center; min-height:44px; }
.loss-table-scroll:focus:not(:focus-visible) { outline:none; }
.loss-selection-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); padding: 12px; border-radius: 10px; background: var(--loss-surface); }
.loss-selection-bar button { grid-column: 3; justify-self: end; }
.loss-selection-bar .loss-selection-total { margin: 0; text-align: center; }
.loss-selection-bar strong { font-size: 17px; }
.loss-selection-bar p { margin-top: 3px; color: var(--loss-muted); font-size: 15px; }
.loss-actions { justify-content: flex-end; margin-top: 16px; }
.loss-actions :is(button, a), .loss-selection-bar button { min-height: 44px; }
.loss-history-heading { display:flex; align-items:center; gap:12px; min-width:0; }
.loss-history-heading p { margin:3px 0 0; color:var(--loss-muted); }
.loss-history-metrics {
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:12px;
  margin:0 0 16px;
}
.loss-history-metric {
  display:flex;
  align-items:center;
  gap:12px;
  min-width:0;
  padding:12px;
  border:1px solid color-mix(in srgb,var(--history-tone) 17%,var(--loss-line));
  border-radius:10px;
  background:color-mix(in srgb,var(--history-tone) 8%,transparent);
}
[data-tone="red"] { --history-tone:#d92942; }
[data-tone="amber"] { --history-tone:#d48b05; }
[data-tone="green"] { --history-tone:#16875a; }
[data-tone="blue"] { --history-tone:#2672c8; }
.loss-history-icon {
  display:grid;
  place-items:center;
  flex:none;
  width:38px;
  height:38px;
  border-radius:8px;
  background:color-mix(in srgb,var(--history-tone) 14%,transparent);
  color:var(--history-tone);
}
.loss-history-icon svg { width:24px; height:24px; }
.loss-history-metric-copy { min-width:0; }
.loss-history-metric dt { color:var(--loss-muted); }
.loss-history-metric dd { margin:3px 0 0; font-size:clamp(15px,1.45vw,20px); font-weight:750; }
.loss-history-list-title { display:flex; align-items:center; gap:10px; margin:0; }
.loss-history-list-title svg { width:21px; height:21px; color:var(--loss-blue); flex:none; }
@media (max-width:960px) {
 .loss-history-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media (max-width:440px) {
 .loss-history-metric { flex-wrap:wrap; gap:6px; }
}
.loss-request { border: 1px solid var(--loss-line); border-radius: 12px; overflow-wrap: anywhere; }
.loss-request summary {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px; cursor: pointer; list-style: none;
  background: var(--loss-surface); border-radius: 11px;
}
.loss-request summary::-webkit-details-marker { display: none; }
.loss-request summary svg { width: 16px; height: 16px; flex: none; }
.loss-request[open] summary { border-radius: 11px 11px 0 0; border-bottom: 1px solid var(--loss-line); }
.loss-request[open] summary > svg { transform: rotate(180deg); }
.loss-request[data-status="solicitado"] { border-color:color-mix(in srgb,#e7ad38 45%,var(--loss-line)); }
.loss-request[data-status="solicitado"] summary { background:color-mix(in srgb,#e7ad38 10%,var(--loss-surface)); }
.loss-request-summary, .loss-request-meta { display:flex; align-items:center; flex-wrap:wrap; gap:6px 16px; }
.loss-request-meta { color:var(--loss-muted); }
.loss-request-meta > span { display:inline-flex; align-items:center; gap:6px; min-width:0; }
.loss-request-status { display:inline-flex; align-items:center; gap:6px; padding:3px 8px; border-radius:6px; background:#fff0cb; color:#684500; font-size:.85em; font-weight:650; }
.loss-request-status[data-status="aplicado"] { background: #def5e8; color: #17543a; }
.loss-request-status[data-status="rechazado"] { background: #fce2e6; color: #861c31; }
.loss-request-body { display: grid; gap: 12px; padding: 12px; }
.loss-request-body dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:0; }
.loss-request-body dl > div { min-width:0; padding:10px 12px; border-radius:8px; background:var(--loss-surface); }
.loss-request-body dt { font-weight: 700; }
.loss-request-body dd { margin: 0; white-space: pre-wrap; }
.loss-request .loss-actions { padding: 0 12px 12px; margin-top: 0; }
.loss-request .loss-history-table { min-width: 0; }
.loss-history-table tbody tr:nth-child(even) { background:var(--loss-surface); }
.loss-request .loss-history-table th:first-child { width:42px; text-align:center; }
.loss-request .loss-history-table :is(td:first-child,th:first-child) { text-align:center; }
.loss-request .loss-history-table :is(th,td):nth-child(2) { text-align:start; }
.loss-request .loss-history-table th:last-child { width:30%; }
.loss-dialog { width: min(100% - 24px, 900px); max-height: calc(100dvh - 24px); overflow: auto; }
.loss-dialog-heading { flex-wrap: nowrap; align-items: flex-start; }
.loss-dialog-heading h2 { margin: 0; font-size: clamp(21px, 2.7vw, 27px); line-height: 1.2; }
.loss-dialog-heading p { margin: 5px 0 0; }
.loss-dialog-heading button { flex: none; }
.loss-dialog-heading svg { width: 20px; height: 20px; }
.loss-review-reason { padding: 12px; background: var(--loss-surface); border-radius: 8px; overflow-wrap: anywhere; }
.loss-review-reason dt { font-weight: 700; }
.loss-review-reason dd { margin: 4px 0 0; white-space: pre-wrap; }
.loss-review-fields {
  --field-bg: #fff;
  --field-text: #182942;
  --field-border: #8393aa;
  --field-placeholder: #566982;
  --field-focus: #275fb0;
  display: grid;
  gap: 16px;
  margin: 20px 0;
}
.loss-review-fields .flow-field { display:grid; gap:7px; min-width:0; color:var(--field-text); }
.loss-review-fields .flow-field:has(select) { width: min(100%, 264px); }
.loss-review-fields .flow-field:has(textarea) { width: min(100%, 328px); }
.loss-review-fields .flow-field > span { font-weight:650; }
.loss-comment-count { justify-self:end; color:var(--field-placeholder); }
.loss-review-fields .flow-field > :is(select, textarea) {
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  padding: 11px 13px;
  border: 1px solid var(--field-border);
  border-radius: 8px;
  background: var(--field-bg);
  color: var(--field-text);
  font: inherit;
  font-size: max(1rem, 16px);
}
.loss-review-fields .flow-field > :is(select, textarea):hover:enabled { border-color:var(--field-focus); }
.loss-review-fields .flow-field > :is(select, textarea):focus {
  outline:2px solid var(--field-focus);
  outline-offset:2px;
}
.loss-review-fields .flow-field > :is(select, textarea):disabled { opacity:.65; }
.loss-review-fields .flow-field > textarea::placeholder { color:var(--field-placeholder); opacity:1; }
.loss-review-fields .flow-field > select {
  appearance:none;
  height:48px;
  padding-inline-end:40px;
  cursor:pointer;
}
.loss-review-fields .flow-field > select:disabled { cursor:default; }
.loss-review-fields .flow-field:has(select) { position:relative; align-self:start; }
.loss-review-fields .flow-field:has(select)::after {
  content:'';
  position:absolute;
  inset-inline-end:16px;
  bottom:22px;
  width:8px;
  height:8px;
  border:solid var(--field-text);
  border-width:0 2px 2px 0;
  transform:rotate(45deg);
  pointer-events:none;
}
.loss-dialog-heading + .loss-review-table-wrap { margin-top: 16px; }
.loss-review-fields textarea { resize: vertical; cursor:text; }
.loss-review-table-wrap { border: 1px solid var(--loss-line); border-radius: 10px; }
.loss-review-table { table-layout: fixed; min-width: 520px; }
.loss-review-table th:first-child { width: 40%; }
.loss-review-table :is(th,td):not(:first-child) { text-align: center; }
.loss-review-table th small { display: block; margin-top: 4px; font-weight: 400; }
.loss-review-table :is(th,td):last-child { text-align: end; }
.loss-review-table td:last-child { font-weight: 700; }
@media (max-width: 600px) {
 .loss-request-body dl { grid-template-columns: minmax(0, 1fr); }
 .loss-form, .loss-products, .loss-requests { padding: 12px; }
 .loss-table-heading input { width: 100%; }
 .loss-selection-bar { grid-template-columns: minmax(0, 1fr) auto; }
 .loss-selection-bar .loss-selection-total { grid-column: 1; grid-row: 2; text-align: start; }
 .loss-selection-bar button { grid-column: 2; grid-row: 1 / span 2; }
}
</style>
<style>
html[data-theme="dark"] .loss-dialog .loss-review-fields {
  --field-bg: #192331;
  --field-text: #eaf0f9;
  --field-border: #74849d;
  --field-placeholder: #adbbcf;
  --field-focus: #a6c8ff;
  color-scheme: dark;
}
html[data-theme="dark"] .loss-main {
  --loss-muted: #bdcbe0;
  --loss-line: #495970;
  --loss-surface: #273344;
  --loss-blue: #aacdff;
  --loss-warning: #ff9aab;
  --loss-lot-background: #242d3d;
  --loss-lot-hover: #303d52;
  color-scheme: dark;
}
html[data-theme="dark"] .loss-main .loss-lot > :is(th, td) { background: var(--loss-lot-background); }
html[data-theme="dark"] .loss-main .loss-lot:hover > :is(th, td) { background: var(--loss-lot-hover); }
html[data-theme="dark"] .loss-main :is(.loss-table-heading input, .loss-lot td input)::placeholder {
  color: var(--loss-muted);
  opacity: 1;
}
</style>
