<script setup>
/* Este archivo reúne el resumen y los accesos del inventario. */
import {inventoryDraftScope,inventoryDraftCountdown,INVENTORY_DRAFT_CHANGED} from '~/utils/inventoryDraftStore.js'
import {inventoryHistoryLongDate,inventoryHistoryMatcher} from '~/utils/inventoryHistorySearch'
import HistorialActividadInventario from '~/components/inventario/HistorialActividadInventario.vue'
import SalidaMateriaPrima from '~/components/inventario/SalidaMateriaPrima.vue'
import AvisoStockMinimo from '~/components/inventario/AvisoStockMinimo.vue'
import ListadoEstadoInventario from '~/components/inventario/ListadoEstadoInventario.vue'
import GestionUbicacionesInventario from '~/components/inventario/GestionUbicacionesInventario.vue'
import {inventoryTablePdf,downloadStatus,downloadReceiptPdf,inventoryTableXlsx,printInventoryHtml,receiptPdf,receiptPdfName} from '~/utils/inventoryStatusExport.client'
import {receiptColumns,receiptQuantity,receiptReport,receiptPrintHtml} from '~/utils/inventoryReceiptReport'
import {heicPreview} from '~/utils/heicPreview.client'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read'],scrollToTop:(to,from)=>!(from.path==='/inventario/insumos'&&from.query.editar)})
/* Define el título que muestra el navegador. */
useHead({title:'Inventario | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const pendingReceiptDrafts=ref({}),draftClock=ref(Date.now()),dismissedDraftNotices=ref({})
const receiptDraftScope=computed(()=>inventoryDraftScope(session.value))
let draftClockTimer,draftReadSequence=0
/* Vuelve a consultar los datos que corresponden a pendiente, recepción, borrador. */
async function refreshPendingReceiptDraft(){
 draftClock.value=Date.now()
 const sequence=++draftReadSequence
 if(!session.value?.permisos.includes('inventario.recibir')){pendingReceiptDrafts.value={};return}
 try{
  const result=await $fetch('/api/inventario/borradores-recepcion')
  if(sequence===draftReadSequence)pendingReceiptDrafts.value=Object.fromEntries(result.drafts.map(d=>[d.ubicacion_id,Date.parse(d.vence_en)]))
 }catch{if(sequence===draftReadSequence)pendingReceiptDrafts.value={}}
}
/* Prepara los datos de ubicación, pendiente, recepción que usa esta operación. */
function locationHasPendingReceipt(locationId){
 const expires=pendingReceiptDrafts.value[locationId]
 return canReceive.value&&expires>draftClock.value&&dismissedDraftNotices.value[locationId]!==expires
}
/* Oculta los datos que corresponden a borrador. */
function dismissDraftNotice(locationId){dismissedDraftNotices.value={...dismissedDraftNotices.value,[locationId]:pendingReceiptDrafts.value[locationId]}}
/* Prepara los datos de pendiente, recepción que usa esta operación. */
const pendingReceiptCountdown=locationId=>inventoryDraftCountdown(pendingReceiptDrafts.value[locationId],draftClock.value)
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 refreshPendingReceiptDraft()
 draftClockTimer=setInterval(()=>{draftClock.value=Date.now()},1000)
 window.addEventListener('storage',refreshPendingReceiptDraft)
 window.addEventListener('focus',refreshPendingReceiptDraft)
 window.addEventListener(INVENTORY_DRAFT_CHANGED,refreshPendingReceiptDraft)
})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(receiptDraftScope,()=>{if(import.meta.client)refreshPendingReceiptDraft()})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
 clearInterval(draftClockTimer)
 window.removeEventListener('storage',refreshPendingReceiptDraft)
 window.removeEventListener('focus',refreshPendingReceiptDraft)
 window.removeEventListener(INVENTORY_DRAFT_CHANGED,refreshPendingReceiptDraft)
})

const {data,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario', { refreshInterval: 60_000 })
const {data:expiry,pending:expiryPending,error:expiryError,refresh:refreshExpiry,initialRead:initialExpiry}=useInventoryRead('/api/inventario/insumos/vencimientos', { refreshInterval: 60_000 })
const expiryDialog=ref(null), horizon=ref(14), showExpired=ref(false)
const expiredDetailDialog=ref(null), expiredDetail=ref(null)
function openExpiredDetail(lot){
 expiredDetail.value=lot
 expiredDetailDialog.value.showModal()
}
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const expiringLots=computed(()=>(expiry.value?.lots ?? []).filter(lot=>lot.dias<=horizon.value))
const expiredLots=computed(()=>expiry.value?.expiredLots ?? [])
const expirySearch=ref(''), expiryPage=ref(1), expiryPageSize=8

const expirySearchKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es-HN')
const filteredExpiredLots=computed(()=>{
 const query=expirySearchKey(expirySearch.value.trim())
 return expiredLots.value.filter(lot=>[lot.codigo,lot.nombre,lot.ubicacion,lot.lote,lot.codigo_entrada,lot.responsable]
  .some(value=>expirySearchKey(value).includes(query)))
})
const filteredExpiryLots=computed(()=>showExpired.value
 ? filteredExpiredLots.value
 : expiringLots.value.filter(lot=>expirySearchKey(lot.lote).includes(expirySearchKey(expirySearch.value.trim()))))
const expiryPages=computed(()=>Math.max(1,Math.ceil(filteredExpiryLots.value.length/expiryPageSize)))
const expiryOffset=computed(()=>(expiryPage.value-1)*expiryPageSize)
const visibleExpiryLots=computed(()=>filteredExpiryLots.value.slice(expiryOffset.value,expiryOffset.value+expiryPageSize))
watch([expirySearch,horizon,showExpired],()=>{expiryPage.value=1})
watch(expiryPages,pages=>{expiryPage.value=Math.min(expiryPage.value,pages)})
function openExpiry(expired=false){
 showExpired.value=expired
 expirySearch.value=''
 expiryPage.value=1
 expiryDialog.value.showModal()
 refreshExpiry({preserveData:true})
}
const search=ref(''),locationsDialog=ref(null),entryDialog=ref(null),entryMounted=ref(false),entryKey=ref(0),entryBusy=ref(false),entryLocation=ref(''),entrySaved=ref(false),lowDialog=ref(null),lowLocation=ref('')
const {data:history,pending:historyPending,error:historyError,refresh:refreshHistory,initialRead:initialHistory}=useInventoryRead('/api/inventario/recepciones')
const route=useRoute()
watch([()=>route.query.vencimientos,()=>route.query.lote,expiryDialog],([type,lot,dialog])=>{
 if(!dialog || !['vencido','por_vencer'].includes(type))return
 if(!dialog.open)openExpiry(type==='vencido')
 else showExpired.value=type==='vencido'
 horizon.value=14
 expirySearch.value=typeof lot==='string'?lot:''
},{flush:'post'})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const supplyReturn=useState('supply-edit-return',()=>null)
const minimumDialog=ref(null),minimumRows=ref([]),minimumLoading=ref(false),minimumError=ref('')
const canEditMinimum=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
let minimumRequest=0
/* Abre los datos que corresponden a lista. */
async function openMinimumList(){
 const request=++minimumRequest
 minimumLoading.value=true;minimumError.value=''
 try{
  const results=await Promise.all(allLocations.value.map(async location=>{
   const result=await $fetch(`/api/inventario/ubicaciones/${encodeURIComponent(location.id)}`)
   return result.products.filter(product=>product.estado==='sin_minimo').map(product=>({...product,locationId:location.id,locationName:location.name}))
  }))
  if(request===minimumRequest)minimumRows.value=results.flat()
 }catch{if(request===minimumRequest)minimumError.value='No se pudo consultar el listado. Intenta nuevamente.'}
 finally{if(request===minimumRequest)minimumLoading.value=false}
 await nextTick()
 if (request === minimumRequest && minimumDialog.value && !minimumDialog.value.open) minimumDialog.value.showModal()
}
function editMissingMinimum(product){
 supplyReturn.value={path:route.fullPath,minimumList:true,snapshot:data.value,minimumRows:minimumRows.value,search:search.value,locationPages:{...locationPage},storageModeIndex:storageModeIndex.value,historySearch:historySearch.value,historyPage:historyPage.value,scrollY:window.scrollY}
 navigateTo({path:'/inventario/insumos',query:{editar:product.id,campo:'minimo'}})
}
const minimumOrigin=supplyReturn.value
if(minimumOrigin?.returning&&minimumOrigin.minimumList&&minimumOrigin.path===route.fullPath){
 data.value=minimumOrigin.snapshot
 minimumRows.value=minimumOrigin.minimumRows||[]
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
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
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>minimumRequest++)
const outgoingForm=ref(null)
const canRegisterOutgoing=computed(()=>session.value?.permisos.includes('inventario.salidas.registrar'))
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const entryForm=ref(null)
const statusList=ref(null),locationManager=ref(null)
const locationWorkspaceActive=ref(false)
const canManageLocations=computed(()=>session.value?.permisos.includes('inventario.ubicaciones.gestionar'))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const receiptDialog=ref(null)
const receiptDetail=ref(null)
const receiptError=ref('')
const receiptExportError=ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const generatingReceiptPdf=ref(false)
const sharingReceipt=ref(false)
const receiptPage=ref(1)
const receiptPageSize=15
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const receiptItemsScroll=ref(null)
const receiptRows=computed(()=>receiptDetail.value?.rows||[])
const receiptPages=computed(()=>Math.max(1,Math.ceil(receiptRows.value.length/receiptPageSize)))
const visibleReceiptRows=computed(()=>receiptRows.value.slice((receiptPage.value-1)*receiptPageSize,receiptPage.value*receiptPageSize))
let receiptSwipe=null

/* Inicia los datos que corresponden a recepción. */
function startReceiptSwipe(event){
 const touch=event.touches[0]
 receiptSwipe=null
 if(receiptPages.value<=1 || event.touches.length!==1)return

 const {scrollLeft,scrollWidth,clientWidth}=event.currentTarget
 receiptSwipe={
  id:touch.identifier,
  x:touch.clientX,
  y:touch.clientY,
  atStart:scrollLeft<=1,
  atEnd:scrollWidth-clientWidth-scrollLeft<=1,
 }
}

/* Cancela los datos que corresponden a recepción. */
function cancelReceiptSwipe(){
 receiptSwipe=null
}

/* Termina los datos que corresponden a recepción. */
function endReceiptSwipe(event){
 const swipe=receiptSwipe
 cancelReceiptSwipe()
 const touch=event.changedTouches[0]
 if(!swipe || event.touches.length || touch?.identifier!==swipe.id)return

 const dx=touch.clientX-swipe.x
 const dy=touch.clientY-swipe.y
 if(Math.abs(dx)<48 || Math.abs(dx)<1.5*Math.abs(dy))return

 // Preserve horizontal scrolling to read wide columns before changing page.
 if(dx<0 && swipe.atEnd && receiptPage.value<receiptPages.value)receiptPage.value++
 if(dx>0 && swipe.atStart && receiptPage.value>1)receiptPage.value--
}

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(receiptPage,()=>{
 if(receiptItemsScroll.value)receiptItemsScroll.value.scrollLeft=0
},{flush:'post'})
const currentReceiptReport=computed(()=>receiptDetail.value
 ? receiptReport(receiptDetail.value,session.value.sucursal.nombre,receiptDate)
 : null)
const attachmentDialog = ref(null)
const attachment = shallowRef(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const attachmentPreview = ref('')
const attachmentLoading = ref(false)
const attachmentError = ref('')
let attachmentRequest = 0
/* Mantiene al día los datos de recepción cuando cambia la información de la que dependen. */
const receiptLocations = computed(() => [...new Set(receiptRows.value.map(line => line.ubicacion).filter(Boolean))].join(' · ') || '—')
const receiptSuppliers = computed(() => [...new Set(receiptRows.value.map(line => line.proveedor).filter(Boolean))].join(' · ') || '—')
const receiptMetadata = computed(() => {
 const metadata = currentReceiptReport.value?.metadata ?? []
 return [
  ...metadata.slice(0, -1),
  ['Ubicación de la carga', receiptLocations.value],
  ['Proveedor', receiptSuppliers.value],
  ...metadata.slice(-1)
 ]
})

/* Muestra los datos que corresponden a recepción, adjunto. */
async function showReceiptAttachment() {
 clearAttachmentPreview()
 const request = attachmentRequest
 const id = receiptDetail.value.receipt.id
 attachmentError.value = ''
 attachmentLoading.value = true
 await nextTick()
 if (request !== attachmentRequest || !attachmentDialog.value) return
 if (!attachmentDialog.value.open) attachmentDialog.value.showModal()
 try {
  const file = await $fetch(`/api/inventario/recepciones/${id}/adjunto`)
  if (request !== attachmentRequest) return
  if (!['application/pdf', 'image/jpeg', 'image/png', 'image/heic'].includes(file.tipo)) throw new Error('Formato no disponible')
  const original = new Blob([Uint8Array.from(atob(file.datos), char => char.charCodeAt(0))], { type: file.tipo })
  attachment.value = { name: file.nombre, type: file.tipo, original }
  const preview = file.tipo === 'image/heic' ? await heicPreview(file) : original
  if (request === attachmentRequest) attachmentPreview.value = URL.createObjectURL(preview)
 } catch {
  if (request === attachmentRequest) attachmentError.value = 'No se pudo mostrar la vista previa del adjunto.'
 } finally {
  if (request === attachmentRequest) attachmentLoading.value = false
 }
}

/* Prepara los datos de recepción que usa esta operación. */
async function shareReceipt() {
 if (sharingReceipt.value) return
 const report = currentReceiptReport.value
 const receipt = receiptDetail.value?.receipt
 if (!report || !receipt) return

 receiptExportError.value = ''
 sharingReceipt.value = true
 try {
  const pdf = await receiptPdf(report)
  const file = new File([pdf], receiptPdfName(receipt.codigo), { type: 'application/pdf' })
  const android = window.FastRestaurantAndroid
  if (typeof android?.compartirPdf === 'function') {
   const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
   })
   if (receiptDialog.value?.open && receiptDetail.value?.receipt.id === receipt.id) {
    android.compartirPdf(file.name, data)
   }
  } else if (navigator.share && navigator.canShare?.({ files: [file] })) {
   if (receiptDialog.value?.open && receiptDetail.value?.receipt.id === receipt.id) {
    await navigator.share({ title: report.title, files: [file] })
   }
  } else {
   receiptExportError.value = 'Este dispositivo no permite compartir el PDF desde aquí.'
  }
 } catch (error) {
  if (error.name !== 'AbortError') receiptExportError.value = 'No se pudo compartir la recepción. Intenta nuevamente.'
 } finally {
  sharingReceipt.value = false
 }
}

/* Exporta los datos que corresponden a recepción. */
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
/* Abre la vista de los datos que corresponden a recepción. */
async function viewReceipt(id){
 const request=++receiptRequest
 receiptDetail.value=null
 receiptError.value=''
 receiptExportError.value=''
 receiptPage.value=1
 cancelReceiptSwipe()
 try{
  const detail=await $fetch(`/api/inventario/recepciones/${id}`)
  if(request===receiptRequest)receiptDetail.value=detail
 }catch{
  if(request===receiptRequest)receiptError.value='No se pudo consultar la recepción.'
 }
 await nextTick()
 if (request === receiptRequest && receiptDialog.value && !receiptDialog.value.open) receiptDialog.value.showModal()
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const activityTab=ref(route.query.historial==='bajas'?'bajas':'ingresados')
const activityHistory=ref(null)
const activityTabs=[{id:'ingresados',label:'Ingresados'},{id:'transferidos',label:'Transferidos'},{id:'bajas',label:'Dadas de baja'}]
const activityPanel=ref(null)
const activeActivityIndex=computed(()=>activityTabs.findIndex(tab=>tab.id===activityTab.value))
useTabPanelMotion(activityTab,activityPanel)
/* Mueve los datos que corresponden a pestaña. */
function moveActivityTab(event,index){const keys={ArrowRight:1,ArrowLeft:-1};let next;if(event.key in keys)next=(index+keys[event.key]+activityTabs.length)%activityTabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=activityTabs.length-1;else return;event.preventDefault();activityTab.value=activityTabs[next].id;event.currentTarget.parentElement.querySelectorAll('[role=tab]')[next].focus()}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const historyDialog=ref(null)
const historyHeading=ref(null)
const historyOpen=ref(route.query.historial==='bajas')
/* Muestra los datos que corresponden a historial. */
async function showHistory(){
 historyOpen.value=true
 await nextTick()
 historyHeading.value?.focus({preventScroll:true})
}
/* Cierra los datos que corresponden a historial. */
function closeHistory(){historyOpen.value=false}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const historyFrom=ref(''),historyTo=ref(''),historyExportError=ref(''),historyExportBusy=ref(false)
/* Limpia los datos que corresponden a historial, filtros. */
function clearHistoryFilters() {
 historySearch.value = ''
 historyFrom.value = ''
 historyTo.value = ''
}

const historySearch=ref('')
const historyPage=ref(1)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const folioDialog = ref(null)
const folioInput = ref(null)
const folioCompleto = ref('')
const folioReceiptId = ref(null)
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const avisoCopia = ref('')
/* Prepara los datos de recepción, estado que usa esta operación. */
const receiptStatus = estado => ({ confirmada: 'Confirmada', borrador: 'Borrador', cancelada: 'Cancelada' }[estado] || estado)
const folioCorto = codigo => codigo.replace(/^(ENT-[\da-f]{5})[\da-f]{3}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i, '$1')
function mostrarFolio(receipt) {
 folioReceiptId.value = receipt.id
 folioCompleto.value = receipt.codigo
 avisoCopia.value = ''
 folioDialog.value.showModal()
}
async function copiarFolio() {
 try {
  if (navigator.clipboard) {
   await navigator.clipboard.writeText(folioCompleto.value)
  } else {
   folioInput.value.select()
   if (!document.execCommand('copy')) throw new Error('copy')
  }
  avisoCopia.value = 'Código copiado.'
 } catch {
  folioInput.value.focus()
  folioInput.value.select()
  avisoCopia.value = 'Código seleccionado. Puedes copiarlo manualmente.'
 }
}
/* Exporta los datos que corresponden a historial. */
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
 const blob=await inventoryTablePdf({title,details,columns,records,archiveSection:'inventario-ingresos',widths:[230,150,170,160,70,130,100],footer:'FastRestaurant · Historial de recepciones'})
 if(action==='share'&&navigator.canShare?.({files:[new File([blob],'Ingresos-inventario.pdf',{type:'application/pdf'})]})){await navigator.share({title,files:[new File([blob],'Ingresos-inventario.pdf',{type:'application/pdf'})]});return}
 downloadStatus(blob,'Ingresos-inventario.pdf')
 if(action==='share')historyExportError.value='PDF descargado. Puedes adjuntarlo manualmente en WhatsApp u otra aplicación.'
 }catch(e){if(e.name!=='AbortError')historyExportError.value='No se pudo preparar el reporte. Vuelve a intentar.'}finally{historyExportBusy.value=false}
}
/* Mantiene al día los datos de historial, páginas cuando cambia la información de la que dependen. */
const historyPages=computed(()=>Math.max(1,Math.ceil(recentReceipts.value.length/10)))
const visibleReceipts=computed(()=>recentReceipts.value.slice((historyPage.value-1)*10,historyPage.value*10))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([historySearch,historyFrom,historyTo],()=>{historyPage.value=1})
const receiptTotal = new Intl.NumberFormat('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/* Prepara los datos de recepción, importe que usa esta operación. */
const receiptAmount = value => 'L ' + receiptTotal.format(value)
const money=value=>new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL'}).format(value)
/* Prepara los datos de recepción, fecha que usa esta operación. */
const receiptDate=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
/* Mantiene al día los datos de reciente cuando cambia la información de la que dependen. */
const recentReceipts = computed(() => {
 const timeZone = session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa'
 const dateFilter = new Intl.DateTimeFormat('sv-SE', { timeZone })
 const matches = inventoryHistoryMatcher(historySearch.value)
 return (history.value?.receipts || []).filter(receipt => {
  const day = dateFilter.format(new Date(receipt.recibido_en))
  if ((historyFrom.value && day < historyFrom.value) || (historyTo.value && day > historyTo.value)) return false
  return matches(
   receiptDate(receipt.recibido_en), day, inventoryHistoryLongDate(day),
   receipt.codigo, folioCorto(receipt.codigo), receipt.responsable,
   receipt.ubicaciones || 'Sin detalle', receiptAmount(receipt.total),
   receipt.total, receiptStatus(receipt.estado), receipt.documento_proveedor
  )
 })
})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(historyPages,n=>{historyPage.value=Math.min(historyPage.value,n)})
/* Muestra los datos que corresponden a entrada. */
async function showEntry() {
 await nextTick()
 if (entryForm.value && entryDialog.value && !entryDialog.value.open) entryDialog.value.showModal()
}
/* Abre los datos que corresponden a entrada. */
function openEntry(id = '') {
 const remount = !entryMounted.value || entrySaved.value || entryLocation.value !== id
 if (remount) {
  entryKey.value++
  entrySaved.value = false
  entryLocation.value = id
  entryMounted.value = true
  return
 }
 void showEntry()
}
/* Cierra los datos que corresponden a entrada. */
function closeEntry(){if(!entryBusy.value&&entryForm.value?.requestClose()!==false)entryDialog.value.close()}
function registered(){entrySaved.value=true;updateAll()}
async function updateAll(){await Promise.all([refresh({preserveData:true}),refreshHistory({preserveData:true}),refreshExpiry({preserveData:true}),activityHistory.value?.refresh({preserveData:true})])}

/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const allLocations=computed(()=>(data.value?.locations??[]).map(inventoryLocationPresentation))
const isHistoryTransfer=computed(()=>activityTab.value==='transferidos')
const movementLocations=computed(()=>allLocations.value.filter(location=>
 location.activa!==false && (!isHistoryTransfer.value || location.modalidad_stock==='bruto')
))
function openMovementLocations(){
 lowLocation.value=''
 lowDialog.value.showModal()
}
function startHistoryTransfer(){
 const source=lowLocation.value
 lowDialog.value.close()
 void outgoingForm.value.open(source)
}
const locations=computed(()=>allLocations.value)
const storageModes=[
 {id:'bruto',title:'Almacenamiento en bruto'},
 {id:'porcionado',title:'Almacenamiento porcionado'},
 {id:'mixto',title:'Almacenamiento mixto'}
]
const locationsPerPage=6
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const locationPage=reactive({bruto:1,porcionado:1,mixto:1})
const locationSections=computed(()=>storageModes.map(mode=>{
 const items=locations.value.filter(location=>location.modalidad_stock===mode.id)
 const pages=Math.max(1,Math.ceil(items.length/locationsPerPage))
 const start=(Math.min(locationPage[mode.id],pages)-1)*locationsPerPage
 return {...mode,total:items.length,pages,visible:items.slice(start,start+locationsPerPage)}
}))
const storageModeIndex=ref(minimumOrigin?.returning && minimumOrigin.minimumList && minimumOrigin.path===route.fullPath
 ? minimumOrigin.storageModeIndex ?? 0
 : Math.max(0,storageModes.findIndex(mode=>mode.id===route.query.modalidad)))
const storagePanel=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const storagePanelMinHeight=ref(0)
const selectedStorage=computed(()=>locationSections.value[storageModeIndex.value])
useTabPanelMotion(storageModeIndex,storagePanel,()=> 'none')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([storageModeIndex,historyOpen,locationWorkspaceActive],()=>{
 if(historyOpen.value||locationWorkspaceActive.value)return
 dismissedDraftNotices.value={}
 if(import.meta.client)refreshPendingReceiptDraft()
})


/* Selecciona los datos que corresponden a almacenamiento, modo. */
async function selectStorageMode(index){
 if(index===storageModeIndex.value)return
 const scrollRoot=document.scrollingElement
 const scrollTop=scrollRoot.scrollTop
 const remainingScroll=Math.max(0,scrollRoot.scrollHeight-scrollRoot.clientHeight-scrollTop)
 // El panel puede acortarse al cambiar de modalidad. Conserva el espacio
 // necesario para que el navegador pueda mantener el desplazamiento actual.
 storagePanelMinHeight.value=Math.max(0,Math.ceil(storagePanel.value.offsetHeight-remainingScroll))
 storageModeIndex.value=index
 await nextTick()
 if(scrollRoot.scrollTop!==scrollTop)scrollRoot.scrollTop=scrollTop
}

/* Prepara los datos de almacenamiento que usa esta operación. */
function navigateStorageModes(event){
 const count=storageModes.length
 const index=storageModeIndex.value
 const next={
  ArrowLeft:(index-1+count)%count,
  ArrowRight:(index+1)%count,
  Home:0,
  End:count-1,
 }[event.key]
 if(next===undefined)return
 event.preventDefault()
 selectStorageMode(next)
 event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus({preventScroll:true})
}

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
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
await Promise.all([initialRead, initialExpiry, initialHistory])
</script>
<template>
 <!-- Usa el componente EstructuraSistema para el resumen y los accesos del inventario. -->
 <EstructuraSistema v-if="session" :show-search="false" view="inventario">
  <main v-show="!historyOpen && !locationWorkspaceActive" class="inventory-main inventory-home" :aria-busy="pending">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-page-heading"><div><div class="inventory-title-row"><h1>Inventario</h1></div><p>Resumen de existencias de {{ session.sucursal.nombre }}.</p></div></header>
   <p v-if="pending && !data" role="status" class="management-feedback">Consultando inventario…</p><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <template v-if="data">
    <!-- Agrupa la parte de la pantalla llamada «Indicadores de inventario de la sucursal». -->
    <section class="inventory-stat-grid" aria-label="Indicadores de inventario de la sucursal"><article v-for="m in metrics" :key="m.name" class="inventory-stat-card" role="button" tabindex="0" @click="statusList.open(m.state)" @keydown.enter="statusList.open(m.state)" @keydown.space.prevent="statusList.open(m.state)"><span :class="['inventory-stat-icon',m.tone]"><IconoAplicacion :name="m.icon" /></span><div><h2>{{ m.name }}</h2><strong>{{ m.value }} <span class="inventory-items-label">ítems</span></strong></div></article>
     <!-- Botón «Productos a vencer». Permite usar esta acción con el ratón o el teclado. -->
     <button type="button" class="inventory-stat-card inventory-expiry-card" title="Productos a vencer" :aria-label="`Productos a vencer: ${expiry ? expiringLots.length : 'sin datos'}`" @click="openExpiry()">
      <span class="inventory-stat-icon amber"><IconoAplicacion name="clock" /></span>
      <div><h2>Productos a vencer</h2><strong>{{ expiry ? expiringLots.length : '—' }} <span v-if="expiry" class="inventory-items-label">{{ expiringLots.length===1 ? 'ítem' : 'ítems' }}</span></strong></div>
     </button>
     <button type="button" class="inventory-stat-card inventory-expiry-card" aria-haspopup="dialog" @click="openExpiry(true)">
      <span class="inventory-stat-icon red"><IconoAplicacion name="clock" /></span>
      <div><h2>Productos vencidos</h2><strong>{{ expiry ? expiredLots.length : '—' }} <span v-if="expiry" class="inventory-items-label">{{ expiredLots.length===1 ? 'lote' : 'lotes' }}</span></strong></div>
     </button>
    </section>
    <!-- Usa el componente AvisoStockMinimo para el resumen y los accesos del inventario. -->
    <AvisoStockMinimo :count="Number(data.summary.sin_minimo||0)" interactive count-link @filter="openMinimumList" /><section class="inventory-storage-panel"><header class="inventory-storage-heading inventory-locations-heading"><div class="inventory-storage-heading-copy"><h2 class="inventory-storage-title"><span class="inventory-storage-title-text"><span>Ubicaciones de</span> <span>Almacenamiento</span></span></h2><p>Insumos y disponibilidad por modalidad de almacenamiento.</p></div><div class="inventory-location-actions"><button type="button" class="inventory-secondary-button" aria-label="Últimos movimientos" title="Últimos movimientos" @click="showHistory"><IconoAplicacion name="list" /><span>Últimos movimientos</span></button><button v-if="canManageLocations" type="button" class="inventory-secondary-button inventory-manage-locations" aria-label="Gestionar ubicaciones" title="Gestionar ubicaciones" @click="locationManager.open()"><IconoAplicacion name="settings" /><span>Gestionar ubicaciones</span></button></div></header>
     <div class="inventory-storage-navigation">
     <div class="configuration-tabs-scroll inventory-storage-tabs">
      <div class="configuration-tabs" role="tablist" aria-label="Modalidades de almacenamiento"
       :style="{ '--selected-tab': storageModeIndex, '--tab-count': storageModes.length }" @keydown="navigateStorageModes">
       <!-- Botón de esta sección. Selecciona los datos que corresponden a almacenamiento, modo. -->
       <button v-for="(mode,index) in storageModes" :id="'storage-tab-'+mode.id" :key="mode.id" type="button"
        role="tab" aria-controls="storage-mode-panel" :aria-selected="storageModeIndex===index"
        :tabindex="storageModeIndex===index ? 0 : -1" @click="selectStorageMode(index)">{{ mode.title }}</button>
      </div>
     </div>
      <!-- Botón «Agregar ubicación». Prepara los datos de ubicación que usa esta operación. -->
      <button v-if="canManageLocations" type="button" class="inventory-primary-button" @click="locationManager.openCreate(selectedStorage.id)">Agregar ubicación</button>
     </div>
     <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
     <section id="storage-mode-panel" ref="storagePanel" class="inventory-location-section" role="tabpanel" tabindex="0"
      :aria-labelledby="'storage-tab-'+selectedStorage.id" :style="{minHeight:storagePanelMinHeight+'px'}">
      <div class="inventory-storage-mode-heading">
       <h3>{{ selectedStorage.title }}</h3>
      </div>
      <div v-if="selectedStorage.total" class="inventory-location-grid">
      <article v-for="location in selectedStorage.visible" :key="location.id" class="inventory-location-card"><header><span :class="['inventory-location-icon',location.tone]"><IconoAplicacion :name="location.icon" /></span><div class="inventory-location-heading-copy"><div class="location-name-state"><h3>{{ location.name }}</h3><span class="inventory-active-tag" :class="{'location-inactive':location.activa===false}">{{ location.activa===false?'Inactivo':'Activo' }}</span></div><p>{{ location.total }} insumos en esta ubicación</p><p class="inventory-location-mode"><strong>Modalidad:</strong> {{ {bruto:'En bruto',porcionado:'Porcionado',mixto:'Híbrida'}[location.modalidad_stock] || 'Sin modalidad definida' }}</p></div><div class="location-card-controls"><button v-if="canManageLocations" type="button" class="inventory-secondary-button location-config-button" :aria-label="`Configurar ${location.name}`" title="Configurar ubicación" @click="locationManager.open(location.id)"><IconoAplicacion name="settings" /></button></div><div v-if="locationHasPendingReceipt(location.id)" class="inventory-pending-receipt" role="note" aria-label="Carga de inventario pendiente"><button type="button" class="inventory-pending-close" aria-label="Cerrar aviso de carga pendiente" @click.stop="dismissDraftNotice(location.id)">×</button><p class="inventory-pending-message"><strong>Tienes una carga de inventario pendiente de completar.</strong> <span>El borrador se elimina en <time>{{ pendingReceiptCountdown(location.id) }}</time></span></p></div></header><div class="location-stock-heading"><h4>Insumos con stock normal</h4><AvisoStockMinimo :count="Number(location.sin_minimo||0)" compact /></div><div class="inventory-capacity-row"><div class="inventory-capacity-bar" role="progressbar" :aria-label="`Productos con stock normal en ${location.name}`" :aria-valuenow="location.percent" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`${location.normal} de ${location.total} productos con stock normal`"><span :class="location.tone" :style="{width:location.percent+'%'}" /></div><strong>{{ location.percent }}%</strong></div><p class="inventory-capacity-description">{{ location.normal }} de {{ location.total }} insumos con stock normal. La barra depende del stock mínimo, no de la capacidad física.</p><div class="inventory-location-totals"><button @click="statusList.open('normal',location.id)"><span>Stock normal</span><strong>{{ location.normal }}</strong></button><button @click="statusList.open('bajo',location.id)"><span>Stock bajo</span><strong class="inventory-amber-text">{{ location.bajo }}</strong></button><button @click="statusList.open('sin_stock',location.id)"><span>Sin stock</span><strong class="inventory-red-text">{{ location.sin_stock }}</strong></button></div><footer class="inventory-zone-actions" :class="{'has-receive':canReceive,'has-transfer':location.modalidad_stock==='bruto'&&canRegisterOutgoing}">
       <NuxtLink class="inventory-secondary-button inventory-location-details" :to="{path:`/inventario/ubicaciones/${location.id}`,query:{modalidad:selectedStorage.id}}" :aria-label="`Ver detalles de ${location.name}`"><IconoAplicacion name="eye" aria-hidden="true" /><span>Ver detalles</span></NuxtLink>
       <NuxtLink v-if="canReceive" class="inventory-primary-button" :aria-label="`Ingresar inventario en ${location.name}`" :to="{path:'/inventario/cargar-zona',query:{ubicacion:location.id,desde:'resumen',modalidad:selectedStorage.id}}"><IconoAplicacion name="plus" aria-hidden="true" /><span>Ingresar inventario</span></NuxtLink>
       <NuxtLink class="inventory-secondary-button location-discount-button" :to="{path:'/inventario/descontar',query:{ubicacion:location.id,desde:'resumen',modalidad:selectedStorage.id}}" :aria-label="`Rebajar inventario de ${location.name}`"><IconoAplicacion name="minus" aria-hidden="true" /><span>Rebajar inventario</span></NuxtLink>
       <!-- Botón de esta sección. Prepara los datos de salida, formulario que usa esta operación. -->
       <button v-if="location.modalidad_stock==='bruto'&&canRegisterOutgoing" type="button" class="inventory-blue-button inventory-location-blue-action" :disabled="location.activa===false || outgoingForm?.loading" :aria-busy="outgoingForm?.loading" @click="outgoingForm.open(location.id)"><IconoAplicacion name="arrow" aria-hidden="true" /><span>Transferir inventario</span></button>
      </footer></article>
      </div>
      <p v-else class="inventory-preview-note">No hay ubicaciones en esta modalidad.</p>
      <!-- Usa el componente PaginacionSistema para el resumen y los accesos del inventario. -->
      <PaginacionSistema v-if="selectedStorage.pages>1" class="inventory-location-pagination" v-model="locationPage[selectedStorage.id]"
       :pages="selectedStorage.pages" :label="'Paginación de '+selectedStorage.title.toLowerCase()" />
     </section>

     <p class="inventory-preview-note">Disponible: saldo menos reservado, excluyendo lotes bloqueados o vencidos. No se suman cantidades de unidades diferentes.</p>
    </section>
   </template>

  </main>
  <main v-show="historyOpen && !locationWorkspaceActive" class="inventory-main inventory-history-main"><section ref="historyDialog" class="inventory-status-dialog inventory-history-browser" aria-labelledby="inventory-history-title">
   <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
   <section class="inventory-storage-panel inventory-history-panel">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="inventory-storage-heading inventory-history-heading">
     <div>
      <h2 id="inventory-history-title" ref="historyHeading" tabindex="-1">Historial de inventario</h2>
      <p>Ingresos, transferencias y bajas de esta sucursal.</p>
     </div>
     <!-- Usa el componente BotonRegresarInventario para el resumen y los accesos del inventario. -->
     <BotonRegresarInventario class="history-back-button" @click="closeHistory" />
    </header>
    <div class="inventory-activity-tabs tab-motion" role="tablist" aria-label="Categorías del historial" :style="{ '--active-tab-index': activeActivityIndex }"><button v-for="(item,index) in activityTabs" :id="'inventory-tab-'+item.id" :key="item.id" type="button" role="tab" :aria-selected="activityTab===item.id" :aria-controls="'inventory-panel-'+item.id" :tabindex="activityTab===item.id?0:-1" @click="activityTab=item.id" @keydown="moveActivityTab($event,index)">{{ item.label }}</button></div>
    <div ref="activityPanel" :id="'inventory-panel-'+activityTab" role="tabpanel" :aria-labelledby="'inventory-tab-'+activityTab">
    <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
    <template v-if="activityTab==='ingresados'">
    <div class="history-toolbar">
     <div class="history-date-filters"><CalendarioVencimiento v-model="historyFrom" label="Desde" :max="historyTo" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio />
      <!-- Usa el componente CalendarioVencimiento para el resumen y los accesos del inventario. -->
      <CalendarioVencimiento v-model="historyTo" label="Hasta" :min="historyFrom" permite-fechas-pasadas hasta-hoy :zona-horaria="session?.sucursal.zonaHoraria" ocultar-texto-vacio /><button class="inventory-secondary-button" @click="clearHistoryFilters">Limpiar filtros</button></div>
     <!-- Usa el componente AccionesHistorialInventario para el resumen y los accesos del inventario. -->
     <button v-if="canReceive" type="button" class="inventory-primary-button history-create-action" @click="openEntry()">Nueva Carga</button>
    </div>
    <p v-if="historyExportError" role="status">{{ historyExportError }}</p>
    <p v-if="historyPending && !history" role="status">Consultando historial…</p><p v-else-if="historyError" role="alert">{{ historyError }} <button class="inventory-secondary-button" @click="refreshHistory">Reintentar</button></p>
    <div v-else class="inventory-list-panel inventory-history-table">
     <h3 class="inventory-list-title">Últimas recepciones</h3>
     <div class="history-search-row">
      <!-- Usa el componente BuscadorHistorialInventario para el resumen y los accesos del inventario. -->
      <BuscadorHistorialInventario v-model="historySearch" />
      <!-- Usa el componente AccionesHistorialInventario para el resumen y los accesos del inventario. -->
      <AccionesHistorialInventario :disabled="historyExportBusy||!recentReceipts.length" @exportar="exportHistory" />
     </div>
     <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
     <div class="history-list-scroll" role="region" aria-label="Listado de recepciones" tabindex="0">
      <table class="inventory-list-table inventory-list-red-header history-list-table">
       <thead><tr>
        <th scope="col">Fecha</th>
        <th scope="col" class="history-code-col">Código</th>
        <th scope="col">Responsable</th>
        <th scope="col">Ubicación</th>
        <th scope="col" class="history-list-amount">Total recibido</th>
        <th scope="col">Estado</th>
       </tr></thead>
       <tbody v-preserve-table-scroll="historyPage">
        <!-- Repite esta fila una vez por cada registro disponible. -->
        <tr v-for="r in visibleReceipts" :key="r.id" class="history-receipt-row" @click="viewReceipt(r.id)">
         <td>
          <!-- Botón de esta sección. Abre la vista de los datos que corresponden a recepción. -->
          <button type="button" class="history-folio history-receipt-date"
            :aria-label="'Ver detalle de la recepción del ' + receiptDate(r.recibido_en)" @click.stop="viewReceipt(r.id)">
           <time :datetime="r.recibido_en">{{ receiptDate(r.recibido_en) }}</time>
          </button>
         </td>
         <th scope="row" class="history-code-col">
          <button type="button" class="history-folio"
            :title="r.codigo" :aria-label="'Ver código de recepción ' + r.codigo" @click.stop="mostrarFolio(r)">
           {{ folioCorto(r.codigo) }}
          </button>
         </th>
         <td>{{ r.responsable }}</td>
         <td>{{ r.ubicaciones || 'Sin detalle' }}</td>
         <td class="history-list-amount">{{ receiptAmount(r.total) }}</td>
         <td>{{ receiptStatus(r.estado) }}</td>
        </tr>
       </tbody>
      </table>
     </div>
     <p v-if="!recentReceipts.length" class="inventory-preview-note">{{ historySearch?'No hay coincidencias.':'Todavía no hay recepciones registradas en esta sucursal.' }}</p>
    </div>
    <!-- Usa el componente PaginacionSistema para el resumen y los accesos del inventario. -->
    <PaginacionSistema v-if="historyPages>1" v-model="historyPage" :pages="historyPages" label="Paginación del historial">{{ recentReceipts.length }} recepciones</PaginacionSistema>
    </template>
    <HistorialActividadInventario v-show="activityTab!=='ingresados'" ref="activityHistory" :category="activityTab">
     <template #action>
      <button v-if="isHistoryTransfer ? canRegisterOutgoing : activityTab==='bajas'" type="button"
       class="inventory-primary-button history-create-action" :disabled="!movementLocations.length"
       @click="openMovementLocations">{{ isHistoryTransfer ? 'Transferir Inventario' : 'Dar de Baja' }}</button>
     </template>
    </HistorialActividadInventario>
    </div>
   </section>
  </section></main>
  <!-- Usa el componente GestionUbicacionesInventario para el resumen y los accesos del inventario. -->
  <GestionUbicacionesInventario v-if="canManageLocations" ref="locationManager" @workspace-active="locationWorkspaceActive=$event" @changed="updateAll" @receive="openEntry" />
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="expiryDialog" class="inventory-status-dialog inventory-status-report inventory-list-dialog" aria-labelledby="expiry-title">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header class="inventory-dialog-heading">
   <div><h2 id="expiry-title" :class="{ 'expired-dialog-title': showExpired }">{{ showExpired ? 'Productos Vencidos' : 'Productos próximos a vencer' }}</h2><p class="inventory-status-description">Lotes con existencias en la sucursal, ordenados por fecha de vencimiento.</p></div>
   <!-- Botón «Cerrar vencimientos». Prepara los datos de ventana que usa esta operación. -->
   <button class="inventory-status-close" aria-label="Cerrar vencimientos" @click="expiryDialog.close()">×</button>
  </header>
  <div v-if="!showExpired" class="inventory-status-toolbar inventory-zone-filters"><button v-if="expirySearch" type="button" class="inventory-secondary-button" @click="expirySearch=''">Ver todos los lotes</button><label>Anticipación
   <select v-model.number="horizon"><option :value="7">7 días</option><option :value="14">14 días</option></select>
  </label></div>
  <p v-if="expiryPending&&!expiry" role="status">Consultando vencimientos…</p>
  <p v-else-if="expiryError" role="alert">{{ expiryError }} <button class="inventory-secondary-button" @click="refreshExpiry()">Reintentar</button></p>
  <section v-else class="inventory-list-panel inventory-detail-list" :class="{ 'expired-catalog-panel': showExpired }">
   <template v-if="showExpired">
    <div class="expired-catalog-heading">
     <h3 class="inventory-list-title">Listado de lotes vencidos</h3>
     <NuxtLink v-if="expiredLots.length" class="inventory-primary-button"
      :to="{path:'/inventario/descontar',query:{desde:'vencidos',todos:'1'}}" @click="expiryDialog.close()">
      Dar de baja todos los vencidos
     </NuxtLink>
    </div>
    <input v-model="expirySearch" type="search" class="expired-catalog-search" aria-label="Buscar lotes vencidos"
     placeholder="Buscar por código, producto, ubicación, lote o entrada…">
   </template>
   <div class="inventory-list-scroll" role="region" :aria-label="showExpired ? 'Lotes vencidos' : 'Lotes próximos a vencer'" tabindex="0">
   <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
   <table class="inventory-list-table">
    <colgroup v-if="showExpired">
     <col style="width:22%"><col style="width:14%"><col style="width:20%"><col style="width:13%">
     <col style="width:11%"><col style="width:7%"><col style="width:13%">
    </colgroup>
    <thead><tr><th>Producto</th><th>Ubicación</th><th>Lote</th><th><span>Existencia</span></th><th v-if="!showExpired">Recepción registrada</th><th v-if="!showExpired">Responsable</th><th>Vencimiento</th><th>{{ showExpired ? 'Días vencido' : 'Días restantes' }}</th><th v-if="showExpired" scope="col">Acciones</th></tr></thead>
    <tbody v-preserve-table-scroll="expiryPage">
     <!-- Repite esta fila una vez por cada registro disponible. -->
     <tr v-for="lot in visibleExpiryLots" :key="lot.id">
      <td><strong>{{ lot.nombre }}</strong> <small>{{ lot.codigo }}</small></td><td>{{ lot.ubicacion }}</td><td>{{ lot.lote }}</td>
      <td class="inventory-list-amount"><strong>{{ Number(lot.cantidad).toLocaleString('es-HN',{maximumFractionDigits:6}) }} {{ lot.unidad }}</strong></td>
      <td v-if="!showExpired">{{ lot.recibido_en ? receiptDate(lot.recibido_en) : 'Sin recepción vinculada' }}</td>
      <td v-if="!showExpired">{{ lot.responsable || '—' }}</td><td>{{ lot.fecha_vencimiento }}</td><td class="inventory-list-amount">{{ lot.dias === 0 ? 'Vence hoy' : Math.abs(lot.dias) }}</td>
      <td v-if="showExpired">
       <div class="expired-lot-actions">
        <button type="button" class="inventory-secondary-button" :aria-label="`Ver detalles de ${lot.nombre}, lote ${lot.lote}`" title="Ver detalles" @click="openExpiredDetail(lot)">
         <IconoAplicacion name="eye" aria-hidden="true" />
        </button>
        <NuxtLink class="inventory-primary-button" :to="{path:'/inventario/descontar',query:{ubicacion:lot.ubicacion_id,existencia:lot.id,desde:'vencidos'}}" :aria-label="`Dar de baja ${lot.nombre}, lote ${lot.lote}`" title="Dar de baja" @click="expiryDialog.close()">
         <IconoAplicacion name="inventory-out" aria-hidden="true" />
        </NuxtLink>
       </div>
      </td>
     </tr>
    </tbody>
   </table>
   </div>
   <div v-if="!visibleExpiryLots.length" class="inventory-empty"><IconoAplicacion name="search" /><h3>{{ showExpired ? (expirySearch.trim() ? 'No hay coincidencias.' : 'No hay lotes vencidos con existencias.') : 'No hay lotes próximos a vencer en este período.' }}</h3></div>
  </section>
  <PaginacionSistema v-if="!expiryError && expiryPages>1" v-model="expiryPage" :pages="expiryPages"  :label="showExpired ? 'Paginación de lotes vencidos' : 'Paginación de lotes próximos a vencer'">
   <span aria-live="polite">{{ expiryOffset+1 }}–{{ expiryOffset+visibleExpiryLots.length }} de {{ filteredExpiryLots.length }} lotes</span>
  </PaginacionSistema>
 </dialog>
 <dialog ref="expiredDetailDialog" class="inventory-small-dialog inventory-status-dialog expired-detail-dialog" aria-labelledby="expired-detail-title">
  <header class="inventory-dialog-heading">
   <div>
    <h2 id="expired-detail-title">Detalle del lote vencido</h2>
    <p v-if="expiredDetail">{{ expiredDetail.nombre }} · {{ expiredDetail.codigo }}</p>
   </div>
   <button type="button" class="inventory-status-close" aria-label="Cerrar detalle" @click="expiredDetailDialog.close()">×</button>
  </header>
  <template v-if="expiredDetail">
   <dl class="expired-lot-detail expired-lot-summary">
    <div><dt>Existencia</dt><dd>{{ Number(expiredDetail.cantidad).toLocaleString('es-HN',{maximumFractionDigits:6}) }} {{ expiredDetail.unidad }}</dd></div>
    <div class="expired-lot-date">
     <dt>Vencimiento</dt>
     <dd><time :datetime="expiredDetail.fecha_vencimiento">{{ expiredDetail.fecha_vencimiento.split('-').reverse().join('/') }}</time>
      <small>{{ Math.abs(expiredDetail.dias) }} {{ Math.abs(expiredDetail.dias) === 1 ? 'día vencido' : 'días vencido' }}</small>
     </dd>
    </div>
   </dl>
   <dl class="expired-lot-detail">
    <div><dt>Ubicación</dt><dd>{{ expiredDetail.ubicacion }}</dd></div>
    <div><dt>Lote</dt><dd>{{ expiredDetail.lote }}</dd></div>
    <div><dt>Entrada</dt><dd>{{ expiredDetail.codigo_entrada || '—' }}</dd></div>
    <div><dt>Recepción registrada</dt><dd>{{ expiredDetail.recibido_en ? receiptDate(expiredDetail.recibido_en) : 'Sin recepción vinculada' }}</dd></div>
    <div><dt>Responsable</dt><dd>{{ expiredDetail.responsable || '—' }}</dd></div>
   </dl>
  </template>
 </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="minimumDialog" class="minimum-list-dialog inventory-status-dialog inventory-status-report">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-dialog-heading"><div><h2>Insumos sin stock mínimo</h2><p>Selecciona un insumo para definir su mínimo. Al regresar, el listado se actualizará.</p></div><button type="button" class="dialog-close" aria-label="Cerrar listado de mínimos" @click="minimumDialog.close()">×</button></header>
   <p v-if="minimumLoading" role="status">Actualizando listado…</p>
   <p v-if="minimumError" role="alert">{{ minimumError }} <button class="inventory-secondary-button" @click="openMinimumList">Reintentar</button></p>
   <ul v-else class="minimum-list"><li v-for="product in minimumRows" :key="product.id+'-'+product.locationId"><button type="button" :disabled="!canEditMinimum||minimumLoading" @click="editMissingMinimum(product)"><span><strong>{{ product.nombre }}</strong><small>{{ product.codigo }} · {{ product.categoria }}</small></span><span>{{ product.locationName }}</span><span v-if="canEditMinimum" aria-hidden="true">→</span></button></li></ul>
   <p v-if="!minimumLoading&&!minimumError&&!minimumRows.length" role="status">Todos los insumos con existencias tienen stock mínimo definido.</p>
   <p v-if="!canEditMinimum">Tu cuenta puede consultar el listado, pero no editar los mínimos.</p>
  </dialog>
  <!-- Usa el componente ListadoEstadoInventario para el resumen y los accesos del inventario. -->
  <ListadoEstadoInventario ref="statusList" :locations="allLocations" />
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="folioDialog" class="inventory-confirm-dialog history-folio-dialog" aria-labelledby="history-folio-title">
   <h2 id="history-folio-title">Código completo de recepción</h2>
   <input ref="folioInput" class="inventory-folio-badge" :size="folioCompleto.length" :value="folioCompleto" readonly aria-labelledby="history-folio-title" @click="folioInput.select()" />
   <div class="history-folio-actions">
    <!-- Botón «Cerrar». Prepara los datos de ventana que usa esta operación. -->
    <button type="button" class="inventory-secondary-button" @click="folioDialog.close()">Cerrar</button>
    <!-- Botón «Copiar código». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-primary-button" @click="copiarFolio">Copiar código</button>
    <!-- Botón «Ver detalle». Prepara los datos de ventana que usa esta operación. -->
    <button type="button" class="inventory-secondary-button" @click="folioDialog.close();viewReceipt(folioReceiptId)">Ver detalle</button>
   </div>
   <p v-if="avisoCopia" role="status">{{ avisoCopia }}</p>
  </dialog>

  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="receiptDialog" class="inventory-confirm-dialog receipt-history-dialog" aria-labelledby="receipt-history-title">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-modal-heading receipt-detail-heading">
    <div>
     <h2 id="receipt-history-title"><IconoAplicacion name="list" />Detalle de recepción</h2>
     <p>Consulta los datos registrados y los insumos de esta recepción.</p>
    </div>
    <!-- Botón «Cerrar detalle de recepción». Prepara los datos de recepción, ventana que usa esta operación. -->
    <button type="button" class="inventory-status-close receipt-detail-close" aria-label="Cerrar detalle de recepción" @click="receiptDialog.close()"><IconoAplicacion name="close" /></button>
   </header>
   <p v-if="receiptError" role="alert">{{ receiptError }}</p>
   <template v-else-if="receiptDetail">
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="receipt-detail-data" aria-labelledby="receipt-data-title">
     <div class="receipt-data-heading">
      <h3 id="receipt-data-title">Datos de la recepción</h3>
      <div class="receipt-export-actions receipt-export-desktop">
       <!-- Botón de esta sección. Exporta los datos que corresponden a recepción. -->
       <button type="button" data-action="pdf" :disabled="generatingReceiptPdf" @click="exportReceipt('pdf')">{{ generatingReceiptPdf ? 'Generando…' : 'Generar PDF' }}</button>
       <!-- Botón «Exportar Excel». Exporta los datos que corresponden a recepción. -->
       <button type="button" @click="exportReceipt('xlsx')">Exportar Excel</button>
       <!-- Botón «Imprimir». Exporta los datos que corresponden a recepción. -->
       <button type="button" @click="exportReceipt('print')">Imprimir</button>
      </div>
     </div>
     <dl>
      <div v-for="[label,value] in receiptMetadata" :key="label">
       <dt>{{ label }}</dt><dd>{{ value }}</dd>
       <dd v-if="label === 'Factura o documento' && receiptDetail.receipt.adjunto_nombre">
        <!-- Botón de esta sección. Muestra los datos que corresponden a recepción, adjunto. -->
        <button type="button" class="receipt-attachment-link" @click="showReceiptAttachment">
         {{ receiptDetail.receipt.adjunto_nombre }}
        </button>
       </dd>
      </div>
     </dl>
    </section>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="inventory-list-panel receipt-items-panel" aria-labelledby="receipt-items-title">
     <h3 id="receipt-items-title" class="inventory-list-title">Insumos recibidos</h3>
     <p v-if="receiptPages>1" class="receipt-swipe-help">Desliza la tabla desde un extremo para cambiar de página.</p>
     <div ref="receiptItemsScroll" class="receipt-items-scroll" role="region" aria-labelledby="receipt-items-title" tabindex="0"
      @touchstart.passive="startReceiptSwipe" @touchend.passive="endReceiptSwipe" @touchcancel.passive="cancelReceiptSwipe">
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="inventory-list-table inventory-list-red-header receipt-items-table">
       <thead><tr>
        <th scope="col">Producto</th>
        <th scope="col">Stock antes de la carga</th>
        <th scope="col">Cantidad ingresada</th>
        <th scope="col">Nuevo stock</th>
        <th scope="col">Costo unitario</th>
        <th scope="col">Subtotal</th>
        <th scope="col">Observaciones</th>
       </tr></thead>
       <tbody v-preserve-table-scroll="receiptPage">
        <!-- Repite esta fila una vez por cada registro disponible. -->
        <tr v-for="(line,index) in visibleReceiptRows" :key="index">
         <th scope="row" :title="line.nombre">{{ line.nombre }}</th>
         <td>{{ receiptQuantity(line.stock_anterior, line.unidad_stock ?? line.unidad) }}</td>
         <td>{{ receiptQuantity(line.cantidad, line.unidad) }}</td>
         <td>{{ receiptQuantity(line.stock_nuevo, line.unidad_stock ?? line.unidad) }}</td>
         <td>{{ receiptAmount(line.costo_unitario) }}</td>
         <td>{{ receiptAmount(line.subtotal) }}</td>
         <td :title="line.observaciones">{{ line.observaciones || '—' }}</td>
        </tr>
       </tbody>
      </table>
     </div>
     <!-- Usa el componente PaginacionSistema para el resumen y los accesos del inventario. -->
     <PaginacionSistema v-if="receiptPages>1" v-model="receiptPage" :pages="receiptPages" label="Paginación de insumos recibidos" />
    </section>
    <div class="receipt-items-total" aria-label="Totales de la carga">
     <strong>Insumos: {{ receiptRows.length }}</strong>
     <strong>Total de la carga: {{ currentReceiptReport.total }}</strong>
    </div>
    <div class="receipt-export-actions receipt-export-mobile">
     <!-- Botón de esta sección. Exporta los datos que corresponden a recepción. -->
     <button type="button" data-action="pdf" :disabled="generatingReceiptPdf" @click="exportReceipt('pdf')">{{ generatingReceiptPdf ? 'Generando…' : 'Generar PDF' }}</button>
     <!-- Botón «Imprimir». Exporta los datos que corresponden a recepción. -->
     <button type="button" @click="exportReceipt('print')">Imprimir</button>
     <!-- Botón «Exportar Excel». Exporta los datos que corresponden a recepción. -->
     <button type="button" @click="exportReceipt('xlsx')">Exportar Excel</button>
     <!-- Botón de esta sección. Prepara los datos de recepción que usa esta operación. -->
     <button type="button" :disabled="sharingReceipt" @click="shareReceipt">{{ sharingReceipt ? 'Preparando…' : 'Compartir' }}</button>
    </div>
    <p v-if="receiptExportError" role="alert">{{ receiptExportError }}</p>
   </template>
   <p v-else role="status">Consultando recepción…</p>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="attachmentDialog" class="inventory-confirm-dialog receipt-attachment-dialog"
   aria-labelledby="receipt-attachment-title" @close="clearAttachmentPreview">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-modal-heading receipt-detail-heading">
    <h2 id="receipt-attachment-title">Factura o documento</h2>
    <!-- Botón «Cerrar vista previa». Prepara los datos de adjunto, ventana que usa esta operación. -->
    <button type="button" class="inventory-status-close receipt-detail-close" aria-label="Cerrar vista previa" @click="attachmentDialog.close()"><IconoAplicacion name="close" /></button>
   </header>
   <p v-if="attachmentLoading" role="status">Cargando adjunto…</p>
   <p v-else-if="attachmentError" role="alert">{{ attachmentError }}</p>
   <template v-else-if="attachmentPreview">
    <object v-if="attachment.type === 'application/pdf'" :data="attachmentPreview" type="application/pdf" :aria-label="attachment.name">
     <p>Este navegador no muestra PDF integrados.</p>
    </object>
    <img v-else :src="attachmentPreview" :alt="attachment.name" @error="attachmentError = 'No se pudo mostrar la imagen del adjunto.'" />
   </template>
   <!-- Botón «Descargar adjunto». Descarga los datos que corresponden a estado. -->
   <button v-if="attachment" type="button" class="inventory-secondary-button" @click="downloadStatus(attachment.original, attachment.name)">Descargar adjunto</button>
  </dialog>
  <!-- Usa el componente SalidaMateriaPrima para el resumen y los accesos del inventario. -->
  <SalidaMateriaPrima ref="outgoingForm" @workspace-active="locationWorkspaceActive=$event" @registered="updateAll" />
  <!-- Ventana de «Ingresar inventario». Mantiene el foco mientras está abierta. -->
  <dialog ref="entryDialog" class="inventory-entry-modal" aria-label="Ingresar inventario" @cancel.prevent="closeEntry"><header class="inventory-modal-heading entry-close-only"><button type="button" class="inventory-secondary-button" :disabled="entryBusy" aria-label="Cerrar ingreso" @click="closeEntry"><IconoAplicacion name="close" />Cerrar</button></header><Suspense v-if="entryMounted" :key="entryKey" @resolve="showEntry"><IngresoInventarioTabla ref="entryForm" embedded :location-id="entryLocation" @registered="registered" @completed="entryDialog.close();entryMounted=false" @draft="entrySaved=false" @busy="entryBusy=$event" /></Suspense></dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="lowDialog" class="inventory-small-dialog movement-location-dialog" aria-labelledby="low-title">
   <header class="inventory-dialog-heading">
    <h2 id="low-title">{{ isHistoryTransfer ? 'Transferir inventario' : 'Dar de baja inventario' }}</h2>
    <button type="button" class="dialog-close" aria-label="Cerrar" @click="lowDialog.close()"><IconoAplicacion name="close" /></button>
   </header>
   <div class="movement-location-field">
    <label for="movement-location">{{ isHistoryTransfer ? 'Ubicación de origen' : 'Ubicación' }}</label>
    <div class="movement-location-select" :class="{empty: !lowLocation}">
     <IconoAplicacion name="box" aria-hidden="true" />
     <select id="movement-location" v-model="lowLocation" :disabled="!movementLocations.length">
      <option value="" disabled>{{ movementLocations.length ? 'Selecciona una ubicación' : 'No hay ubicaciones disponibles' }}</option>
      <option v-for="location in movementLocations" :key="location.id" :value="location.id">{{ location.name }}</option>
     </select>
     <IconoAplicacion name="chevron" aria-hidden="true" />
    </div>
   </div>
   <footer class="inventory-confirm-footer movement-location-footer">
    <NuxtLink v-if="!isHistoryTransfer && lowLocation" class="inventory-primary-button"
     :to="{path:'/inventario/descontar',query:{ubicacion:lowLocation,desde:'historial'}}">Continuar</NuxtLink>
    <button v-else type="button" class="inventory-primary-button" :disabled="!lowLocation" @click="startHistoryTransfer">Continuar</button>
   </footer>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="locationsDialog" class="inventory-small-dialog" aria-labelledby="locations-title"><header class="inventory-dialog-heading"><div><h2 id="locations-title">Ubicaciones de almacenamiento</h2><p>Ubicaciones activas de tu sucursal.</p></div><button class="dialog-close" aria-label="Cerrar ubicaciones" @click="locationsDialog.close()"><IconoAplicacion name="close" /></button></header><div class="inventory-location-list"><div v-for="l in allLocations" :key="l.id"><IconoAplicacion :name="l.icon" /><strong>{{ l.name }}</strong><span class="inventory-active-tag">Activo</span></div></div><p class="inventory-preview-note">Consulta de solo lectura. La edición de ubicaciones y la capacidad física siguen pendientes.</p><button class="inventory-secondary-button" @click="locationsDialog.close()">Cerrar</button></dialog>
 </EstructuraSistema>
</template>

<style scoped src="~/assets/css/inventory-index.css"></style>
<style scoped src="~/assets/css/inventory-movement-detail.css"></style>
