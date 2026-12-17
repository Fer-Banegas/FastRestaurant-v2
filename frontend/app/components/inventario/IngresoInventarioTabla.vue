<script setup>
/* Este archivo reúne el funcionamiento de ingreso inventario tabla. */
import SelectorArchivoAdjunto from '../comunes/SelectorArchivoAdjunto.vue'
import {inventoryDropdownPlacement,dropdownViewport} from '~/utils/inventoryDropdownPlacement.js'
import {inventoryReceiptReturn} from '~/utils/inventoryReceiptReturn.js'
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import {receiptReport,receiptPrintHtml} from '~/utils/inventoryReceiptReport'
import {downloadInventoryBlob} from '~/utils/inventoryReport'
import {receiptPdf,receiptPdfName,printInventoryHtml} from '~/utils/inventoryStatusExport.client'
import {operationUuid} from '~/utils/operationUuid'
import {parseInventoryDecimal as decimal,displayInventoryDecimal as display,inventoryMoney} from '~/utils/inventoryDecimal'
import {EstructuraSistema} from '#components'
import {readInventoryDraft,writeInventoryDraft,removeInventoryDraft,INVENTORY_DRAFT_TTL,inventoryDraftScope} from '~/utils/inventoryDraftStore'
import {heicPreview} from '~/utils/heicPreview.client'
import { compatibleConservation } from '~/utils/inventoryConservation'
import {receiptProductCompatible,receiptProjection} from '~/utils/inventoryReceiptState.js'
import {compatibleInventoryMode,sortReceiptProducts} from '~/utils/inventoryStorageMode'
import {receiptLineCents} from '~/utils/inventoryReceiptCost'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({embedded:{type:Boolean,default:false},locationId:{type:String,default:''}})
const emit=defineEmits(['registered','busy','draft','completed'])
const {session}=useAuth(),route=useRoute()
const returnDestination=computed(()=>inventoryReceiptReturn(route.query,locations.value.find(l=>l.id===fixedLocation.value)?.modalidad_stock))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const receiptSupply=useState('receipt-supply-return',()=>null)
const resumedRowId=ref(null)
const supplyNotice=ref('')
const pendingSupply=ref(null)
const {data,pending,error,refresh:refreshLocations,initialRead:initialLocations}=useInventoryRead('/api/inventario')
const {data:catalog,pending:catalogPending,error:catalogError,refresh:refreshCatalog,initialRead:initialCatalog}=useInventoryRead('/api/inventario/catalogo-recepcion')
const fieldBefore=new WeakMap()
function recordarValorDelCampo(evento) {
  const campo = evento.target
  if (['INPUT', 'TEXTAREA'].includes(campo.tagName)) {
    fieldBefore.set(campo, campo.value)
  }
}

// Si se cancela el borrado, restablece también el valor que usan Vue y las validaciones.
function confirmarBorradoDelCampo(evento) {
  const campo = evento.target
  const valorAnterior = fieldBefore.get(campo)

  if (!campo.hasAttribute('data-clear-without-confirmation') && valorAnterior && !campo.value) {
    const esControlDeSeleccion = ['checkbox', 'radio'].includes(campo.type)
    if (!esControlDeSeleccion && !window.confirm('¿Estás seguro de borrar el contenido de este campo?')) {
      campo.value = valorAnterior
      campo.dispatchEvent(new Event('input', { bubbles: true }))
      campo.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
  fieldBefore.set(campo, campo.value)
}

// Las columnas conservan su proporción al escribir o abrir selectores.
/* Define las opciones de escritorio, entrada que se usan en esta sección. */
const desktopEntryColumnWidths = [2, 15, 10, 7, 10, 9, 12, 18, 9, 8]
const entryColumnWidths=computed(()=>[2,5,14,9,8,9,10,10,16,10,7])
const scrollRegion=ref(null),visibleWidth=ref(0)
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{const observer=new ResizeObserver(entries=>{visibleWidth.value=entries[0].contentRect.width});if(scrollRegion.value)observer.observe(scrollRegion.value);onBeforeUnmount(()=>observer.disconnect())})
const productOptions=computed(()=>sortReceiptProducts(catalog.value?.products||[]))
/* Prepara los datos de productos, fila que usa esta operación. */
const productsForRow = row => {
 const location = locations.value.find(item => item.id === row.ubicacion)
 const selectedElsewhere = new Set(rows.value.filter(other => other.id !== row.id).map(other => other.productId))
 return productOptions.value.filter(product => !selectedElsewhere.has(product.id) && receiptProductCompatible(location,product))
}
const sharedSupplier=reactive({enabled:false,name:''})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const sharedSupplierQuery=ref('')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>sharedSupplier.name,value=>{sharedSupplierQuery.value=value},{flush:'sync'})
const observationsLabel=ref(null),observationsField=ref(null),previewTop=ref(0)
let previewAlignmentObserver
/* Prepara los datos de vista previa que usa esta operación. */
function alinearVistaPrevia() {
  if (observationsLabel.value && observationsField.value) previewTop.value = observationsField.value.getBoundingClientRect().top - observationsLabel.value.getBoundingClientRect().top;
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{previewAlignmentObserver=new ResizeObserver(alinearVistaPrevia);if(observationsLabel.value)previewAlignmentObserver.observe(observationsLabel.value);alinearVistaPrevia()})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>previewAlignmentObserver?.disconnect())
const supplierOptions=computed(()=>catalog.value?.suppliers||[])
let nextId=1
const fresh=()=>({id:nextId++,mode:'existing',productId:'',lookup:'',expanded:false,newRegistered:false,preparedSignature:'',conservacion:'',codigo:'',nombre:'',categoria:'',tipo:'materia_prima',presentacion:'',contenido:'',unidad:'',cantidad:'',costo:'',minimo:'',ubicacion:String(props.locationId||route.query.ubicacion||''),proveedor:sharedSupplier.enabled?sharedSupplier.name:'',lote:'',perecedero:true,fabricacion:'',vencimiento:'',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'integro',observaciones:''})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const rows=ref([fresh()]),errors=ref({}),snapshot=ref(null),dialog=ref(null),saving=ref(false),saveError=ref(''),saved=ref(null),successDialog=ref(null)
const productosEnCarga=computed(()=>rows.value.filter(row=>row.productId||row.nombre.trim()))
const proveedorPrimerProducto=computed(()=>productosEnCarga.value[0]?.proveedor||'')
const proveedoresEnCarga=computed(()=>new Set(productosEnCarga.value.map(row=>row.proveedor).filter(Boolean)))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const motivoBloqueoProveedor=computed(()=>{
 if(proveedoresEnCarga.value.size>1)return 'No se puede seleccionar: la tabla tiene distintos proveedores.'
 if(productosEnCarga.value.length>1&&productosEnCarga.value.some(row=>!row.proveedor)){
  return 'Faltan proveedores por asignar.'
 }
 return ''
})
const bloqueaActivarProveedor=computed(()=>!sharedSupplier.enabled&&Boolean(motivoBloqueoProveedor.value))
const bloqueaEditarProveedor=computed(()=>!sharedSupplier.enabled||
 productosEnCarga.value.length>1||Boolean(proveedorPrimerProducto.value))
const motivoBloqueoEdicion=computed(()=>{
 if(motivoBloqueoProveedor.value)return 'Desmarca la casilla para revisar.'
 return productosEnCarga.value.length>1
  ? 'Proveedor fijado por el listado.'
  : 'Proveedor fijado por el primer producto.'
})

function asignarProveedorComun(nombre){
 const filasPendientes=rows.value.filter(row=>!row.proveedor||blankRow(row))
 sharedSupplier.name=nombre
 sharedSupplierQuery.value=nombre
 for(const row of filasPendientes)row.proveedor=nombre
 snapshot.value=null
}

function cambiarProveedorComun(event){
 const activar=event.target.checked
 if(activar&&bloqueaActivarProveedor.value){
  event.target.checked=false
  return
 }
 sharedSupplier.enabled=activar
 snapshot.value=null
 if(activar)asignarProveedorComun(proveedorPrimerProducto.value)
 else asignarProveedorComun('')
}

function seleccionarProveedorComun(proveedor){
 if(bloqueaEditarProveedor.value){
  sharedSupplierQuery.value=sharedSupplier.name
  return
 }
 asignarProveedorComun(proveedor.nombre)
}

let requestBody=null
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(saving,value=>emit('busy',value))
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const header=reactive({fecha:'',hora:'',documento:'',observaciones:'',adjunto:null})
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Tegucigalpa'}).format(new Date())
const horaLocal=()=>new Intl.DateTimeFormat('es-HN',{timeZone:'America/Tegucigalpa',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date())
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const maxReceiptDate=ref(today())
function limpiarNumeroDeDocumento(event) {
  const value = event.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 30);
  header.documento = value;
  event.target.value = value;
}
function validateExpiryInput(row,event){
 maxReceiptDate.value=today()
 if(event.target.value&&event.target.value<maxReceiptDate.value){row.vencimiento='';event.target.value='';errors.value={...errors.value,[row.id]:'El vencimiento no puede ser anterior a la fecha actual.'}}
 else row.vencimiento=event.target.value
}
const minReceiptDate=computed(()=>{const d=new Date(maxReceiptDate.value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-3);return d.toISOString().slice(0,10)})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const attachmentPreviewError=ref(false)
const attachmentAlert=ref(null),attachmentError=ref(''),attachmentUrl=ref(''),attachmentInput=ref(null),activeProduct=ref(null)
let attachmentVersion=0
/* Prepara los datos de adjunto que usa esta operación. */
function attachmentFailure(message){attachmentError.value=message;if(!attachmentAlert.value.open)attachmentAlert.value.showModal()}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const previewFrame=ref(null),previewMedia=ref(null),previewImageRatio=ref(0),portraitPreviewWidth=ref(0)
let portraitPreviewObserver
/* Prepara los datos de vista previa que usa esta operación. */
function fitPortraitPreview(){
 const frame=previewFrame.value,media=previewMedia.value
 if(!frame||!media||previewImageRatio.value<=0||previewImageRatio.value>=1)return
 // Use the existing media height; changing image orientation never resizes the form.
 portraitPreviewWidth.value=Math.max(0,Math.min(frame.parentElement.clientWidth-parseFloat(getComputedStyle(frame).left||0),(media.clientHeight-4)*previewImageRatio.value+6))
}
/* Prepara los datos de vista previa, imagen que usa esta operación. */
function previewImageLoaded(event){if(previewMedia.value)portraitPreviewObserver?.observe(previewMedia.value);previewImageRatio.value=event.target.naturalWidth/event.target.naturalHeight;fitPortraitPreview()}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{portraitPreviewObserver=new ResizeObserver(fitPortraitPreview);if(previewFrame.value)portraitPreviewObserver.observe(previewFrame.value);if(previewMedia.value)portraitPreviewObserver.observe(previewMedia.value)})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>portraitPreviewObserver?.disconnect())
const attachmentPreviewLoading=ref(false)
let previewVersion=0,previewObjectUrl=''
/* Libera los datos que corresponden a vista previa. */
function releasePreview(){if(previewObjectUrl)URL.revokeObjectURL(previewObjectUrl);previewObjectUrl=''}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>header.adjunto,async value=>{
 const version=++previewVersion
 releasePreview();previewImageRatio.value=0;portraitPreviewWidth.value=0;attachmentPreviewError.value=false;attachmentPreviewLoading.value=false
 attachmentUrl.value=value?`data:${value.tipo};base64,${value.datos}`:''
 if(!value){attachmentVersion++;if(attachmentInput.value)attachmentInput.value.value='';return}
 if(value.tipo==='image/heic'){
  attachmentUrl.value='';attachmentPreviewLoading.value=true
  try{
   const blob=await heicPreview(value)
   if(version!==previewVersion)return
   previewObjectUrl=URL.createObjectURL(blob);attachmentUrl.value=previewObjectUrl
  }catch{if(version===previewVersion)attachmentPreviewError.value=true}
  finally{if(version===previewVersion)attachmentPreviewLoading.value=false}
 }
},{flush:'sync'})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{previewVersion++;releasePreview()})
/* Quita los datos que corresponden a adjunto. */
function removeAttachment(){attachmentVersion++;header.adjunto=null;attachmentError.value='';if(attachmentInput.value)attachmentInput.value.value=''}
async function attachInvoice(event){
 const file=event.target.files?.[0];attachmentError.value='';if(!file)return
 const version=++attachmentVersion
 if(!/\.(pdf|jpe?g|png|heic|heif)$/i.test(file.name)||file.size>7*1024*1024){attachmentFailure(file.size>7*1024*1024?'El archivo supera el máximo de 7 MB. Selecciona uno más pequeño.':'Selecciona un archivo PDF, JPG, PNG o HEIC.');event.target.value='';return}
 try{
  const datos=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)})
  if(version!==attachmentVersion)return
  const ext=file.name.split('.').pop().toLowerCase()
  header.adjunto={nombre:file.name,tipo:ext==='pdf'?'application/pdf':ext==='png'?'image/png':ext==='heic'||ext==='heif'?'image/heic':'image/jpeg',datos}
 }catch{if(version===attachmentVersion){attachmentFailure('No se pudo leer el archivo. El adjunto anterior se conserva; vuelve a intentarlo.');event.target.value=''}}
}
const productMenuStyle=ref({})
let productSearchInput,productMenuElement
/* Prepara los datos de producto, búsqueda que usa esta operación. */
function positionProductSearch(event){
 if(activeProduct.value===null||event?.target.closest?.('.entry-product-menu'))return
 if(!productSearchInput?.isConnected){activeProduct.value=null;return}
 const rect=productSearchInput.getBoundingClientRect()
 if(desktopBrowser.value){
  const style=inventoryDropdownPlacement(rect,dropdownViewport(),productMenuElement?.scrollHeight||320,72)
  if(JSON.stringify(style)!==JSON.stringify(productMenuStyle.value))productMenuStyle.value=style
  return
 }
 const viewport=window.visualViewport
 const gutter=8
 const viewportTop=(viewport?.offsetTop??0)+gutter
 const viewportBottom=viewportTop+(viewport?.height??window.innerHeight)-2*gutter
 const viewportLeft=(viewport?.offsetLeft??0)+gutter
 const viewportWidth=(viewport?.width??window.innerWidth)-2*gutter
 const width=Math.min(rect.width+48,viewportWidth)
 const below=viewportBottom-Math.max(viewportTop,rect.bottom)
 const height=Math.min(260,Math.max(0,below-4))
 productMenuStyle.value={
  position:'fixed',
  left:`${Math.max(viewportLeft,Math.min(rect.left,viewportLeft+viewportWidth-width))}px`,
  width:`${width}px`,
  maxHeight:`${height}px`,
  top:`${rect.bottom+4}px`,
  bottom:'auto'
 }
}
/* Muestra los datos que corresponden a producto, menú. */
function showProductMenu(element){
 productMenuElement=element
 if(element&&desktopBrowser.value)nextTick(()=>{if(element.isConnected)positionProductSearch()})
 if(element&&!desktopBrowser.value)nextTick(()=>{if(element.isConnected&&!element.matches(':popover-open'))element.showPopover?.()})
}
/* Abre los datos que corresponden a producto, búsqueda. */
function openProductSearch(row,event){
 productSearchInput=event.currentTarget
 activeProduct.value=row.id
 positionProductSearch()
}
/* Prepara los datos de producto, búsqueda que usa esta operación. */
function leaveProductSearch(event){
 if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))activeProduct.value=null
}
/* Muestra los datos que corresponden a fecha. */
function showDate(event){try{event.target.showPicker?.()}catch{}}
/* Prepara los datos de búsqueda que usa esta operación. */
async function newFromSearch(row){
 if(!canReceive.value||!fixedLocation.value||!locations.value.length||saving.value||receiptSupply.value?.opening)return
 activeProduct.value=null
 const target=row.productId||row.nombre
   ? rows.value.find(blankRow)
   : row
 if(!target&&rows.value.length>=30){
  supplyNotice.value='La carga admite hasta 30 filas. Libera una fila para agregar otro insumo.'
  return
 }
 const targetId=target?.id??nextId
 const draftRows=target?rows.value:[...rows.value,fresh()]
 persistDraft()
 remoteDraft.change()
 try{await remoteDraft.flush()}catch{return}
 const returnPath=props.embedded
   ? {path:'/inventario/cargar-zona',query:{ubicacion:fixedLocation.value}}
   : {path:route.path,query:{...route.query}}
 receiptSupply.value={
  opening:true,owner:owner.value,location:fixedLocation.value,serverRevision:remoteDraft.revision.value,
  mode:locations.value.find(location=>location.id===fixedLocation.value)?.modalidad_stock,
  conservationType:locations.value.find(location=>location.id===fixedLocation.value)?.tipo_conservacion,
  conservationEnforced:catalog.value?.conservationEnforced,
  returnPath,rowId:targetId,expiresAt:Date.now()+INVENTORY_DRAFT_TTL,
  draft:JSON.parse(JSON.stringify({header,rows:draftRows,sharedSupplier}))
 }
 try{
  await navigateTo({path:'/inventario/insumos',query:{desde:'recepcion'}})
 }finally{
  if(receiptSupply.value?.opening)receiptSupply.value.opening=false
 }
}
/* Busca los datos que corresponden a productos. */
const searchProducts=row=>productsForRow(row).filter(p=>p.nombre.toLocaleLowerCase().includes(row.lookup.toLocaleLowerCase())).slice(0,12)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const draftNotice=ref(''),draftEnabled=ref(false),endedDraftDialog=ref(null)
const owner=computed(()=>inventoryDraftScope(session.value))
const receiptCacheScope=computed(()=>owner.value+':receipt:'+String(props.locationId||route.query.ubicacion||''))
let draftTimer,writingDraft=false,lastEdit=0,draftOwner=''
const meaningful=()=>Boolean(header.adjunto||header.documento||header.observaciones||rows.value.length>1||rows.value.some(r=>r.productId||r.codigo||r.nombre||r.lookup||r.cantidad||r.costo||r.proveedor||r.lote))
function restoreSharedSupplier(supplier){
 const name=supplier?.enabled===true&&typeof supplier.name==='string' ? supplier.name.trim() : ''
 Object.assign(sharedSupplier,{enabled:Boolean(name),name})
 sharedSupplierQuery.value=name
}
/* Aplica los datos que corresponden a borrador. */
function applySharedDraft(stored){
 dialog.value?.close()
 writingDraft=true
 previouslyEnteredRows.clear()
 restoreSharedSupplier(stored?.data.sharedSupplier)
 const template=fresh()
 const restoredIds=new Set()
 let fallbackId=Math.max(0,...(stored?.data.rows||[]).map(row=>Number.isSafeInteger(row.id)&&row.id>0?row.id:0))+1
 rows.value=stored?stored.data.rows.map((source,index)=>{
  const id=Number.isSafeInteger(source.id)&&source.id>0&&!restoredIds.has(source.id)?source.id:fallbackId++
  restoredIds.add(id)
  const row={...template,id}
  for(const key of Object.keys(template))if(key!=='id'&&(typeof source[key]==='string'||typeof source[key]==='boolean'))row[key]=source[key]
  return row
 }):[fresh()]
 nextId=Math.max(...rows.value.map(row=>row.id))+1
 Object.assign(header,{fecha:today(),hora:horaLocal(),documento:'',observaciones:'',adjunto:null},stored?.data.header||{})
 requestBody=null;snapshot.value=null;errors.value={}
 if(stored){lastEdit=stored.updatedAt;scheduleExpiry(stored.expiresAt)}
 else{lastEdit=0;clearTimeout(draftTimer);removeInventoryDraft(draftStorage(),receiptCacheScope.value)}
 return nextTick(()=>{writingDraft=false})
}
const remoteDraft=useReceiptDraftSync({savingMessage:'',savedMessage:'',location:()=>String(props.locationId||route.query.ubicacion||''),owner,
 getData:()=>meaningful()?JSON.parse(JSON.stringify({header,sharedSupplier,rows:rows.value})):null,
 restore:applySharedDraft,hasLocal:meaningful,clearLocal:()=>applySharedDraft(null),onEnded:showEndedDraft})
/* Muestra los datos que corresponden a borrador. */
async function showEndedDraft(){
 draftEnabled.value=false;writingDraft=true
 clearStoredDraft();dialog.value?.close();leaveDialog.value?.close()
 requestBody=null;snapshot.value=null;saveError.value=''
 await nextTick()
 if(endedDraftDialog.value&&!endedDraftDialog.value.open)endedDraftDialog.value.showModal()
}
/* Completa los datos que corresponden a borrador. */
function finishEndedDraft(){
 endedDraftDialog.value?.close()
 if(props.embedded)emit('completed')
 else navigateTo(returnDestination.value)
}
/* Prepara los datos de borrador, almacenamiento que usa esta operación. */
function draftStorage(){try{return window.localStorage}catch{return null}}
/* Limpia los datos que corresponden a borrador. */
function clearStoredDraft(){
 if(owner.value){
  removeInventoryDraft(draftStorage(),receiptCacheScope.value)
  const legacy=readInventoryDraft(draftStorage(),owner.value)
  if(legacy?.data.rows.every(row=>row.ubicacion===String(props.locationId||route.query.ubicacion||'')))removeInventoryDraft(draftStorage(),owner.value)
 }
 clearTimeout(draftTimer)
}
function scheduleExpiry(){clearTimeout(draftTimer)}
/* Prepara los datos de borrador que usa esta operación. */
function persistDraft(){if(!draftEnabled.value||writingDraft||saved.value||!owner.value||owner.value!==draftOwner)return;if(!meaningful()){clearStoredDraft();return}const ok=writeInventoryDraft(draftStorage(),receiptCacheScope.value,{header:{...header},sharedSupplier:{...sharedSupplier},rows:rows.value,requestBody:requestBody?{...requestBody,header:{...requestBody.header,adjunto:undefined}}:null},lastEdit||Date.now());if(!ok){draftNotice.value='El navegador no pudo guardar el borrador. Conserva esta ventana abierta.';return}scheduleExpiry((lastEdit||Date.now())+INVENTORY_DRAFT_TTL)}
/* Prepara los datos de borrador que usa esta operación. */
function draftChanged(){if(!draftEnabled.value||writingDraft||saved.value)return;lastEdit=Date.now();persistDraft();remoteDraft.change()}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([rows,header,sharedSupplier],draftChanged,{deep:true,flush:'post'})
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(async()=>{
 draftOwner=owner.value;Object.assign(header,{fecha:today(),hora:horaLocal()});const stored=readInventoryDraft(draftStorage(),receiptCacheScope.value)||readInventoryDraft(draftStorage(),owner.value)
 if(stored?.data.rows.every(row=>row.ubicacion===String(props.locationId||route.query.ubicacion||'')))restoreSharedSupplier(stored.data.sharedSupplier)
 if(stored && stored.data.rows.every(row=>row.ubicacion===String(props.locationId||route.query.ubicacion||''))){const template=fresh();rows.value=stored.data.rows.map((source,index)=>{const row={...template,id:Number.isSafeInteger(source.id)&&source.id>0?source.id:index+1};for(const key of Object.keys(template))if(key!=='id'&&(typeof source[key]==='string'||typeof source[key]==='boolean'))row[key]=source[key];return row});nextId=Math.max(...rows.value.map(row=>row.id))+1;for(const key of ['fecha','hora','documento','observaciones'])if(typeof stored.data.header[key]==='string')header[key]=stored.data.header[key];if(stored.data.header.adjunto)header.adjunto=stored.data.header.adjunto;requestBody=stored.data.requestBody||null;if(requestBody&&header.adjunto)requestBody.header.adjunto=header.adjunto;lastEdit=stored.updatedAt;scheduleExpiry(stored.expiresAt)}
 if(stored && stored.data.rows.some(row=>row.ubicacion!==String(props.locationId||route.query.ubicacion||'')))draftNotice.value='Hay una copia local de otra ubicación. Ábrela desde esa ubicación para recuperarla.'
 sharedSupplierQuery.value=sharedSupplier.name
 await remoteDraft.load()
 nextTick(()=>{draftEnabled.value=true});window.addEventListener('pagehide',persistDraft)
 const handoff=receiptSupply.value
 if(handoff?.owner===owner.value&&handoff.location===fixedLocation.value&&handoff.returnPath.path===route.path){
  receiptSupply.value=null
  supplyNotice.value=handoff.notice||''
  if(handoff.serverRevision!==remoteDraft.revision.value){
   supplyNotice.value+=' La carga fue modificada en otro dispositivo; se conservó la versión del servidor.'
  }else if(handoff.expiresAt>Date.now()){
   Object.assign(header,handoff.draft.header)
   restoreSharedSupplier(handoff.draft.sharedSupplier)
   rows.value=handoff.draft.rows
   nextId=Math.max(...rows.value.map(row=>row.id))+1
   if(handoff.productId)pendingSupply.value={rowId:handoff.rowId,productId:handoff.productId}
   lastEdit=handoff.expiresAt-INVENTORY_DRAFT_TTL
   scheduleExpiry(handoff.expiresAt)
  }else{
   supplyNotice.value+=' El borrador venció. Puedes seleccionar el insumo en una nueva carga.'
  }
  nextTick(persistDraft)
 }

 const legacyRows=rows.value.filter(row=>row.mode==='new')
 if(legacyRows.length){
  let needsSelection=false
  for(const row of legacyRows){
   const lookup=row.nombre||row.lookup
   needsSelection ||= Boolean(lookup.trim())
   Object.assign(row,{
    mode:'existing',expanded:false,newRegistered:false,preparedSignature:'',
    lookup,productId:'',codigo:'',nombre:'',categoria:'',presentacion:'',contenido:'',unidad:''
   })
  }
  requestBody=null
  if(needsSelection)draftNotice.value='Selecciona el insumo en la fila o créalo desde Insumos para completar la carga.'
  nextTick(persistDraft)
 }

})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([pendingSupply,catalog,data],([selection,catalogData,locationData])=>{
 if(!selection||!catalogData||!locationData)return
 pendingSupply.value=null
 const row=rows.value.find(row=>row.id===selection.rowId)
 if(!row||row.productId)return
 const product=productsForRow(row).find(product=>product.id===selection.productId)
 if(!product){
  supplyNotice.value+=' El insumo no está disponible para esta ubicación.'
  return
 }
 Object.assign(row,{mode:'existing',productId:product.id,lookup:product.nombre,preparedSignature:''})
 chooseExisting(row)
 resumedRowId.value=row.id
},{flush:'post'})
const leaveDialog=ref(null)
function requestClose(){
 if(saved.value||!meaningful())return true
 persistDraft()
 if(!leaveDialog.value.open)leaveDialog.value.showModal()
 return false
}
async function confirmLeave(){
 try{await remoteDraft.flush()}catch{return}
 leaveDialog.value.close()
 emit('completed')
}
function beforeUnload(event){if(saved.value||!meaningful())return;persistDraft();event.preventDefault();event.returnValue=''}
/* Oculta los datos que corresponden a producto, búsqueda. */
function dismissProductSearch(event){
 if(!productSearchInput?.parentElement?.contains(event.target))activeProduct.value=null
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 window.addEventListener('beforeunload',beforeUnload)
 document.addEventListener('pointerdown',dismissProductSearch,true)
 window.addEventListener('scroll',positionProductSearch,true)
 window.addEventListener('resize',positionProductSearch)
 window.visualViewport?.addEventListener('resize',positionProductSearch)
 window.visualViewport?.addEventListener('scroll',positionProductSearch)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
 persistDraft()
 clearTimeout(draftTimer)
 window.removeEventListener('pagehide',persistDraft)
 window.removeEventListener('beforeunload',beforeUnload)
 document.removeEventListener('pointerdown',dismissProductSearch,true)
 window.removeEventListener('scroll',positionProductSearch,true)
 window.removeEventListener('resize',positionProductSearch)
 window.visualViewport?.removeEventListener('resize',positionProductSearch)
 window.visualViewport?.removeEventListener('scroll',positionProductSearch)
})
defineExpose({requestClose})
/* Prepara los datos de hora que usa esta operación. */
const reviewTime=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))

const locations=computed(()=>data.value?.locations||[])
const columns=['#','Código','Nombre del producto','Inventario actual','A ingresar','Inventario nuevo','Costo unitario (L)','Total de ingreso (L)','Proveedor *','Vencimiento','Acciones']
/* Mantiene al día los datos de columnas cuando cambia la información de la que dependen. */
const captureColumns = computed(() => desktopBrowser.value ? columns.filter(column => column !== 'Código') : columns)
const stackedCaptureHeaders = {'Inventario actual':['Inventario','actual'],'Inventario nuevo':['Inventario','nuevo'],'Costo unitario (L)':['Costo','unitario (L)'],'Total de ingreso (L)':['Total de','ingreso (L)']}

const storageMode=computed(()=>({bruto:'En bruto',porcionado:'Porcionado',mixto:'Mixta'}[locations.value.find(l=>l.id===fixedLocation.value)?.modalidad_stock]||'Sin modalidad definida'))
const fixedLocation=computed(()=>String(props.locationId||route.query.ubicacion||''))
const storageLocationSuffix=computed(()=>{
 const name=locations.value.find(location=>location.id===fixedLocation.value)?.nombre
 return name ? ' - '+name : ''
})
/* Prepara los datos de ubicación, nombre que usa esta operación. */
const locationName=row=>locations.value.find(l=>l.id===row.ubicacion)?.nombre||'Selecciona una ubicación desde Inventario'
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(rows,()=>{
 for(const row of rows.value)if(!row.condicion)row.condicion='integro'
},{deep:true})
/* Define las opciones de unidades que se usan en esta sección. */
const units=[['lb','Libras'],['oz','Onzas'],['kg','Kilogramos'],['g','Gramos'],['L','Litros'],['ml','Mililitros'],['unidad','Unidades']]
const packaging=['porcion','unidad','caja','bote','saco','arroba']
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(rows,()=>{for(const row of rows.value){if(row.mode==='existing'&&row.productId&&row.lookup.startsWith(row.codigo+' — '))row.lookup=row.nombre;row.sinVencimiento=!row.perecedero&&!row.vencimiento;if(row.sinVencimiento)row.motivoVencimiento='Producto no perecedero: vencimiento no aplica o no declarado.';else if(row.motivoVencimiento==='Producto no perecedero: vencimiento no aplica o no declarado.')row.motivoVencimiento=''}},{deep:true})

function add(){
 if(rows.value.some(blankRow)||rows.value.length>=30)return
 rows.value.push(fresh())
 snapshot.value=null
}
function chooseExisting(r){
 const p=productsForRow(r).find(p=>p.id===r.productId)
 if(!p){r.productId='';return}
 Object.assign(r,{productId:p.id,codigo:p.codigo,nombre:p.nombre,categoria:p.categoria,tipo:p.tipo,perecedero:p.perecedero,presentacion:p.presentacion_tipo||(p.unidad_base==='PORCION'?'porcion':p.unidad_base==='UNIDAD'?'unidad':'granel'),contenido:p.contenido_presentacion||'1',unidad:p.unidad_contenido?({L:'L',ML:'ml'}[p.unidad_contenido]||p.unidad_contenido.toLowerCase()):({KG:'kg',G:'g',OZ:'oz',LB:'lb',L:'L',ML:'ml',MG:'mg',CARTON:'cartones',PORCION:'unidad',UNIDAD:'unidad'}[p.unidad_base]||''),minimo:'',cantidad:'',costo:'',expanded:false})
}
const hasPresentation=r=>r.mode==='new'||Boolean(productOptions.value.find(p=>p.id===r.productId)?.presentacion_tipo)
/* Prepara los datos de contenido que usa esta operación. */
const portionContent=r=>{const value=decimal(r.contenido);return value===null?'—':display(value)}
/* Prepara los datos de actual que usa esta operación. */
const currentVisible=r=>{const q=decimal(current(r));return q===null?'—':display(q)}
/* Prepara los datos de existencias, unidad que usa esta operación. */
const stockUnit=r=>beveragePackage(r)?'UNIDAD':r.productId?(productOptions.value.find(p=>p.id===r.productId)?.unidad_base||''):r.presentacion==='granel'?r.unidad:r.presentacion
/* Prepara los datos de actual que usa esta operación. */
function current(r){return r.productId?(catalog.value?.balances||[]).find(b=>b.product_id===r.productId&&b.ubicacion_id===r.ubicacion)?.cantidad||'0':'0'}
const beveragePackage=r=>{const p=productOptions.value.find(p=>p.id===r.productId);return p?p.unidad_base==='UNIDAD'&&p.presentacion_tipo==='caja'&&p.unidad_contenido==='UNIDAD':r.mode==='new'&&r.categoria.trim().toLowerCase()==='bebidas'&&r.presentacion==='caja'&&r.unidad==='unidad'}
/* Prepara los datos de cantidad, unidad que usa esta operación. */
const quantityUnit=r=>String(stockUnit(r)).toUpperCase()==='UNIDAD'?'unidades':unitLabel(r)
/* Prepara los datos de unidad que usa esta operación. */
const captureUnit=(row,label)=>row.presentacion==='porcion'?'porcs.':label
/* Prepara los datos de recepción, cantidad que usa esta operación. */
const wholeReceiptQuantity=r=>packaging.includes(r.presentacion)
/* Prepara los datos de unidad que usa esta operación. */
const incomingUnit=r=>beveragePackage(r)?'cajas/cartones':quantityUnit(r)
// Solo las presentaciones de bebidas configuradas por empaque se proyectan en unidades individuales.
function calcularCantidadDeIngreso(fila) {
  const cantidad = decimal(fila.cantidad)
  const contenido = decimal(fila.contenido)
  if (cantidad === null) return null
  if (!beveragePackage(fila)) return cantidad
  if (contenido === null) return null

  return cantidad * contenido / 1000000n
}

function projected(fila) {
  if (!fila.productId) return '—'

  const filasDelMismoSaldo = rows.value.filter(otraFila =>
    !duplicateProductRows.value.has(otraFila.id) &&
    otraFila.ubicacion === fila.ubicacion &&
    otraFila.productId === fila.productId,
  )
  const cantidadesDeIngreso = filasDelMismoSaldo.map(calcularCantidadDeIngreso)
  return receiptProjection(current(fila), cantidadesDeIngreso)
}
function remove(id){if(rows.value.length<=1)return;rows.value=rows.value.filter(r=>r.id!==id);errors.value={};snapshot.value=null}
/* Prepara los datos de total, contenido que usa esta operación. */
function calcularContenidoTotal(r) {
  const a = decimal(r.cantidad),
    b = decimal(r.contenido);
  return a === null || b === null ? '—' : display(a * b / 1000000n);
}
/* Prepara los datos de unidad, etiqueta que usa esta operación. */
const unitLabel=r=>({KG:'kg',G:'g',LB:'lb',OZ:'oz',L:'L',ML:'ml',MG:'mg',CARTON:'cartones',PORCION:'porciones',UNIDAD:'unid.',CAJA:'cajas',SACO:'sacos',BOTE:'botes',ARROBA:'arrobas'}[String(stockUnit(r)).toUpperCase()]||stockUnit(r))
/* Prepara los datos de precio que usa esta operación. */
const priceByPound=r=>r.presentacion==='granel'&&['KG','G','LB','OZ'].includes(String(stockUnit(r)).toUpperCase())
/* Prepara los datos de precio, unidad que usa esta operación. */
const priceUnit=r=>beveragePackage(r)?'caja/cartón':priceByPound(r)?'lb':unitLabel(r)
/* Prepara los datos de línea que usa esta operación. */
const lineCents=r=>receiptLineCents(r.cantidad,r.costo,stockUnit(r),priceByPound(r))
/* Prepara los datos de línea, total que usa esta operación. */
const captureLineTotal=row=>{const quantity=decimal(row.cantidad),cost=decimal(row.costo);return quantity===null||cost===null||quantity<=0n||cost<=0n?'— —':inventoryMoney(lineCents(row))}
/* Prepara los datos de valor que usa esta operación. */
function projectedValue(r){
 const balance=(catalog.value?.balances||[]).find(b=>b.product_id===r.productId&&b.ubicacion_id===r.ubicacion)
 if(r.productId&&balance&&balance.valor_inventario==null)return null
 const base=decimal(balance?.valor_inventario||'0');if(base===null)return null
 let cents=(base+5000n)/10000n
 for(const row of rows.value){if(duplicateProductRows.value.has(row.id)||row.ubicacion!==r.ubicacion||(r.productId?row.productId!==r.productId:row.productId||!r.codigo||row.codigo!==r.codigo))continue;const amount=lineCents(row);if(amount===null)return null;cents+=amount}
 return cents
}
/* Mantiene al día los datos de total cuando cambia la información de la que dependen. */
const total=computed(()=>inventoryMoney(rows.value.reduce((sum,r)=>sum+(lineCents(r)??0n),0n)))
const summaryRows=computed(()=>rows.value.filter(row=>!blankRow(row)&&prepared(row)))
const summaryTotal=computed(()=>inventoryMoney(summaryRows.value.reduce((sum,row)=>sum+(lineCents(row)??0n),0n)))
const duplicateProductMessage = 'Este producto ya se está ingresando en esta carga. Añade la cantidad en la primera fila de ese producto o selecciona otro.'
/* Mantiene al día los datos de producto, filas cuando cambia la información de la que dependen. */
const duplicateProductRows = computed(() => {
 const seen = new Set()
 const duplicates = new Set()
 for (const row of rows.value) {
  const identity = row.productId ? `id:${row.productId.toLowerCase()}` : `code:${row.codigo.trim().toUpperCase()}`
  if (!row.productId && !row.codigo.trim()) continue
  if (seen.has(identity)) duplicates.add(row.id)
  seen.add(identity)
 }
 return duplicates
})
/* Valida los datos que corresponden a filas. */
function validateRows(candidates){
 const result={}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(header.fecha))result.header='Indica la fecha de recepción.'
 if(!/^[a-zA-Z0-9]{0,30}$/.test(header.documento))result.header='La factura debe contener solo letras y números, con un máximo de 30 caracteres.'
 if(header.observaciones.length>500)result.header='Las observaciones de la recepción admiten hasta 500 caracteres.'
 for(const r of candidates){const e=[],content=decimal(r.contenido),q=decimal(r.cantidad),cost=decimal(r.costo)
 if(r.mode==='existing'&&!r.productId)e.push('Selecciona un insumo existente o utiliza Registrar nuevo insumo.');
 if(!r.nombre.trim()||!r.categoria.trim()||!r.presentacion||!r.proveedor.trim()||!locations.value.some(l=>l.id===r.ubicacion))e.push('Completa nombre, categoría, presentación, ubicación y proveedor.')
 const product=productOptions.value.find(p=>p.id===r.productId),productMode=product?.modalidad_stock||(r.presentacion==='porcion'?'porcionado':'bruto')
 const conservationType=locations.value.find(location=>location.id===r.ubicacion)?.tipo_conservacion
 if(!compatibleConservation(true,conservationType,product?.tipos_conservacion))e.push('Selecciona un insumo compatible con el tipo de conservación de la ubicación.')
 if(!compatibleInventoryMode(locations.value.find(l=>l.id===r.ubicacion)?.modalidad_stock,productMode))e.push('El insumo no corresponde a la modalidad de almacenamiento de esta ubicación.')
 if(!r.codigo.trim())e.push('Selecciona la categoría para generar el código automático.')
 if(!fixedLocation.value||r.ubicacion!==fixedLocation.value)e.push('Abre el ingreso desde la ubicación en la que deseas trabajar.')
 if(duplicateProductRows.value.has(r.id))e.push(duplicateProductMessage)
 if(content===null||content<=0n||q===null||q<=0n||cost===null||cost<=0n)e.push('Contenido, cantidad y costo deben ser mayores que cero. Máximo 6 decimales.')
 if(!/^\d{1,5}(?:\.\d{1,6})?$/.test(r.cantidad)||!/^\d{1,5}(?:\.\d{1,6})?$/.test(r.costo))e.push('Cantidad y costo unitario admiten como máximo cinco dígitos enteros y seis decimales.')
 if(wholeReceiptQuantity(r)&&q!==null&&q%1000000n!==0n)e.push('Registra un número entero de empaques completos; usa granel para cantidades sueltas.')
 if(r.unidad==='unidad'&&content!==null&&content%1000000n!==0n)e.push('El contenido en unidades debe ser entero.')
 if(!units.some(([u])=>u===r.unidad)&&!(r.mode==='existing'&&productOptions.value.some(p=>p.id===r.productId&&(p.unidad_contenido||p.unidad_base).toLowerCase()===r.unidad.toLowerCase())))e.push('Selecciona la unidad del contenido.')
 if(!r.sinVencimiento&&!r.vencimiento)e.push('Indica vencimiento o justifica que no corresponde/no fue declarado.')
 if(r.sinVencimiento&&!r.motivoVencimiento.trim())e.push('Justifica la ausencia de vencimiento.')
 if(!r.sinVencimiento&&r.vencimiento&&r.vencimiento<today())e.push('El vencimiento no puede ser anterior a la fecha actual.')
 if(!r.sinVencimiento&&r.vencimiento&&r.vencimiento<header.fecha)e.push('El lote está vencido en la fecha de recepción; no se acepta en esta carga.')
 if(r.fabricacion&&r.fabricacion>(r.sinVencimiento?header.fecha:r.vencimiento||header.fecha))e.push('Revisa las fechas de fabricación y vencimiento.')
 if(r.temperatura!==''&&!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(r.temperatura))e.push('Temperatura inválida.')
 if(combinarObservaciones(r).length>100)e.push('Las observaciones de cada producto admiten hasta 100 caracteres.');
 if(r.condicion!=='integro')e.push('Solo se pueden ingresar productos íntegros. Los dañados o inservibles requieren revisión y no aumentan las existencias.')
 if(e.length)result[r.id]=e.join(' ')
 }
 return result
}
/* Prepara los datos de fila que usa esta operación. */
const blankRow=r=>!r.productId&&!r.nombre.trim()&&!r.categoria&&!r.cantidad&&!r.costo&&(!r.proveedor||(Boolean(sharedSupplier.name)&&r.proveedor===sharedSupplier.name))&&!r.lote&&!r.observaciones
function combinarObservaciones(row) {
  return [row.observaciones, row.perecedero && row.conservacion ? 'Conservación: ' + row.conservacion : ''].filter(Boolean).join('\n');
}
/* Prepara los datos de fila que usa esta operación. */
function rowSignature(row){const {expanded,preparedSignature,newRegistered,...data}=row;return JSON.stringify(data)}
function prepared(row){return row.preparedSignature===rowSignature(row)}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const previouslyEnteredRows=reactive(new Set())
function previouslyEntered(row){return Boolean(row.preparedSignature)||previouslyEnteredRows.has(row.id)}
/* Edita los datos que corresponden a campo, mensaje. */
function editFieldMessage(row,field){
 if(!previouslyEntered(row))return ''
 const value=String(row[field]??'').trim()
 if(!value)return 'No puedes dejar el campo vacío.'
 if(!['cantidad','costo'].includes(field))return ''
 const number=decimal(value)
 if(number===0n)return field==='costo'?'No puedes dejar el monto en cero.':'La cantidad debe ser mayor que cero.'
 return ''
}
/* Edita los datos que corresponden a fila, campo, error. */
function filaEditadaTieneErrores(row) {
  return ['cantidad', 'costo', 'lookup', 'proveedor', ...(row.sinVencimiento ? [] : ['vencimiento'])].some(field => editFieldMessage(row, field));
}
/* Inicia los datos que corresponden a fila. */
function beginRowEdit(row){
 if(row.preparedSignature)previouslyEnteredRows.add(row.id)
}
/* Completa los datos que corresponden a fila. */
async function finishRowEdit(row,event){
 const element=event.currentTarget
 if(element.contains(event.relatedTarget))return
 await nextTick()
 if(element.contains(document.activeElement)||saving.value||saved.value||!rows.value.includes(row))return
 if(!previouslyEnteredRows.has(row.id)||prepared(row))return
 if(filaEditadaTieneErrores(row)){const updated={...errors.value};delete updated[row.id];errors.value=updated;snapshot.value=null;return}
 const result=validateRows([row])
 if(duplicateProductRows.value.has(row.id))result[row.id]=duplicateProductMessage
 if(row.mode==='new'&&(!row.newRegistered||row.expanded))result[row.id]='Completa el registro del insumo antes de agregarlo.'
 const updatedErrors={...errors.value}
 delete updatedErrors[row.id]
 Object.assign(updatedErrors,result)
 errors.value=updatedErrors
 snapshot.value=null
 if(Object.keys(result).length)return
 row.preparedSignature=rowSignature(row)
 persistDraft()
}

function minimum(row){return (catalog.value?.minimums||[]).find(m=>m.product_id===row.productId&&(m.ubicacion_id===row.ubicacion||m.ubicacion_id===null))?.minimo??''}
/* Prepara los datos de existencias que usa esta operación. */
function noStock(row){return Boolean(row.productId)&&decimal(current(row))===0n}
/* Prepara los datos de existencias que usa esta operación. */
function lowStock(row){const min=decimal(minimum(row)),quantity=decimal(current(row));return Boolean(row.productId)&&min!==null&&quantity!==null&&quantity>0n&&quantity<=min}
/* Prepara los datos de etiqueta que usa esta operación. */
function minimumLabel(row){const value=minimum(row);return value===''?'Sin mínimo':new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(value))+' '+(({PORCION:'porciones',UNIDAD:'unidades'}[productOptions.value.find(p=>p.id===row.productId)?.unidad_base]||productOptions.value.find(p=>p.id===row.productId)?.unidad_base||unitLabel(row)))}
/* Busca los datos que corresponden a producto. */
function selectProduct(row, product){
 if(row.productId!==product.id){
  row.productId=product.id
  chooseExisting(row)
 }
 row.lookup=product.nombre
 activeProduct.value=null
}
function lookupProduct(row){const value=row.lookup.trim().toLocaleLowerCase();const product=productsForRow(row).find(p=>p.nombre.toLocaleLowerCase()===value);if(product){if(product.id!==row.productId){row.productId=product.id;chooseExisting(row);row.lookup=product.nombre}}else if(row.productId){Object.assign(row,{productId:'',codigo:'',nombre:'',categoria:'',presentacion:'',contenido:'',unidad:'',cantidad:'',costo:'',proveedor:sharedSupplier.enabled?sharedSupplier.name:'',lote:'',vencimiento:'',condicion:'',preparedSignature:''})}}
function canEnter(row){return !saving.value&&!(row.mode==='new'&&(!row.newRegistered||row.expanded))&&!Object.keys(validateRows([row])).length}
/* Prepara los datos de fila que usa esta operación. */
async function enterRow(row){if(!canEnter(row))return;const result=validateRows([row]);errors.value=result;if(Object.keys(result).length){if(row.mode==='new')row.expanded=true;return}row.expanded=false;row.preparedSignature=rowSignature(row);snapshot.value=null;let next=rows.value.find(r=>r.id!==row.id&&blankRow(r));if(!next&&rows.value.length<30){next=fresh();rows.value.push(next)}activeProduct.value=null;await nextTick()}
/* Prepara los datos de móvil, fila que usa esta operación. */
function prepareMobileRow(row){
 if(duplicateProductRows.value.has(row.id))return false
 const result=validateRows([row]);errors.value=result
 if(Object.keys(result).length)return false
 if(row.mode==='new'){row.newRegistered=true;row.expanded=false}
 row.preparedSignature=rowSignature(row);snapshot.value=null
 return true
}
/* Quita los datos que corresponden a móvil, fila. */
function removeMobileRow(row){
 rows.value=rows.value.filter(r=>r.id!==row.id)
 if(!rows.value.length)rows.value=[fresh()]
 errors.value={};snapshot.value=null
}
/* Define las opciones de móvil que se usan en esta sección. */
const mobileHelpers={duplicateMessage:row=>duplicateProductRows.value.has(row.id)?duplicateProductMessage:'',filaValida:row=>!validateRows([row])[row.id],blankRow,productsForRow,chooseExisting,wholeReceiptQuantity,newFromSearch,add,prepared,incomingUnit,priceUnit,lineCents,money:inventoryMoney,currentVisible,quantityUnit,minimumLabel,projected,validateExpiryInput,prepare:prepareMobileRow,remove:removeMobileRow}
// Las tabletas táctiles pequeñas conservan el editor al rotar.
const pantallaCaptura = import.meta.client ? window.matchMedia([
 '(max-width:600px)',
 '(max-width:900px) and (max-height:500px)',
 '(pointer:coarse) and (max-width:800px) and (orientation:portrait)',
 '(pointer:coarse) and (max-width:1100px) and (max-height:800px)',
].join(',')) : null
const capturaCompacta = ref(pantallaCaptura?.matches ?? false)
function actualizarVistaCaptura(event) {
 capturaCompacta.value = event.matches
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>pantallaCaptura?.addEventListener('change',actualizarVistaCaptura))
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>pantallaCaptura?.removeEventListener('change',actualizarVistaCaptura))
const fichaMovilAbierta=ref(false)
const filasRevision=computed(()=>rows.value.filter(r=>!blankRow(r)))
function erroresRevision(candidates,fechaMaxima){
 const result=validateRows(candidates)
 if(sharedSupplier.enabled&&(sharedSupplierQuery.value!==sharedSupplier.name||!supplierOptions.value.some(p=>p.nombre===sharedSupplier.name))){
  result.header='Selecciona el proveedor de toda la carga.'
 }else if(sharedSupplier.enabled&&candidates.some(row=>row.proveedor!==sharedSupplier.name)){
  result.header='Hay productos con otro proveedor. Desmarca la opción de proveedor común para revisar cada producto.'
 }else if(header.fecha<minReceiptDate.value||header.fecha>fechaMaxima){
  result.header='La fecha debe estar entre hoy y los tres días anteriores.'
 }else if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(header.hora)){
  result.header='Indica una hora de recepción válida.'
 }else if(!candidates.length){
  result.header='Completa al menos un producto para revisar el ingreso.'
 }
 return result
}
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const reviewing=ref(false)
const puedeRevisar=computed(()=>!reviewing.value&&!fichaMovilAbierta.value&&!saving.value&&!saved.value&&!pending.value&&!catalogPending.value&&!error.value&&!catalogError.value&&canReceive.value&&!Object.keys(erroresRevision(filasRevision.value,today())).length)
async function review(){
 if(reviewing.value)return
 if(fichaMovilAbierta.value||saving.value||saved.value||pending.value||catalogPending.value||error.value||catalogError.value||!canReceive.value)return
 reviewing.value=true
 try{
 await remoteDraft.flush()
 if(!await remoteDraft.checkCurrent())return
 await Promise.all([refreshCatalog({preserveData:true}),refreshLocations({preserveData:true})])
 if(catalogError.value||error.value){saveError.value='No se pudo actualizar el inventario actual. Reintenta antes de confirmar.';return}
 maxReceiptDate.value=today()
 const candidates=filasRevision.value
 const result=erroresRevision(candidates,maxReceiptDate.value)
 errors.value=result;if(Object.keys(result).length){for(const r of rows.value)if(result[r.id]&&r.mode==='new')r.expanded=true;return}
 snapshot.value={reviewedAt:new Date().toISOString(),header:{...header},rows:candidates.map(r=>({...r,currentLabel:currentVisible(r),projectedLabel:projected(r),unitLabel:quantityUnit(r),incomingUnit:incomingUnit(r),priceUnit:priceUnit(r),lineTotal:inventoryMoney(lineCents(r)),total:calcularContenidoTotal(r),ubicacionNombre:locations.value.find(l=>l.id===r.ubicacion).nombre})),total:total.value};const payload={header:{...header},rows:candidates.map(r=>({...r,observaciones:combinarObservaciones(r),temperatura:'',productId:r.mode==='existing'?r.productId:null,minimo:'',costoUnidad:priceByPound(r)?'lb':'base'}))};if(!requestBody||JSON.stringify({...requestBody,operation:undefined})!==JSON.stringify(payload))requestBody={...payload,operation:operationUuid()};saveError.value='';persistDraft();dialog.value.showModal()
 }catch(e){if(!remoteDraft.ended.value)saveError.value=e.data?.message||e.message||'No se pudo comprobar la carga. Reintenta antes de continuar.'}
 finally{reviewing.value=false}
}
const receiptPrintError=ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const preparingReceiptPrint=ref(false)
const receiptFile=shallowRef(null)
const preparingReceiptShare=ref(false)
const receiptLocation=computed(()=>[...new Set(snapshot.value?.rows.map(row=>row.ubicacionNombre))].join(', ')||'No disponible')
let receiptDetailRequest=null
/* Prepara los datos de recepción, detalle que usa esta operación. */
function receiptDetail(id){
 return receiptDetailRequest??=$fetch(`/api/inventario/recepciones/${encodeURIComponent(id)}`).catch(error=>{receiptDetailRequest=null;throw error})
}
/* Comprueba los datos que corresponden a escritorio. */
function isDesktopBrowser(){
 return !window.FastRestaurantAndroid &&
  !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) &&
  !(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
}
/* Comprueba los datos que corresponden a escritorio, recepción. */
function isDesktopReceipt(){
 return isDesktopBrowser() && !capturaCompacta.value && window.matchMedia('(pointer: fine)').matches
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const desktopBrowser = ref(false)
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(() => { desktopBrowser.value = isDesktopBrowser() })
/* Prepara para imprimir los datos que corresponden a recepción. */
async function printRegisteredReceipt(){
 if(!saved.value||preparingReceiptPrint.value)return
 preparingReceiptPrint.value=true
 receiptPrintError.value=''
 const id=saved.value.id
 try{
  const detail=await receiptDetail(id)
  if(!successDialog.value?.open||saved.value?.id!==id)return
  printInventoryHtml(receiptPrintHtml(receiptReport(detail,session.value.sucursal.nombre,reviewTime)))
 }catch{
  receiptPrintError.value='No se pudo abrir la impresión. Pulsa Imprimir para reintentar.'
 }finally{
  preparingReceiptPrint.value=false
 }
}
/* Prepara los datos de recepción que usa esta operación. */
async function prepareReceiptShare(){
 const id=saved.value?.id
 if(!id||preparingReceiptShare.value||receiptFile.value)return
 preparingReceiptShare.value=true
 try{
  const detail=await receiptDetail(id)
  const pdf=await receiptPdf(receiptReport(detail,session.value.sucursal.nombre,reviewTime))
  if(saved.value?.id===id&&successDialog.value?.open){
   receiptFile.value=new File([pdf],receiptPdfName(detail.receipt.codigo),{type:'application/pdf'})
  }
 }catch{
  if(saved.value?.id===id)receiptPrintError.value='No se pudo preparar el comprobante. Pulsa Compartir comprobante para reintentar.'
 }finally{preparingReceiptShare.value=false}
}
/* Descarga los datos que corresponden a recepción. */
async function downloadRegisteredReceipt(){
 receiptPrintError.value=''
 if(!receiptFile.value)await prepareReceiptShare()
 if(!successDialog.value?.open)return
 const file=receiptFile.value
 try{
  if(!file)throw new Error('PDF no disponible')
  downloadInventoryBlob(file,file.name)
 }catch{
  receiptPrintError.value='No se pudo descargar el comprobante. Pulsa Descargar PDF para reintentar.'
 }
}
/* Prepara los datos de recepción que usa esta operación. */
async function shareRegisteredReceipt(){
 receiptPrintError.value=''
 if(!receiptFile.value)await prepareReceiptShare()
 const file=receiptFile.value
 if(!file)return
 preparingReceiptShare.value=true
 try{
  const android=window.FastRestaurantAndroid
  if(typeof android?.compartirPdf==='function'){
   const reader=new FileReader()
   const data=await new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=reject
    reader.readAsDataURL(file)
   })
   if(successDialog.value?.open)android.compartirPdf(file.name,data)
  }else if(navigator.share&&navigator.canShare?.({files:[file]})){
   await navigator.share({title:'Comprobante de recepción',files:[file]})
  }else{
   receiptPrintError.value=android
    ? 'Actualiza la app de Android para abrir el menú de compartir.'
    : 'Este navegador no permite compartir el PDF desde aquí. Usa la app de Android o un navegador compatible.'
  }
 }catch(error){
  if(error.name!=='AbortError')receiptPrintError.value='No se pudo compartir el comprobante. Intenta nuevamente.'
 }finally{preparingReceiptShare.value=false}
}
async function confirm(){
 if(saving.value||saved.value||!requestBody)return
 saving.value=true;saveError.value=''
 try{await remoteDraft.flush();if(!await remoteDraft.checkCurrent())return;requestBody.operation=remoteDraft.operation.value;requestBody.draftVersion=remoteDraft.revision.value;const result=await $fetch('/api/inventario/recepciones',{method:'POST',body:requestBody,headers:{'X-FastRestaurant-Request':'1'}});if(result.repetida){remoteDraft.markEnded();return}saved.value=result;dialog.value.close();remoteDraft.completed();clearStoredDraft();draftNotice.value='';emit('registered',saved.value);await nextTick();successDialog.value.showModal();if(isDesktopReceipt())void printRegisteredReceipt();void prepareReceiptShare()}
 catch(e){const status=e.statusCode||e.status||e.response?.status;const message=e.data?.message||e.data?.data?.message;
 if(status===409){try{await remoteDraft.checkCurrent()}catch{};if(remoteDraft.ended.value)return}
 saveError.value=message||(status===401?'La sesión venció. Inicia sesión nuevamente; el borrador se conserva.':status===403?'No tienes autorización para registrar esta recepción.':status>=500?'El servidor no pudo completar la confirmación. Conserva los datos y reintenta con la misma clave para evitar duplicados.':'No se recibió una confirmación del servidor. Comprueba la conexión con el backend y reintenta sin cambiar los datos para evitar duplicados.')}
 finally{saving.value=false}
}
/* Completa los datos que corresponden a recepción. */
function finishReceipt(){
 successDialog.value?.close()
 if(props.embedded){emit('completed');return}
 const mode=locations.value.find(location=>location.id===fixedLocation.value)?.modalidad_stock
 return navigateTo(inventoryReceiptReturn({modalidad:route.query.modalidad},mode),{replace:true})
}
/* Prepara los datos de recepción que usa esta operación. */
async function newReceipt(){receiptDetailRequest=null;receiptFile.value=null;receiptPrintError.value='';clearStoredDraft();draftNotice.value='';lastEdit=0;emit('draft');Object.assign(sharedSupplier,{enabled:false,name:''});rows.value=[fresh()];errors.value={};snapshot.value=null;saved.value=null;requestBody=null;saveError.value='';header.hora=horaLocal();header.documento='';header.observaciones='';header.adjunto=null;await remoteDraft.load();refreshCatalog();refreshLocations()}
await Promise.all([initialLocations, initialCatalog])
capturaCompacta.value = pantallaCaptura?.matches ?? false
const reviewPageSize = 10
const { page: reviewPage, pages: reviewPages, visible: reviewRows } = usePagedList(() => snapshot.value?.rows ?? [], reviewPageSize, [snapshot])
</script>
<template>
 <component :is="embedded?'div':EstructuraSistema" v-if="session" view="inventario"><main class="inventory-main inventory-entry-main" :class="{'entry-compact-capture':capturaCompacta}"><header class="inventory-page-heading entry-page-heading">
   <h1 class="entry-load-title">Inventario a Cargar{{ storageLocationSuffix }}</h1>
   <!-- Usa el componente BotonRegresarInventario para el funcionamiento de ingreso inventario tabla. -->
   <BotonRegresarInventario v-if="!embedded" class="entry-back-link" :to="returnDestination" />
 </header>

 <p v-if="(pending&&!data)||(catalogPending&&!catalog)" role="status">Consultando ubicaciones e insumos…</p><p v-if="catalogError" role="alert">{{ catalogError }} <button type="button" class="inventory-secondary-button" @click="refreshCatalog">Reintentar catálogo</button></p><p v-if="error" role="alert">{{ error }}</p>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="endedDraftDialog" class="entry-success-dialog entry-ended-dialog" aria-labelledby="entry-ended-title" aria-describedby="entry-ended-description" @cancel.prevent="finishEndedDraft">
  <h2 id="entry-ended-title">Esta carga ya terminó</h2>
  <p id="entry-ended-description">El inventario de esta carga ya fue registrado desde otro dispositivo. Se cerrará el formulario para evitar un ingreso duplicado.</p>
  <!-- Botón «Cerrar». Completa los datos que corresponden a borrador. -->
  <button type="button" class="inventory-primary-button" autofocus @click="finishEndedDraft">Cerrar</button>
 </dialog>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="leaveDialog" class="entry-success-dialog entry-leave-dialog" aria-labelledby="entry-leave-title" aria-describedby="entry-leave-description">
  <h2 id="entry-leave-title">¿Salir del ingreso de inventario?</h2>
  <p id="entry-leave-description">Tu borrador se conserva en este navegador durante 2 horas desde la última edición. Después se elimina.</p>
  <div class="entry-leave-actions">
   <!-- Botón «Seguir editando». Prepara los datos de ventana que usa esta operación. -->
   <button type="button" class="inventory-secondary-button" autofocus @click="leaveDialog.close()">Seguir editando</button>
   <!-- Botón «Salir del ingreso». Permite usar esta acción con el ratón o el teclado. -->
   <button type="button" class="inventory-primary-button" @click="confirmLeave">Salir del ingreso</button>
  </div>
 </dialog>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="successDialog" class="entry-success-dialog entry-registered-dialog" aria-labelledby="entry-success-title" @cancel.prevent="finishReceipt">
  <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
  <template v-if="saved">
   <!-- Botón «Volver al panel de inventario». Completa los datos que corresponden a recepción. -->
   <button type="button" class="dialog-close" aria-label="Volver al panel de inventario" @click="finishReceipt"><IconoAplicacion name="close" /></button>
   <span class="entry-success-mark" aria-hidden="true"><IconoAplicacion name="check" /></span>
   <h2 id="entry-success-title">Recepción registrada</h2>
   <p>Se ha recibido adecuadamente el registro de inventario.</p>
   <strong class="entry-success-code inventory-folio-badge">{{ saved.codigo }}</strong>
   <p class="entry-success-updated"><span>El inventario y el historial de recepciones se han actualizado.</span><span>Inventario e historial de recepciones actualizados.</span></p>
   <p>Imprime el comprobante y solicita la firma de quien registró y de quien recibe.</p>
   <dl class="entry-success-metadata">
    <div><dt>Registrado por:</dt> <dd>{{ saved.responsable || session.usuario.nombre }}</dd></div>
    <div><dt>Fecha y hora del registro:</dt> <dd>{{ saved.recibido_en ? reviewTime(saved.recibido_en) : 'No disponible' }}</dd></div>
    <div><dt>Lugar de recepción:</dt> <dd>{{ receiptLocation }}</dd></div>
   </dl>
   <p v-if="receiptPrintError" role="status">{{ receiptPrintError }}</p>
   <div class="entry-success-actions" :class="{'entry-success-actions-desktop':isDesktopReceipt()}">
    <!-- Botón de esta sección. Prepara para imprimir los datos que corresponden a recepción. -->
    <button type="button" class="inventory-blue-button entry-receipt-print" :disabled="preparingReceiptPrint" @click="printRegisteredReceipt"><IconoAplicacion name="print" aria-hidden="true" />{{ preparingReceiptPrint ? 'Preparando…' : 'Imprimir' }}</button>
    <!-- Botón «Descargar PDF». Descarga los datos que corresponden a recepción. -->
    <button v-if="isDesktopReceipt()" type="button" class="inventory-secondary-button entry-receipt-pdf" :disabled="preparingReceiptShare" @click="downloadRegisteredReceipt"><IconoAplicacion name="download" aria-hidden="true" />Descargar PDF</button>
    <!-- Botón de esta sección. Prepara los datos de recepción que usa esta operación. -->
    <button type="button" class="inventory-primary-button" :disabled="preparingReceiptShare" @click="shareRegisteredReceipt">{{ preparingReceiptShare ? 'Preparando…' : 'Compartir comprobante' }}</button>
   </div>
  </template>
 </dialog>
 <p v-if="!canReceive" class="inventory-validation-banner">No tienes permiso para registrar recepciones.</p>
 <p v-if="supplyNotice" class="entry-draft-status" role="status">{{ supplyNotice }}</p>
 <p v-if="draftNotice" class="entry-draft-status" role="status">{{ draftNotice }}</p>
 <p v-if="saveError&&!snapshot" class="inventory-validation-banner" role="alert">{{ saveError }}</p>
 <div v-if="remoteDraft.message.value || !remoteDraft.ready.value || remoteDraft.conflict.value" class="entry-draft-status" role="status"><span>{{ remoteDraft.message.value }}</span>
  <!-- Botón «Cargar versión del servidor». Prepara los datos de borrador que usa esta operación. -->
  <button v-if="!remoteDraft.ready.value||remoteDraft.conflict.value" type="button" class="inventory-secondary-button" :disabled="remoteDraft.loading.value" @click="remoteDraft.load()">Cargar versión del servidor</button>
  <button v-else-if="remoteDraft.message.value.startsWith('No se pudo guardar')" type="button" class="inventory-secondary-button" @click="remoteDraft.flush().catch(()=>{})">Reintentar guardado</button>
 </div>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="attachmentAlert" class="entry-attachment-alert" aria-labelledby="attachment-alert-title"><h2 id="attachment-alert-title">No se pudo adjuntar el archivo</h2><p>{{ attachmentError }}</p><p v-if="header.adjunto">El documento anterior permanece adjunto.</p><footer><button type="button" class="inventory-primary-button" @click="attachmentAlert.close()">Entendido</button></footer></dialog>
 <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
 <form @click="e=>{if(e.target.type==='date')showDate(e)}" @focusin="recordarValorDelCampo" @change="confirmarBorradoDelCampo" :inert="Boolean(saved)||saving||remoteDraft.blocked.value" class="inventory-storage-panel" novalidate @submit.prevent="review"><header class="inventory-storage-heading"><div><h2>Datos de la recepción</h2></div></header>
 <div class="entry-reception-description"><span><strong>Usuario responsable:</strong> {{ session.usuario.nombre }}</span><span><strong>Sucursal:</strong> {{ session.sucursal.nombre }}</span><span><strong>Moneda:</strong> Lempiras (HNL)</span><span><strong>Modalidad de carga:</strong> {{ storageMode }}</span></div>
 <div class="entry-reception-layout"><div class="entry-reception-fields">
 <div class="inventory-pack-grid"><CalendarioVencimiento v-model="header.fecha" v-model:hora="header.hora" class="entry-header-date" label="Fecha y hora de recepción"
   :min="minReceiptDate" :max="maxReceiptDate" required @opening="maxReceiptDate=today()">
   <small>Desde {{ minReceiptDate }} hasta {{ maxReceiptDate }}.</small>
 </CalendarioVencimiento>
 <label class="entry-header-document"><span class="entry-field-title">Número de factura / documento</span><input v-model="header.documento" type="text" pattern="[a-zA-Z0-9]{0,30}" maxlength="30" @input="limpiarNumeroDeDocumento" /></label>
 <label ref="observationsLabel" class="entry-header-observations"><span class="entry-field-title">Observaciones de la recepción</span><textarea ref="observationsField" v-model="header.observaciones" maxlength="500" rows="5" /></label>
 <section class="entry-invoice"><label class="entry-invoice-upload"><span><span class="entry-field-title">Adjuntar factura</span> <small class="entry-attachment-formats">PDF, JPG, PNG, HEIC/HEIF · Máx. 7 MB</small></span><SelectorArchivoAdjunto :file-name="header.adjunto?.nombre || ''"><input ref="attachmentInput" type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,.heif" :title="header.adjunto?.nombre || 'Seleccionar factura adjunta'" aria-label="Seleccionar factura adjunta" @change="attachInvoice" /></SelectorArchivoAdjunto></label></section></div></div><aside v-show="header.adjunto" :style="{'--preview-start':previewTop+'px'}" class="entry-document-preview" aria-label="Vista previa de la factura"><div ref="previewFrame" class="entry-invoice-preview" :class="{'is-empty': !header.adjunto,'is-portrait':previewImageRatio>0&&previewImageRatio<1}" :style="{'--portrait-preview-width':portraitPreviewWidth+'px'}"><template v-if="header.adjunto"><div ref="previewMedia" class="entry-preview-media"><object v-if="header.adjunto.tipo==='application/pdf'" :data="attachmentUrl" type="application/pdf" aria-label="Vista previa de factura PDF"><a :href="attachmentUrl" target="_blank">Abrir PDF</a></object><p v-else-if="attachmentPreviewLoading" class="entry-preview-error" role="status">Preparando vista previa HEIC…</p><img v-else-if="!attachmentPreviewError" :src="attachmentUrl" alt="Vista previa de la factura" @load="previewImageLoaded" @error="attachmentPreviewError=true" /><p v-else class="entry-preview-error">Este navegador no pudo mostrar la imagen. El archivo original sigue adjunto.</p></div><button type="button" class="inventory-secondary-button" @click="removeAttachment">Quitar adjunto</button></template></div></aside>
 <!-- Agrupa la parte de la pantalla llamada «Proveedor de la carga». -->
 <section class="entry-shared-supplier" aria-label="Proveedor de la carga">
  <label class="entry-shared-toggle">
   <input type="checkbox" :checked="sharedSupplier.enabled" :disabled="bloqueaActivarProveedor"
     :aria-describedby="bloqueaActivarProveedor ? 'entry-shared-help' : undefined" @change="cambiarProveedorComun" />
   <span class="entry-field-title">¿Toda la carga pertenece a un mismo proveedor?</span>
  </label>
  <div class="entry-shared-slot">
   <div class="entry-shared-select" :class="{'is-disabled':bloqueaEditarProveedor,'is-hidden':!sharedSupplier.enabled}"
     :inert="!sharedSupplier.enabled">
    <span class="entry-field-title">Proveedor de toda la carga</span>
    <SelectorProveedor v-model="sharedSupplierQuery" anchored :disabled="bloqueaEditarProveedor"
      :options="supplierOptions" label="Proveedor de toda la carga" @select="seleccionarProveedorComun" />
   </div>
   <p v-if="bloqueaActivarProveedor || (sharedSupplier.enabled && bloqueaEditarProveedor)"
      id="entry-shared-help" class="entry-shared-help" role="status">
    {{ bloqueaActivarProveedor ? motivoBloqueoProveedor : motivoBloqueoEdicion }}
   </p>
  </div>
 </section>
 </div>

 <p v-if="errors.header" role="alert" class="inventory-validation-banner">{{ errors.header }}</p>
 <!-- Usa el componente CapturaRecepcionMovil para el funcionamiento de ingreso inventario tabla. -->
 <CapturaRecepcionMovil :visible="capturaCompacta" :location-suffix="storageLocationSuffix" :resumed-row-id="resumedRowId" :rows="rows" :helpers="mobileHelpers" :errors="errors" :supplier-options="supplierOptions" :shared-supplier="sharedSupplier" :min-expiry="maxReceiptDate" :busy="saving" @editando="fichaMovilAbierta=$event" />
 <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
 <section class="entry-capture-table entry-desktop-only" :class="{ 'entry-desktop-header': desktopBrowser, 'entry-has-portions': rows.some(row=>row.presentacion==='porcion') }">
 <h3 class="inventory-list-title">Productos a Ingresar{{ storageLocationSuffix }}</h3>
 <div ref="scrollRegion" :style="{'--entry-visible-width':visibleWidth+'px'}" class="inventory-entry-scroll inventory-entry-compact" role="region" aria-label="Captura de inventario" tabindex="0"><table class="inventory-entry-grid" role="table" :aria-label="'Productos a Ingresar'+storageLocationSuffix"><colgroup><col v-for="(width,index) in (desktopBrowser ? desktopEntryColumnWidths : entryColumnWidths)" :key="index" :style="{width:width+'%'}" /></colgroup><thead role="rowgroup"><tr role="row"><th v-for="c in captureColumns" role="columnheader" :key="c" scope="col" :aria-label="c||'Acciones'" :class="{'entry-header-field': ['Código','Nombre del producto','A ingresar','Costo unitario (L)','Proveedor *','Vencimiento'].includes(c), 'entry-header-emphasis': ['Nombre del producto','Inventario actual','A ingresar','Inventario nuevo','Costo unitario (L)','Total de ingreso (L)','Proveedor *','Vencimiento','Acciones'].includes(c)}"><template v-if="stackedCaptureHeaders[c]"><span v-for="line in stackedCaptureHeaders[c]" :key="line" class="entry-header-line">{{ line }}</span></template><template v-else>{{ c }}</template></th></tr></thead><TransitionGroup name="receipt-row" tag="tbody" role="rowgroup"><template v-for="(r,index) in rows" :key="r.id"><tr role="row" @focusin="beginRowEdit(r)" @focusout="finishRowEdit(r,$event)" :class="{'entry-portioned-row':r.presentacion==='porcion'}">
 <td role="cell" data-label="#" class="entry-row-number"><span class="entry-row-index">{{ index+1 }}</span></td>
 <td v-if="!desktopBrowser" role="cell" data-label="Código" class="entry-sticky-code"><input :value="r.codigo||''" :aria-label="`Código automático fila ${index+1}`" disabled class="entry-code-matte" /></td>
 <td role="cell" data-label="Nombre del producto" class="entry-sticky-name"><div class="entry-product-search" @focusout="leaveProductSearch" @keydown.esc.stop="activeProduct=null"><input v-model="r.lookup" data-clear-without-confirmation :aria-label="`Seleccionar insumo fila ${index+1}`" placeholder="Buscar…" autocomplete="off" role="combobox" :aria-expanded="activeProduct===r.id" @focus="openProductSearch(r,$event)" @click="openProductSearch(r,$event)" @input="lookupProduct(r);openProductSearch(r,$event)" /><span v-if="desktopBrowser && r.lookup" class="entry-product-label" aria-hidden="true">{{ r.lookup }}</span><small v-if="editFieldMessage(r,'lookup')" role="alert" class="entry-edit-tip">{{ editFieldMessage(r,'lookup') }}</small><div v-if="activeProduct===r.id" :ref="showProductMenu" :popover="desktopBrowser ? undefined : 'manual'" class="entry-product-menu" :style="productMenuStyle"><button type="button" @mousedown.prevent @click="newFromSearch(r)">+ Registrar nuevo insumo</button><button v-for="product in searchProducts(r)" :key="product.id" type="button" @mousedown.prevent @click="selectProduct(r,product)"><strong>{{ product.nombre }}</strong></button><p v-if="!searchProducts(r).length" class="entry-product-empty">No hay insumos disponibles para esta búsqueda.</p></div></div></td>


 <td role="cell" data-label="Inventario actual"><span class="entry-inline-value entry-unit-field"><strong>{{ currentVisible(r) }}</strong><span>{{ captureUnit(r,quantityUnit(r)) }}</span></span><div class="entry-stock-notes"><small v-if="r.presentacion==='porcion'" class="entry-portion-content">{{ portionContent(r) }} {{ r.unidad }} / porc.</small><small v-if="noStock(r)" class="entry-stock-warning">Sin stock</small><small v-else-if="lowStock(r)" class="entry-stock-warning">Stock bajo</small></div></td>
 <td role="cell" data-label="A ingresar" class="entry-incoming"><span class="entry-inline-input entry-unit-field"><input v-inventory-number data-max-integer-digits="5" v-model="r.cantidad" :aria-invalid="Boolean(editFieldMessage(r,'cantidad'))" :aria-describedby="editFieldMessage(r,'cantidad')?`entry-edit-${r.id}-cantidad`:undefined" :aria-label="`Cantidad fila ${index+1}`" :inputmode="wholeReceiptQuantity(r)?'numeric':'decimal'" maxlength="16" placeholder="0"/><span>{{ captureUnit(r,incomingUnit(r)) }}</span><small v-if="editFieldMessage(r,'cantidad')" :id="`entry-edit-${r.id}-cantidad`" role="alert" class="entry-edit-tip">{{ editFieldMessage(r,'cantidad') }}</small></span><small v-if="beveragePackage(r)">{{ r.contenido }} unidades por caja/cartón</small></td>
 <td role="cell" data-label="Inventario nuevo" class="entry-projected"><span class="entry-inline-value entry-unit-field"><strong>{{ projected(r) }}</strong><span>{{ captureUnit(r,quantityUnit(r)) }}</span></span></td>
 <td role="cell" data-label="Costo unitario (L)"><span class="entry-inline-input entry-unit-field"><input v-inventory-number data-max-integer-digits="5" v-model="r.costo" :aria-invalid="Boolean(editFieldMessage(r,'costo'))" :aria-describedby="editFieldMessage(r,'costo')?`entry-edit-${r.id}-costo`:undefined" :aria-label="`Costo fila ${index+1}`" inputmode="decimal" maxlength="16"/><span>/{{ captureUnit(r,priceUnit(r)) }}</span><small v-if="editFieldMessage(r,'costo')" :id="`entry-edit-${r.id}-costo`" role="alert" class="entry-edit-tip">{{ editFieldMessage(r,'costo') }}</small></span></td>
 <td role="cell" data-label="Total de ingreso (L)"><span class="entry-line-total">{{ captureLineTotal(r) }}</span></td>
 <td role="cell" data-label="Proveedor"><SelectorProveedor v-model="r.proveedor" :options="supplierOptions" :disabled="sharedSupplier.enabled&&Boolean(sharedSupplier.name)" :label="`Proveedor tabla fila ${index+1}`" direction="down" :anchored="desktopBrowser" :wrap-value="desktopBrowser" :error-message="editFieldMessage(r,'proveedor')" /></td>

 <td role="cell" data-label="Vencimiento"><span class="entry-date-field"><input v-model="r.vencimiento" type="date" :min="maxReceiptDate" @focus="maxReceiptDate=today()" @change="validateExpiryInput(r,$event)" :aria-label="`Vencimiento tabla fila ${index+1}`" :required="r.perecedero" /><small v-if="!r.sinVencimiento && editFieldMessage(r,'vencimiento')" role="alert" class="entry-edit-tip">{{ editFieldMessage(r,'vencimiento') }}</small></span></td>

 <td role="cell" data-label="Acciones" class="entry-row-actions"><div class="entry-row-action-buttons"><button v-if="!previouslyEntered(r)" :disabled="!canEnter(r)" type="button" class="entry-detail-button entry-insert-row" :aria-label="`Ingresar fila ${index+1}`" @click="enterRow(r)">Ingresar</button><button v-if="rows.length>1 && !blankRow(r)" type="button" class="entry-detail-button entry-delete-row" :aria-label="`Borrar fila ${index+1}`" title="Borrar fila" @click="remove(r.id)"><IconoAplicacion name="trash" /></button></div></td>
 </tr>
 <tr role="row" v-if="duplicateProductRows.has(r.id) || (errors[r.id] && !filaEditadaTieneErrores(r))"><td role="cell" :colspan="captureColumns.length" class="inventory-entry-error"><span role="alert" :class="{ 'entry-duplicate-warning': duplicateProductRows.has(r.id) }">Fila {{ index+1 }}: {{ duplicateProductRows.has(r.id) ? duplicateProductMessage : errors[r.id] }}</span></td></tr></template></TransitionGroup></table></div>
 </section>

 <datalist id="entry-supplier-options"><option v-for="p in catalog?.suppliers||[]" :key="p.id" :value="p.nombre" :label="p.codigo" /></datalist>
 <datalist id="entry-categories"><option v-for="c in ['Carnes','Pescados','Mariscos','Granos','Condimentos','Panificación','Bebidas','Verduras','Frutas','Lácteos']" :key="c" :value="c" /></datalist>


 <!-- Agrupa la parte de la pantalla llamada «Total de la carga». -->
 <section class="entry-load-summary" aria-label="Total de la carga"><div class="entry-summary-heading"><IconoAplicacion name="cart" /><div><h3>Total carga</h3><p>{{ summaryRows.length }} insumos · Valor de los productos a ingresar</p></div></div><div class="entry-summary-products"><IconoAplicacion name="box" /><div><span>Productos</span><strong>{{ summaryRows.length }} <small>insumos</small></strong></div></div><div class="inventory-entry-total entry-summary-amount" aria-live="polite"><IconoAplicacion name="coins" /><div><span>Total estimado</span><strong>{{ summaryTotal }}</strong></div></div></section>
 <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
 <footer class="management-form-footer inventory-entry-review-footer"><button type="submit" class="inventory-primary-button" :disabled="!puedeRevisar">Confirmar ingreso</button></footer>
 </form>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="dialog" class="inventory-confirm-dialog entry-review-dialog" aria-labelledby="entry-review-title"><header class="entry-review-heading"><div><h2 id="entry-review-title">Revisión y Confirmación de Inventario</h2><p>Comprueba los productos y valores antes de registrar la recepción.</p></div><button type="button" class="dialog-close entry-review-close" :disabled="saving" aria-label="Cerrar revisión" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
 <div v-if="snapshot" class="entry-review-content">
 <section class="entry-review-info" aria-labelledby="entry-review-info-title">
  <h3 id="entry-review-info-title">Información de la recepción</h3>
  <div class="entry-review-info-grid">
   <dl class="entry-review-metadata">
    <div><dt>Fecha y hora de recepción</dt><dd>{{ snapshot.header.fecha }} · {{ snapshot.header.hora }}</dd></div>
    <div><dt>Fecha y hora de revisión</dt><dd>{{ reviewTime(snapshot.reviewedAt) }}</dd></div>
    <div><dt>Factura / documento</dt><dd>{{ snapshot.header.documento?.trim() || 'N/A' }}</dd></div>
    <div><dt>Comentarios</dt><dd>{{ snapshot.header.observaciones?.trim() || 'N/A' }}</dd></div>
   </dl>
   <dl class="entry-review-metadata">
    <div><dt>Usuario responsable</dt><dd>{{ session.usuario.nombre }}</dd></div>
    <div><dt>Ubicación</dt><dd>{{ snapshot.rows[0]?.ubicacionNombre }}</dd></div>
    <div><dt>Sucursal</dt><dd>{{ session.sucursal.nombre }}</dd></div>
    <div><dt>Moneda</dt><dd>{{ session.moneda || 'HNL' }}</dd></div>
   </dl>
  </div>
 </section>
 <div class="entry-review-summary">
 <div class="entry-review-table-scroll entry-desktop-only"><table class="entry-review-table"><thead><tr><th>#</th><th>Código</th><th>Producto</th><th>Inventario actual</th><th>A ingresar</th><th>Inventario nuevo</th><th>Costo unitario</th><th>Total de ingreso</th><th>Proveedor</th><th>Vencimiento</th><th>Observaciones</th></tr></thead><tbody v-preserve-table-scroll="reviewPage"><tr v-for="(r,index) in reviewRows" :key="r.id" class="inventory-entry-review"><td>{{ (reviewPage - 1) * reviewPageSize + index + 1 }}</td><td>{{ r.codigo }}</td><td><strong>{{ r.nombre }}</strong></td><td><strong>{{ r.currentLabel }} {{ r.unitLabel }}</strong></td><td>{{ r.cantidad }} {{ r.incomingUnit }}</td><td>{{ r.projectedLabel }} {{ r.unitLabel }}</td><td>L {{ r.costo }} / {{ r.priceUnit }}</td><td><strong>{{ r.lineTotal }}</strong></td><td>{{ r.proveedor }}</td><td>{{ r.vencimiento || 'No declarado' }}</td><td>{{ combinarObservaciones(r) || 'Sin observaciones' }}<small v-if="r.lote">Lote: {{ r.lote }}</small></td></tr></tbody></table></div>
 <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
 <table class="receipt-mobile-review" aria-label="Listado de productos de la carga">
  <thead>
   <tr>
    <th scope="col">#</th>
    <th scope="col">Producto</th>
    <th scope="col">Cantidad</th>
    <th scope="col">Costo Unitario</th>
    <th scope="col">Subtotal</th>
   </tr>
  </thead>
  <tbody v-preserve-table-scroll="reviewPage">
   <!-- Repite esta fila una vez por cada registro disponible. -->
   <tr v-for="(r,index) in reviewRows" :key="r.id">
    <td>{{ (reviewPage - 1) * reviewPageSize + index + 1 }}</td>
    <th scope="row">{{ r.nombre }}</th>
    <td>{{ r.cantidad }} {{ r.incomingUnit }}</td>
    <td class="entry-review-unit-cost">
     <span :title="`L ${r.costo} / ${r.priceUnit}`">L {{ r.costo }} / {{ r.priceUnit }}</span>
    </td>
    <td><span class="entry-review-money">{{ r.lineTotal }}</span></td>
   </tr>
  </tbody>
  <tfoot>
   <tr>
    <td colspan="5">
     <div class="entry-review-compact-total">
      <span class="entry-review-count"><IconoAplicacion name="box" aria-hidden="true" />{{ snapshot.rows.length }} {{ snapshot.rows.length === 1 ? 'producto' : 'productos' }}</span>
      <strong><span>Total</span> <span>{{ snapshot.total }}</span></strong>
     </div>
    </td>
   </tr>
  </tfoot>
 </table>
 <div class="entry-review-total entry-desktop-only"><span class="entry-review-count"><IconoAplicacion name="box" aria-hidden="true" />{{ snapshot.rows.length }} {{ snapshot.rows.length === 1 ? 'producto' : 'productos' }}</span><strong>Total: {{ snapshot.total }}</strong></div>
 </div>
 <PaginacionSistema v-if="reviewPages > 1" v-model="reviewPage" :pages="reviewPages" label="Paginación de insumos en revisión" />
 <p class="inventory-preview-note entry-review-note"><IconoAplicacion name="info" aria-hidden="true" /><span>Al confirmar declaras que los productos recibidos están íntegros. Se registrarán en la ubicación indicada; la fecha y hora definitivas las asignará el servidor.</span></p></div>
 <p v-if="saveError" role="alert" class="inventory-validation-banner">{{ saveError }}</p><footer class="entry-review-footer"><BotonRegresarInventario  :disabled="saving" @click="dialog.close()">Volver a Editar</BotonRegresarInventario><button type="button" class="inventory-primary-button" :disabled="saving||!canReceive" @click="confirm"><IconoAplicacion v-if="!saving" name="check" aria-hidden="true" />{{ saving?'Registrando…':'Confirmar y registrar' }}</button></footer></dialog>
 </main></component>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .entry-page-heading{
  display:grid;
  grid-template-columns:minmax(0,1fr) auto;
  gap:4px 12px;
  container-type:inline-size;
}
.entry-page-heading .entry-load-title {
  margin: 0;
  align-self: center;
}
.entry-page-heading .entry-back-link{
  grid-column:2;
  grid-row:1;
  align-self:center;
  min-height:44px;
  padding:6px 12px;
  border-radius:9px;
  white-space:nowrap;
}
.entry-page-heading p {
  grid-column: 1;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */
.entry-load-title {
  min-width: 0;
  overflow-wrap: anywhere;
}
.inventory-entry-main .inventory-entry-grid th:first-child {
  width: 3%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(2) {
  width: 7%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(3) {
  width: 16%;
}
.inventory-entry-main .inventory-entry-grid td.entry-row-number {
  text-align: center;
  font-weight: 600;
}
.inventory-entry-main .inventory-entry-grid td[data-label="Vencimiento"] input {
  max-width: 130px;
  padding: 5px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «entrada». */
.entry-integrity-check {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  margin-top: 4px;
  color: #526174;
}
.entry-integrity-check input {
  width: 14px!important;
  height: 14px!important;
  min-height: 14px!important;
}
.inventory-entry-main .entry-row-actions .entry-delete-row {
  color: #e71932;
  display: flex;
  justify-content: center;
  background: transparent;
  border: 0;
}
/* Ajusta el tamaño y el espacio de «entrada · fila». */
.entry-delete-row svg {
  width: 20px;
  height: 20px;
}
.entry-load-summary {
  display: grid;
  grid-template-columns: 1.6fr .65fr 1fr;
  gap: 18px;
  align-items: center;
  border: 1px solid #d9e3f0;
  background: #f0f5fb;
  border-radius: 12px;
  padding: 8px 20px;
  color: #334861;
}
.entry-summary-heading {
  display: flex;
  align-items: center;
  gap: 14px;
}.entry-summary-heading>svg {
  width: 34px;
  height: 34px;
}
/* Ajusta el tamaño y el espacio de «entrada». */
.entry-load-summary h3,.entry-load-summary p {
  margin: 0;
}.entry-load-summary p,.entry-load-summary span {
  font-size: 12px;
  color: #6d8098;
}
.entry-load-summary>div+div {
  border-left: 1px solid #d2dce9;
  padding-left: 20px;
}
.entry-load-summary strong {
  display: block;
  font-size: 24px;
}.entry-load-summary small {
  font-size: 13px;
  font-weight: 400;
}
.entry-load-summary .inventory-entry-total {
  color: #155de2;
  text-align: right;
}


/* Ajusta el aspecto de «inventario · entrada». */
.inventory-entry-main .inventory-entry-grid td:not([colspan]) {
  --entry-control: #fbfcfd;
  --entry-ink: #26364a;
  --entry-muted: #586779;
  --entry-lines: #d0d5dc;
  --entry-surface: #eef0f3;
  color-scheme: light;
}
.inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(input,select) {
  background: #fbfcfd!important;
  color: #26364a!important;
  border-color: #cbd2db!important;
  color-scheme: light;
}
.inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(input,select)::placeholder {
  color: #758293;
}
.inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(input:disabled,.entry-code-matte) {
  background: #e9edf1!important;
  color: #687382!important;
}
.inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(.entry-inline-value,.entry-inline-input) {
  justify-content: center;
}
.inventory-entry-main .inventory-entry-grid td:nth-child(n+3):nth-child(-n+7) {
  text-align: center;
}
.inventory-entry-main .inventory-entry-grid td:nth-child(n+3):nth-child(-n+7) input {
  text-align: center;
}
.inventory-entry-main .entry-stock-warning {
  display: block;
  text-align: center;
  color: #b94e0c!important;
  font-weight: 600;
  font-size: 11px;
  margin-top: 4px;
}
/* Ajusta los colores y bordes de «inventario · entrada». */
.inventory-entry-main .inventory-entry-grid .entry-delete-row {
  background: #e9edf2;
  color: #536174;
  border-color: #cbd2db;
}

.inventory-entry-main .entry-row-actions .entry-detail-button {
  display: block;
  width: 100%;
  margin: 0 0 5px;
}
.inventory-entry-main .entry-row-actions .entry-insert-row {
  background: #ef1028;
  color: white;
  border: 1px solid #ef1028;
}
.inventory-entry-main .entry-row-actions .entry-insert-row:disabled {
  opacity: .45;
  cursor: not-allowed;
}
.inventory-entry-main .inventory-entry-grid td[data-label="A ingresar"] input,.inventory-entry-main .inventory-entry-grid td[data-label="Costo unitario (L)"] input {
  max-width: 74px;
}

/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada · fila». */
.entry-delete-row {
  margin-top: 5px;
  color: var(--color-primary,#f20b26);
}
.inventory-entry-main .inventory-entry-grid {
  min-width: 1120px;
  width: 100%;
  table-layout: fixed;
}
 .inventory-entry-main .inventory-entry-grid :is(th,td) {
  min-width: 0;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(n) {
  width: 7%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(1) {
  width: 7%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(2) {
  width: 13%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(9) {
  width: 11%;
}

.inventory-entry-main .inventory-entry-grid input:disabled {
  opacity: 1;
  background: var(--entry-surface);
  color: var(--entry-muted);
  cursor: default;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .inventory-entry-grid .entry-code-matte {
  max-width: 76px;
  background: color-mix(in srgb,var(--entry-control),#808080 20%);
  border-style: dashed;
}
.inventory-entry-main .inventory-entry-grid td:last-child:not([colspan]) .entry-detail-button {
  max-width: none;
  padding: 5px;
  font-size: 11px;
}
.entry-insumo-actions {
  grid-column: span 2;
  display: flex;
  flex-wrap: wrap;
  align-self: end;
  align-items: center;
  gap: 10px;
  padding-bottom: 4px;
}
.entry-insumo-actions button {
  width: auto;
  min-height: 38px;
  padding: 9px 13px;
  font-size: 12px;
}
.entry-insumo-actions small {
  flex-basis: 100%;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:650px){/* Ajusta el aspecto de «entrada». */ .entry-insumo-actions {
    grid-column: 1/-1;
  }}
.inventory-entry-main .inventory-pack-grid textarea {
  background: var(--entry-control);
  color: var(--entry-ink);
  border-color: var(--entry-lines);
}
.inventory-entry-main .inventory-entry-bottom {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: center;
}
.inventory-entry-main .inventory-entry-total {
  margin-left: auto;
  text-align: right;
  flex-shrink: 0;
}
.inventory-entry-main .inventory-pack-grid input {
  height: 36px;
  min-height: 36px;
}
.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
  display: flex;
  flex-direction: column;
}
.inventory-entry-main .inventory-pack-grid>.entry-header-observations textarea {
  flex: 1;
  height: 106px;
  min-height: 106px;
  max-height: 106px;
  margin: 0;
  box-sizing: border-box;
}
.inventory-entry-main .entry-perishable-note textarea {
  min-height: 58px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .inventory-pack-grid {
  gap: 12px;
  grid-template-rows: 58px 58px;
  grid-template-columns: minmax(160px,220px) minmax(180px,300px) minmax(240px,1fr);
}
.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
  grid-column: 3;
  grid-row: 1/3;
}
.inventory-entry-main .inventory-pack-grid>.entry-header-location {
  grid-column: 1/3;
  grid-row: 2;
}
.inventory-entry-main .entry-expanded-panel {
  position: static;
  max-width: 100%;
  overflow: visible;
}
.inventory-entry-main .inventory-entry-scroll {
  overflow-x: auto;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:1000px){/* Ajusta el aspecto de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid {
    grid-template-rows: auto;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-observations textarea {
    height: 100px;
    min-height: 100px;
    flex: auto;
  }.inventory-entry-main .inventory-entry-scroll {
    overflow-x: auto;
  }.inventory-entry-main .inventory-entry-grid {
    min-width: 1120px;
  }.inventory-entry-main .entry-expanded-panel {
    position: static;
    max-width: var(--entry-visible-width,100%);
  }.inventory-entry-main .inventory-pack-grid {
    grid-template-columns: 1fr 1fr;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
    grid-column: 1/-1;
    grid-row: 3;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-location {
    grid-column: 1/-1;
    grid-row: 2;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:560px){/* Ajusta la posición y la distribución de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid {
    grid-template-columns: 1fr;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-location,.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
    grid-row: auto;
    grid-column: 1;
  }.inventory-entry-main .inventory-entry-bottom {
    flex-wrap: wrap;
  }.inventory-entry-main .inventory-entry-total {
    margin-left: auto;
  }}

.inventory-entry-main .inventory-entry-grid th:nth-child(1) {
  width: 3%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(2) {
  width: 7%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(3) {
  width: 16%;
}

/* Numbering is part of the normal grid, without legacy frozen-column offsets. */
.inventory-entry-main .inventory-entry-grid :is(th,td):not([colspan]) {
  position: static!important;
  left: auto!important;
  box-shadow: none!important;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · productos». */
.entry-summary-products,.entry-summary-amount {
  display: flex;
  align-items: center;
  gap: 14px;
}
.entry-summary-products>svg,.entry-summary-amount>svg {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
}
.entry-summary-amount {
  justify-content: flex-end;
}
/* Ajusta el aspecto de «inventario · entrada». */
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td:not([colspan])) {
  --entry-control: #252b39;
  --entry-ink: #edf1f9;
  --entry-muted: #bac5d8;
  --entry-lines: #ffffff2e;
  --entry-surface: #293040;
  color-scheme: dark;
}
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(input,select)) {
  background: #252b39!important;
  color: #edf1f9!important;
  border-color: #66738a!important;
  color-scheme: dark;
}
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td:not([colspan]) :is(input:disabled,.entry-code-matte)) {
  background: #3b4353!important;
  color: #bdc7d7!important;
}
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td:not([colspan]) input::placeholder) {
  color: #aab7cc!important;
}
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td .entry-inline-value>span),
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid td .entry-inline-input>span),
:global(html[data-theme=dark] .inventory-entry-main .entry-integrity-check) {
  color: #c0cbdf;
}
:global(html[data-theme=dark] .inventory-entry-main .entry-stock-warning) {
  color: #ffd075!important;
}
:global(html[data-theme=dark] .inventory-entry-main .inventory-entry-grid .entry-delete-row) {
  background: #252b39;
  color: #ff8b9a;
  border-color: #66738a;
}
:global(html[data-theme=dark] .inventory-entry-main .entry-load-summary) {
  background: #2b3242;
  border-color: #52617a;
  color: #edf1f9;
}
/* Ajusta los colores y bordes de «inventario · entrada». */
:global(html[data-theme=dark] .inventory-entry-main .entry-load-summary span),
:global(html[data-theme=dark] .inventory-entry-main .entry-load-summary p) {
  color: #bdc9de;
}
:global(html[data-theme=dark] .inventory-entry-main .entry-load-summary .inventory-entry-total) {
  color: #91b6ff;
}
:global(html[data-theme=dark] .inventory-entry-main .entry-load-summary>div+div) {
  border-color: #59677d;
}

.inventory-entry-main .inventory-entry-grid td[data-label="Nombre del producto"] input {
  text-align: left!important;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(3) {
  width: 13%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(9) {
  width: 10%;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(11) {
  width: 15%;
}
.inventory-entry-main .entry-row-actions .entry-delete-row {
  background: transparent!important;
  border: 0!important;
  width: 32px;
  height: 32px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · campos». */
.entry-identity-fields {
  display: grid;
  grid-template-columns: 1.2fr 1fr .6fr;
  gap: 12px;
  margin-bottom: 14px;
}
.entry-identity-fields label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.entry-identity-fields input {
  height: 36px;
  border: 1px solid var(--entry-lines);
  border-radius: 7px;
  background: var(--entry-control);
  color: var(--entry-muted);
  padding: 7px;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada · ventana». */
.entry-review-dialog {
  width: min(1500px,96vw);
  max-width: 96vw;
  max-height: 90dvh;
  padding: 0;
  overflow: auto;
  background: var(--entry-surface,#22232e);
  color: var(--entry-ink,#e7ebf4);
  border: 1px solid #657189;
  border-radius: 18px;
}
.entry-review-dialog:modal {
  inset: 0;
  margin: auto;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (min-width: 781px) {
  /* Ajusta el tamaño y el espacio de los elementos que coinciden con dashboard-shell. */
  .dashboard-shell:not(.sidebar-hidden) .entry-review-dialog {
    --entry-review-sidebar: var(--inventory-sidebar-width, var(--shell-sidebar-width));
    width: min(1500px, calc((100% - var(--entry-review-sidebar)) * .96));
  }
}
.entry-review-heading {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 14px;
}
.entry-review-heading .entry-review-close {
  position: static;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  padding: 0;
}
.entry-review-close :deep(svg) {
  width: 20px;
  height: 20px;
}
.entry-review-heading h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
}.entry-review-heading p {
  margin: 8px 0 0;
  color: var(--entry-muted,#52647b);
}
.entry-review-content {
  padding: 0 24px 20px;
}
.entry-review-metadata{
  display:grid;
  gap:6px;
  margin:0 0 18px;
  font-size:14px;
  overflow-wrap:anywhere;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */
.entry-review-metadata :is(dt,dd) {
  display: inline;
  margin: 0;
}
.entry-review-metadata dt {
  font-weight: 700;
}
.entry-review-summary{
  --entry-review-border:var(--entry-lines,#cbd5e1);
  border:1px solid var(--entry-review-border);
  border-radius:12px;
  overflow:hidden;
}
.entry-review-table-scroll {
  overflow: auto;
  max-height: 48dvh;
  container-type: inline-size;
}
.entry-review-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: clamp(.8125rem,1.16cqi,1rem);
  line-height: 1.25;
}
.entry-review-table :is(th,td) {
  padding: 10px clamp(4px,.65cqi,10px);
  border: 0;
  border-bottom: 1px solid var(--entry-review-border);
  text-align: left;
  overflow-wrap: anywhere;
}
.entry-review-table th:nth-child(1) {
  width: 2.5%;
}
.entry-review-table th:nth-child(2) {
  width: 5.5%;
}
/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-review-table th:nth-child(3) {
  width: 10%;
}
.entry-review-table th:is(:nth-child(4),:nth-child(6),:nth-child(8)) {
  width: 11%;
}
.entry-review-table th:nth-child(5) {
  width: 7.5%;
}
.entry-review-table th:nth-child(7) {
  width: 9.5%;
}
.entry-review-table th:nth-child(9) {
  width: 11%;
}
.entry-review-table th:nth-child(10) {
  width: 8.5%;
}
.entry-review-table th:nth-child(11) {
  width: 12%;
}
.entry-review-table :is(th,td):is(:nth-child(1),:nth-child(2),:nth-child(10)) {
  text-align: center;
}
/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-review-table :is(th,td):nth-child(n+4):nth-child(-n+8) {
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.inventory-entry-main:not(.entry-compact-capture) .entry-review-metadata {
  font-size: 16px;
}
.inventory-entry-main:not(.entry-compact-capture) .entry-review-metadata dd {
  font-weight: 500;
}
.inventory-entry-main:not(.entry-compact-capture) .entry-review-metadata>div{
  display:grid;
  grid-template-columns:15em minmax(0,1fr);
  gap:12px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «entrada · mesa». */
.entry-review-table th {
  background: var(--entry-surface, #fff);
  color: inherit;
  font-weight: 700;
  text-wrap: balance;
  position: sticky;
  top: 0;
}
.entry-review-table td {
  background: transparent;
  color: inherit;
  font-weight: 400;
}
.entry-review-table tbody tr:last-child td {
  border-bottom: 0;
}
html:not([data-theme=dark]) .entry-review-summary {
  --entry-review-border: #cbd5e1;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main:not(.entry-compact-capture) .entry-review-note{
  color:inherit;
  opacity:.85;
  font-size:13px;
}
.entry-review-table small {
  display: block;
  margin-top: 5px;
  opacity: .7;
}
.entry-review-total,
.receipt-mobile-review tfoot td {
  background: #d91028;
  color: #fff;
}
.entry-review-total{
  display:flex;
  flex-wrap:wrap;
  justify-content:space-between;
  align-items:center;
  gap:6px 14px;
  padding:10px;
  border-top:1px solid var(--entry-review-border);
}
.entry-review-total :is(strong,.entry-review-count) {
  font-size: 22px;
}
.entry-review-total strong {
  margin-inline-start: auto;
  overflow-wrap: anywhere;
}
.entry-review-total .entry-review-count :deep(svg) {
  width: 1em;
  height: 1em;
}
.entry-review-footer {
  position: sticky;
  bottom: 0;
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 14px;
  padding: 18px 24px;
  background: #222631;
  border-top: 1px solid #ffffff26;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · conteo». */
.entry-review-count {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 16px;
  font-weight: 700;
}
.entry-review-count :deep(svg) {
  width: 20px;
  height: 20px;
  flex: none;
}
.entry-review-footer button {
  min-height: 42px;
  padding: 5px 16px;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.15;
  text-align: center;
}
.entry-review-dialog>.inventory-validation-banner {
  margin: 12px 24px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:650px){
  /* Ajusta la posición y la distribución de «entrada · campos». */
  .entry-identity-fields {
    grid-template-columns: 1fr;
  }
  .entry-review-heading,.entry-review-content {
    padding-inline: 14px;
  }
  .entry-review-footer {
    display: grid;
    grid-template-columns: minmax(0,1fr) minmax(0,1.65fr);
    gap: 10px;
    padding: 12px 14px;
  }
  .entry-review-footer button {
    padding-inline: 6px;
  }
}

:global(html:not([data-theme=dark]) .entry-review-metadata) {
  background: #f3f6fa;
  border-color: #dce3ec;
}
.inventory-entry-main:not(.entry-compact-capture) .entry-review-metadata {
  background: transparent;
}
/* Ajusta los colores y bordes de «entrada». */
:global(html:not([data-theme=dark]) .entry-review-footer) {
  background: #f3f6fa;
  border-color: #dce3ec;
}
.entry-success-dialog {
  position: fixed;
  width: min(520px,calc(100vw - 32px));
  max-height: 90dvh;
  overflow: auto;
  border: 1px solid #63718a;
  border-radius: 20px;
  padding: 36px;
  text-align: center;
  background: var(--entry-surface,#fff);
  color: var(--entry-ink,#25344b);
}
.entry-success-dialog::backdrop {
  background: #080e1bb3;
  backdrop-filter: blur(5px);
}
/* Ajusta el tamaño y el espacio de «entrada · ventana». */
.entry-leave-dialog {
  box-sizing: border-box;
  padding: clamp(18px,4vw,30px);
  text-align: left;
}
.entry-leave-dialog h2 {
  margin: 0;
  font-size: 1.25rem;
}
.entry-leave-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}
/* Ajusta la posición y la distribución de «entrada · ventana». */
.entry-success-dialog>.dialog-close {
  position: absolute;
  right: 14px;
  top: 14px;
}
.entry-success-mark {
  display: inline-flex;
  padding: 18px;
  border-radius: 50%;
  background: #0f966d;
  color: #fff;
  margin: 8px 0;
}.entry-success-mark svg {
  width: 36px;
  height: 36px;
}
.entry-success-dialog p {
  line-height: 1.6;
  opacity: .8;
}
.entry-success-dialog>.inventory-primary-button {
  margin-top: 12px;
}
:global(html[data-theme=dark] .entry-success-dialog) {
  background: #252a38;
  color: #edf1f9;
}
/* Ajusta el tamaño y el espacio de «entrada · ventana». */
.entry-registered-dialog {
  width: min(460px,calc(100% - 24px));
  padding: clamp(14px,4vw,26px);
  container-type: inline-size;
}
.entry-registered-dialog h2 {
  font-weight: 800;
  margin: 4px 0 8px;
}
.entry-registered-dialog p {
  margin: 8px 0;
  line-height: 1.4;
}
.entry-registered-dialog .entry-success-mark {
  padding: 14px;
  margin: 0 0 14px;
}
.entry-registered-dialog .entry-success-mark svg {
  width: 60px;
  height: 60px;
}
.entry-registered-dialog .entry-success-code {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin: 12px auto;
  padding: 8px 12px;
  background: #d91028;
  color: #fff;
  font-size: clamp(.75rem, 3.6cqi, .95rem);
}
/* Ajusta la posición y la distribución de «entrada». */
.entry-success-updated span:last-child {
  display: none;
}
.entry-success-metadata {
  display: grid;
  gap: 5px;
  text-align: left;
  padding: 12px 0 4px;
  margin: 12px 0 0;
  border-top: 1px solid #8794ad33;
  font-size: clamp(.75rem,3.65cqi,.94rem);
}
.entry-success-metadata dt,.entry-success-metadata dd {
  display: inline;
  margin: 0;
}
.entry-success-metadata dd {
  font-weight: 700;
  overflow-wrap: anywhere;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width:440px){
 /* Ajusta la posición y la distribución de «entrada». */
 .entry-success-updated span:first-child {
    display: none;
  }
 .entry-success-updated span:last-child {
    display: inline;
    font-size: clamp(.625rem,4cqi,.875rem);
  }
}
.entry-reception-description {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  margin: 10px 0 20px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--entry-muted);
}.entry-reception-description strong {
  color: var(--entry-ink);
  font-weight: 600;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:1001px){/* Ajusta el tamaño y el espacio de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid>.entry-header-location {
    grid-column: 1/3;
    width: 37.5%;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
    width: 56.25%;
  }}
.entry-product-search {
  position: relative;
}.entry-product-menu {
  position: absolute;
  z-index: 25;
  top: 100%;
  left: 0;
  box-sizing: border-box;
  max-height: 260px;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--entry-control);
  color: var(--entry-ink);
  border: 1px solid var(--entry-lines);
  border-radius: 10px;
  box-shadow: 0 10px 26px #0004;
}.entry-product-menu button {
  display: block;
  width: 100%;
  text-align: left;
  padding: 10px;
  border: 0;
  background: transparent;
  color: inherit;
}.entry-product-menu button:first-child {
  color: #ee344b;
  font-weight: 600;
}.entry-product-menu button:hover {
  background: #8292ae22;
}.entry-product-menu small {
  display: block;
}
/* Ajusta la posición y la distribución de «inventario · entrada». */
.inventory-entry-main .inventory-pack-grid {
  grid-template-columns: minmax(160px,220px) minmax(180px,300px) minmax(240px,1fr);
  grid-template-rows: auto auto;
  align-items: start;
}
.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
  grid-column: 2;
  grid-row: 1/3;
  width: 100%;
}.inventory-entry-main .inventory-pack-grid>.entry-header-location {
  grid-column: 1;
  grid-row: 2;
  width: 100%;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */ .entry-invoice {
  grid-column: 3;
  grid-row: 1/3;
  display: grid;
  gap: 10px;
}.entry-invoice label {
  display: grid;
  gap: 6px;
}.entry-invoice-preview {
  display: grid;
  gap: 8px;
}.entry-invoice-preview img,.entry-invoice-preview object {
  width: 100%;
  max-height: 200px;
  object-fit: contain;
  border-radius: 8px;
}.entry-invoice-preview object {
  height: 180px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:750px){/* Ajusta la posición y la distribución de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid {
    grid-template-columns: 1fr 1fr;
  }.entry-invoice {
    grid-column: 1/-1;
    grid-row: 3;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-observations {
    grid-column: 2;
    grid-row: 1/3;
  }.inventory-entry-main .inventory-pack-grid>.entry-header-location {
    grid-column: 1;
    grid-row: 2;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){/* Ajusta la posición y la distribución de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid {
    display: flex;
    flex-direction: column;
  }.inventory-entry-main .inventory-pack-grid>* {
    width: 100%;
  }}

/* Keep invoice controls compact and reserve the right side for its document. */
.entry-invoice {
  position: relative;
  grid-template-columns: minmax(0,1fr) minmax(0,1.25fr);
  column-gap: 24px;
}
.entry-invoice>label,.entry-invoice>small,.entry-invoice>p {
  grid-column: 1;
  min-width: 0;
}
.entry-invoice input {
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.entry-invoice input[type=file] {
  font-size: 11px;
  overflow: hidden;
}
.entry-invoice-preview {
  grid-column: 2;
  grid-row: 1/5;
  display: grid;
  grid-template-rows: auto minmax(0,1fr) auto;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 12px;
  border: 1px solid var(--entry-lines);
  border-radius: 12px;
  background: var(--entry-control);
  overflow: auto;
}
.entry-invoice-preview.is-empty {
  visibility: hidden;
}
.entry-invoice-preview strong {
  overflow-wrap: anywhere;
  font-size: 12px;
}
/* Ajusta el tamaño y el espacio de «entrada · vista previa». */
.entry-invoice-preview img,.entry-invoice-preview object {
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:481px){
  /* Ajusta el aspecto de «inventario · entrada». */
  .inventory-entry-main .inventory-pack-grid>.entry-header-observations {
    align-self: stretch;
  }
  .inventory-entry-main .inventory-pack-grid>.entry-header-observations textarea {
    height: auto;
    max-height: none;
    min-height: 0;
    flex: 1;
    resize: none;
  }
  .inventory-entry-main .inventory-pack-grid>.entry-header-location {
    align-self: end;
  }
  /* Ajusta el aspecto de «entrada». */
  .entry-invoice {
    align-self: stretch;
    align-content: start;
  }
  .entry-invoice-preview {
    position: absolute;
    inset: 0;
    align-self: stretch;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:1001px){/* Ajusta el aspecto de «entrada · vista previa». */ .entry-invoice-preview {
    top: -135px;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){
  /* Ajusta la posición y la distribución de «entrada». */
  .entry-invoice {
    display: flex;
    flex-direction: column;
  }
  .entry-invoice-preview {
    width: 100%;
    height: 180px;
    box-sizing: border-box;
  }
}

.inventory-entry-main .entry-invoice input[type=file] {
  height: 36px;
  min-height: 36px;
  padding: 6px 10px;
  line-height: 22px;
  vertical-align: middle;
}
.entry-invoice input[type=file]::file-selector-button {
  height: 22px;
  line-height: 20px;
  padding: 0 8px;
  margin: 0 8px 0 0;
  vertical-align: middle;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:481px){/* Ajusta el aspecto de «inventario · entrada». */ .inventory-entry-main .inventory-pack-grid {
    grid-template-rows: 84px auto;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){/* Ajusta el aspecto de «inventario · entrada». */ .inventory-entry-main .entry-invoice {
    order: 1;
  }.inventory-entry-main .entry-invoice-preview {
    order: 2;
  }}
.inventory-entry-main {
  container: entry-form / inline-size;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}
.inventory-entry-main .inventory-storage-panel {
  min-width: 0;
}
.inventory-entry-main .inventory-entry-scroll {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: auto;
}
.inventory-entry-main .inventory-entry-grid {
  width: 100%;
  min-width: 0;
  table-layout: fixed;
}
.inventory-entry-main .inventory-entry-grid th:nth-child(n) {
  width: auto;
}
.inventory-entry-main .inventory-entry-grid :is(th,td) {
  padding-inline: clamp(3px,.35cqi,6px);
  overflow-wrap: normal;
  word-break: normal;
}
.inventory-entry-main .inventory-entry-grid .entry-inline-input {
  min-width: 0;
  flex-wrap: wrap;
}
/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .inventory-entry-grid .entry-row-actions .entry-insert-row {
  min-width: 0;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:900px){
 /* Ajusta el tamaño y el espacio de «inventario · entrada». */
 .inventory-entry-main .inventory-entry-grid {
    min-width: 1120px;
  }
}

.inventory-entry-main .inventory-entry-grid .entry-row-actions {
  white-space: normal;
}
.inventory-entry-main .inventory-entry-grid .entry-row-actions .entry-insert-row {
  width: 100%;
  max-width: 100%;
  min-height: 36px;
  padding: 6px 8px;
  font-size: 11px;
  white-space: normal;
}
.inventory-entry-main .inventory-entry-grid :is(input,select) {
  box-sizing: border-box;
  max-width: 100%;
}
.inventory-entry-main .inventory-page-heading {
  margin: 8px 0 16px;
  gap: 12px;
  flex-wrap: wrap;
}
.inventory-entry-main .inventory-page-heading h1 {
  font-size: clamp(23px,2.2vw,30px);
}
.inventory-entry-main .inventory-storage-panel {
  padding: clamp(12px,1.4vw,20px);
}
.inventory-entry-main .inventory-pack-grid {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1.35fr) minmax(0,1.1fr);
  grid-template-rows: auto auto;
  gap: 12px 16px;
  margin: 16px 0;
}
/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .inventory-pack-grid > .entry-header-date {
  grid-column: 1;
  grid-row: 1;
  font-weight: inherit;
}
.entry-header-date :deep(.calendario-entrada) {
  min-height: 44px;
  border-color: var(--entry-lines);
  color: var(--entry-ink);
}
.inventory-entry-main .inventory-pack-grid > .entry-header-location {
  grid-column: 1;
  grid-row: 2;
}
.inventory-entry-main .inventory-pack-grid > .entry-header-observations {
  display: flex;
  flex-direction: column;
  grid-column: 2;
  grid-row: 1/3;
}
.inventory-entry-main .inventory-pack-grid > .entry-header-observations textarea {
  height: auto;
  max-height: none;
  min-height: 120px;
  flex: 1;
}
.inventory-entry-main .inventory-pack-grid > .entry-invoice {
  grid-column: 3;
  grid-row: 1/3;
}
.inventory-entry-main .inventory-pack-grid input {
  height: 44px;
  min-height: 44px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:720px){
 /* Ajusta la posición y la distribución de «inventario · entrada». */
 .inventory-entry-main .inventory-pack-grid {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }
 .inventory-entry-main .inventory-pack-grid > .entry-invoice {
    grid-column: 2;
    grid-row: 1/3;
  }
 .inventory-entry-main .inventory-pack-grid > .entry-header-observations {
    grid-column: 1/-1;
    grid-row: 3;
  }
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:480px){
 /* Ajusta la posición y la distribución de «inventario · entrada». */
 .inventory-entry-main .inventory-pack-grid {
    grid-template-columns: minmax(0,1fr);
  }
 .inventory-entry-main .inventory-pack-grid > :is(.entry-header-date,.entry-header-location,.entry-header-observations,.entry-invoice) {
    grid-column: 1;
    grid-row: auto;
  }
}
.inventory-entry-main .inventory-entry-grid tr > :is(th,td):last-child:not([colspan]) {
  position: static!important;
  right: auto;
  left: auto!important;
  box-shadow: none!important;
}
.inventory-entry-main .inventory-pack-grid > .entry-invoice {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.inventory-entry-main .entry-invoice-preview {
  position: static;
  min-height: 180px;
  height: 180px;
}
.inventory-entry-main .entry-invoice-preview.is-empty {
  display: none;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */
.entry-success-actions {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  align-items: stretch;
  gap: clamp(8px,2.5cqi,14px);
  margin: 14px auto 0;
  max-width: 360px;
}
.entry-success-actions-desktop {
  grid-template-columns: repeat(3,minmax(0,1fr));
  max-width: 460px;
}
.entry-registered-dialog .entry-success-actions button {
  min-height: 44px;
  min-width: 0;
  padding: 6px clamp(4px,1.6cqi,12px);
  font-size: clamp(.6875rem,3.3cqi,.9rem);
  line-height: 1.2;
  white-space: normal;
}
.entry-registered-dialog .entry-success-actions :is(.entry-receipt-print,.entry-receipt-pdf) {
  gap:6px;
  font-weight:650;
  color:var(--receipt-action-ink);
  background:var(--receipt-action-bg);
  border-color:var(--receipt-action-border);
}
.entry-receipt-print {
  --receipt-action-ink:#fff;
  --receipt-action-bg:#245dab;
  --receipt-action-border:#245dab;
  --receipt-action-hover:#194a90;
}
.entry-receipt-pdf {
  --receipt-action-ink:#174d95;
  --receipt-action-bg:#e5efff;
  --receipt-action-border:#a8c4ea;
  --receipt-action-hover:#d4e5ff;
}
html[data-theme="dark"] .entry-receipt-pdf {
  --receipt-action-ink:#c4ddff;
  --receipt-action-bg:#273e5f;
  --receipt-action-border:#587fb2;
  --receipt-action-hover:#304e77;
}
.entry-registered-dialog .entry-success-actions :is(.entry-receipt-print,.entry-receipt-pdf):hover:enabled {
  background:var(--receipt-action-hover);
}
.entry-success-actions :is(.entry-receipt-print,.entry-receipt-pdf) :deep(svg) {
  width:17px;
  height:17px;
}

.inventory-entry-main .entry-reception-fields > .inventory-pack-grid {
  grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);
  grid-template-rows:auto auto auto;
  grid-template-areas:"date ." "document ." "notes attachment";
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid > :is(.entry-header-date,.entry-header-document,.entry-header-observations,.entry-invoice) {
  width:100%;
  min-width:0;
  align-self:start;
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid > .entry-header-date {
  grid-area: date;
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid > .entry-invoice {
  grid-area: attachment;
  align-self: end;
  order: 0;
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid > .entry-header-document {
  grid-area: document;
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid > .entry-header-observations {
  grid-area: notes;
}
@container entry-form (max-width:480px) {
  .inventory-entry-main .entry-reception-fields > .inventory-pack-grid {
    grid-template-columns:minmax(0,1fr);
    grid-template-rows:auto;
    grid-template-areas:"date" "document" "notes" "attachment";
  }
}
/* Dedicated document column keeps attachment previews out of the input grid. */
.entry-reception-layout {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(230px,1fr);
  gap: 12px 20px;
  align-items: stretch;
}
.entry-reception-fields {
  min-width: 0;
}
/* Ajusta el tamaño y el espacio de «entrada · documento · vista previa». */
.entry-document-preview {
  min-width: 0;
  min-height: 360px;
  padding: 10px;
  box-sizing: border-box;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  height: auto;
  min-height: 0;
  display: grid;
  gap: 10px;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview.is-empty {
  display: none;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview :is(img,object) {
  width: 100%;
  max-height: none;
  height: 440px;
  object-fit: contain;
  background: #fff;
}
.inventory-entry-main .entry-reception-fields .inventory-pack-grid {
  grid-template-columns: minmax(0,.7475fr) minmax(0,.9025fr);
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:900px){/* Ajusta la posición y la distribución de «entrada». */ .entry-reception-layout {
    grid-template-columns: minmax(0,1fr);
  }.entry-document-preview {
    min-height: 220px;
    padding: 0;
  }.inventory-entry-main .entry-document-preview .entry-invoice-preview :is(img,object) {
    height: 400px;
  }}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:480px){/* Ajusta la posición y la distribución de «inventario · entrada». */ .inventory-entry-main .entry-reception-fields .inventory-pack-grid {
    grid-template-columns: minmax(0,1fr);
  }.entry-document-preview {
    min-height: 160px;
  }.inventory-entry-main .entry-document-preview .entry-invoice-preview :is(img,object) {
    height: 320px;
  }}
.entry-document-preview {
  position: relative;
  overflow: hidden;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  position: absolute;
  inset: 10px;
  height: auto;
  min-height: 0;
  grid-template-rows: auto minmax(0,1fr) auto;
  overflow: auto;
  align-content: stretch;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview>strong {
  overflow-wrap: anywhere;
  min-width: 0;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview :is(img,object) {
  height: 100%;
  min-height: 0;
  max-height: 100%;
  object-fit: contain;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:900px){/* Ajusta el tamaño y el espacio de «entrada · documento · vista previa». */ .entry-document-preview {
    height: 360px;
    min-height: 360px;
  }}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:480px){/* Ajusta el tamaño y el espacio de «entrada · documento · vista previa». */ .entry-document-preview {
    height: 320px;
    min-height: 320px;
  }}
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  bottom: var(--preview-bottom,0px);
  background: transparent;
  border: 0;
  box-shadow: none;
  border-radius: 0;
  padding: 0;
  overflow: hidden;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview img {
  background: transparent;
  border: 0;
  border-radius: 0;
  padding: 0;
  box-shadow: none;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada · adjunto». */
.entry-attachment-alert {
  box-sizing: border-box;
  width: min(460px,calc(100% - 28px));
  border: 1px solid #cbd5e1;
  border-top: 3px solid #ed142c;
  border-radius: 15px;
  padding: 24px;
  background: #fff;
  color: #24344b;
}
.entry-attachment-alert h2 {
  font-size: 21px;
  margin: 0 0 14px;
}.entry-attachment-alert p {
  font-size: 14px;
  line-height: 1.6;
}.entry-attachment-alert footer {
  display: flex;
  justify-content: center;
  margin-top: 20px;
}.entry-attachment-alert::backdrop {
  background: #080f20a6;
  backdrop-filter: blur(5px);
}
:global(html[data-theme="dark"] .entry-attachment-alert) {
  background: #22232e;
  color: #e4e8f0;
  border-color: #ffffff25;
  border-top-color: #ed142c;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «entrada · archivo». */
.entry-file-picker {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  box-sizing: border-box;
  padding: 7px 10px;
  border: 1px solid var(--entry-lines,#d8e0eb);
  border-radius: 8px;
  background: var(--entry-control,#fff);
  color: var(--entry-ink,#26364e);
  overflow: hidden;
}.entry-file-picker input[type=file] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  box-sizing: border-box;
  opacity: 0;
  cursor: pointer;
}.entry-file-picker:focus-within {
  outline: 2px solid #ed142c;
  outline-offset: 2px;
}.entry-file-button {
  flex: none;
  border-radius: 5px;
  padding: 5px 8px;
  background: var(--entry-cell-alt,#f6f8fb);
  color: var(--entry-ink,#26364e);
  font-size: 12px;
}.entry-file-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  pointer-events: none;
}
/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  top: 10px;
  grid-template-rows: minmax(0,1fr) auto;
  gap: 8px;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview img {
  object-position: center top;
}
/* Keep media and removal action inside one responsive frame. */
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  box-sizing: border-box;
  grid-template-columns: minmax(0,1fr);
  align-items: stretch;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «entrada · vista previa». */
.entry-preview-media {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--entry-lines);
  border-radius: 8px;
  box-sizing: border-box;
  background: var(--entry-control);
  display: flex;
  align-items: center;
  justify-content: center;
}
.inventory-entry-main .entry-document-preview .entry-preview-media :is(img,object) {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  margin: 0;
  object-fit: contain;
  object-position: center;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview>button {
  box-sizing: border-box;
  display: block;
  width: 100%;
  min-width: 0;
  margin: 0;
  justify-self: stretch;
}
.inventory-entry-main .inventory-entry-grid :is(th,td) {
  text-align: center;
  vertical-align: middle;
}
.inventory-entry-main .inventory-entry-grid td input {
  text-align: center;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
}
.inventory-entry-main .inventory-entry-grid .entry-inline-input {
  justify-content: center;
  align-items: center;
}
.inventory-entry-main .inventory-entry-grid td[data-label="Proveedor"] input {
  width: 100%;
  font-size: 12px;
  padding-inline: 5px;
}
.inventory-entry-main .inventory-entry-grid td[data-label="Proveedor"] input {
  width: 90%;
  margin-inline: auto;
}
/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .inventory-entry-grid .entry-row-actions .entry-insert-row {
  width: auto;
  min-height: 30px;
  padding: 3px 8px;
  margin: 0 auto;
  white-space: nowrap;
}
.inventory-entry-main .inventory-entry-grid td:is([data-label="A ingresar"],[data-label="Costo unitario (L)"]) {
  padding-block: 16px;
}
/* Desktop fields keep the same size for empty, selected and edited rows. */
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (min-width:901px){
 /* Ajusta el tamaño y el espacio de «inventario · entrada». */
 .inventory-entry-main .inventory-entry-grid {
    min-width: 1040px;
    table-layout: fixed;
  }
 .inventory-entry-main .inventory-entry-grid td:not([colspan]) input {
    width: 100%;
    max-width: 100%;
    margin: 0;
    box-sizing: border-box;
  }
 .inventory-entry-main .inventory-entry-grid .entry-code-matte {
    max-width: 100%;
  }
 .inventory-entry-main .inventory-entry-grid td:is([data-label="A ingresar"],[data-label="Costo unitario (L)"]) {
    padding-block: 8px;
  }
}
.entry-shared-supplier {
  position: relative;
  margin: 0;
  padding-block-start: 8px;
  min-width: 0;
  color: var(--entry-ink);
}
.entry-shared-supplier:focus-within {
  z-index: 150;
}
.entry-shared-toggle {
  display: flex!important;
  flex-direction: row!important;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-size: 13px;
}.entry-shared-toggle input[type=checkbox] {
  flex: none;
  width: 18px;
  height: 18px;
  min-height: 18px;
  margin: 0;
  accent-color: #ed142c;
  cursor: pointer;
}.entry-shared-select {
  display: grid;
  gap: 8px;
  max-width: 480px;
  margin-top: 14px;
  font-size: 13px;
}.entry-shared-select small {
  font-size: 11px;
  color: var(--entry-muted);
  line-height: 1.5;
}
.entry-preview-error {
  padding: 20px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--entry-muted);
}
/* Both columns end together; preview follows the fields and supplier block. */
.entry-reception-fields {
  display: flex;
  flex-direction: column;
}
/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .entry-reception-fields .inventory-pack-grid {
  margin-top: 0;
  margin-bottom: 0;
}
.entry-invoice .entry-invoice-upload {
  gap: 8px;
}
.entry-attachment-formats {
  display: inline-block;
  font-size: 11px;
  font-weight: 400;
  color: var(--entry-muted);
  line-height: 1.4;
  white-space: nowrap;
}
/* Ajusta el tamaño y el espacio de «entrada · campos». */
.entry-shared-select > :deep(.supplier-combobox) {
  width:min(100%, 15.5rem);
  min-width:0;
}
.entry-document-preview {
  padding: 0;
  min-height: 0;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview {
  inset: 0;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:900px){/* Ajusta el tamaño y el espacio de «entrada · documento · vista previa». */ .entry-document-preview {
    height: 360px;
    min-height: 0;
  }}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (max-width:480px){/* Ajusta el tamaño y el espacio de «entrada · documento · vista previa». */ .entry-document-preview {
    height: 300px;
    min-height: 0;
  }}
.entry-shared-help {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--entry-ink);
  border-inline-start: 3px solid #e89a18;
  padding-inline-start: 7px;
  font-weight: 600;
}
.entry-shared-toggle input[type=checkbox]:disabled {
  cursor: not-allowed;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada · proveedor». */
.entry-shared-slot {
  display:grid;
  grid-template-rows:auto minmax(2.5em,auto);
  font-size:12px;
}
.entry-shared-select {
  grid-row:1;
  opacity:1;
  transform:translateY(0);
  transition:opacity 280ms ease, transform 280ms ease, visibility 0s;
}
.entry-shared-select.is-hidden {
  visibility:hidden;
  opacity:0;
  transform:translateY(-8px);
  transition-delay:0s,0s,280ms;
}
.entry-shared-slot .entry-shared-help {
  grid-row: 2;
}
@media (prefers-reduced-motion:reduce) {
  .entry-shared-select, .entry-shared-select.is-hidden {
    transition: none;
    transform: none;
  }
}
.entry-shared-select.is-disabled {
  color: var(--entry-muted);
}
.entry-shared-select.is-disabled :deep(input:disabled) {
  background: var(--entry-cell-alt,#f1f3f6);
  color: var(--entry-muted,#66758b);
  cursor: not-allowed;
  opacity: 1;
}
.entry-shared-select.is-disabled :deep(.supplier-combobox) {
  opacity: .65;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (min-width:901px){/* Ajusta el aspecto de «inventario · entrada». */ .inventory-entry-main .entry-document-preview .entry-invoice-preview {
    top: var(--preview-start,0px);
  }}
.inventory-entry-main .entry-document-preview .entry-invoice-preview.is-portrait {
  right: auto;
  width: var(--portrait-preview-width);
  max-width: 100%;
  justify-self: start;
}
.inventory-entry-main .entry-document-preview .entry-invoice-preview.is-portrait .entry-preview-media {
  padding: 2px;
}
/* Compact receipt table keeps its headers on one line. */
.inventory-entry-main .inventory-entry-grid {
  min-width: 1320px;
}
.inventory-entry-main .inventory-entry-grid thead th {
  white-space: nowrap;
  padding-block: 10px;
}
.inventory-entry-main .inventory-entry-grid td:is([data-label="A ingresar"],[data-label="Costo unitario (L)"]) {
  padding-block: 6px;
}
.inventory-entry-main .inventory-entry-grid td[data-label="Vencimiento"] input {
  width: 100%;
  max-width: 108px;
  margin-inline: auto;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (min-width:901px){/* Ajusta el tamaño y el espacio de «inventario · entrada». */ .inventory-entry-main .entry-document-preview .entry-invoice-preview.is-portrait {
    left: 38px;
    max-width: calc(100% - 38px);
  }}
/* Align editable data to the left; keep row numbers and computed totals centered. */
.inventory-entry-main .inventory-entry-grid thead th {
  text-align: left;
}
.inventory-entry-main .inventory-entry-grid thead th:first-child,
.inventory-entry-main .inventory-entry-grid tbody>tr>td:first-child:not([colspan]) {
  text-align: center;
}
.inventory-entry-main .inventory-entry-grid td input {
  text-align: left!important;
}
.inventory-entry-main .inventory-entry-grid .entry-incoming input:placeholder-shown {
  text-align: center !important;
}
.inventory-entry-main .inventory-entry-grid tbody>tr>td:is(:nth-child(4),:nth-child(6),:nth-child(8)) {
  text-align: center;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (min-width:901px){
 /* Ajusta el tamaño y el espacio de «inventario · entrada». */
 .inventory-entry-main .inventory-entry-grid {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    table-layout: fixed;
  }
 .inventory-entry-main .inventory-entry-grid thead th {
    font-size: clamp(10px,.8cqi,11px);
    padding-inline: 4px;
  }
 .inventory-entry-main .inventory-entry-grid td[data-label="Nombre del producto"] input {
    max-width: 150px;
  }
 .inventory-entry-main .inventory-entry-grid td[data-label="Vencimiento"] input {
    max-width: 100px;
  }
}
.inventory-entry-main .inventory-entry-grid .entry-portioned-row .entry-portion-content {
  display: block;
  font-size: 9px;
  line-height: 1.2;
  margin-top: 2px;
  white-space: nowrap;
}
.inventory-entry-main .inventory-entry-grid .entry-portioned-row .entry-stock-warning {
  font-size: 9px;
  line-height: 1.1;
  margin-top: 2px;
}
.inventory-entry-main .inventory-entry-grid .entry-portioned-row td {
  padding-block: 5px;
}
.inventory-entry-main .inventory-entry-grid .entry-portioned-row td[data-label="Observaciones"] input {
  width: 100%;
  max-width: 100%;
  padding-inline: 5px;
}
.inventory-entry-main .inventory-entry-grid .entry-portioned-row :deep(.supplier-combobox input) {
  width: 100%;
  max-width: 100%;
  padding-left: 5px!important;
  padding-right: 22px!important;
}
</style>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-review{
  display:none;
  width:100%;
  table-layout:fixed;
  border-collapse:collapse;
  font-size:13px;
}
.entry-compact-capture .entry-desktop-only {
  display: none!important;
}
.entry-compact-capture .receipt-mobile-review {
  display: table;
}
/* Ajusta el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-review :is(th,td){
  padding:9px 4px;
  text-align:center;
  border-bottom:1px solid var(--entry-lines);
  overflow-wrap:anywhere;
}
.receipt-mobile-review tbody tr:last-child > * {
  border-bottom: 0;
}
.receipt-mobile-review thead th {
  font-size: 12px;
}
.receipt-mobile-review thead th:first-child {
  width: 1.25rem;
}
.receipt-mobile-review thead th:nth-child(3) {
  width: 18%;
}
.receipt-mobile-review thead th:nth-child(4) {
  width: 24%;
}
.receipt-mobile-review thead th:last-child {
  width: 25%;
}
.receipt-mobile-review tfoot :is(th,td) {
  border-top: 1px solid var(--entry-lines);
  border-bottom: 0;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */
.entry-review-money {
  display: inline-block;
  width: min(100%,6rem);
  text-align: start;
  font-variant-numeric: tabular-nums;
}
.receipt-mobile-review .entry-review-unit-cost {
  padding-inline: 6px 1px;
  font-size: clamp(11px, 3.2vw, 12px);
  font-variant-numeric: tabular-nums;
}
.entry-review-unit-cost > span {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Ajusta el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-review tfoot td {
  padding-inline: 8px;
}
.entry-review-compact-total{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:8px;
  font-size:clamp(12px,3.7vw,16px);
}
.entry-review-compact-total .entry-review-count {
  font-size: inherit;
  text-align: start;
}
.entry-review-compact-total strong{
  display:flex;
  align-items:baseline;
  gap:10px;
  flex:none;
  white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:600px),(max-width:900px) and (max-height:500px){
   /* Ajusta el tamaño y el espacio de «inventario · entrada». */
   .inventory-entry-main .entry-page-heading {
    margin-bottom: 14px;
    column-gap: 8px;
  }
  .entry-page-heading .entry-back-link {
    padding-inline: 9px;
    font-size: 12px;
  }
  .entry-page-heading p {
    grid-column: 1 / -1;
  }
  /* Ajusta el tamaño y el espacio de «inventario · entrada». */
  .inventory-entry-main .inventory-storage-heading {
    margin-bottom: 8px;
  }
  .inventory-entry-main .inventory-storage-heading h2 {
    font-size: 18px;
  }
  .inventory-entry-main .entry-reception-description{
    margin:6px 0 12px;
    font-size:15px;
    line-height:1.4;
    overflow-wrap:anywhere;
  }
  /* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada». */
  .entry-load-summary{
    grid-template-columns:minmax(0,1fr) minmax(0,.88fr) minmax(0,1.25fr);
    align-items:stretch;
    gap:8px;
    padding:8px 12px;
  }
  .entry-load-summary>div{
    display:grid;
    grid-template-rows:20px auto;
    align-content:start;
    gap:6px;
    min-width:0;
    text-align:start;
  }
  .entry-load-summary>div+div {
    padding-inline-start: 8px;
  }
  .entry-load-summary>div>svg {
    width: 20px;
    height: 20px;
  }
  .entry-load-summary>.entry-summary-heading{
    grid-template-rows:minmax(0,1fr) auto;
  }
  .entry-load-summary>.entry-summary-heading>svg{
    width:min(100%,44px);
    height:100%;
    max-height:44px;
  }
  .entry-load-summary>div>div {
    min-width: 0;
  }
  .entry-load-summary h3,.entry-load-summary span{
    display:block;
    min-height:2.4em;
    font-size:12px;
    line-height:1.2;
    overflow-wrap:anywhere;
  }
  /* Ajusta la posición y la distribución de «entrada». */
  .entry-summary-heading p {
    display: none;
  }
  .entry-load-summary strong{
    font-size:clamp(14px,4vw,18px);
    line-height:1.2;
    overflow-wrap:anywhere;
  }
  .entry-load-summary small {
    font-size: 11px;
  }
  .entry-load-summary .entry-summary-amount{
    margin:0;
    justify-content:stretch;
    text-align:start;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width:600px), (max-width:900px) and (max-height:500px),
       (pointer:coarse) and (orientation:portrait) and (max-width:800px) {
  /* Ajusta el tamaño y el espacio de «inventario · entrada». */
  .inventory-entry-main .entry-page-heading .entry-load-title{
    font-size:clamp(17px,calc(8cqi - 1px),36px);
    line-height:1.15;
    gap:6px;
  }
}
 .entry-reception-layout > .entry-shared-supplier {
  grid-column: 1;
  margin: 0;
  min-width: 0;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container entry-form (min-width:901px){
  /* Ajusta el aspecto de «entrada». */
  .entry-reception-layout > .entry-document-preview {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
</style>

<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table {
  --entry-table-border: var(--border-color, var(--border, #d9e3f1));
  --entry-table-inset: clamp(10px, 2cqi, 18px);
  --entry-title-red: #d91028;
  min-width: 0;
  margin-block: 20px;
  padding: 0 var(--entry-table-inset) var(--entry-table-inset);
  border: 1px solid var(--entry-title-red);
  border-radius: 18px;
  color: var(--text-primary, inherit);
}
.entry-capture-table .inventory-list-title {
  margin: 0 calc(-1 * var(--entry-table-inset)) 2px;
  --entry-title-line-height: 1.25em;
  line-height: var(--entry-title-line-height);
  padding-inline: var(--entry-table-inset);
  padding-block: calc(0.75 * var(--entry-table-inset) - 0.125 * var(--entry-title-line-height));
  border-radius: 17px 17px 0 0;
  background: var(--entry-title-red);
  color: #fff;
}
.entry-capture-table .inventory-entry-scroll {
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «entrada». */
.entry-duplicate-warning {
  color: #c8102e;
  font-weight: 700;
}
.entry-capture-table .inventory-entry-grid :is(th, td:not(.inventory-entry-error)) {
  border: 0;
  border-bottom: 1px solid var(--entry-table-border);
  background: transparent;
  color: inherit;
  line-height: 1.35;
}
.entry-capture-table .inventory-entry-grid tbody > tr:last-child > td {
  border-bottom: 0;
}
.entry-capture-table .inventory-entry-grid thead th {
  font-weight: 700;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media screen and (min-width: 601px) and (min-height: 501px),
       screen and (min-width: 901px) and (hover: hover) and (pointer: fine) {
  /* Ajusta el tamaño y el espacio de «inventario · entrada». */
  .inventory-entry-main :is(.entry-reception-description, .entry-shared-toggle, .entry-shared-select),
  .inventory-entry-main .inventory-pack-grid :is(label, input, textarea),
  .inventory-entry-main .entry-header-date :deep(.calendario-entrada),
  .inventory-entry-main .entry-shared-select :deep(input) {
    font-size: 15px;
  }

  .inventory-entry-main :is(.entry-file-button, .entry-file-name, .entry-load-summary p, .entry-load-summary span, .entry-shared-select small),
  .inventory-entry-main .entry-header-date :deep(small) {
    font-size: 13px;
  }

  /* The table already scrolls on narrow layouts. Its colgroup stays fixed. */
  .inventory-entry-main .inventory-entry-scroll {
    container: receipt-grid / inline-size;
  }
  .inventory-entry-main .inventory-entry-grid thead th {
    font-size: clamp(10px, 1.04cqi, 14px);
    line-height: 1.35;
    padding: 9px 4px;
    white-space: normal;
  }
  .inventory-entry-main .inventory-entry-grid thead th:is(:nth-child(1), :nth-child(2), :nth-child(5), :nth-child(9), :nth-child(12)) {
    font-size: clamp(11px, 1.3cqi, 14px);
  }

  .inventory-entry-main .inventory-entry-grid :is(td, input:not([type=checkbox])) {
    font-size: 13px;
  }
  .inventory-entry-main .inventory-entry-grid :deep(.supplier-combobox input) {
    font-size: 13px;
  }
  .inventory-entry-main .inventory-entry-grid input[type=date] {
    font-size: 11px;
  }
  /* Ajusta el tamaño y el espacio de «inventario · entrada». */
  .inventory-entry-main .inventory-entry-grid .entry-row-actions .entry-insert-row {
    font-size: 12px;
  }

  /* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
  @container entry-form (max-width: 900px) {
    /* Ajusta el tamaño y el espacio de «inventario · entrada». */
    .inventory-entry-main .inventory-entry-grid thead th:nth-child(n) {
      font-size: 13px;
    }
  }
}
</style>

<style scoped>
/* Ajusta el aspecto de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-scroll {
  scrollbar-gutter: auto;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid {
  --entry-field-height: 33.858px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  table-layout: fixed;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid :is(th, td) {
  min-width: 0;
  padding-inline: clamp(2px, .4cqi, 6px);
  overflow-wrap: anywhere;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid :is(input, select) {
  min-width: 0;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Nombre del producto"] input {
  max-width: 100%;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid thead th:nth-child(n) {
  font-size: clamp(11px, 1cqi, 16px);
  padding-block: 6px 8px;
  white-space: nowrap;
  overflow-wrap: normal;
}
.entry-capture-table .inventory-entry-grid thead th.entry-header-emphasis:nth-child(n) {
  font-size: clamp(13px, 1.25cqi, 18px);
  line-height: 1.3;
}
.entry-capture-table .inventory-entry-grid .entry-header-line {
  display: block;
  white-space: nowrap;
}
/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:not([colspan]),
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:not([colspan]) :is(input, select),
.entry-capture-table.entry-desktop-header .entry-product-label {
  font-size: clamp(15px, 1.35cqi, 18px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:not([colspan]) > input,
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-unit-field > input {
  height: var(--entry-field-height);
  min-height: var(--entry-field-height);
  padding-block: 5px;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Vencimiento"] input {
  width: 90%;
  max-width: 145px;
  display: block;
  margin-inline: 0;
  padding-inline: 4px;
  font-size: clamp(11px, 1cqi, 13px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] {
  --entry-supplier-font-size: clamp(15px, 1.25cqi, 17px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] :deep(.supplier-combobox > input) {
  font-size: var(--entry-supplier-font-size);
  min-height: var(--entry-field-height);
  padding-inline: 10px 28px !important;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-actions .entry-detail-button {
  box-sizing: border-box;
  max-width: 100%;
  height: var(--entry-field-height);
  min-height: var(--entry-field-height);
  padding: 3px 6px;
  line-height: 1.2;
  font-size: 14px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · escritorio». */
.entry-desktop-header .inventory-entry-grid .entry-inline-value:not(.entry-unit-field) {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid thead th:nth-child(n) {
  text-align: left;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid thead th.entry-header-field:nth-child(n) {
  text-align: left;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid tbody > tr > td:not([colspan]) {
  vertical-align: top;
  padding-block: 8px;
  text-align: center;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-unit-field > strong,
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-line-total,
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-index {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-height: var(--entry-field-height);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td.entry-row-number {
  padding-top: 8px;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-actions .entry-detail-button {
  margin-inline: 0;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-delete-row + .entry-insert-row {
  margin-block-start: 4px;
}
/* Ajusta el aspecto de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid thead th:last-child {
  text-align: center;
}
.inventory-entry-main .inventory-entry-grid .entry-unit-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
  text-align: center;
}
.inventory-entry-main .inventory-entry-grid .entry-unit-field > input {
  width: 100%;
  max-width: 100%;
  margin: 0;
  padding-inline: 5px;
  font-variant-numeric: tabular-nums;
}
.inventory-entry-main .inventory-entry-grid .entry-unit-field > span {
  font-size: 11px;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.inventory-entry-main .inventory-entry-grid .entry-unit-field > strong {
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · escritorio». */
.entry-desktop-header .entry-product-search {
  display: grid;
  min-width: 0;
}
.entry-desktop-header .entry-product-search:has(.entry-product-label) {
  min-height: var(--entry-field-height);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-product-search input {
  height: var(--entry-field-height);
  min-height: var(--entry-field-height);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-product-search:has(.entry-product-label) input {
  position: absolute;
  inset: 0;
  height: 100%;
}
/* Ajusta el tamaño y el espacio de «entrada · producto · etiqueta». */
.entry-product-label {
  z-index: 1;
  align-self: center;
  min-width: 0;
  padding: 4px 8px;
  font-size: clamp(15px, 1.35cqi, 18px);
  line-height: 1.3;
  text-align: left;
  overflow-wrap: anywhere;
  pointer-events: none;
}
.entry-desktop-header .inventory-entry-grid .entry-product-search:has(.entry-product-label) input:not(:focus) {
  color: transparent !important;
}
.entry-product-search:focus-within .entry-product-label {
  visibility: hidden;
}

/* Keep balance values and their units together without moving the column headings. */
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:is([data-label="Inventario actual"], [data-label="Inventario nuevo"]) .entry-unit-field {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: 5px;
  min-height: var(--entry-field-height);
  padding-inline-start: clamp(8px, 1.3cqi, 19px);
  box-sizing: border-box;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:is([data-label="Inventario actual"], [data-label="Inventario nuevo"]) .entry-unit-field > strong {
  min-height: 0;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td:is([data-label="Inventario actual"], [data-label="Inventario nuevo"]) .entry-unit-field > span {
  font-size: 0.85em;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-line-total {
  padding-inline-start: clamp(8px, 1.3cqi, 19px);
  box-sizing: border-box;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="A ingresar"] .entry-unit-field {
  width: 100%;
  grid-template-columns: minmax(0, 85fr) minmax(0, 15fr);
  column-gap: 7.5px;
  align-items: center;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Costo unitario (L)"] .entry-unit-field {
  width: 100%;
  grid-template-columns: minmax(0, 80fr) minmax(0, 20fr);
  column-gap: 7.5px;
  align-items: center;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] :deep(.supplier-value) {
  white-space: nowrap;
  overflow-wrap: normal;
  font-size: clamp(13px, 1.1cqi, 16px);
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field > span {
  text-align: left;
  white-space: nowrap;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Inventario actual"] .entry-stock-warning {
  display: block;
  text-align: left;
  margin-inline: 0;
  padding-inline: 0;
}

.entry-product-menu[popover] {
  margin: 0;
  inset: auto;
}
.entry-capture-table.entry-desktop-header .entry-product-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-unit-field > strong,
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-line-total {
  white-space: nowrap;
  overflow: hidden;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] :deep(.supplier-value) {
  overflow: hidden;
}

/* Anchor the desktop list directly to its field, without viewport offsets. */
.entry-capture-table.entry-desktop-header .inventory-entry-scroll {
  overflow: visible;
}
.entry-capture-table.entry-desktop-header .entry-product-search {
  position: relative;
  width: 100%;
}
.entry-capture-table.entry-desktop-header .entry-product-menu {
  position: absolute;
  inset: calc(100% + 4px) auto auto 0;
  width: 100%;
  max-height: 260px;
  margin: 0;
  z-index: 30;
  overflow-x: hidden;
  overflow-y: auto;
}
/* Ajusta el aspecto de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .entry-product-menu button {
  white-space: normal;
  overflow-wrap: anywhere;
}

.entry-capture-table.entry-desktop-header .entry-product-menu button:first-child {
  white-space: nowrap;
  font-size: clamp(11px, 1.03cqi, 15px);
  padding-inline: 6px;
}

/* Notes occupy reserved space, so stock status never changes the row height. */
.entry-capture-table.entry-desktop-header .inventory-entry-grid tbody > tr > td:not([colspan]) {
  box-sizing: border-box;
  height: calc(var(--entry-field-height) + 28px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid tbody > tr > td[data-label="Inventario actual"]:not([colspan]) {
  position: relative !important;
}
.entry-capture-table.entry-desktop-header .entry-stock-notes {
  position: absolute;
  top: calc(8px + var(--entry-field-height) - 1px);
  inset-inline: clamp(2px, .4cqi, 6px);
  text-align: left;
}
.entry-capture-table.entry-desktop-header .entry-stock-notes :is(.entry-stock-warning, .entry-portion-content) {
  margin-top: 0;
  line-height: 1.2;
}

.entry-capture-table.entry-desktop-header {
  padding-bottom: 8px;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid thead th[aria-label="Inventario nuevo"],
.entry-capture-table.entry-desktop-header .inventory-entry-grid tbody > tr > td[data-label="Inventario nuevo"] {
  padding-inline-start: clamp(10px, 1cqi, 16px);
}

/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] :deep(.supplier-combobox > input:placeholder-shown) {
  font-size: clamp(11px, 1cqi, 14px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid td[data-label="Proveedor"] :deep(.supplier-combobox > input::placeholder) {
  opacity: 1;
  color: var(--entry-muted);
}

.entry-capture-table.entry-desktop-header .entry-row-action-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-action-buttons .entry-insert-row {
  flex: 1 1 auto;
  min-width: 0;
  padding-inline: 3px;
  font-size: clamp(11px, .9cqi, 13px);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-action-buttons .entry-delete-row {
  flex: 0 0 24px;
  width: 24px;
  padding-inline: 2px;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-row-action-buttons .entry-delete-row:only-child {
  margin-inline: auto;
}

/* Compact labels apply only to portioned rows; bulk intake keeps its layout. */
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="Inventario actual"], [data-label="Inventario nuevo"]) .entry-unit-field {
  flex-wrap: nowrap;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field {
  grid-template-columns: minmax(0, 1fr) max-content;
}
/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-unit-field > span {
  white-space: nowrap;
  font-size: 11px;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field {
  position: relative;
  display: block;
  width: 80%;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field > input {
  width: 100%;
  padding-inline: 4px;
  font-size: clamp(13px, 1.15cqi, 16px);
  font-variant-numeric: tabular-nums;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field > span {
  position: absolute;
  left: calc(100% + 7.5px);
  top: 50%;
  transform: translateY(-50%);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-stock-notes {
  padding-inline-start: clamp(8px, 1.3cqi, 19px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-stock-notes :is(.entry-portion-content, .entry-stock-warning) {
  font-size: 12px;
  line-height: 1.2;
  text-align: left;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field {
  width: clamp(52px, 5.4cqi, 72px);
  max-width: 100%;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td[data-label="Inventario nuevo"] .entry-unit-field,
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-line-total {
  padding-inline-start: 0;
}
/* Ajusta el tamaño y el espacio de «entrada · mesa». */
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="Inventario actual"], [data-label="Inventario nuevo"]) .entry-unit-field {
  font-size: clamp(13px, 1.15cqi, 16px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-unit-field > strong {
  flex-shrink: 0;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-line-total {
  font-size: clamp(11px, 1.1cqi, 15px);
  font-variant-numeric: tabular-nums;
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-stock-notes {
  top: calc(8px + var(--entry-field-height) - 5px);
}
.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row .entry-stock-notes :is(.entry-portion-content, .entry-stock-warning) {
  font-size: 9px;
}
.entry-capture-table.entry-desktop-header.entry-has-portions .inventory-entry-grid thead th[aria-label="Inventario actual"] {
  padding-inline-start: calc(clamp(2px, .4cqi, 6px) + clamp(8px, 1.3cqi, 19px));
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field > span {
  position: static;
  display: block;
  transform: none;
  margin-top: 3px;
  text-align: center;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-portioned-row td:is([data-label="A ingresar"], [data-label="Costo unitario (L)"]) .entry-unit-field > input {
  text-align: center !important;
}

/* Ajusta la posición y la distribución de «entrada · mesa». */
.entry-capture-table .inventory-entry-grid .entry-inline-input {
  position: relative;
}
.entry-capture-table .inventory-entry-grid .entry-date-field {
  position: relative;
  display: block;
}
.entry-capture-table .inventory-entry-grid .entry-edit-tip {
  position: absolute;
  bottom: calc(100% + 7px);
  left: calc(100% - 12px);
  right: auto;
  z-index: 45;
  width: max-content;
  max-width: min(210px, 70vw);
  margin: 0;
  padding: 6px 8px;
  border: 1px solid #e6848f;
  border-radius: 7px;
  background: var(--entry-control, #fff);
  color: var(--entry-ink, #26364e);
  box-shadow: 0 4px 14px #0002;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-align: left;
  white-space: normal;
  pointer-events: none;
}
/* Ajusta la posición y la distribución, los colores y bordes de «entrada». */
.entry-edit-tip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 7px;
  border: 5px solid transparent;
  border-top-color: #e6848f;
}
.entry-capture-table input[aria-invalid=true] {
  border-color: #cf233b;
}

.entry-capture-table.entry-desktop-header .inventory-entry-grid .entry-date-field > input {
  height: var(--entry-field-height);
  min-height: var(--entry-field-height);
}

/* Ajusta el tamaño y el espacio de «inventario · entrada». */
.inventory-entry-main .entry-field-title,
.inventory-entry-main .entry-header-date :deep(> span:first-child) {
  font-weight: 700;
}
.inventory-entry-main .inventory-pack-grid .entry-header-location > input {
  font-weight: 700;
  font-size: clamp(17px, 1.6cqi, 21px);
}
.inventory-entry-main .entry-file-picker .entry-file-button {
  background: #e0e4eb;
}
:global(html[data-theme="dark"] .inventory-entry-main .entry-file-picker) {
  background:#252b39;
  border-color:#465166;
  color:#c4cee0;
}
:global(html[data-theme="dark"] .inventory-entry-main .entry-file-picker .entry-file-button) {
  background:#404b60;
  color:#f0f4fc;
  box-shadow:inset 0 0 0 1px #59667d;
}
:global(html[data-theme="dark"] .inventory-entry-main .entry-file-picker:hover .entry-file-button) {
  background:#4a5870;
}
:global(html[data-theme="dark"] .inventory-entry-main .entry-file-picker .entry-file-name) {
  color:#c4cee0;
}

</style>

<style scoped>
/* Solo tipografía de tablet: conserva columnas, alturas, padding y separación. */
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media screen and (min-width:600px) and (min-height:600px) and (pointer:coarse) {
 /* Ajusta el tamaño y el espacio de «inventario · entrada». */
 .inventory-entry-main .entry-reception-description,
 .inventory-entry-main .entry-shared-toggle,
 .inventory-entry-main .entry-shared-select,
 .inventory-entry-main .inventory-pack-grid :is(label,input,textarea),
 .inventory-entry-main .entry-header-date :deep(.calendario-entrada),
 .inventory-entry-main .entry-shared-select :deep(input) {
  font-size:16px;
 }
 .inventory-entry-main .entry-field-title,
 .inventory-entry-main .entry-header-date :deep(> span:first-child) {
  font-size:15px;
 }
 .inventory-entry-main :is(.entry-file-button,.entry-file-name,.entry-shared-help),
 .inventory-entry-main .entry-page-heading > p,
 .inventory-entry-main .entry-header-date :deep(small) {
  font-size:14px;
 }
 .inventory-entry-main .inventory-storage-heading h2 {
  font-size:19px;
 }
 .inventory-entry-main .inventory-entry-grid thead th:nth-child(n) {
  font-size:14px;
 }
 .inventory-entry-main .inventory-entry-grid :is(td,input:not([type=checkbox])),
 .inventory-entry-main .inventory-entry-grid :deep(.supplier-combobox input) {
  font-size:14px;
 }
}
</style>

<style scoped>
/* Ajusta el tamaño y el espacio de «entrada · ventana». */
.entry-success-dialog.entry-ended-dialog {
 box-sizing:border-box;
 width:min(420px,calc(100vw - 32px));
 padding:22px 24px;
 border-radius:14px;
}
.entry-ended-dialog h2 {
 margin:0 0 10px;
 font-size:22px;
 line-height:1.25;
}
.entry-ended-dialog p {
 margin:0;
 font-size:15px;
 line-height:1.5;
}
/* Ajusta el tamaño y el espacio de «entrada · ventana». */
.entry-success-dialog.entry-ended-dialog > .inventory-primary-button {
 margin-top:18px;
 min-height:44px;
 padding:9px 24px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px) {
 /* Ajusta el tamaño y el espacio de «entrada · ventana». */
 .entry-success-dialog.entry-ended-dialog {
    padding: 20px;
  }
 .entry-ended-dialog h2 {
    font-size: 20px;
  }
}

.entry-product-menu {
  padding:4px;
  background:var(--entry-control);
  box-shadow:0 8px 22px #18253b33;
}
.entry-product-menu button {
  min-height:38px;
  padding:8px 10px;
  border-radius:6px;
}
.entry-product-menu button:first-child {
  margin-bottom:4px;
  border-bottom:1px solid var(--entry-lines);
}
.entry-product-menu button:focus-visible {
  outline-offset: -2px;
}
.entry-product-empty {
  margin: 0;
  padding: 10px;
  color: var(--entry-muted);
}

.entry-review-dialog {
  --review-tint:color-mix(in srgb, var(--entry-ink) 5%, var(--entry-control));
  --review-accent:#c91029;
  --review-total-ink:var(--review-accent);
  --review-total-background:color-mix(in srgb, var(--review-accent) 9%, var(--entry-control));
  background:var(--entry-control);
  border-color:var(--entry-lines);
}
:global(html[data-theme="dark"] .entry-review-dialog) {
  --review-total-ink:#d6e8ff;
  --review-total-background:#293549;
}
.entry-review-note :deep(svg) {
  width: 19px;
  height: 19px;
  flex: none;
}
.entry-review-info {
  margin-block-end:16px;
  border:1px solid var(--entry-lines);
  border-radius:12px;
  background:var(--entry-control);
}
.entry-review-info h3 {
  margin: 0;
  padding: 9px 14px;
  font-size: 1rem;
  background: var(--review-tint);
  border-radius: 11px 11px 0 0;
}
.entry-review-info-grid {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 12px;
  padding: 12px 14px;
}
.entry-review-info .entry-review-metadata {
  margin: 0;
  background: transparent;
  color: inherit;
  font-size: .875rem;
}
.entry-review-info .entry-review-metadata > div,
.inventory-entry-main:not(.entry-compact-capture) .entry-review-info .entry-review-metadata > div {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1.25fr);
  gap: 8px;
}
.entry-review-info .entry-review-metadata + .entry-review-metadata {
  border-inline-start: 1px solid var(--entry-lines);
  padding-inline-start: 12px;
}
.entry-review-table {
  min-width: 62rem;
  table-layout: auto;
}
.entry-review-table th {
  color: #fff;
  background: #cb0c26;
  white-space: nowrap;
  text-wrap: nowrap;
}
.entry-review-table td:is(:nth-child(2), :nth-child(n+4):nth-child(-n+8), :nth-child(10)) {
  white-space: nowrap;
  overflow-wrap: normal;
}
.entry-review-table tbody tr:nth-child(even) td {
  background: var(--review-tint);
}
.entry-review-total,
.receipt-mobile-review tfoot td {
  background:var(--review-total-background);
  color:var(--entry-ink);
}
.entry-review-summary .entry-review-count :deep(svg),
.entry-review-total strong,
.entry-review-compact-total strong {
  color: var(--review-total-ink);
}
.entry-review-note {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--review-tint);
}
@media (max-width:760px) {
  .entry-review-info-grid {
    grid-template-columns: minmax(0,1fr);
  }
  .entry-review-info .entry-review-metadata + .entry-review-metadata {
    border-inline-start: 0;
    border-block-start: 1px solid var(--entry-lines);
    padding: 10px 0 0;
  }
}
@media (max-width:420px) {
  .entry-review-heading h2 {
    font-size: 1.125rem;
  }
}
</style>
