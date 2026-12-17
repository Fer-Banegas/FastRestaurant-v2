<script setup>
/* Este archivo reúne el funcionamiento de descontar. */
import {inventoryDraftScope,readInventoryDraft,writeInventoryDraft,removeInventoryDraft,INVENTORY_DRAFT_TTL} from '~/utils/inventoryDraftStore.js'
import {inventoryReceiptReturn} from '~/utils/inventoryReceiptReturn.js'
import {parseInventoryDecimal, displayInventoryDecimal, estimatedLineCents, inventoryMoney} from '~/utils/inventoryDecimal'
import {vInventoryNumber} from '~/utils/inventoryNumericInput'
import {downloadStatus, inventoryTablePdf, receiptPdfName} from '~/utils/inventoryStatusExport.client'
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
const resultDialog = ref(null)
const lossResult = ref(null)
const exportingLoss = ref(false)
const lossPdfError = ref('')
const lossPdfDialog = ref(null)
const lossPdfUrl = ref('')
function clearLossPdfPreview(){
 if (lossPdfUrl.value) URL.revokeObjectURL(lossPdfUrl.value)
 lossPdfUrl.value=''
}
onBeforeUnmount(clearLossPdfPreview)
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
 resultDialog.value?.close()
 lossResult.value=null
 lossPdfError.value=''
 lossPdfDialog.value?.close()
 clearLossPdfPreview()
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
 for (const lot of unselectedExpiredLots.value.slice(0,remaining)) cambiarSeleccionDelLote(lot,true)
}
const selected = computed(()=>eligibleLots.value.filter(lot=>(lot.id in quantities)))
const selectedCost = computed(() => {
 let total = 0n
 for (const lot of selected.value) {
  if (validarCantidadDelLote(lot,true)) return null
  const quantity = displayInventoryDecimal(decimal(quantities[lot.id]))
  const cost = estimatedLineCents(quantity, lot.costo_unitario)
  if (cost === null) return null
  total += cost
 }
 return total
})
/* Prepara los datos de lote, cantidad, error que usa esta operación. */
function validarCantidadDelLote(lot, requireQuantity = false) {
  if (!(lot.id in quantities)) return '';
  if (selectedVersions.get(lot.id) !== lot.version) return 'El saldo cambió. Vuelve a seleccionar el lote.';
  if (!requireQuantity && !lot.vencido && quantities[lot.id] === '') return '';
  const amount = decimal(quantities[lot.id]);
  if (!amount || amount <= 0n) return 'Ingresa una cantidad mayor que cero.';
  if (amount > decimal(lot.disponible)) return `La cantidad supera el saldo disponible de ${showQuantity(lot.disponible)} ${lot.unidad}.`;
  if (lot.vencido && amount !== decimal(lot.fisico)) return 'Vuelve a seleccionar el lote vencido para retirar su saldo completo.';
  if ((lot.dimension === 'conteo' || lot.unidad === 'PORCION') && amount % 1000000n) return 'Ingresa una cantidad entera.';
  return '';
}
const issue = computed(()=>{
 if (!selected.value.length) return 'Selecciona al menos un lote.'
 if (selected.value.length>100) return 'Selecciona un máximo de 100 lotes.'
 if (selected.value.some(lot=>validarCantidadDelLote(lot,true))) return 'Revisa las cantidades seleccionadas.'
 return ''
})
// Guarda la versión del lote que se está viendo. Un lote vencido debe salir completo.
function cambiarSeleccionDelLote(lote, seleccionado, usarSaldoDisponible = false) {
  if (!seleccionado || !selectable(lote)) {
    selectedVersions.delete(lote.id)
    delete quantities[lote.id]
    return
  }

  selectedVersions.set(lote.id, lote.version)
  let cantidad = ''
  if (lote.vencido) {
    cantidad = showQuantity(lote.fisico)
  } else if (usarSaldoDisponible) {
    cantidad = showQuantity(lote.disponible)
  }
  quantities[lote.id] = cantidad
}
async function changeLotSelection(lot, event) {
 const checkbox = event.currentTarget
 const row = checkbox.closest('.loss-lot')
 cambiarSeleccionDelLote(lot,checkbox.checked)
 if (!checkbox.checked || lot.vencido) return
 await nextTick()
 row?.querySelector('.loss-quantity input:not([readonly])')?.focus()
}
/* Alterna los datos que corresponden a producto. */
function lotesDelProductoSinSeleccionar(product) {
  return product.lots.filter(lot => selectable(lot) && !(lot.id in quantities));
}
function seleccionarLotesDelProducto(product) {
  expanded.add(product.id);
  for (const lot of lotesDelProductoSinSeleccionar(product)) cambiarSeleccionDelLote(lot, true, true);
}
function toggleExpanded(product) {
 if (expanded.has(product.id)) expanded.delete(product.id)
 else expanded.add(product.id)
}

async function openReview(kind, request = null) {
 if (submitting.value || (kind==='request' && (!canApplyDirectLoss.value || issue.value || pending.value || error.value))) return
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
 let appliedResult = null
 submitting.value=true
 actionError.value=''
 try {
  const options={method:'POST',headers:{'X-FastRestaurant-Request':'1'}}
  if (current.kind==='request') {
   const receiptLots=selected.value.map(lot=>({
    insumo_id:lot.insumo_id,nombre:lot.nombre,lote:lot.lote,unidad:lot.unidad,cantidad:quantities[lot.id],costo_unitario:lot.costo_unitario
   }))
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
   if (result.estado==='aplicado') appliedResult={
    ...result, ubicacion:confirmationLocation.value, motivo:body.reason+'\n'+body.comment,
    solicitante:session.value.usuario.nombre, baja_directa:true, lotes:receiptLots
   }
  } else {
   const result = await $fetch('/api/inventario/bajas/'+current.request.id+'/revision',{
    ...options,body:{decision:current.kind,reason:rejection.value.trim()}
   })
   message.value=current.kind==='approve'?'Solicitud aprobada y baja aplicada.':'Solicitud rechazada.'
   if (result.estado==='aplicado') appliedResult={...current.request,...result,supervisor:session.value.usuario.nombre}
  }
  confirmationDialog.value?.close()
  reviewDialog.value.close()
  if (appliedResult) {
   lossResult.value=appliedResult
   lossPdfError.value=''
   await nextTick()
   resultDialog.value?.showModal()
  }
  await refresh()
  if (appliedResult && lossResult.value?.id===appliedResult.id) {
   lossResult.value=data.value?.requests?.find(request=>request.id===appliedResult.id&&request.estado==='aplicado') ?? appliedResult
  }
 } catch (err) {
  actionError.value=err.data?.message || 'No se pudo completar la operación. Intenta nuevamente.'
 } finally {
  submitting.value=false
 }
}
async function downloadLossReceipt(loss, preview = false) {
 if (exportingLoss.value) return
 exportingLoss.value=true
 lossPdfError.value=''
 try {
  const [reason,...comment] = loss.motivo.split('\n')
  const title = 'Comprobante de Baja de Inventario'
  let total = 0n
  let missingCosts = 0
  const records = loss.lotes.map((lot,index)=>{
   const quantity = showQuantity(lot.cantidad)
   const cost = estimatedLineCents(quantity,lot.costo_unitario)
   if (cost===null) missingCosts++
   else total += cost
   const unit = lot.unidad?.toUpperCase()==='LB' ? 'Libras' : lot.unidad
   return [index+1,lot.nombre,lot.lote,quantity,unit,cost===null?'Sin costo registrado':inventoryMoney(cost)]
  })
  const [totalLabel,totalValue] = missingCosts===0
   ? ['Total de la baja',inventoryMoney(total)]
   : ['Total parcial · faltan costos',missingCosts===records.length?'Sin costos registrados':inventoryMoney(total)]
  const blob = await inventoryTablePdf({
    archiveSection: 'inventario-bajas',
   title:loss.ubicacion ? `${title} - ${loss.ubicacion}` : title,
   details:[
    `Folio: ${loss.codigo}`, `Sucursal: ${session.value.sucursal.nombre}`,
    ...(loss.aplicado_en ? [`Fecha y hora de aplicación: ${date(loss.aplicado_en)}`] : []),
    `Registrado por: ${loss.solicitante}`, `Motivo: ${reason}`,
    ...(comment.length ? [`Comentario: ${comment.join('\n')}`] : []),
    ...(loss.codigo_conversion ? [`Código de conversión: ${loss.codigo_conversion}`] : [])
   ],
   columns:['#','Insumo','Lote','Cantidad retirada','Unidad','Costo retirado'],
   centeredColumns:[0,3,5],
   widths:[45,220,205,135,70,145],
   records,
   summaryCells:[
    [1,`Insumos: ${new Set(loss.lotes.map(lot=>lot.insumo_id ?? lot.nombre)).size}`],
    [3,totalLabel],
    [5,totalValue]
   ],
   footer:title,
   signatures:[
    ['Firma de quien registró la baja',loss.solicitante],
    ['Firma del supervisor o validador del mismo rango',loss.baja_directa ? 'Nombre: __________________________' : loss.supervisor || 'Nombre: __________________________']
   ]
  })
  if (preview) {
   if (!lossPdfDialog.value) return
   clearLossPdfPreview()
   lossPdfUrl.value=URL.createObjectURL(blob)
   lossPdfDialog.value.showModal()
   return
  }
  downloadStatus(blob,receiptPdfName(loss.codigo))
 } catch {
  if (preview) clearLossPdfPreview()
  lossPdfError.value='No se pudo generar el PDF. Intenta nuevamente.'
 } finally {
  exportingLoss.value=false
 }
}
/* Define las opciones de estado que se usan en esta sección. */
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
const appliedAt = request => request.aplicado_en ?? request.solicitado_en
const requests = computed(() => (data.value?.requests ?? []).filter(request=>request.estado==='aplicado')
 .sort((a,b)=>Date.parse(appliedAt(b))-Date.parse(appliedAt(a))))
const historyLocation = ref('')
const historyReason = ref('')
const historyLocations = computed(()=>[...new Set(requests.value.map(request=>request.ubicacion))].sort((a,b)=>a.localeCompare(b,'es-HN')))
const filteredRequests = computed(()=>requests.value.filter(request=>
 (!historyLocation.value || request.ubicacion===historyLocation.value) &&
 (!historyReason.value || request.motivo?.split('\n',1)[0]===historyReason.value)))
const { page: requestsPage, pages: requestsPages, visible: visibleRequests } = usePagedList(filteredRequests,10,[historyLocation,historyReason])
const selectedRequestId = ref(null)
const historyDetail = ref(null)
const selectedRequest = computed(()=>visibleRequests.value.find(request=>request.id===selectedRequestId.value) ?? visibleRequests.value[0])
async function selectHistoryRequest(id){
 selectedRequestId.value=id
 if (!window.matchMedia('(max-width: 720px)').matches) return
 await nextTick()
 historyDetail.value?.focus()
}
const historyMetrics = computed(() => {
 const latest = requests.value.reduce((time, request) => Math.max(time, Date.parse(request.aplicado_en ?? request.solicitado_en) || 0), 0)
 return [
  {label:'Total de bajas',value:requests.value.length,tone:'red'},
  {label:'Última baja',value:latest ? date(latest) : '—',tone:'blue'},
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
     <div><h1>{{ lossHistoryTitle }}</h1><p>Bajas de inventario aplicadas.</p></div>
    </div>
    <h1 v-else>Rebajar Inventario<template v-if="data?.location"> - {{ data.location.nombre }}</template></h1>
    <div class="loss-heading-actions">
     <NuxtLink v-if="!showingHistory" class="loss-history-link" :to="lossHistoryRoute">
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
    <p v-if="!canApplyDirectLoss" class="management-feedback">Tu cuenta no tiene permiso para aplicar bajas de inventario.</p>
    <form v-else class="inventory-list-panel loss-form" @submit.prevent="openReview('request')">
     <div class="loss-intro">
      <div><h2>Baja de inventario</h2><p>Selecciona los lotes e indica la cantidad a retirar. La baja se aplica al confirmar.</p></div>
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
            :class="{ 'loss-selection-hidden': !lotesDelProductoSinSeleccionar(product).length }"
            :aria-label="product.lots.length === 1 ? 'Seleccionar todo el lote de '+product.nombre : 'Seleccionar todos los lotes de '+product.nombre"
            @click="seleccionarLotesDelProducto(product)">{{ product.lots.length === 1 ? 'Seleccionar todo' : 'Seleccionar todos' }}</button>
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
               <tr v-for="lot in product.lots" :key="lot.id" class="loss-lot" :class="{ 'is-selected': lot.id in quantities }">
                <th scope="row">
                 <label class="loss-lot-check"><input type="checkbox" :checked="(lot.id in quantities)" :disabled="!selectable(lot)" @change="changeLotSelection(lot,$event)" /><span>{{ lot.lote }}</span></label>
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
                  <input v-else v-inventory-number v-model="quantities[lot.id]" type="text"
                   :inputmode="lot.dimension==='conteo'||lot.unidad==='PORCION'?'numeric':'decimal'"
                   :aria-label="'Cantidad del lote '+lot.lote+' en '+lot.unidad"
                   :aria-invalid="Boolean(validarCantidadDelLote(lot))"
                   :aria-describedby="validarCantidadDelLote(lot)?'loss-quantity-error-'+lot.id:undefined" />
                  <span aria-hidden="true">{{ lot.unidad }}</span>
                 </div>
                 <small v-if="validarCantidadDelLote(lot)" :id="'loss-quantity-error-'+lot.id" class="field-error" role="alert">{{ validarCantidadDelLote(lot) }}</small>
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
      <button type="submit" class="inventory-primary-button" :disabled="Boolean(issue)||pending||Boolean(error)" :aria-describedby="issue?'loss-issue':undefined">Continuar</button></div>
    </form>
   </template>

    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <dl v-if="showingHistory && data" class="loss-history-metrics">
     <div v-for="metric in historyMetrics" :key="metric.label" class="loss-history-metric" :data-tone="metric.tone">
      <dt>{{ metric.label }}</dt><dd>{{ metric.value }}</dd>
     </div>
    </dl>
    <div v-if="showingHistory && data" class="loss-history-filters">
     <label>Ubicación<span class="loss-history-select"><select v-model="historyLocation"><option value="">Todas las ubicaciones</option><option v-for="location in historyLocations" :key="location">{{ location }}</option></select><IconoAplicacion name="chevron" aria-hidden="true" /></span></label>
     <label>Motivo<span class="loss-history-select"><select v-model="historyReason"><option value="">Todos los motivos</option><option v-for="option in lossReasons" :key="option">{{ option }}</option></select><IconoAplicacion name="chevron" aria-hidden="true" /></span></label>
     <button type="button" class="inventory-secondary-button" :disabled="!historyLocation && !historyReason" @click="historyLocation=''; historyReason=''">Limpiar filtros</button>
    </div>
    <div v-if="showingHistory && data" class="loss-history-layout">
     <section class="inventory-list-panel loss-history-list" aria-labelledby="loss-history-list-title">
      <h2 id="loss-history-list-title" class="inventory-list-title loss-history-list-title"><IconoAplicacion name="list" aria-hidden="true" />Bajas de inventario aplicadas</h2>
      <p v-if="!filteredRequests.length">{{ requests.length ? 'No hay bajas para estos filtros.' : 'No hay bajas aplicadas para mostrar en esta sucursal.' }}</p>
      <ul v-else class="loss-history-entries">
       <li v-for="request in visibleRequests" :key="request.id">
        <button type="button" class="loss-history-entry" :aria-pressed="request.id===selectedRequest?.id" aria-controls="loss-history-detail" @click="selectHistoryRequest(request.id)">
         <span class="loss-request-status"><IconoAplicacion name="check" aria-hidden="true" />Aplicada</span>
         <time :datetime="appliedAt(request)">{{ date(appliedAt(request)) }}</time>
         <span class="loss-history-entry-location"><IconoAplicacion name="pin" aria-hidden="true" />{{ request.ubicacion }}</span>
         <IconoAplicacion class="loss-history-entry-arrow" name="chevron" aria-hidden="true" />
        </button>
       </li>
      </ul>
      <PaginacionSistema v-if="requestsPages>1" v-model="requestsPage" :pages="requestsPages" label="Paginación de bajas" />
     </section>
     <section v-if="selectedRequest" id="loss-history-detail" ref="historyDetail" class="inventory-list-panel loss-request loss-request-body" tabindex="-1" aria-label="Detalle de la baja seleccionada">
      <header><span class="loss-request-status"><IconoAplicacion name="check" aria-hidden="true" />Aplicada</span></header>
      <p v-if="lossPdfError" class="field-error" role="alert">{{ lossPdfError }}</p>
      <dl class="loss-history-description">
       <div><dt>Fecha y hora</dt><dd><time :datetime="appliedAt(selectedRequest)">{{ date(appliedAt(selectedRequest)) }}</time></dd></div>
       <div><dt>Ubicación</dt><dd>{{ selectedRequest.ubicacion }}</dd></div>
       <div><dt>Registró</dt><dd>{{ selectedRequest.solicitante }}</dd></div>
        <template v-if="lossReasons.some(option => selectedRequest.motivo.startsWith(option + '\n'))">
         <div><dt>Motivo de la Baja</dt><dd>{{ selectedRequest.motivo.split('\n', 1)[0] }}</dd></div>
         <div><dt>Comentario</dt><dd>{{ selectedRequest.motivo.slice(selectedRequest.motivo.indexOf('\n') + 1) }}</dd></div>
        </template>
        <div v-else><dt>Motivo de la Baja</dt><dd>{{ selectedRequest.motivo }}</dd></div>
        <div v-if="selectedRequest.codigo_conversion"><dt>Código de conversión</dt><dd>{{ selectedRequest.codigo_conversion }}</dd></div>
        <div v-if="selectedRequest.supervisor"><dt>{{ selectedRequest.baja_directa ? 'Aplicó la baja directa' : 'Revisó' }}</dt><dd>{{ selectedRequest.supervisor }}</dd></div>
       </dl>
       <div class="loss-document">
        <div class="loss-document-heading">
         <strong>Comprobante de baja</strong>
         <span id="loss-history-lot-count">{{ selectedRequest.lotes.length }} {{ selectedRequest.lotes.length===1 ? 'lote retirado' : 'lotes retirados' }}</span>
        </div>
        <div class="loss-document-buttons">
         <button type="button" class="inventory-secondary-button loss-document-download" :disabled="exportingLoss" @click="downloadLossReceipt(selectedRequest)">
          <IconoAplicacion name="download" aria-hidden="true" />Descargar PDF
         </button>
         <button type="button" class="inventory-secondary-button loss-document-download" :disabled="exportingLoss" @click="downloadLossReceipt(selectedRequest,true)">
          <IconoAplicacion name="eye" aria-hidden="true" />Ver PDF
         </button>
        </div>
       </div>
       <div class="loss-review-table-wrap">
        <table class="inventory-list-table inventory-list-red-header loss-review-table loss-history-table" aria-label="Lotes de la baja" aria-describedby="loss-history-lot-count">
         <thead><tr><th scope="col">#</th><th scope="col">Insumo y lote</th><th scope="col">Cantidad retirada</th></tr></thead>
         <tbody :key="selectedRequest.id" v-preserve-table-scroll="historyLotPage(selectedRequest)">
          <tr v-for="(lot,i) in visibleHistoryLots(selectedRequest)" :key="i">
           <td>{{ (historyLotPage(selectedRequest)-1)*historyLotPageSize+i+1 }}</td>
           <th scope="row">{{ lot.nombre }}<small>{{ lot.lote }}</small></th>
           <td>{{ showQuantity(lot.cantidad) }} {{ lot.unidad }}</td>
          </tr>
         </tbody>
        </table>
       </div>
       <PaginacionSistema v-if="selectedRequest.lotes.length > historyLotPageSize" :model-value="historyLotPage(selectedRequest)" :pages="Math.ceil(selectedRequest.lotes.length / historyLotPageSize)" label="Paginación de lotes de la baja" @update:model-value="historyLotPages[selectedRequest.id] = $event" />
     </section>
    </div>

   <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
   <dialog ref="reviewDialog" class="inventory-small-dialog loss-dialog" aria-labelledby="loss-dialog-title" @cancel="submitting && $event.preventDefault()">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form v-if="action" @submit.prevent="submitReview">
     <header class="loss-dialog-heading">
      <div class="loss-review-heading-copy">
       <span v-if="action.kind==='request'" class="loss-history-icon" data-tone="red"><IconoAplicacion name="box" aria-hidden="true" /></span>
       <div>
       <h2 id="loss-dialog-title">{{ {request:action.direct ? 'Revisar baja de inventario' : 'Revisar solicitud de Baja',approve:'Aprobar Baja de inventario',reject:'Rechazar solicitud'}[action.kind] }}<template v-if="confirmationLocation"> - {{ confirmationLocation }}</template></h2>
       <p v-if="action.kind==='request'">Verifica los datos y cantidades antes de {{ action.direct ? 'confirmar la baja' : 'enviar la solicitud' }}.</p>
       </div>
      </div>
      <button type="button" class="inventory-status-close" :disabled="submitting" aria-label="Cerrar revisión" @click="reviewDialog.close()"><IconoAplicacion name="close" /></button>
     </header>
     <dl v-if="action.request?.motivo" class="loss-review-reason"><dt>Motivo de la Baja</dt><dd>{{ action.request.motivo }}</dd></dl>
     <section v-if="action.kind==='request'" class="loss-review-fields" aria-labelledby="loss-review-details-title">
      <h3 id="loss-review-details-title">Datos de la baja</h3>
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
     <div class="loss-review-table-wrap" role="region" aria-label="Lotes de la baja" tabindex="0">
      <table class="inventory-list-table inventory-list-red-header loss-review-table" :class="{ 'loss-numbered-review': action.kind==='request' }">
       <thead><tr><th v-if="action.kind==='request'" scope="col" class="loss-review-index">#</th><th scope="col" class="loss-review-product">Insumo y lote</th><th v-if="action.kind==='request'" scope="col">Saldo actual</th><th v-if="action.kind==='request'" scope="col">Costo del lote</th><th scope="col" class="loss-review-quantity">Cantidad a retirar</th></tr></thead>
       <tbody v-preserve-table-scroll="reviewLotPage">
        <tr v-for="(lot, index) in reviewLotRows" :key="lot.id ?? index">
         <td v-if="action.kind==='request'" class="loss-review-index">{{ (reviewLotPage - 1) * 10 + index + 1 }}</td>
         <th scope="row" class="loss-review-product">{{ lot.nombre }}<small>{{ lot.lote }}</small></th>
         <td v-if="action.kind==='request'">{{ showQuantity(lot.fisico) }} {{ lot.unidad }}</td>
         <td v-if="action.kind==='request'">{{ lot.costo_lote == null ? 'Sin costo definido' : lotCostFormat.format(lot.costo_lote) }}</td>
         <td class="loss-review-quantity">{{ action.kind==='request' ? quantities[lot.id] : showQuantity(lot.cantidad) }} {{ lot.unidad }}</td>
        </tr>
       </tbody>
      </table>
     </div>
     <PaginacionSistema v-if="reviewLotPages > 1" v-model="reviewLotPage" :pages="reviewLotPages" label="Paginación de lotes a retirar" />
     <p v-if="action.kind==='request'" class="loss-review-note"><IconoAplicacion name="info" aria-hidden="true" />{{ action.direct ? 'Al confirmar, se descontarán estas cantidades de los lotes indicados.' : 'El inventario se actualizará cuando otro supervisor apruebe la solicitud.' }}</p>
     <label v-if="action.kind==='reject'" class="flow-field"><span>Motivo del rechazo *</span><textarea v-model="rejection" maxlength="500" rows="3" required /></label>
     <p v-else-if="action.kind==='approve'">Al confirmar, se descontarán estas cantidades de los lotes indicados.</p>
     <p v-if="actionError" class="inventory-validation-banner" role="alert">{{ actionError }}</p>
     <div class="loss-actions" :class="{ 'loss-review-footer': action.kind==='request' }">
      <!-- Usa el componente BotonRegresarInventario para el funcionamiento de descontar. -->
      <BotonRegresarInventario  :disabled="submitting" @click="reviewDialog.close()">Volver</BotonRegresarInventario>
      <button class="inventory-primary-button" :disabled="reviewBlocked" type="submit">
       <IconoAplicacion v-if="action.kind==='request'" name="check" aria-hidden="true" />
       {{ submitting ? 'Guardando…' : {request:action.direct ? 'Confirmar' : 'Enviar a aprobación',approve:'Aprobar y descontar',reject:'Confirmar rechazo'}[action.kind] }}
      </button>
     </div>
    </form>
   </dialog>
   <dialog ref="confirmationDialog" class="inventory-small-dialog loss-confirmation-dialog"
    role="alertdialog" aria-labelledby="loss-confirmation-title" aria-describedby="loss-confirmation-description"
    @cancel="submitting && $event.preventDefault()">
    <header class="loss-confirmation-heading">
     <span class="loss-history-icon loss-confirmation-icon" data-tone="red"><IconoAplicacion name="trash" aria-hidden="true" /></span>
     <div class="loss-confirmation-copy">
    <h2 id="loss-confirmation-title">¿Confirmar la baja de inventario?</h2>
    <p id="loss-confirmation-description">
     Se descontarán las cantidades indicadas en
     <strong>{{ confirmationLotCount }} {{ confirmationLotCount===1 ? 'lote' : 'lotes' }}</strong><template v-if="confirmationLocation"> de <strong>{{ confirmationLocation }}</strong></template>.
     La baja quedará registrada en el historial.
    </p>
     </div>
    </header>
    <p v-if="actionError" class="inventory-validation-banner" role="alert">{{ actionError }}</p>
    <p v-else-if="reviewBlocked && !submitting" role="status">Vuelve a la revisión para comprobar los datos de la baja.</p>
    <footer class="loss-actions loss-confirmation-actions">
     <button type="button" class="inventory-secondary-button" :disabled="submitting" autofocus @click="confirmationDialog.close()"><IconoAplicacion name="arrow" class="loss-confirmation-back-icon" aria-hidden="true" />Volver a revisar</button>
     <button type="button" class="inventory-primary-button" :disabled="reviewBlocked" @click="confirm"><IconoAplicacion name="check" aria-hidden="true" />{{ submitting ? 'Guardando…' : 'Sí, aplicar baja' }}</button>
    </footer>
   </dialog>
   <dialog ref="resultDialog" class="inventory-small-dialog loss-result-dialog"
    aria-labelledby="loss-result-title" aria-describedby="loss-result-description">
    <div v-if="lossResult">
     <span class="loss-result-icon"><IconoAplicacion name="check" aria-hidden="true" /></span>
     <h2 id="loss-result-title">Baja registrada</h2>
     <p id="loss-result-description">
      Se actualizaron las existencias de <strong>{{ lossResult.lotes.length }} {{ lossResult.lotes.length===1 ? 'lote' : 'lotes' }}</strong>.
     </p>
     <p class="loss-result-code">{{ lossResult.codigo }}</p>
     <dl class="loss-result-details">
      <div><dt>Registrado por</dt><dd>{{ lossResult.solicitante }}</dd></div>
      <div><dt>Ubicación</dt><dd>{{ lossResult.ubicacion }}</dd></div>
      <div v-if="lossResult.aplicado_en"><dt>Fecha y hora</dt><dd>{{ date(lossResult.aplicado_en) }}</dd></div>
      <div v-if="lossResult.codigo_conversion"><dt>Código de conversión a porciones</dt><dd>{{ lossResult.codigo_conversion }}</dd></div>
     </dl>
     <p v-if="lossPdfError" class="field-error" role="alert">{{ lossPdfError }}</p>
     <div class="loss-actions loss-result-actions">
      <button type="button" class="inventory-secondary-button" :disabled="exportingLoss" @click="resultDialog.close()">Listo</button>
      <button type="button" class="inventory-blue-button" :disabled="exportingLoss" @click="downloadLossReceipt(lossResult)">
       <IconoAplicacion name="download" aria-hidden="true" />{{ exportingLoss ? 'Generando…' : 'Generar PDF' }}
      </button>
     </div>
    </div>
   </dialog>
   <dialog ref="lossPdfDialog" class="inventory-small-dialog loss-pdf-dialog" aria-labelledby="loss-pdf-title" @close="clearLossPdfPreview">
    <header class="loss-dialog-heading">
     <h2 id="loss-pdf-title">Comprobante de Baja de Inventario</h2>
     <button type="button" class="inventory-status-close" aria-label="Cerrar PDF" autofocus @click="lossPdfDialog.close()"><IconoAplicacion name="close" aria-hidden="true" /></button>
    </header>
    <object v-if="lossPdfUrl" :data="lossPdfUrl" type="application/pdf" aria-label="Vista previa del comprobante">
     <a :href="lossPdfUrl" target="_blank" rel="noopener">Abrir PDF en otra pestaña</a>
    </object>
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
.loss-expired-location:hover, .loss-expired-location:focus-visible {
  border-color: var(--loss-blue);
}
.loss-expired-location:focus-visible {
  outline: 2px solid var(--loss-blue);
  outline-offset: 2px;
}
.loss-expired-location-icon {
  display:grid;
  place-items:center;
  width:38px;
  height:38px;
  border-radius:10px;
  color:var(--loss-blue);
  background:color-mix(in srgb,var(--loss-blue) 12%,transparent);
}
.loss-expired-location-icon svg {
  width: 20px;
  height: 20px;
}
.loss-expired-location-copy {
  display: grid;
  gap: 4px;
  overflow-wrap: anywhere;
}
.loss-expired-location-copy strong {
  font-size: 15px;
  line-height: 1.3;
}
.loss-expired-location-copy > span {
  color: var(--loss-warning);
  font-size: 13px;
}
.loss-expired-location-arrow {
  display: grid;
  color: var(--loss-muted);
  transform: rotate(-90deg);
}
.loss-expired-location-arrow svg {
  width: 16px;
  height: 16px;
}
@media (prefers-reduced-motion:reduce) {
  .loss-expired-location {
    transition: none;
  }
}
.loss-selection-hidden {
  visibility: hidden;
}

.loss-main {
  --loss-muted: #526681;
  --loss-line: #dce4ef;
  --loss-surface: #f4f7fb;
  --loss-blue: #285a93;
  --loss-warning: #a31b34;
  max-width: 1240px;
}

.loss-confirmation-dialog {
  width: min(100% - 24px, 660px);
  padding: clamp(16px, 4vw, 30px);
}
.loss-confirmation-heading {
  display: flex;
  align-items: flex-start;
  gap: clamp(12px, 3vw, 22px);
}
.loss-confirmation-heading .loss-confirmation-icon {
  flex: none;
  border-radius: 50%;
  width: clamp(40px, 8vw, 66px);
  height: clamp(40px, 8vw, 66px);
}
.loss-confirmation-copy {
  min-width: 0;
  border-inline-start: 1px solid var(--loss-line);
  padding-inline-start: clamp(12px, 3vw, 22px);
}
.loss-confirmation-dialog h2 {
  margin: 0;
  font-size: clamp(20px, 2.5vw, 24px);
  line-height: 1.25;
}
.loss-confirmation-dialog p {
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.loss-confirmation-copy p {
  margin: 8px 0 0;
  color: var(--loss-muted);
}
.loss-confirmation-dialog .loss-confirmation-actions {
  justify-content: center;
  border-top: 1px solid var(--loss-line);
  padding-top: 16px;
}
.loss-confirmation-actions button {
  font-size: 14px;
  font-weight: 650;
}
.loss-confirmation-back-icon {
  transform: rotate(180deg);
}
.loss-result-dialog {
  width: min(100% - 24px, 460px);
  text-align: center;
}
.loss-result-dialog h2 {
  margin: 12px 0 0;
}
.loss-result-dialog p {
  margin: 8px 0 0;
  overflow-wrap: anywhere;
}
.loss-result-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  margin: auto;
  border-radius: 50%;
  background: #0c8064;
  color: #fff;
}
.loss-result-icon svg {
  width: 28px;
  height: 28px;
}
.loss-result-code {
  font-weight: 700;
}
.loss-result-details {
  display: grid;
  gap: 8px;
  margin: 16px 0 0;
  padding: 14px;
  border: 1px solid var(--loss-line);
  border-radius: 8px;
  background: var(--loss-surface);
  text-align: start;
}
.loss-result-details dt {
  font-weight: 650;
}
.loss-result-details dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}
.loss-result-dialog .loss-result-actions {
  justify-content: center;
}
.loss-heading, .loss-actions, .loss-selection-bar, .loss-dialog-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.loss-main .loss-heading h1 {
  min-width: 0;
  font-size: clamp(26.1px, 3.15vw, 36px);
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.loss-heading-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.loss-history-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  box-sizing: border-box;
  padding: 5px 10px;
  border: 1px solid var(--loss-history-link-border, #9db7d9);
  border-radius: 8px;
  background: var(--loss-history-link-background, #edf4ff);
  color: var(--loss-history-link-color, #194d8d);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  white-space: nowrap;
}
.loss-history-link svg {
  width: 18px;
  height: 18px;
  flex: none;
}
.loss-history-link:hover {
  background: var(--loss-history-link-hover, #dceaff);
}
.loss-history-link:focus-visible {
  outline: 2px solid #79aaf0;
  outline-offset: 3px;
}
.loss-heading-actions > :is(.loss-history-link, :deep(.inventory-back-button)) {
  min-height: 44.8px;
}
@media (pointer:coarse) {
  .loss-heading-actions > :is(.loss-history-link, :deep(.inventory-back-button)) {
    min-height: 61.6px;
  }
}
.loss-intro p, .loss-dialog-heading p, .loss-review-note {
  color: var(--loss-muted);
  font-size: 15px;
  line-height: 1.5;
}
.loss-form, .loss-requests {
  display: grid;
  gap: 16px;
  margin-bottom: 16px;
}
.loss-form p, .loss-requests p {
  margin: 0;
}
.loss-intro h2, .loss-table-heading h2 {
  margin: 0 0 5px;
  font-size: clamp(20px, 2.1vw, 24px);
}
.loss-intro h2 {
  font-size: clamp(22px, 2.31vw, 26.4px);
}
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
.loss-main .loss-table-heading input {
  width: min(100%, 360px);
  background: var(--loss-search-background, #fff);
  border-color: var(--loss-input-border, #a5b3c7);
}
.loss-table-heading {
  display: grid;
  gap: 6px;
  margin-bottom: 10px;
}
.loss-table-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.loss-table-tools button {
  max-width: 100%;
  white-space: normal;
}
.loss-table-scroll, .loss-review-table-wrap {
  overflow: auto;
  overscroll-behavior-inline: contain;
}
.loss-products {
  min-width: 0;
  border-color: var(--loss-line);
}
.loss-table {
  min-width: 590px;
  table-layout: fixed;
}
.loss-col-item {
  width: 38%;
}
.loss-col-balance, .loss-col-cost {
  width: 19%;
}
.loss-table :is(th,td):is(:nth-child(2), :nth-child(3)) {
  text-align: center;
}

.loss-table .loss-lots-row > td {
  padding: 0;
  border: 0;
}
.loss-lots-panel {
  display: grid;
  grid-template-rows: minmax(0, 0fr);
  opacity: 0;
  visibility: hidden;
}
.loss-lots-panel.is-expanded {
  grid-template-rows: minmax(0, 1fr);
  opacity: 1;
  visibility: visible;
}
.loss-lots-clip {
  min-height: 0;
  overflow: hidden;
}
@media (prefers-reduced-motion: no-preference) {
 .loss-lots-panel {
    transition: grid-template-rows 200ms ease, opacity 200ms ease, visibility 200ms ease;
  }
 .loss-lots-toggle svg {
    transition: transform 200ms ease;
  }
}
.loss-table :is(th,td), .loss-review-table :is(th,td) {
  padding: 10px 9px;
  vertical-align: middle;
  overflow-wrap: anywhere;
  font-size: 14px;
}
.loss-main .loss-table thead th {
  background: var(--loss-table-heading-background, #e9eef6);
}
.loss-table :is(th,td):nth-child(-n+3), .loss-table .loss-quantity-hint, .loss-lot td input {
  font-size: 16.1px;
}
.loss-lot input[readonly] {
  cursor: default;
}
.loss-table small {
  display: block;
  margin-top: 4px;
}
.loss-lots-toggle {
  display: grid;
  width: 100%;
  gap: 5px;
  text-align: start;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  min-height: 44px;
}
.loss-product-label {
  display: grid;
  grid-template-columns: minmax(0, min(52%, 10rem)) auto;
  align-items: start;
  justify-items: start;
  gap: 8px;
}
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
.loss-lots-caption {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--loss-blue);
  font-size: 15px;
}
.loss-lots-toggle svg {
  width: 14px;
  height: 14px;
}
.loss-lots-toggle[aria-expanded="true"] svg {
  transform: rotate(180deg);
}
.loss-main .loss-table .loss-lot > :is(th, td) {
  background: transparent;
}
.loss-main .loss-table .loss-lot.is-selected > :is(th, td) {
  background: var(--loss-surface);
}
.loss-lot.is-selected > th {
  box-shadow: inset 3px 0 var(--loss-lot-selected-accent, #345c93);
}
.loss-lot-check {
  display: flex;
  gap: 8px;
  align-items: start;
  min-height: 30px;
}
.loss-lot-check input {
  flex: none;
  width: 20px;
  height: 20px;
  accent-color: #ed142c;
}
.loss-lot .loss-expired {
  color: var(--loss-warning);
  font-size: 14px;
}
.loss-quantity {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16.1px;
}
.loss-main .loss-lot .loss-quantity input {
  width: max(52px, calc(var(--quantity-length) * 1ch + 24px));
  min-width: 0;
  text-align: center;
  font-variant-numeric: tabular-nums;
  background: var(--loss-quantity-background, #fff);
  border-color: var(--loss-input-border, #a5b3c7);
}
.loss-main .loss-select-all {
  min-height: 34px;
  padding: 5px 9px;
  border-color: var(--loss-input-border, #a5b3c7);
  background: transparent;
  color: var(--loss-blue);
  font-size: 12px;
}
.loss-main .loss-select-all:not(:disabled):hover {
  background: var(--loss-surface);
}
@media (any-pointer: coarse) {
 .loss-select-all {
    min-height: 44px;
  }
}
.loss-lot-quantity-slot {
  display: grid;
  align-content: center;
  min-height: 44px;
}
.loss-table-scroll:focus:not(:focus-visible) {
  outline: none;
}
.loss-selection-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  padding: 12px;
  border-radius: 10px;
  background: var(--loss-surface);
}
.loss-selection-bar button {
  grid-column: 3;
  justify-self: end;
}
.loss-selection-bar .loss-selection-total {
  margin: 0;
  text-align: center;
}
.loss-selection-bar strong {
  font-size: 17px;
}
.loss-selection-bar p {
  margin-top: 3px;
  color: var(--loss-muted);
  font-size: 15px;
}
.loss-actions {
  justify-content: flex-end;
  margin-top: 16px;
}
.loss-actions :is(button, a), .loss-selection-bar button {
  min-height: 44px;
}
.loss-history-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.loss-history-heading p {
  margin: 3px 0 0;
  color: var(--loss-muted);
}
.loss-history-metrics {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:12px;
  margin:0 0 20px;
  max-width: 560px;
}
.loss-history-metric {
  min-width:0;
  padding:9px 12px;
  border:1px solid color-mix(in srgb,var(--history-tone) 17%,var(--loss-line));
  border-radius:10px;
  background:color-mix(in srgb,var(--history-tone) 8%,transparent);
}
[data-tone="red"] {
  --history-tone: #d92942;
}
[data-tone="amber"] {
  --history-tone: #d48b05;
}
[data-tone="green"] {
  --history-tone: #16875a;
}
[data-tone="blue"] {
  --history-tone: #2672c8;
}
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
.loss-history-icon svg {
  width: 24px;
  height: 24px;
}
.loss-history-metric dt {
  color: var(--loss-muted);
}
.loss-history-metric dd {
  margin: 3px 0 0;
  font-size: clamp(15px,1.45vw,20px);
  font-weight: 750;
}
.loss-history-list-title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
}
.loss-history-list-title svg {
  width: 21px;
  height: 21px;
  color: var(--loss-blue);
  flex: none;
}
.loss-history-layout {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,2.05fr);
  align-items: start;
  gap: 16px;
}
.loss-history-layout > section {
  min-width: 0;
  padding: 14px;
}
.loss-history-list {
  display: grid;
  gap: 14px;
}
.loss-history-list-title {
  font-size: clamp(16px,1.6vw,20px);
}
.loss-history-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
  margin-bottom: 16px;
}
.loss-history-filters label {
  display: grid;
  gap: 6px;
  flex: 0 1 250px;
  min-width: 0;
  max-width: 100%;
  font-weight: 600;
}
.loss-history-select {
  position: relative;
  display: block;
  min-width: 0;
}
.loss-history-select select {
  appearance: none;
  width: 100%;
  min-height: 44px;
  padding: 8px 36px 8px 12px;
  border: 1px solid var(--loss-line);
  border-radius: 8px;
  background: var(--loss-surface);
  color: inherit;
  font: inherit;
  font-size: 16px;
  font-weight: 400;
  cursor: pointer;
}
.loss-history-select select:focus-visible {
  outline: 2px solid var(--loss-blue);
  outline-offset: 2px;
}
.loss-history-select svg {
  position: absolute;
  top: 50%;
  inset-inline-end: 12px;
  width: 16px;
  height: 16px;
  transform: translateY(-50%);
  pointer-events: none;
}
.loss-history-entries {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.loss-history-entry {
  display: grid;
  grid-template-columns: minmax(0,1fr) auto;
  gap: 4px 8px;
  align-items: center;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--loss-line);
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.loss-history-entry:hover {
  background: var(--loss-surface);
}
.loss-history-entry[aria-pressed="true"] {
  border-color: #ed142c;
  background: color-mix(in srgb,#ed142c 8%,transparent);
}
.loss-history-entry:focus-visible {
  outline: 2px solid var(--loss-blue);
  outline-offset: 2px;
}
.loss-history-entry time, .loss-history-entry-location {
  grid-column: 1;
  color: var(--loss-muted);
}
.loss-history-entry-location {
  display: flex;
  align-items: center;
  gap: 4px;
}
.loss-history-entry .loss-request-status {
  justify-self: start;
}
.loss-history-entry-arrow {
  grid-column: 2;
  grid-row: 1 / span 3;
  transform: rotate(-90deg);
}
.loss-request {
  border: 1px solid var(--loss-line);
  border-radius: 12px;
  overflow-wrap: anywhere;
}
.loss-request-status svg, .loss-history-entry svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.loss-request-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--loss-applied-bg,#def5e8);
  color: var(--loss-applied-ink,#17543a);
  font-size: .85em;
  font-weight: 650;
}
.loss-request-body {
  display: grid;
  gap: 14px;
}
.loss-document .loss-document-download {
  color: var(--loss-blue);
  border-color: var(--loss-line);
  background: var(--loss-surface);
}
.loss-document .loss-document-download:hover:enabled {
  border-color: var(--loss-blue);
}
@media (max-width:720px) {
 .loss-history-layout {
    grid-template-columns: minmax(0,1fr);
  }
}
.loss-history-description {
  display: grid;
  gap: 6px;
  margin: 0;
}
.loss-history-description > div {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  min-width: 0;
}
.loss-history-description dt {
  font-weight: 700;
}
.loss-history-description dd {
  margin: 0;
  color: var(--loss-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.loss-document {
  display: grid;
  gap: 6px;
}
.loss-document-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.loss-document-heading span {
  color: var(--loss-muted);
  font-size: .875em;
}
.loss-document-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.loss-document button {
  justify-self: start;
  min-height: 44px;
  font-weight: 650;
}
.loss-pdf-dialog {
  width: min(100% - 24px, 960px);
}
.loss-pdf-dialog object {
  display: block;
  width: 100%;
  height: 70dvh;
  margin-top: 12px;
  border: 1px solid var(--loss-line);
  border-radius: 8px;
}
.loss-request .loss-history-table {
  min-width: 0;
}
.loss-history-table tbody tr:nth-child(even) {
  background: var(--loss-surface);
}
.loss-request .loss-history-table th:first-child {
  width: 42px;
  text-align: center;
}
.loss-request .loss-history-table :is(td:first-child,th:first-child) {
  text-align: center;
}
.loss-request .loss-history-table :is(th,td):nth-child(2) {
  text-align: start;
}
.loss-request .loss-history-table th:last-child {
  width: 30%;
}
.loss-dialog {
  width: min(100% - 24px, 900px);
  max-height: calc(100dvh - 24px);
  overflow: auto;
}
.loss-dialog-heading {
  flex-wrap: nowrap;
  align-items: flex-start;
}
.loss-review-heading-copy {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}
.loss-review-heading-copy .loss-history-icon {
  flex: none;
}
.loss-dialog-heading h2 {
  margin: 0;
  font-size: clamp(21px, 2.7vw, 27px);
  line-height: 1.2;
}
.loss-dialog-heading p {
  margin: 5px 0 0;
}
.loss-dialog-heading button {
  flex: none;
}
.loss-dialog-heading svg {
  width: 20px;
  height: 20px;
}
.loss-review-reason {
  padding: 12px;
  background: var(--loss-surface);
  border-radius: 8px;
  overflow-wrap: anywhere;
}
.loss-review-reason dt {
  font-weight: 700;
}
.loss-review-reason dd {
  margin: 4px 0 0;
  white-space: pre-wrap;
}
.loss-review-fields {
  --field-bg: #fff;
  --field-text: #182942;
  --field-border: #8393aa;
  --field-placeholder: #566982;
  --field-focus: #275fb0;
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 16px;
  margin: 20px 0;
  padding: 0 14px 14px;
  border: 1px solid var(--loss-line);
  border-radius: 10px;
  overflow: hidden;
}
.loss-review-fields h3 {
  grid-column: 1 / -1;
  margin: 0 -14px;
  padding: 10px 14px;
  background: var(--loss-surface);
}
.loss-review-fields .flow-field {
  display: grid;
  gap: 7px;
  min-width: 0;
  color: var(--field-text);
}
.loss-review-fields .flow-field > span {
  font-weight: 650;
}
.loss-comment-count {
  justify-self: end;
  color: var(--field-placeholder);
}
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
.loss-review-fields .flow-field > :is(select, textarea):hover:enabled {
  border-color: var(--field-focus);
}
.loss-review-fields .flow-field > :is(select, textarea):focus {
  outline:2px solid var(--field-focus);
  outline-offset:2px;
}
.loss-review-fields .flow-field > :is(select, textarea):disabled {
  opacity: .65;
}
.loss-review-fields .flow-field > textarea::placeholder {
  color: var(--field-placeholder);
  opacity: 1;
}
.loss-review-fields .flow-field > select {
  appearance:none;
  height:48px;
  padding-inline-end:40px;
  cursor:pointer;
}
.loss-review-fields .flow-field > select:disabled {
  cursor: default;
}
.loss-review-fields .flow-field:has(select) {
  position: relative;
  align-self: start;
}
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
.loss-dialog-heading + .loss-review-table-wrap {
  margin-top: 16px;
}
.loss-review-fields textarea {
  resize: vertical;
  cursor: text;
}
.loss-review-table-wrap {
  border: 1px solid var(--loss-line);
  border-radius: 10px;
}
.loss-review-table {
  table-layout: fixed;
  min-width: 520px;
}
.loss-review-table th:first-child {
  width: 40%;
}
.loss-review-table :is(th,td):not(:first-child) {
  text-align: center;
}
.loss-review-table th small {
  display: block;
  margin-top: 4px;
  font-weight: 400;
}
.loss-review-table :is(th,td):last-child {
  text-align: end;
}
.loss-review-table td:last-child {
  font-weight: 700;
}
.loss-dialog .loss-review-table .loss-review-quantity,
.loss-dialog .loss-review-table .loss-review-index {
  text-align: center;
}
.loss-numbered-review th.loss-review-index {
  width: 3rem;
}
.loss-numbered-review :is(th,td).loss-review-product {
  text-align: start;
}
.loss-numbered-review thead .loss-review-product {
  width: 32%;
}
.loss-numbered-review tbody tr:nth-child(even) > :is(th,td) {
  background: var(--loss-surface);
}
.loss-review-note {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--loss-surface);
}
.loss-review-note svg {
  width: 18px;
  height: 18px;
  flex: none;
  color: var(--loss-blue);
}
.loss-review-footer {
  border-top: 1px solid var(--loss-line);
  padding-top: 14px;
}
@media (max-width: 600px) {
 .loss-review-fields {
    grid-template-columns: minmax(0, 1fr);
  }
 .loss-form, .loss-products {
    padding: 12px;
  }
 .loss-table-heading input {
    width: 100%;
  }
 .loss-selection-bar {
    grid-template-columns: minmax(0, 1fr) auto;
  }
 .loss-selection-bar .loss-selection-total {
    grid-column: 1;
    grid-row: 2;
    text-align: start;
  }
 .loss-selection-bar button {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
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
  --loss-applied-bg: #18392e;
  --loss-applied-ink: #a7e6ca;
  --loss-history-link-border: #496d9d;
  --loss-history-link-background: #23364f;
  --loss-history-link-color: #c7dfff;
  --loss-history-link-hover: #2d496c;
  --loss-muted: #bdcbe0;
  --loss-line: #495970;
  --loss-surface: #273344;
  --loss-blue: #aacdff;
  --loss-warning: #ff9aab;
  --loss-search-background: #1c2230;
  --loss-table-heading-background: #303440;
  --loss-quantity-background: #151b28;
  --loss-input-border: #62738c;
  --loss-lot-selected-accent: #8ab7f2;
  color-scheme: dark;
}
html[data-theme="dark"] .loss-main :is(.loss-table-heading input, .loss-lot td input)::placeholder {
  color: var(--loss-muted);
  opacity: 1;
}
</style>
