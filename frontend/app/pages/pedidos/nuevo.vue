<script setup>
/* Este archivo reúne la creación de un pedido, desde el menú hasta la revisión. */
import {compositionChanges, compositionChangeRows} from '~/utils/orderComposition.js'
import { previewCategories, formatPreviewMoney as money } from '~/data/menuPreview'
import { orderChannels,branchLocalMinute,validateOrderDetails } from '~/data/orderFlowPreview'
import {previewTablesAt} from '~/data/tablesPreview'
import { operationUuid } from '~/utils/operationUuid'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','order-preview']})
/* Define el título que muestra el navegador. */
useHead({title:'Nuevo pedido | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const route=useRoute()
const androidTablet = useAndroidTablet()
const phoneViewport = useAndroidPhone()
const androidPhone = computed(() => phoneViewport.value && !androidTablet.value)
const compactMenu = computed(() => androidPhone.value || androidTablet.value)
const { hasPermission, canManageMenu } = usePermissions()

/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const search=ref('')
const category=ref('entradas')
const menuNameCollator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })
const menuProductsScroll=ref(null)
const categoryIndex = computed(() => previewCategories.findIndex(item => item.id === category.value))
useTabPanelMotion(categoryIndex, () => menuProductsScroll.value?.firstElementChild,
  (current, previous) => `translateX(${current > previous ? 32 : -32}px)`,
)

/* Selecciona los datos que corresponden a categoría. */
async function seleccionarCategoria(id) {
  if (category.value === id && !search.value) return;
  const productList = menuProductsScroll.value;
  const workspace = productList?.closest('.dashboard-workspace');
  const pageTop = window.scrollY;
  const workspaceTop = workspace?.scrollTop;
  const categoryChanged = category.value !== id;
  category.value = id;
  search.value = '';
  if (categoryChanged && !menuPending.value) void loadMenu();
  await nextTick();
  if (workspace?.scrollTop !== workspaceTop) workspace.scrollTo({
    top: workspaceTop,
    behavior: 'instant'
  });
  if (window.scrollY !== pageTop) window.scrollTo({
    top: pageTop,
    behavior: 'instant'
  });
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const optionsDialog=ref(null)
const cartDialog=ref(null)
const clearDialog=ref(null)
const cancelDialog=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const cancellingOrder=ref(false)
const cancelError=ref('')
const channelDialog=ref(null)
const pendingChannel=ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const cartList=ref(null)
const revealingProduct=ref(null)
const feedback=ref('')
const {menu,menuError,menuPending,loadMenu,productFor,lines,total,count,channel,step,details,accountId,configure,configureBatch,remove,clear,draftData,restoreDraft,draftOwner}=useOrderPreview()
const {data:tableCatalog,status:tableStatus,refresh:refreshTables}=useAsyncData(
  computed(()=>`pedido-mesas:${draftOwner.value}`),
  ()=> $fetch('/api/pedidos/mesas'),
  {server:false},
)
/* Mantiene al día los datos de pedido cuando cambia la información de la que dependen. */
const tableClock=ref(Date.now())
let tableRefresh
onMounted(()=>{
  tableRefresh=window.setInterval(()=>{
    if(channel.value!=='local'||step.value!==2)return
    tableClock.value=Date.now()
    if(tableCatalog.value?.tables!==null)void refreshTables({dedupe:'defer'})
  },5000)
})
onBeforeUnmount(()=>clearInterval(tableRefresh))
watch(step,()=>{
  tableClock.value=Date.now()
  if(channel.value==='local'&&step.value===2&&tableCatalog.value?.tables!==null)void refreshTables({dedupe:'defer'})
})
const orderTables=computed(()=>tableCatalog.value?.tables===null
  ? previewTablesAt(branchLocalMinute(timezone.value,new Date(tableClock.value)))
    .filter(table=>table.status!=='reserved')
    .map(table=>({...table,occupied:table.status==='occupied'}))
  : (tableCatalog.value?.tables??[]).filter(table=>table.status==='available'))
const usingPreviewTables=computed(()=>tableCatalog.value?.tables===null)
const usesHold=computed(()=>hasPermission('pedidos.enviar_cocina'))
const canDeclarePaid=computed(()=>usesHold.value && hasPermission('dashboard.finanzas.ver') && hasPermission('pedidos.ver_sucursal'))
const canSendSelectedChannel=computed(()=>channel.value==='local' || (canDeclarePaid.value && details.value[channel.value].paymentStatus==='paid'))
let holdId, holdQueue=Promise.resolve(), holdHeartbeat
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const holdError=ref('')

function updateHold(items, productId, recoverSelection){
  holdId??=operationUuid()
  const body={selection:holdId,lines:items.map(({productId,quantity,composition,optionIds})=>({
    productId,quantity,composition:composition?.map(({supplyId,portions})=>({supplyId,portions})),optionIds,
  })),productId,recoverSelection}
  const result=holdQueue.then(()=>{
    const {operation,revision,ready}=orderDraft
    const draft=ready.value && operation.value && revision.value
      ? {operation:operation.value,revision:revision.value}
      : undefined
    return $fetch('/api/pedidos/operativo/apartado',{
      method:'PUT',headers:{'X-FastRestaurant-Request':'1'},body:{...body,draft},
    })
  })
  holdQueue=result.catch(()=>{})
  return result
}

/* Prepara los datos de selección que usa esta operación. */
function reserveSelection(productId,quantity,id,unitIndex,composition,staged=[],recoverSelection){
  const proposed=lines.value.flatMap(line=>{
    if(line.id!==id)return [line]
    return unitIndex!==null&&line.quantity>1?[{...line,quantity:line.quantity-1}]:[]
  })
  proposed.push(...staged,{productId,quantity,composition})
  return updateHold(proposed,productId,recoverSelection)
}

/* Recupera los datos que corresponden a carrito. */
async function restoreCartHold(){
  if(!holdId)return
  try{await updateHold(usesHold.value?lines.value:[]);holdError.value=''}
  catch(error){holdError.value=error.data?.message||'No se pudo sincronizar el apartado. Se comprobará el inventario al continuar.'}
}

/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
  holdHeartbeat=setInterval(async ()=>{
    if(!usesHold.value||!holdId||kitchenSending.value||cancellingOrder.value)return
    await holdQueue
    try{
      const {confirmed}=await $fetch('/api/pedidos/operativo/apartado',{
        method:'PUT',headers:{'X-FastRestaurant-Request':'1'},body:{selection:holdId,renew:true},
      })
      if(!confirmed&&lines.value.some(line=>productFor(line.productId)?.ingredients?.length)){
        holdError.value='El apartado venció. El inventario se comprobará de nuevo antes de enviar.'
      }
    }catch{holdError.value='Se perdió la conexión con el apartado. El inventario se comprobará antes de enviar.'}
  },60000)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
  clearInterval(holdHeartbeat)
  if(holdId)void updateHold([]).catch(()=>{})
})
const endedOrderDialog=ref(null)
/* Recuperar un carrito vigente confirma su tipo para esta visita. */
const channelConfirmed = ref(false)
let enteringOrder = true
let restoringOrder=false
const orderDraft = useReceiptDraftSync({
  endpoint: '/api/pedidos/borradores',
  subject: 'pedido',
  location: () => 'actual',
  owner: draftOwner,
  getData: draftData,
  hasLocal: () => lines.value.length > 0,
  restore: recuperarBorrador,
  clearLocal: limpiarBorradorEnPantalla,
  onEnded: showEndedOrder,
})

async function recuperarBorrador(borrador) {
  restoringOrder = true
  channelDialog.value?.close()
  pendingChannel.value = ''
  restoreDraft(structuredClone(borrador.data))

  // Los borradores anteriores se ajustan a los límites del formulario actual.
  const datosDeSalon = details.value.local
  const maximoPersonas = 20
  const maximoCaracteresCliente = 70
  const nombreExcedeLimite = !accountId.value && datosDeSalon.customer.length > maximoCaracteresCliente
  const necesitaAjuste = datosDeSalon.people > maximoPersonas || nombreExcedeLimite
  if (necesitaAjuste) {
    datosDeSalon.people = Math.min(datosDeSalon.people, maximoPersonas)
    if (nombreExcedeLimite) {
      datosDeSalon.customer = datosDeSalon.customer.slice(0, maximoCaracteresCliente)
    }
  }

  if (lines.value.length) {
    channelConfirmed.value = true
    if (enteringOrder) {
      step.value = 1
    }
  }
  await nextTick()
  restoringOrder = false
  return necesitaAjuste
}

async function limpiarBorradorEnPantalla(resultado) {
  restoringOrder = true
  if (resultado.expired) {
    channelConfirmed.value = false
  }
  if (resultado.revision || lines.value.length) {
    clear()
  }
  await nextTick()
  restoringOrder = false
}

/* Guarda la última edición antes de cambiar de pantalla, incluso si acaba de agregarse un producto. */
onBeforeRouteLeave(async ()=>{
 await quickAddRequest
 await nextTick()
 if(orderDraft.blocked.value)return
 try{await orderDraft.flush()}
 catch{return /* Un fallo de guardado no bloquea la navegación. */}
 if(holdId){
  // Espera a que el apartado anterior se libere antes de volver a entrar al menú.
  try{await updateHold([]);holdId=undefined}
  catch{/* El carrito ya está guardado y puede recuperar su apartado si la conexión falló. */}
 }
})
/* Confirma las ediciones pendientes antes de que se revoque la sesión. */
async function saveBeforeLogout(){
 await quickAddRequest
 await nextTick()
 if(orderDraft.ended.value)return true
 if(orderDraft.blocked.value)return !lines.value.length
 try{await orderDraft.flush();return true}
 catch{return orderDraft.ended.value}
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const visibleDraftMessage = ref('')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(orderDraft.message, (message, _, onCleanup) => {
  visibleDraftMessage.value = message.startsWith('Guardando') || orderDraft.saveFailed.value || orderDraft.conflict.value ? '' : message
  if (message.startsWith('Borrador guardado.')) visibleDraftMessage.value = 'Borrador guardado'
  if (!import.meta.client || !visibleDraftMessage.value) return
  const timeout = setTimeout(() => { visibleDraftMessage.value = '' }, 3000)
  onCleanup(() => clearTimeout(timeout))
}, { immediate: true })
watch([lines,channel,step,details,menu],()=>{if(!restoringOrder)orderDraft.change()},{deep:true,flush:'post'})
const accountLinkError=ref('')
const attachingAccount = ref(typeof route.query.cuenta === 'string')
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(async ()=>{
 try{localStorage.removeItem('fastrestaurant:order-pending:'+draftOwner.value)}catch{/* El borrador vive en el servidor. */}
 await orderDraft.load()
 enteringOrder=false
 if(orderDraft.ready.value && lines.value.length)channelConfirmed.value=true
 else if(orderDraft.ready.value)solicitarCambioDeCanal(route.query.tipo)
 const requested=route.query.cuenta ?? accountId.value
 if(typeof requested!=='string')return
 attachingAccount.value = true
 try{
  const account=await $fetch(`/api/pedidos/cuentas/${encodeURIComponent(requested)}`)
  if(!account.canAdd)throw new Error('Tu acceso permite consultar esta cuenta.')
  if(lines.value.length&&accountId.value!==account.id)throw new Error('Tienes otro pedido abierto. Termínalo antes de agregar a esta cuenta.')
  if(!lines.value.length){
   channel.value='local'
   accountId.value=account.id
  }
  Object.assign(details.value.local,{customer:account.cliente_nombre??'',people:account.personas,tableId:Number(account.mesa)})
  if(step.value===2)step.value=3
 }catch(error){accountLinkError.value=error.data?.message||error.message}
 finally{attachingAccount.value=false}
})
/* Prepara los datos de pedido, actual que usa esta operación. */
async function ensureOrderCurrent(){
 try{await orderDraft.flush();return await orderDraft.checkCurrent()}
 catch(e){if(e.data?.code==='DRAFT_COMPLETED')orderDraft.markEnded();feedback.value=e.data?.message||e.message||'No se pudo comprobar el pedido.';kitchenError.value=feedback.value;return false}
}
/* Muestra los datos que corresponden a pedido. */
async function showEndedOrder(){
 restoringOrder=true
 kitchenDialog.value?.close();channelDialog.value?.close();cancelDialog.value?.close();clearDialog.value?.close()
 await nextTick()
 if(endedOrderDialog.value&&!endedOrderDialog.value.open)endedOrderDialog.value.showModal()
}
/* Completa los datos que corresponden a pedido. */
async function finishEndedOrder(){clear();endedOrderDialog.value?.close();await navigateTo('/dashboard')}
/* Abre los datos que corresponden a cocina. */
async function openKitchen(){
 if(!canSendSelectedChannel.value || attachingAccount.value || accountLinkError.value)return
 if(accountId.value && step.value===2){step.value=3;await nextTick()}
 if(!await ensureOrderCurrent())return
 kitchenError.value=''
 kitchenDialog.value.returnValue = ''
 kitchenDialog.value.showModal()
}
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const errors=ref({})
const stepError=ref('')
const kitchenDialog=ref(null)
const kitchenPreview=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const kitchenSending=ref(false)
const kitchenChecking=ref(false),stepChecking=ref(false)
const kitchenError=ref('')
const receiptPrintError=ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const receiptPrinting = ref(false)
const printDestination = ref('kitchen')
const pilotUnresolved=ref(false)
const pilotProduct=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const pilotStatus=ref('pending')
let pilotRequest
let operationalRequest
/* Comprueba los datos que corresponden a producto. */
const isPilotProduct=product=>Boolean(pilotProduct.value&&product?.name.trim().toLowerCase()===pilotProduct.value.name.toLowerCase())
/* Mantiene al día los datos de pedido cuando cambia la información de la que dependen. */
const isPilotOrder=computed(()=>!accountId.value&&!usesHold.value&&lines.value.some(line=>isPilotProduct(productFor(line.productId))))
const needsPilotStatus=computed(()=>!usesHold.value&&session.value?.usuario.identificador==='admin.prueba'&&pilotStatus.value!=='ready'&&
 lines.value.some(line=>productFor(line.productId)?.name.trim().toLowerCase()==='pollo guisado'))
async function loadPilot(){
 if(session.value?.usuario.identificador!=='admin.prueba')return
 try{
  const {product}=await $fetch('/api/pedidos/piloto/estado')
  if(session.value?.usuario.identificador!=='admin.prueba')return
  pilotProduct.value=product
  pilotStatus.value='ready'
 }catch{
  pilotStatus.value='error'
 }
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(loadPilot)
const collapsedProducts=ref(new Set())
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const selectedChannel=computed(()=>orderChannels.find(c=>c.id===channel.value))
const showOrderFlow = computed(() => !attachingAccount.value && (channelConfirmed.value || Boolean(accountId.value)))
/* Mantiene al día los datos de página cuando cambia la información de la que dependen. */
const pageTitle = computed(() => {
  if (!showOrderFlow.value) return 'Nuevo Pedido'
  if (step.value === 3) return `Revisar pedido - ${selectedChannel.value.label}`
  if (step.value === 2) return `Nuevo Pedido - ${selectedChannel.value.label}`
  return 'Nuevo Pedido'
})
const pageSubtitle=computed(()=>!showOrderFlow.value || step.value===1?'Selecciona los productos para agregar al pedido.':step.value===3?(usesHold.value?'Revisa los datos antes de enviar el pedido a cocina.':'Confirma todos los datos de tu vista previa.'):channel.value==='local'?'Agrega y confirma el pedido del cliente.':channel.value==='delivery'?'Completa los datos del pedido para entrega a domicilio.':'Completa los datos del pedido para retiro en el restaurante.')
const cartChangePending = ref(false)
const quickAddProductId = ref(null)
const quickAddError = ref(null)
let quickAddRequest
const showMobileCartSummary = computed(() => compactMenu.value && showOrderFlow.value && step.value === 1 && count.value > 0 && !cartChangePending.value)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(() => route.query.tipo, solicitarCambioDeCanal)

/* Solicita los datos que corresponden a canal. */
function solicitarCambioDeCanal(nextChannel) {
  if (accountId.value || !orderChannels.some(item => item.id === nextChannel)) return;
  if (nextChannel === channel.value) {
    channelConfirmed.value = true;
    return;
  }
  if (!lines.value.length) {
    channel.value = nextChannel;
    channelConfirmed.value = true;
    return;
  }
  pendingChannel.value = nextChannel;
  nextTick(() => {
    if (channelDialog.value && !channelDialog.value.open) channelDialog.value.showModal();
  });
}

/* Mantiene visible el tipo actual hasta que se confirme el cambio. */
function seleccionarCanalDelPedido(event) {
  const select = event.currentTarget;
  const nextChannel = select.value;
  select.value = channelConfirmed.value ? channel.value : '';
  solicitarCambioDeCanal(nextChannel);
}

/* Confirma los datos que corresponden a canal. */
function confirmarCambioDeCanal() {
  channel.value = pendingChannel.value;
  channelConfirmed.value = true;
  channelDialog.value.close();
  desplazarAlEncabezado();
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(channel,()=>{
  category.value='entradas'
  search.value=''
  errors.value={}
  void restoreCartHold()
})
watch(details,()=>{
  if(Object.keys(errors.value).length)errors.value=validateOrderDetails(channel.value,details.value,timezone.value,orderTables.value)
},{deep:true})
watch(()=>lines.value.length,value=>{if(!value)step.value=1})
const canReturnToReview=ref(false)
watch(step,current=>{
  if(current===1)canReturnToReview.value=false
  if(current===3)canReturnToReview.value=true
},{flush:'sync'})
function desplazarAlEncabezado() {
  nextTick(() => {
    const heading = document.querySelector('.new-order-heading h1');
    heading?.focus({
      preventScroll: true
    });
    heading?.closest('.dashboard-workspace')?.scrollTo({
      top: 0,
      behavior: 'instant'
    });
    window.scrollTo({
      top: 0,
      behavior: 'instant'
    });
  });
}
function goBack(target){step.value=accountId.value && target===2 ? 1 : target;errors.value={};stepError.value='';desplazarAlEncabezado()}
function navigateStep(target){
  if(stepChecking.value)return
  if(target<step.value)goBack(target)
  if(target===3 && step.value===2 && canReturnToReview.value)return nextStep()
}
async function nextStep(){
  if(stepChecking.value||attachingAccount.value||accountLinkError.value||!lines.value.length)return
  stepError.value=''
  if(step.value===2&&!accountId.value){
    if(channel.value==='local'&&(!tableCatalog.value||tableStatus.value==='error')){
      stepError.value='Espera a que carguen las mesas o vuelve a consultarlas.'
      return
    }
    errors.value=validateOrderDetails(channel.value,details.value,timezone.value,orderTables.value)
    if(Object.keys(errors.value).length){
      await nextTick()
      const first=document.querySelector('.order-details-form [aria-invalid="true"]') || document.getElementById('error-tableId')
      first?.focus({preventScroll:true})
      first?.scrollIntoView({block:'center',behavior:'instant'})
      return
    }
  }
  stepChecking.value=true
  try{
  if(step.value===1&&usesHold.value){
    try{await updateHold(lines.value);holdError.value=''}
    catch(error){holdError.value=error.data?.message||'No se pudo confirmar el apartado del carrito.';return}
  }
  if(!await ensureOrderCurrent()){
    stepError.value=orderDraft.conflict.value?'El pedido cambió. Carga la versión del servidor para continuar.':feedback.value||'No se pudo comprobar el pedido. Reintenta.'
    return
  }
  if(step.value===1)cartDialog.value?.close()
  step.value=step.value===1&&!accountId.value?2:3
  desplazarAlEncabezado()
  }finally{stepChecking.value=false}
}
function editDetails(id){if(accountId.value)return;step.value=2;errors.value={};nextTick(()=>{const field=document.getElementById(id);const disclosure=field?.closest('details');if(disclosure)disclosure.open=true;field?.focus();field?.scrollIntoView({block:'center'})})}
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
/* Mantiene al día los datos de activo, productos cuando cambia la información de la que dependen. */
const activeProducts = computed(() => menu.value.filter(product => product.active !== false)
  .sort((a, b) => menuNameCollator.compare(a.name, b.name)))
const categoryProducts = computed(() => activeProducts.value.filter(product =>
  category.value === 'todos' || product.category === category.value,
))
const menuQuery = computed(() => normalize(search.value.trim()))
const products = computed(() => {
  if (!menuQuery.value) return categoryProducts.value
  return activeProducts.value.filter(product =>
    normalize(product.name + ' ' + product.description).includes(menuQuery.value),
  )
})
/* Mantiene al día los datos de categorías cuando cambia la información de la que dependen. */
const highlightedCategories = computed(() => new Set(
  menuQuery.value ? products.value.map(product => product.category) : [category.value],
))
/* Prepara los datos de selección, opción que usa esta operación. */
const selectedOptionLabels=line=>productFor(line.productId).options.filter(o=>line.optionIds.includes(o.id)).map(o=>o.label+(o.price?` (+ ${money(o.price)})`:''))
/* Prepara los datos de línea, opción que usa esta operación. */
const lineOptionLabels=line=>[...selectedOptionLabels(line),...compositionChanges(productFor(line.productId).ingredients,line.composition)]
/* Mantiene al día los datos de pedido, productos cuando cambia la información de la que dependen. */
const orderProducts = computed(() => {
  const groups = new Map()
  for (const line of lines.value) {
    if (!groups.has(line.productId)) {
      groups.set(line.productId, { product: productFor(line.productId), units: [], subtotal: 0 })
    }
    const group = groups.get(line.productId)
    const changes = lineOptionLabels(line)
    const changeRows = [
      ...selectedOptionLabels(line).map(label => ({ label })),
      ...compositionChangeRows(group.product.ingredients, line.composition),
    ]
    for (let index = 0; index < line.quantity; index++) {
      group.units.push({ line, index, changes, changeRows })
    }
    group.subtotal += line.unitPrice * line.quantity
  }
  return [...groups.values()]
})
/* Confirma los datos que corresponden a cocina, vista previa. */
async function confirmKitchenPreview() {
  if (!canSendSelectedChannel.value || accountLinkError.value || kitchenPreview.value || kitchenSending.value || kitchenChecking.value || !lines.value.length) return
  kitchenChecking.value=true
  receiptPrintError.value=''
  printDestination.value = 'kitchen'
  try{
  if(!operationalRequest&&!await ensureOrderCurrent())return
  if(needsPilotStatus.value){
    await loadPilot()
    if(needsPilotStatus.value){
      kitchenError.value='No se pudo consultar el estado del envío real. Reintenta.'
      return
    }
    if(kitchenPreview.value || kitchenSending.value || !kitchenDialog.value?.open)return
  }

  const data = details.value[channel.value]
  const table = orderTables.value.find(item => item.id === data.tableId)
  const summary = {
    business: session.value.empresa,
    date: new Intl.DateTimeFormat('es-HN', {
      dateStyle: 'short', timeStyle: 'short', timeZone: timezone.value,
    }).format(new Date()),
    channel: selectedChannel.value.label,
    customer: (data.customer || data.receiver || '').trim() || 'Sin nombre de cliente',
    destination: (table && [table.name,table.locationName].filter(Boolean).join(' · ')) || (channel.value === 'local' ? `Mesa ${data.tableId}` : channel.value === 'delivery' ? [data.address,data.city].filter(Boolean).join(', ') : 'Retiro en restaurante'),
    ...(table?.locationName ? {tableNumber:table.number,tableLocation:table.locationName} : {}),
    destinationLabel: channel.value === 'local' ? 'Mesa' : channel.value === 'pickup' ? 'Retiro' : 'Entrega',
    people: data.people,
    schedule: channel.value !== 'local'
      ? data.timing === 'scheduled' ? data.scheduledAt.replace('T', ' · ') : 'Lo antes posible'
      : '',
    attendedBy: session.value.usuario.nombre,
    customerNotes: data.customerNotes,
    instructions: data.instructions,
    count: count.value,
    total: total.value,
    groups: orderProducts.value.map(group => ({
      id: group.product.id,
      name: group.product.name,
      subtotal: group.subtotal,
      units: group.units.map(unit => ({
        options: unit.changes.join('\n'),
        changes: unit.changeRows,
        notes: unit.line.notes,
      })),
    })),
  }
  if(usesHold.value || accountId.value){
    kitchenSending.value=true
    kitchenError.value=''
    try{
      await holdQueue
      holdId??=operationUuid()
      operationalRequest??={operation:orderDraft.operation.value,revision:orderDraft.revision.value,selection:holdId}
      const result=await $fetch('/api/pedidos/operativo/enviar',{
        method:'POST',headers:{'X-FastRestaurant-Request':'1'},
        body:operationalRequest,
      })
      holdId=undefined
      operationalRequest=undefined
      pilotUnresolved.value=false
      holdError.value=''
      orderDraft.completed()
      kitchenPreview.value={...summary,number:result.number,folio:result.folio,operation:result.operation,accountId:result.accountId,printQueued:result.printQueued,repeated:result.repeated,real:true}
    }catch(error){
      const status=error.response?.status
      pilotUnresolved.value=!status||status>=500
      if(!pilotUnresolved.value)operationalRequest=undefined
      kitchenError.value=error.data?.message||'No se pudo confirmar el envío. Reintenta el mismo pedido.'
    }
    finally{kitchenSending.value=false}
  }else if(isPilotOrder.value){
    if(channel.value!=='local'||data.tableId!==1||lines.value.some(line=>
      !isPilotProduct(productFor(line.productId))||line.composition!=null||line.optionIds.length||line.unitPrice!==pilotProduct.value.price)){
      kitchenError.value='El envío real admite únicamente Pollo guisado para Mesa 1, al precio del piloto y sin extras.'
      return
    }
    const body={table:1,product:pilotProduct.value.id,quantity:count.value,people:data.people,
      customer:(data.customer||'').trim(),
      notes:[data.customerNotes,data.instructions,...lines.value.map(line=>line.notes)].filter(Boolean).join('\n')}
    const fingerprint=JSON.stringify(body)
    if(pilotRequest?.fingerprint!==fingerprint)pilotRequest={fingerprint,operation:orderDraft.operation.value}
    kitchenError.value=''
    kitchenSending.value=true
    try{
      const result=await $fetch('/api/pedidos/piloto/enviar',{
        method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...body,operation:pilotRequest.operation,draftVersion:orderDraft.revision.value},
      })
      if(result.repeated){orderDraft.markEnded();return}
      orderDraft.completed()
      kitchenPreview.value={...summary,number:result.number,folio:result.folio,operation:result.operation,printQueued:result.printQueued,repeated:result.repeated,real:true}
      pilotRequest=null
      pilotUnresolved.value=false
    }catch(error){
      const status=error.response?.status
      if(status===409){try{await orderDraft.checkCurrent()}catch{};if(orderDraft.ended.value)return}
      pilotUnresolved.value=!status||status>=500
      kitchenError.value=error.data?.message||'No se pudo confirmar la respuesta. Reintenta el mismo envío.'
    }finally{
      kitchenSending.value=false
    }
  }else{
    kitchenSending.value=true;kitchenError.value=''
    try{
      const result=await $fetch('/api/pedidos/borradores/actual/finalizar',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{revision:orderDraft.revision.value,operation:orderDraft.operation.value}})
      orderDraft.completed();kitchenPreview.value={...summary,number:result.number,folio:result.folio,operation:result.operation,printQueued:result.printQueued,repeated:result.repeated}
    }catch(error){
      if(error.data?.code==='DRAFT_COMPLETED')orderDraft.markEnded()
      else{try{await orderDraft.checkCurrent()}catch{};kitchenError.value=error.data?.message||'No se pudo finalizar la vista previa. Reintenta.'}
    }finally{kitchenSending.value=false}
  }
  await nextTick()
  const confirmedOrder = kitchenPreview.value
  if (confirmedOrder && kitchenDialog.value?.open) {
    document.getElementById('send-kitchen-title')?.focus()
  }
  }finally{kitchenChecking.value=false}
}

/* Prepara para imprimir los datos que corresponden a cocina, pedido. */
async function printConfirmedKitchenOrder() {
  const order = kitchenPreview.value
  if (!order || receiptPrinting.value) return
  receiptPrinting.value = true
  receiptPrintError.value = ''
  try {
    await $fetch('/api/pedidos/comandas/imprimir', {
      method: 'POST',
      headers: { 'X-FastRestaurant-Request': '1' },
      body: { operation: order.operation, destination: printDestination.value, key: operationUuid() },
    })
    if (kitchenPreview.value === order) order.printQueued = true
  } catch (error) {
    if (kitchenPreview.value === order) {
      receiptPrintError.value = error.data?.message || 'No se pudo confirmar la solicitud de impresión. Revisa la cola antes de repetirla.'
    }
  } finally {
    receiptPrinting.value = false
  }
}

/* Cierra los datos que corresponden a cocina. */
async function closeKitchenResult(){
 if(!kitchenPreview.value || orderDraft.ended.value)return
 const newOrder=kitchenDialog.value?.returnValue==='new-order'
 kitchenPreview.value=null
 restoringOrder=true;collapsedProducts.value.clear();clear();await nextTick();restoringOrder=false
 if(!newOrder){await navigateTo('/dashboard',{replace:true});return}
 if(route.query.cuenta)await navigateTo('/pedidos/nuevo',{replace:true})
 await orderDraft.load()
}
/* Un platillo pasa al carrito cuando el servidor confirma el borrador. */
async function saveCartChange(apply){
  if(orderDraft.blocked.value)return false
  const previous=draftData()
  if(!apply())return false
  cartChangePending.value=true
  orderDraft.change()
  try{await orderDraft.flush();return true}
  catch(error){
    restoringOrder=true
    if(previous)restoreDraft(previous)
    else {
      const selectedChannel=channel.value
      const selectedAccount=accountId.value
      const previousDetails=JSON.parse(JSON.stringify(details.value))
      clear()
      channel.value=selectedChannel
      accountId.value=selectedAccount
      Object.assign(details.value,previousDetails)
    }
    await nextTick()
    restoringOrder=false
    throw error
  } finally {
    cartChangePending.value=false
  }
}
/* Guarda los datos que corresponden a selección. */
async function saveSelection(selection) {
  const { productId, quantity, optionIds, notes, id, unitIndex, composition, extraPrices } = selection
  if (!await saveCartChange(() => configure(productId, quantity, optionIds, notes, id, unitIndex, composition, extraPrices))) return false
  if (usesHold.value) void loadMenu()
  feedback.value = id === null ? 'Producto agregado al carrito.' : 'Producto actualizado.'
  if (id === null) void revealCartProduct(productId)
  return true
}

function abrirFichaProducto(product, event) {
  if (quickAddProductId.value !== null) return;
  const trigger = event.currentTarget.querySelector('.product-photo-button');
  optionsDialog.value?.open(product, null, null, null, trigger, false);
}

function avisoDeExistencias(producto) {
  const unidadesDisponibles = producto.lowStockUnits
  if (producto.outOfStock || producto.stockStatus === 'out_of_stock' || unidadesDisponibles === 0) {
    return 'Sin stock'
  }
  if (producto.stockStatus === 'incomplete') {
    return 'Faltan ingredientes'
  }
  if (unidadesDisponibles === 1) {
    return 'Queda 1 unidad'
  }
  if (unidadesDisponibles > 1 && unidadesDisponibles < 5) {
    return `Quedan ${unidadesDisponibles} unidades`
  }
  return ''
}

function addFromMenu(product) {
  if (quickAddRequest || orderDraft.blocked.value || cartChangePending.value) return
  quickAddProductId.value = product.id
  quickAddError.value = null
  quickAddRequest = addDefaultUnit(product).finally(() => {
    quickAddRequest = undefined
    quickAddProductId.value = null
  })
}

async function addDefaultUnit(product) {
  let holdAttempted = false
  try {
    if (lines.value.length >= 100) throw new Error('El carrito ya alcanzó el límite de productos.')
    if (product.active === false || product.outOfStock || product.stockStatus === 'out_of_stock') {
      throw new Error('Este producto no está disponible.')
    }
    if (product.stockStatus === 'incomplete') {
      throw new Error('Faltan ingredientes para la receta original. Toca la tarjeta para revisar las opciones.')
    }
    if (usesHold.value) {
      holdAttempted = true
      const hold = await reserveSelection(product.id, 1, null, null, null)
      if (!hold.confirmed) throw new Error('No se pudo confirmar la disponibilidad del producto.')
    }
    const added = await saveSelection({
      productId:product.id, quantity:1, optionIds:[], notes:'', id:null, unitIndex:null, composition:null,
    })
    if (!added) throw new Error('No se pudo agregar el producto. Revisa el pedido e inténtalo de nuevo.')
  } catch (error) {
    quickAddError.value = {
      productId:product.id,
      message:error.data?.message || error.message || 'No se pudo agregar el producto.',
    }
    if (holdAttempted) await restoreCartHold()
  }
}
/* Guarda los datos que corresponden a lote. */
async function saveDishBatch(selections) {
  if (!await saveCartChange(() => configureBatch(selections))) return false
  if (usesHold.value) void loadMenu()
  feedback.value = selections.length === 1 ? 'Platillo agregado al carrito.' : `${selections.length} platillos agregados al carrito.`
  void revealCartProduct(selections[0].productId)
  return true
}
/* Prepara los datos de carrito, producto que usa esta operación. */
async function revealCartProduct(productId) {
  revealingProduct.value = productId
  collapsedProducts.value.delete(productId)
  await nextTick()
  const list = cartList.value
  const group = document.getElementById('cart-product-' + productId)
  revealingProduct.value = null
  if (!cartDialog.value?.open || !list || !group || list.scrollHeight <= list.clientHeight) return

  const top = group.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
  const bottom = top + group.offsetHeight
  const target = group.offsetHeight > list.clientHeight ? bottom - list.clientHeight : top
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  list.scrollTo({ top: target, behavior: reducedMotion ? 'instant' : 'smooth' })
}
/* Quita los datos que corresponden a selección. */
function removeSelection(selection) {
  if (remove(selection.id, selection.unitIndex)) {
    void restoreCartHold()
    feedback.value = 'Unidad retirada del pedido.'
    nextTick(() => document.getElementById('current-order-title')?.focus())
  }
}
/* Solicita los datos que corresponden a pedido. */
function requestOrderCancellation(){
  cancelError.value=''
  cancelDialog.value?.showModal()
}
/* Cancela los datos que corresponden a pedido. */
async function cancelOrder(returnToNewOrder = false){
  if(cancellingOrder.value)return
  const linkedAccount = accountId.value
  cancellingOrder.value=true
  cancelError.value=''
  try{
    await orderDraft.flush()
    const operation=orderDraft.operation.value
    if(holdId){
      await holdQueue
      await $fetch('/api/pedidos/operativo/descartar',{
        method:'POST',headers:{'X-FastRestaurant-Request':'1'},
        body:{revision:orderDraft.revision.value,operation,selection:holdId},
      })
      holdId=undefined
    }else if(operation){
      await $fetch('/api/pedidos/borradores/actual',{
        method:'PUT',
        headers:{'X-FastRestaurant-Request':'1'},
        body:{revision:orderDraft.revision.value,operation,data:null},
      })
    }
    orderDraft.completed()
    clear()
    if(returnToNewOrder){
      clearDialog.value?.close()
      cartDialog.value?.close()
      channelConfirmed.value=false
      collapsedProducts.value.clear()
      search.value=''
      category.value='entradas'
      feedback.value=''
      holdError.value=''
      stepError.value=''
      accountLinkError.value=''
      if(route.query.cuenta || route.query.tipo)await navigateTo('/pedidos/nuevo',{replace:true})
      await orderDraft.load()
      return
    }
    cancelDialog.value?.close()
    await navigateTo(linkedAccount ? { path:'/pedidos/activos', query:{ cuenta:linkedAccount } } : '/dashboard', { replace:true })
  }catch(error){
    if(error.data?.code==='DRAFT_COMPLETED'){
      orderDraft.markEnded()
    }else{
      cancelError.value=error.data?.message||'No se pudo confirmar la cancelación. Reintenta.'
    }
  }finally{
    cancellingOrder.value=false
  }
}
</script>
<template>
  <!-- Usa el componente EstructuraSistema para la creación de un pedido, desde el menú hasta la revisión. -->
  <EstructuraSistema v-if="session" :show-search="false" view="nuevo" :before-logout="saveBeforeLogout">
    <p v-if="showOrderFlow && menuError" role="alert" class="inventory-validation-banner">{{ menuError }} <button type="button" @click="loadMenu">Reintentar</button></p>
    <main class="new-order-main" :class="{ 'local-client-step': step === 2 && channel === 'local', 'new-order-scroll-step': step !== 1, 'new-order-android-phone': androidPhone, 'new-order-android-tablet': androidTablet, 'new-order-compact-menu': compactMenu, 'has-mobile-cart-summary': showMobileCartSummary }">
      <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
      <header class="new-order-heading" :class="{ 'new-order-menu-heading': !showOrderFlow || step === 1, 'linked-order-heading': accountId && !accountLinkError && !attachingAccount }">
        <div class="order-heading-copy">
          <div class="order-title-line">
            <h1 tabindex="-1">{{ pageTitle }}</h1>
            <div class="order-draft-notice" role="status">
              <span v-if="orderDraft.saveFailed.value || orderDraft.conflict.value">{{ orderDraft.message.value }}</span>
              <button v-if="(!orderDraft.ready.value && !orderDraft.loading.value) || orderDraft.conflict.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
              <Transition name="order-draft-notification">
                <span v-if="visibleDraftMessage">{{ visibleDraftMessage }}</span>
              </Transition>
            </div>
          </div>
          <p v-if="!compactMenu || step !== 1">{{ pageSubtitle }}</p>
          <div v-if="accountId && !accountLinkError && !attachingAccount" class="linked-account-row">
            <div class="linked-account-heading" role="status">
              <IconoAplicacion name="table" />
              <div><span>Agregando consumo a la cuenta</span><strong>Mesa {{ details.local.tableId }} · {{ details.local.customer.trim() || 'Consumidor final' }}</strong></div>
            </div>
            <!-- Botón de esta sección. Solicita los datos que corresponden a pedido. -->
            <button type="button" class="secondary-button menu-settings-button linked-account-cancel" :disabled="orderDraft.blocked.value || kitchenSending || stepChecking" aria-haspopup="dialog" @click="requestOrderCancellation">
              <IconoAplicacion name="close" />
              <span>Cancelar nuevo pedido</span>
            </button>
          </div>
        </div>
        <!-- Selector del tipo de pedido. Si el carrito tiene productos, pide confirmar el cambio. -->
        <label v-if="(!showOrderFlow || step === 1) && !accountId && !attachingAccount" class="order-channel-select">
          <span>Tipo de pedido</span>
          <span class="order-channel-field">
            <select :value="channelConfirmed ? channel : ''" :disabled="orderDraft.blocked.value || quickAddProductId !== null" @change="seleccionarCanalDelPedido">
              <option value="" disabled :hidden="compactMenu">Selecciona el tipo de pedido</option>
              <option v-for="item in orderChannels" :key="item.id" :value="item.id">{{ item.label }}</option>
            </select>
            <IconoAplicacion name="chevron" />
          </span>
        </label>
        <div v-if="showOrderFlow" class="order-heading-actions">
          <!-- Botón de esta sección. Prepara los datos de carrito, ventana que usa esta operación. -->
          <button v-if="step === 1" type="button" class="secondary-button menu-settings-button order-cart-button" :disabled="orderDraft.blocked.value || attachingAccount || quickAddProductId !== null" :aria-label="compactMenu ? `Ver carrito, ${count} ${count === 1 ? 'producto' : 'productos'}` : undefined" aria-haspopup="dialog" aria-controls="order-cart-dialog" @click="cartDialog.showModal()">
            <IconoAplicacion name="cart" aria-hidden="true" />
            <span v-if="!compactMenu">Carrito<span v-if="count" class="cart-count">{{ count }}</span></span>
          </button>
          <!-- Botón «Cerrar y descartar pedido». Solicita los datos que corresponden a pedido. -->
          <button v-if="step !== 1 && !accountId" type="button" class="icon-button close-new-order" :disabled="orderDraft.blocked.value || kitchenSending" aria-label="Cerrar y descartar pedido" @click="requestOrderCancellation">
            <IconoAplicacion name="close" />
          </button>
        </div>
      </header>

      <p v-if="accountLinkError" class="inventory-validation-banner" role="alert">{{ accountLinkError }} <NuxtLink to="/pedidos/nuevo">Ir al pedido abierto</NuxtLink></p>
      <p v-if="showOrderFlow && feedback && step!==1" role="status">{{ feedback }}</p>
      <p v-if="showOrderFlow && holdError" class="inventory-validation-banner" role="alert">{{ holdError }}</p>
      <div v-if="showOrderFlow" :inert="step === 1 && orderDraft.blocked.value" class="order-draft-content">
      <!-- Usa el componente PasosPedido para la creación de un pedido, desde el menú hasta la revisión. -->
      <PasosPedido
        v-if="!androidPhone && !(androidTablet && step === 1)"
        :step="accountId && step === 2 ? 3 : step"
        :details-label="selectedChannel.details"
        :skip-details="Boolean(accountId || attachingAccount)"
        :can-return-to-review="canReturnToReview"
        :busy="stepChecking"
        @navigate="navigateStep"
      />
      <div v-if="step===1" class="order-layout">
        <p class="sr-only" role="status">{{ feedback }}</p>
        <!-- Agrupa la parte de la pantalla llamada «Menú de productos». -->
        <section class="menu-section" aria-label="Menú de productos">
          <div class="menu-toolbar">
            <div class="menu-categories" role="group" aria-label="Categorías del menú">
              <!-- Botón de esta sección. Selecciona los datos que corresponden a categoría. -->
              <button v-for="item in previewCategories" :key="item.id" type="button" :class="{active: highlightedCategories.has(item.id), 'menu-category-extras': item.id === 'extras'}" :aria-pressed="highlightedCategories.has(item.id)" @click="seleccionarCategoria(item.id)">
                <IconoAplicacion v-if="!compactMenu" :name="item.icon" aria-hidden="true" /><span>{{ item.name }}</span>
              </button>
            </div>
            <label class="menu-search">
              <IconoAplicacion name="search" />
              <!-- Campo «Buscar en el menú». Recibe el dato que se usa en esta sección. -->
              <input v-model="search" type="search" maxlength="100" placeholder="Buscar en el menú…" aria-label="Buscar en el menú">
            </label>
          </div>
          <div ref="menuProductsScroll" class="menu-products-scroll" role="region" aria-label="Productos del menú">
            <div v-if="products.length" class="product-grid">
              <article v-for="product in products" :key="product.id" class="product-card" @click="abrirFichaProducto(product, $event)">
                <!-- Botón de esta sección. Prepara los datos de opciones, ventana que usa esta operación. -->
                <button class="product-photo-button" :aria-label="`Personalizar ${product.name}`" :disabled="quickAddProductId !== null"
                  :aria-describedby="(compactMenu ? avisoDeExistencias(product) : product.stockStatus === 'incomplete') ? `menu-stock-${product.id}` : undefined"
                  @click.stop="optionsDialog.open(product,null,null,null,$event.currentTarget,$event.detail === 0)">
                  <!-- Usa el componente FotoProductoMenu para la creación de un pedido, desde el menú hasta la revisión. -->
                  <FotoProductoMenu :product="product" />
                  <span v-if="compactMenu && avisoDeExistencias(product)" :id="`menu-stock-${product.id}`" class="mobile-stock-notice">{{ avisoDeExistencias(product) }}</span>
                  <span v-else-if="!compactMenu && product.stockStatus === 'incomplete'" :id="`menu-stock-${product.id}`" class="menu-stock-badge menu-stock-incomplete">
                    <IconoAplicacion name="warning" aria-hidden="true" />
                    <span>Ingredientes incompletos</span>
                  </span>
                </button>
                <div class="product-card-copy">
                  <h2>
                    <span class="product-card-name">{{ product.name }}</span>
                    <span v-if="!compactMenu && product.stockStatus !== 'incomplete' && avisoDeExistencias(product)" class="menu-stock-badge">{{ avisoDeExistencias(product) }}</span>
                  </h2>
                  <p v-if="!compactMenu">{{ product.description }}</p>
                  <strong class="product-price">{{ money(product.price) }}</strong>
                  <!-- Botón de esta sección. Prepara los datos de opciones, ventana que usa esta operación. -->
                  <button type="button" class="add-product-button"
                    :aria-label="`Agregar una unidad de ${product.name}`"
                    :aria-busy="quickAddProductId === product.id" :disabled="quickAddProductId !== null"
                    @click.stop="addFromMenu(product)">
                    <IconoAplicacion name="plus" />
                  </button>
                </div>
                <p v-if="quickAddError?.productId === product.id" class="quick-add-error" role="alert">{{ quickAddError.message }}</p>
              </article>
            </div>
            <div v-else-if="menuPending" class="menu-empty" role="status"><p>Cargando menú…</p></div>
            <div v-else-if="!menuError" class="menu-empty">
              <IconoAplicacion name="search" />
              <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
              <template v-if="!menuQuery">
                <h2 class="menu-empty-category-title">No hay platillos disponibles en esta categoría</h2>
                <!-- Botón «Ingresar platillos». Alterna los datos que corresponden a menú, configuración. -->
                <NuxtLink v-if="canManageMenu" class="text-button menu-empty-create" :to="{ path: '/pedidos/recetas', query: { nuevo: category } }">Ingresar platillos</NuxtLink>
              </template>
              <template v-else>
                <h2>No encontramos productos</h2>
                <p>Prueba con otro nombre o una palabra de la descripción.</p>
                <!-- Botón «Limpiar búsqueda». Permite usar esta acción con el ratón o el teclado. -->
                <button type="button" class="text-button" @click="search = ''">Limpiar búsqueda</button>
              </template>
            </div>
          </div>
        </section>
        <Teleport v-if="compactMenu" to="body">
          <Transition name="mobile-cart-summary">
            <aside v-if="showMobileCartSummary" class="mobile-cart-summary" :class="{ 'tablet-cart-summary': androidTablet }" aria-label="Resumen del carrito">
              <div role="status" aria-live="polite">
                <span>{{ count }} {{ count === 1 ? 'producto' : 'productos' }}</span>
                <strong>{{ money(total) }}</strong>
              </div>
              <button type="button" class="primary-button" :disabled="orderDraft.blocked.value || quickAddProductId !== null" aria-haspopup="dialog" aria-controls="order-cart-dialog" @click="cartDialog.showModal()">Ver carrito</button>
            </aside>
          </Transition>
        </Teleport>
        <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
        <dialog id="order-cart-dialog" ref="cartDialog" class="current-order order-cart-dialog" aria-labelledby="current-order-title">
          <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
          <header class="cart-heading">
            <h2 id="current-order-title" tabindex="-1" autofocus>Pedido Actual</h2>
            <button type="button" class="icon-button cart-close" aria-label="Cerrar carrito" @click="cartDialog.close()"><IconoAplicacion name="close" /></button>
          </header>
          <p v-if="holdError || stepError" class="flow-validation-banner" role="alert">{{ holdError || stepError }}</p>
          <p class="sr-only" role="status">{{ feedback }}</p>
          <div v-if="!lines.length" class="empty-cart"><span><IconoAplicacion name="bag" /></span><h3>Tu pedido empieza aquí</h3><p>Agrega productos del menú y personalízalos a tu gusto.</p></div>
          <ul v-else ref="cartList" class="cart-lines" tabindex="0" aria-label="Productos del pedido actual">
            <li v-for="group in orderProducts" :id="'cart-product-' + group.product.id" :key="group.product.id" class="cart-line">
              <div class="cart-group" :class="{ 'is-collapsed': collapsedProducts.has(group.product.id), 'is-revealing': revealingProduct === group.product.id }">
                <div class="cart-thumbnail" aria-hidden="true"><FotoProductoMenu :product="group.product" /></div>
                <div class="cart-item-header">
                  <!-- Botón de esta sección. Prepara los datos de productos que usa esta operación. -->
                  <button type="button" class="cart-group-heading"
                    :aria-expanded="!collapsedProducts.has(group.product.id)"
                    :aria-controls="'cart-units-' + group.product.id"
                    @click="collapsedProducts.has(group.product.id) ? collapsedProducts.delete(group.product.id) : collapsedProducts.add(group.product.id)">
                    <span class="cart-group-name">{{ group.product.name }} <IconoAplicacion name="chevron" class="cart-group-chevron" aria-hidden="true" /></span>
                    <strong>{{ money(group.subtotal) }}</strong>
                  </button>
                  <div class="cart-item-quantity">
                    <!-- Botón de esta sección. Quita los datos que corresponden a selección. -->
                    <button v-if="group.units.length === 1" type="button" :aria-label="`Retirar ${group.product.name}`" :disabled="orderDraft.blocked.value || stepChecking" @click="removeSelection({ id: group.units[0].line.id, unitIndex: group.units[0].index })"><IconoAplicacion name="trash" /></button>
                    <span :aria-label="`${group.units.length} unidades`">{{ group.units.length }}</span>
                    <!-- Botón de esta sección. Prepara los datos de opciones, ventana que usa esta operación. -->
                    <button type="button" aria-haspopup="dialog" :aria-label="`Agregar otra unidad de ${group.product.name}`" :disabled="orderDraft.blocked.value || stepChecking || group.product.active === false || lines.length >= 100" @click="optionsDialog.open(group.product, null, null, null, $event.currentTarget)"><IconoAplicacion name="plus" /></button>
                  </div>
                </div>
                <div :id="'cart-units-' + group.product.id" class="cart-group-detail" :inert="collapsedProducts.has(group.product.id)">
                  <div class="cart-group-detail-inner">
                    <p v-if="group.units.some(unit => unit.changeRows.length)" class="cart-changes-title">Cambios</p>
                    <ul class="cart-unit-list">
                      <li v-for="(unit, index) in group.units" :key="`${unit.line.id}-${unit.index}`" class="cart-unit">
                        <div class="cart-unit-copy">
                          <div v-if="group.units.length > 1" class="cart-unit-heading">
                            <span>Unidad {{ index + 1 }}</span>
                            <strong>{{ money(unit.line.unitPrice) }}</strong>
                          </div>
                          <ul v-if="unit.changeRows.length" class="cart-line-options cart-change-list" aria-label="Cambios">
                            <li v-for="(change, changeIndex) in unit.changeRows" :key="changeIndex">
                              <span v-if="change.label">{{ change.label }}</span>
                              <div v-else class="cart-substitution">
                                <span>{{ change.from }}</span>
                                <span class="cart-substitution-arrow" aria-hidden="true">⟶</span>
                                <span class="sr-only">se reemplaza por</span>
                                <strong>{{ change.to }}<template v-if="change.quantity > 1"> ({{ change.quantity }} porciones)</template></strong>
                              </div>
                            </li>
                          </ul>
                          <p v-if="unit.line.notes" class="cart-line-options">Nota: {{ unit.line.notes }}</p>
                        </div>
                        <div class="cart-unit-actions">
                          <!-- Botón «Editar». Prepara los datos de opciones, ventana que usa esta operación. -->
                          <button
                            class="edit-line"
                            :disabled="orderDraft.blocked.value || stepChecking"
                            :aria-label="`Editar unidad ${index + 1} de ${group.product.name}`"
                            @click="optionsDialog.open(group.product, unit.line, unit.index, index + 1,$event.currentTarget)"
                          >Editar</button>
                          <!-- Botón «Retirar». Quita los datos que corresponden a selección. -->
                          <button v-if="group.units.length > 1" type="button" class="edit-line cart-unit-remove" :disabled="orderDraft.blocked.value || stepChecking" :aria-label="`Retirar unidad ${index + 1} de ${group.product.name}`" @click="removeSelection({ id: unit.line.id, unitIndex: unit.index })">Retirar</button>
                        </div>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </li>
          </ul>
          <div class="cart-summary">
            <div class="cart-total">
              <span class="cart-product-count">{{ count }} {{ count === 1 ? 'producto' : 'productos' }}</span>
              <span>Total del pedido</span>
              <strong>{{ money(total) }}</strong>
            </div>
            <div class="cart-actions">
              <button type="button" class="secondary-button cart-delete-order" :disabled="orderDraft.blocked.value || stepChecking || !lines.length" @click="cancelError = ''; clearDialog.showModal()">
                <IconoAplicacion v-if="!androidPhone" name="trash" />{{ androidPhone ? 'Eliminar Pedido' : 'Eliminar pedido' }}
              </button>
              <button class="primary-button" :disabled="orderDraft.blocked.value || stepChecking || !lines.length" @click="nextStep">{{ androidPhone ? 'Continuar' : 'Siguiente' }} <IconoAplicacion name="arrow" /></button>
            </div>
          </div>
        </dialog>
      </div>
      <template v-else-if="step===2 && !accountId">
        <p v-if="Object.keys(errors).length" class="flow-validation-banner" role="alert">Revisa los campos indicados para continuar.</p>
        <fieldset class="new-order-details-fields" :disabled="orderDraft.blocked.value || stepChecking">
          <!-- Usa el componente DatosCanalPedido para la creación de un pedido, desde el menú hasta la revisión. -->
          <DatosCanalPedido :can-declare-paid="canDeclarePaid" :channel="channel" :details="details" :account-linked="Boolean(accountId)" :errors="errors" :timezone="timezone" :tables="orderTables" :locations="tableCatalog?.locations" :preview="usingPreviewTables" :table-status="tableCatalog && tableStatus !== 'error' ? 'success' : tableStatus" @retry-tables="refreshTables()" />
        </fieldset>
        <p v-if="stepError" class="flow-validation-banner" role="alert">{{ stepError }}</p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="flow-navigation">
          <!-- Botón «Atrás». Permite usar esta acción con el ratón o el teclado. -->
          <button type="button" class="secondary-button" :disabled="stepChecking" @click="goBack(1)">Atrás</button>
          <!-- Botón «Cargar versión del servidor». Prepara los datos de pedido, borrador que usa esta operación. -->
          <button v-if="orderDraft.blocked.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
          <button v-else type="button" class="primary-button" :disabled="stepChecking" @click="nextStep">{{ stepChecking?'Comprobando…':'Siguiente' }} <IconoAplicacion name="arrow" /></button>
        </footer>
      </template>
      <template v-else>
        <!-- Usa el componente RevisionPedido para la creación de un pedido, desde el menú hasta la revisión. -->
        <RevisionPedido :can-declare-paid="canDeclarePaid" :groups="orderProducts" :channel="channel" :details="details" :total="total" :count="count" :attended-by="session.usuario.nombre" :timezone="timezone" :tables="orderTables" :account-linked="Boolean(accountId)" @edit="editDetails" @menu="goBack(1)" />
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="flow-navigation kitchen-navigation">
          <!-- Botón «Atrás». Permite usar esta acción con el ratón o el teclado. -->
          <button class="secondary-button" @click="goBack(2)">Atrás</button>
          <!-- Botón «Cargar versión del servidor». Prepara los datos de pedido, borrador que usa esta operación. -->
          <button v-if="orderDraft.blocked.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
          <button v-else class="primary-button" :disabled="!canSendSelectedChannel" :aria-describedby="!canSendSelectedChannel ? 'order-payment-required' : undefined" @click="openKitchen">
            <IconoAplicacion name="service-bell" />Enviar a cocina
          </button>
        </footer>
        <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
        <dialog ref="kitchenDialog" class="cart-confirm-dialog kitchen-confirm-dialog" aria-labelledby="send-kitchen-title" @cancel="(kitchenSending || pilotUnresolved) && $event.preventDefault()" @close="closeKitchenResult">
          <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
          <template v-if="kitchenPreview">
            <!-- Usa el componente ResultadoEnvioPedido para la creación de un pedido, desde el menú hasta la revisión. -->
            <ResultadoEnvioPedido :order="kitchenPreview" v-model:destination="printDestination" @close="kitchenDialog.close()">
              <template #actions="{ pdfUrl }">
                <p v-if="receiptPrintError" class="kitchen-print-error" role="alert">{{ receiptPrintError }}</p>
                <p v-else-if="kitchenPreview.printQueued" class="kitchen-print-error" role="status">Comanda en cola de impresión.</p>
                <p v-else-if="!kitchenPreview.repeated" class="kitchen-print-error" role="status">La comanda quedó guardada. Configura la estación de impresión y usa Imprimir comanda.</p>
                <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
                <footer class="kitchen-result-actions">
                  <a v-if="pdfUrl" class="secondary-button dispatch-download" :href="pdfUrl" :download="`comanda-${kitchenPreview.folio || kitchenPreview.number}.pdf`">Descargar PDF</a>
                  <!-- Botón «Imprimir comanda ·». Prepara para imprimir los datos que corresponden a cocina, pedido. -->
                  <button type="button" class="primary-button dispatch-print" :disabled="receiptPrinting" @click="printConfirmedKitchenOrder">Imprimir comanda · {{ printDestination === 'reception' ? 'Recepción' : 'Cocina' }}</button>
                  <!-- Botón «Nuevo pedido». Prepara los datos de cocina, ventana que usa esta operación. -->
                  <button type="button" class="secondary-button dispatch-new" @click="kitchenDialog.close('new-order')">Nuevo pedido</button>
                </footer>
              </template>
            </ResultadoEnvioPedido>
          </template>
          <template v-else>
            <h2 id="send-kitchen-title">{{ usesHold || isPilotOrder || needsPilotStatus ? '¿Confirmar envío a cocina?' : '¿Desea confirmar el envío de prueba?' }}</h2>
            <p v-if="usesHold">Al confirmar, se registrará la comanda, se descontarán los insumos y se enviará la comanda a la cola de impresión si la impresora está configurada.</p>
            <p v-else-if="isPilotOrder">Se registrará el pedido y se rebajarán las porciones de Freezer cocina.</p>
            <p v-else-if="needsPilotStatus">El sistema verificará si el envío real está habilitado.</p>
            <p v-else>Podrá revisar el resumen del pedido y las comandas de cocina y recepción en vista previa.</p>
            <p v-if="kitchenError" role="alert">{{ kitchenError }}</p>
            <p v-if="pilotUnresolved">Reintenta este mismo envío para recuperar su resultado.</p>
            <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
            <footer>
              <!-- Botón «Volver al pedido». Prepara los datos de cocina, ventana que usa esta operación. -->
              <button class="secondary-button kitchen-back-button" :disabled="kitchenSending || pilotUnresolved" autofocus @click="kitchenDialog.close()">Volver al pedido</button>
              <!-- Botón de esta sección. Confirma los datos que corresponden a cocina, vista previa. -->
              <button class="primary-button" :disabled="kitchenSending||kitchenChecking" @click="confirmKitchenPreview">{{ kitchenSending ? 'Confirmando…' : 'Confirmar envío' }}</button>
            </footer>
          </template>
        </dialog>
      </template>
      </div>
    </main>
    <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
    <dialog ref="endedOrderDialog" class="cart-confirm-dialog order-ended-dialog" aria-labelledby="order-ended-title" @cancel.prevent="finishEndedOrder">
      <h2 id="order-ended-title">Este pedido ya terminó</h2><p>El pedido ya fue finalizado desde otro dispositivo. Se cerrará el formulario para evitar un envío duplicado.</p>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer><button type="button" class="primary-button" autofocus @click="finishEndedOrder">Cerrar</button></footer>
    </dialog>
    <!-- Usa el componente DialogoOpcionesProducto para la creación de un pedido, desde el menú hasta la revisión. -->
    <DialogoOpcionesProducto ref="optionsDialog" :compact-layout="compactMenu" :max-units="Math.max(0, 100 - lines.length)" :add-dishes="saveDishBatch" :save-selection="saveSelection" :reserve="usesHold ? reserveSelection : undefined" @discard="restoreCartHold" @remove="removeSelection" />
    <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
    <dialog ref="channelDialog" class="cart-confirm-dialog order-channel-dialog" aria-labelledby="change-channel-title" @close="pendingChannel = ''">
      <h2 id="change-channel-title">¿Cambiar la modalidad del pedido a {{ orderChannels.find(item => item.id === pendingChannel)?.label }}?</h2>
      <p>Se conservarán los productos, las cantidades y las indicaciones. Podrás completar los datos de la nueva modalidad al pulsar Siguiente.</p>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer>
        <!-- Botón «Cancelar». Prepara los datos de canal, ventana que usa esta operación. -->
        <button type="button" class="secondary-button" autofocus @click="channelDialog.close()">Cancelar</button>
        <!-- Botón «Confirmar cambio». Confirma los datos que corresponden a canal. -->
        <button type="button" class="primary-button" @click="confirmarCambioDeCanal">Confirmar cambio</button>
      </footer>
    </dialog>
    <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
    <dialog ref="clearDialog" class="cart-confirm-dialog cart-delete-confirmation" aria-labelledby="clear-title" @cancel="cancellingOrder && $event.preventDefault()">
      <h2 id="clear-title">¿Eliminar el pedido actual?</h2>
      <p>Se quitarán los productos y sus personalizaciones del carrito.</p>
      <p v-if="cancelError" class="field-error" role="alert">{{ cancelError }}</p>
      <footer>
        <button type="button" class="secondary-button" :disabled="cancellingOrder" autofocus @click="clearDialog.close()">Conservar</button>
        <button type="button" class="primary-button" :disabled="cancellingOrder" @click="cancelOrder(true)">{{ cancellingOrder ? 'Eliminando…' : 'Eliminar pedido' }}</button>
      </footer>
    </dialog>
    <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
    <dialog ref="cancelDialog" class="cart-confirm-dialog" aria-labelledby="cancel-title" @cancel="cancellingOrder && $event.preventDefault()">
      <h2 id="cancel-title">{{ accountId ? '¿Estás seguro de que deseas cancelar el nuevo pedido?' : '¿Descartar este pedido?' }}</h2>
      <p>{{ accountId ? 'Se descartarán los productos nuevos y volverás a la cuenta del cliente.' : 'Se descartará el carrito y volverás al inicio. Al entrar de nuevo tendrás que empezar otro pedido.' }}</p>
      <p v-if="cancelError" class="field-error" role="alert">{{ cancelError }}</p>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer>
        <!-- Botón «Continuar editando». Cancela los datos que corresponden a ventana. -->
        <button class="secondary-button" :disabled="cancellingOrder" @click="cancelDialog.close()">Continuar editando</button>
        <!-- Botón de esta sección. Cancela los datos que corresponden a pedido. -->
        <button class="primary-button" :disabled="cancellingOrder" @click="cancelOrder()">{{ cancellingOrder ? 'Descartando…' : accountId ? 'Cancelar pedido' : 'Descartar pedido' }}</button>
      </footer>
    </dialog>
  </EstructuraSistema>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · fila». */
.linked-account-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-top: 10px;
}
.linked-account-row .linked-account-cancel {
  flex-direction: row;
  gap: 6px;
  padding: 6px 10px;
}
.linked-account-row .linked-account-cancel svg {
  width: 16px;
  height: 16px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «pedido». */
.new-order-heading .linked-account-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  max-width: 100%;
  padding: 6px 0 6px 14px;
  border-inline-start: 2px solid var(--border, #e9ecf3);
  color: inherit;
  overflow-wrap: anywhere;
}
.linked-account-heading svg {
  flex: none;
  width: 24px;
  height: 24px;
  color: var(--primary, #ed1727);
}
.linked-account-heading span {
  display: block;
  font-size: 13px;
  color: var(--muted, #78849a);
}
.linked-account-heading strong {
  display: block;
  margin-top: 3px;
  font-size: clamp(16px, 1.8cqi, 20px);
}
/* Ajusta el tamaño y el espacio de «cocina · ventana». */
.kitchen-confirm-dialog {
  width: 590px;
  padding: clamp(18px, 3vw, 30px);
}
.kitchen-confirm-dialog[open]:has(.order-dispatch-preview) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  width: 680px;
}
.kitchen-result-actions {
  flex: none;
}
.kitchen-result-actions a {
  text-decoration: none;
  min-height: 44px;
  font-size: 16px;
}
.kitchen-result-actions .dispatch-download {
  background: #275eac;
  color: #fff;
}
.kitchen-result-actions .dispatch-print {
  background: #a5212e;
  color: #fff;
}
.kitchen-result-actions .dispatch-new {
  background: #176544;
  color: #fff;
}
.kitchen-result-actions :is(a,button):hover:not(:disabled) {
  filter: brightness(.9);
}
/* Ajusta el aspecto de «cocina · ventana». */
.kitchen-confirm-dialog :is(button,a):focus-visible {
  outline-color: #426892;
  outline-offset: 3px;
}
.new-order-details-fields :deep(:is(input, select, textarea):focus-visible) {
  outline-color: #426892;
}
.kitchen-confirm-dialog .kitchen-print-error {
  margin: 0;
}
.kitchen-confirm-dialog h2 {
  font-size: clamp(22px, 3vw, 28px);
}
.kitchen-confirm-dialog p {
  font-size: clamp(16px, 2vw, 18px);
}
.kitchen-confirm-dialog footer {
  flex-wrap: wrap;
}
.kitchen-confirm-dialog footer button {
  font-size: 16px;
  min-height: 44px;
}
.kitchen-confirm-dialog .kitchen-back-button:enabled {
  color: #253953;
  background: #edf2f9;
  border-color: #9bacbf;
  font-weight: 600;
}
.kitchen-confirm-dialog .kitchen-back-button:enabled:hover {
  background: #dfe8f5;
}
html[data-theme="dark"] .kitchen-confirm-dialog .kitchen-back-button:enabled {
  color: #e7efff;
  background: #293b54;
  border-color: #758dad;
}
html[data-theme="dark"] .kitchen-confirm-dialog .kitchen-back-button:enabled:hover {
  background: #354e70;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «pedido». */
.new-order-main .order-cart-dialog {
  position: fixed;
  inset: 0;
  width: 480px;
  max-width: calc(100% - max(12px, env(safe-area-inset-left)) - max(12px, env(safe-area-inset-right)));
  max-height: calc(100dvh - max(12px, env(safe-area-inset-top)) - max(12px, env(safe-area-inset-bottom)));
  margin: auto;
  padding: clamp(12px, 4vw, 20px);
  color: inherit;
  overflow: auto;
  overscroll-behavior: contain;
}
.order-cart-dialog::backdrop {
  background: #17243d70;
}
.order-cart-dialog .cart-heading .icon-button {
  width: 44px;
  height: 44px;
}
.order-cart-dialog .cart-heading h2:focus {
  outline: none;
}
.order-cart-dialog .cart-close:focus-visible {
  outline: 2px solid var(--muted, #66758d);
  outline-offset: 2px;
  box-shadow: none;
}
/* Ajusta el tamaño y el espacio de «actual · pedido». */
.current-order .cart-heading h2 {
  font-size: 24px;
}
.order-cart-dialog .cart-total {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
}
.order-cart-dialog .cart-total > :nth-child(2) {
  text-align: center;
}
.order-cart-dialog .cart-product-count {
  font-size: 15px;
  font-weight: 600;
}
.order-cart-dialog .cart-actions {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  align-items: stretch;
  margin-block-start: 10px;
}
.order-cart-dialog .cart-actions > button {
  font-size: 15px;
}
.order-cart-dialog .cart-delete-order {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding-inline: 10px;
  color: #a51f36;
  background: #fff5f6;
  border: 1px solid #e8a4af;
  font-weight: 650;
  white-space: normal;
}
.order-cart-dialog .cart-delete-order svg {
  width: 17px;
  height: 17px;
  flex: none;
}
.order-cart-dialog .cart-delete-order:hover:not(:disabled) {
  background: #ffe6ea;
  border-color: #bd4055;
}
.order-cart-dialog .cart-delete-order:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.order-cart-dialog .cart-delete-order:disabled {
  opacity: .5;
}
:global(html[data-theme="dark"] .order-cart-dialog .cart-delete-order) {
  color: #ff9eab;
  background: #39262e;
  border-color: #704450;
}
:global(html[data-theme="dark"] .order-cart-dialog .cart-delete-order:hover:not(:disabled)) {
  background: #4a2c37;
  border-color: #bf7888;
}
:global(html[data-theme="dark"] .cart-delete-confirmation) {
  background: #22222d;
  border-color: #35445a;
}
:global(html[data-theme="dark"] .cart-delete-confirmation .secondary-button) {
  color: #e6edf8;
  background: #2c3749;
  border-color: #536580;
}
:global(html[data-theme="dark"] .cart-delete-confirmation .secondary-button:hover:not(:disabled)) {
  background: #37465e;
}
:global(html[data-theme="dark"] .cart-delete-confirmation .primary-button) {
  color: #ffe1e6;
  background: #862638;
  border-color: #bd5365;
}
:global(html[data-theme="dark"] .cart-delete-confirmation .primary-button:hover:not(:disabled)) {
  background: #a12c42;
}
:global(html[data-theme="dark"] .cart-delete-confirmation button:focus-visible) {
  outline: 2px solid #a9b7cd;
  outline-offset: 2px;
}
.current-order .cart-lines {
  max-height: 50dvh;
  min-height: 0;
  padding-inline-end: 4px;
  scrollbar-gutter: stable;
}
.order-cart-dialog .cart-lines:focus {
  outline: none;
  box-shadow: none;
}
.order-cart-dialog .cart-lines:focus-visible {
  outline: 1px solid var(--muted, #8995a8);
  outline-offset: 1px;
}
.cart-group {
  display: grid;
  grid-template-columns: clamp(48px, 15vw, 70px) minmax(0, 1fr);
  align-items: start;
  column-gap: 10px;
}
/* Ajusta el aspecto de «carrito». */
.cart-thumbnail {
  grid-row: span 2;
}
.cart-thumbnail :deep(.menu-photo) {
  aspect-ratio: 1;
  height: auto;
  border-radius: 10px;
}
.cart-thumbnail :deep(.menu-photo-placeholder svg) {
  width: 50%;
  height: 50%;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «carrito». */
.cart-item-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 4px 8px;
}
.cart-group-heading {
  display: grid;
  flex: 1 1 126px;
  min-width: 0;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  min-height: 44px;
}
.cart-group-heading:focus-visible {
  outline-offset: -2px;
}
.cart-group-chevron {
  display: inline-block;
  vertical-align: middle;
  width: 14px;
  height: 14px;
  transition: transform 200ms ease;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «carrito · cantidad». */
.cart-item-quantity {
  display: flex;
  align-items: center;
  gap: 2.52px;
  min-height: 36.96px;
  padding-inline: 3.36px;
  border: 1px solid;
  border-color: #c9d3e3;
  border-radius: 10.08px;
  background: #fff;
  color: #24344d;
  font-weight: 650;
  font-size: .84em;
}
.cart-item-quantity button {
  display: grid;
  place-items: center;
  min-width: 36.96px;
  min-height: 36.96px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
}
.cart-item-quantity button svg {
  width: 13.44px;
  height: 13.44px;
}
.cart-item-quantity button:disabled {
  opacity: .45;
}
:global(html[data-theme="dark"] .order-cart-dialog .cart-item-quantity) {
  background: #2c3749;
  border-color: #536580;
  color: #e6edf8;
}
/* Ajusta la posición y la distribución de «carrito · detalle». */
.cart-group-detail {
  grid-column: 2;
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  transition: grid-template-rows 200ms ease, opacity 200ms ease;
}
.cart-group.is-revealing .cart-group-detail {
  transition: none;
}
.cart-group-detail-inner {
  min-height: 0;
  overflow: hidden;
}
.cart-group.is-collapsed .cart-group-chevron {
  transform: rotate(-90deg);
}
.cart-group.is-collapsed .cart-group-detail {
  grid-template-rows: 0fr;
  opacity: 0;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: reduce) {
  /* Ajusta el aspecto de «carrito». */
  .cart-group-chevron, .cart-group-detail {
    transition: none;
  }
}
.kitchen-navigation :is(.primary-button, .secondary-button) {
  font-size: 15px;
}
.cart-group-name {
  font-size: 16px;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.cart-group-heading > strong {
  font-size: 13px;
  white-space: nowrap;
}
/* Ajusta la posición y la distribución de «carrito · unidad». */
.cart-unit-copy:empty {
  display: none;
}
.cart-unit-list {
  list-style: none;
  padding: 0;
  margin: 4px 0 0;
}
.cart-unit + .cart-unit {
  margin-top: 8px;
}
.cart-unit-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 13px;
}
.cart-unit-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
/* Ajusta el tamaño y el espacio de «actual · pedido». */
.current-order .cart-unit-copy :is(p, .cart-change-list) {
  margin: 2px 0 0;
  font-size: 13px;
}
.cart-changes-title {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 700;
}
.cart-change-list {
  padding: 0;
  list-style: none;
  white-space: normal;
}
.cart-change-list li {
  padding-block: 4px;
}
.cart-substitution {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 8px;
  align-items: center;
}
.cart-substitution-arrow {
  font-size: 20px;
  line-height: 1;
  font-weight: 600;
  -webkit-text-stroke: 0.4px currentColor;
}
.cart-substitution strong {
  color: var(--cart-text, #253953);
}
html[data-theme="dark"] .cart-substitution strong {
  color: #e7efff;
}
.cart-unit .edit-line {
  min-height: 44px;
  font-size: 13px;
}

.new-order-android-phone .order-cart-dialog[open] {
  display: flex;
  flex-direction: column;
  padding: 12px;
  border-radius: 16px;
}
.new-order-android-phone .cart-heading {
  flex: none;
  margin-bottom: 4px;
}
.new-order-android-phone .cart-heading h2 {
  font-size: 21px;
}
.new-order-android-phone .order-cart-dialog .cart-lines {
  flex: 0 1 auto;
  min-height: 48px;
  max-height: none;
  padding-inline-end: 2px;
  scrollbar-gutter: auto;
}
.new-order-android-phone .order-cart-dialog .empty-cart {
  min-height: 130px;
}
.new-order-android-phone .cart-line {
  padding-block: 6px;
}
.new-order-android-phone .cart-group {
  grid-template-columns: 42px minmax(0, 1fr);
  column-gap: 8px;
}
.new-order-android-phone .cart-item-header {
  align-items: center;
  gap: 2px 6px;
}
.new-order-android-phone .cart-group-heading {
  flex-basis: 105px;
  gap: 2px;
}
.new-order-android-phone .cart-group-name {
  font-size: 14px;
  line-height: 1.25;
}
.new-order-android-phone .cart-item-quantity {
  min-height: 0;
  padding-inline: 0;
  gap: 1px;
  border-radius: 8px;
}
.new-order-android-phone .cart-item-quantity button {
  min-width: 34px;
  min-height: 40px;
}
.new-order-android-phone .cart-unit-list {
  margin-top: 2px;
}
.new-order-android-phone .cart-unit + .cart-unit {
  margin-top: 4px;
}
.new-order-android-phone .cart-unit .edit-line {
  min-height: 36px;
  font-size: 12px;
}
.new-order-android-phone .cart-summary {
  flex: none;
  margin-top: 8px;
}
.new-order-android-phone .order-cart-dialog .cart-total {
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  padding: 8px 10px;
}
.new-order-android-phone .order-cart-dialog .cart-total > :nth-child(2) {
  grid-area: 1 / 1;
  text-align: start;
}
.new-order-android-phone .order-cart-dialog .cart-product-count {
  grid-area: 2 / 1;
  font-size: 12px;
  font-weight: 500;
}
.new-order-android-phone .cart-total strong {
  grid-area: 1 / 2 / span 2;
  font-variant-numeric: tabular-nums;
}
.new-order-android-phone .order-cart-dialog .cart-actions {
  grid-template-columns: repeat(2, minmax(0, 140px));
  justify-content: center;
  margin-top: 8px;
  gap: 8px;
}
.new-order-android-phone .cart-actions > button {
  min-height: 40px;
  padding: 4px 6px;
  font-size: 14px;
  white-space: nowrap;
}
/* Mantiene el encabezado arriba aunque todavía no haya productos visibles. */
.new-order-main {
  container-type: inline-size;
  margin-block: 0;
}

.new-order-menu-heading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "title settings" "channels channels";
  align-items: start;
  gap: 12px 16px;
}

/* Ajusta el aspecto de «pedido». */
.order-heading-copy {
  grid-area: title;
}
.order-title-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: .75rem;
}
.order-draft-notice {
  min-width: 0;
  color: var(--muted, #78849a);
  font-size: 13px;
}
.order-draft-notice:empty {
  display: none;
}
/* El selector queda debajo del título y se ajusta al ancho disponible. */
.order-channel-select {
  --channel-accent: #be162e;
  --channel-surface: #fff;
  grid-area: channels;
  display: grid;
  gap: 8px;
  width: min(100%, 17rem);
  font-weight: 700;
}
:global(html[data-theme="dark"] .order-channel-select) {
  --channel-accent: #ff8494;
  --channel-surface: #22222d;
  --channel-border: #52647f;
  --channel-text: #e6edf8;
  --channel-placeholder: #bdc9db;
  color-scheme: dark;
}
.order-channel-field {
  position: relative;
  display: grid;
  align-items: center;
}
.order-channel-field select {
  appearance: none;
  width: 100%;
  min-width: 0;
  min-height: 48px;
  padding: 10px 36px 10px 14px;
  border: 1px solid var(--channel-border, var(--border));
  border-radius: 10px;
  background: var(--channel-surface);
  color: var(--channel-text, inherit);
  font: inherit;
  font-size: 16px;
  font-weight: 500;
}
.order-channel-field select:focus-visible {
  outline: 2px solid var(--channel-accent);
  outline-offset: 2px;
}
.order-channel-field select:disabled {
  opacity: .55;
}
.order-channel-field select:has(option[value=""]:checked) {
  color: var(--channel-placeholder, inherit);
}
.order-channel-field svg {
  position: absolute;
  inset-inline-end: 13px;
  width: 18px;
  height: 18px;
  color: var(--channel-placeholder, inherit);
  pointer-events: none;
}
@media (hover: hover) {
  .order-channel-field select:enabled:hover {
    border-color: var(--channel-accent);
  }
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pedido». */
.order-heading-actions {
  grid-area: settings;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 8px;
}
.new-order-menu-heading .order-heading-actions .menu-settings-button {
  flex-direction: row;
  gap: 7px;
  padding-inline: 12px;
}
.new-order-menu-heading .order-cart-button .cart-count {
  position: static;
  display: inline-grid;
  margin-inline-start: 4px;
}
.close-new-order {
  width: 44px;
  height: 44px;
}
.menu-settings-button {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 44px;
  min-height: 44px;
  padding: 6px 10px;
  font-size: 12px;
}
/* Ajusta la posición y la distribución de «pedido · carrito · botón». */
.new-order-menu-heading .order-heading-actions .order-cart-button {
  position: relative;
  min-height: 50.6px;
  padding-inline: 13.8px;
  gap: 8px;
  font-size: 13.8px;
  background: #b5233c;
  border-color: #b5233c;
  color: #fff;
}
.new-order-menu-heading .order-heading-actions .order-cart-button:hover:not(:disabled) {
  background: #a41d35;
  border-color: #a41d35;
}
.order-heading-actions .order-cart-button svg {
  width: 25.3px;
  height: 25.3px;
}
.order-cart-button .cart-count {
  position: absolute;
  inset-block-start: 3px;
  inset-inline-end: 3px;
  padding-inline: 3px;
}
:global(html:not([data-theme="dark"]) .new-order-main .menu-settings-button:not(.order-cart-button)) {
  background: #fff;
  color: #263249;
  border-color: var(--border);
}
:global(html:not([data-theme="dark"]) .new-order-main .menu-settings-button:hover:not(.order-cart-button, :disabled)) {
  background: #f7f8fb;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «pedido · carrito · botón». */
.new-order-menu-heading .order-cart-button .cart-count {
  background: #89152b;
  color: #fff;
  font-weight: 700;
  border-radius: 50%;
}

/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 720px) {
  /* Ajusta la posición y la distribución de «pedido · menú». */
  .new-order-menu-heading {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "title settings" "channels channels";
    column-gap: 12px;
  }
}

/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 420px) {
  /* Ajusta la posición y la distribución de «pedido · menú». */
  .new-order-menu-heading {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "title" "channels" "settings";
  }
  .new-order-menu-heading .order-heading-actions {
    justify-content: start;
  }
}

.new-order-heading.linked-order-heading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "title settings";
  align-items: center;
  gap: 10px 16px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 420px) {
  /* Ajusta la posición y la distribución de «pedido». */
  .new-order-heading.linked-order-heading {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "title" "settings";
  }
}

.menu-settings-button svg {
  width: 22px;
  height: 22px;
}

.new-order-main .order-layout {
  grid-template-columns: minmax(0, 1fr);
}

.new-order-main .menu-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin-bottom: 8px;
}
.new-order-main .menu-categories {
  width: 100%;
  flex-wrap: wrap;
  gap: 8px;
}
.new-order-main .menu-categories button[aria-pressed="true"] {
  background: #ed1023;
  color: #fff;
}
.new-order-main .menu-categories button[aria-pressed="false"] {
  background: #fff6f5;
  border-color: #f0d6d9;
  color: #723a47;
}
.new-order-main .menu-categories button[aria-pressed="false"]:hover {
  background: #ffebe9;
  border-color: #e7bcc4;
}
:global(html[data-theme="dark"] .new-order-main .menu-categories button[aria-pressed="false"]) {
  background: #22222d;
  border-color: #45556d;
  color: #e6edf8;
}
@media (hover: hover) {
  :global(html[data-theme="dark"] .new-order-main .menu-categories button[aria-pressed="false"]:hover) {
    background: #30384a;
    border-color: #7b8fae;
  }
}
.new-order-main .menu-categories button {
  flex: 1 1 8rem;
  min-height: 49.35px;
  padding: 9.45px;
  font-size: 13.23px;
  font-weight: 600;
  white-space: normal;
}
.new-order-main .menu-categories button:focus-visible {
  outline: 2px solid #3979d6;
  outline-offset: 2px;
}
:global(html[data-theme="dark"] .new-order-main .menu-categories button:focus-visible) {
  outline-color: #aacdff;
}
@media (prefers-reduced-motion: no-preference) {
  .new-order-main .menu-categories button {
    transition: background-color 200ms ease, border-color 200ms ease, color 200ms ease;
  }
}
.new-order-main .menu-search {
  display: flex;
  width: min(100%, clamp(18rem, 46.5cqi, 36rem));
  min-height: 44px;
}
/* Ajusta el tamaño y el espacio de «pedido». */
.new-order-main .menu-search input {
  font-size: 16px;
}
.compact-android-app .new-order-menu-heading {
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "title settings" "channels channels";
  gap: 8px 10px;
  margin-block-end: 10px;
}
.compact-android-app .new-order-menu-heading .order-heading-actions {
  justify-content: end;
}
.compact-android-app .new-order-menu-heading .order-cart-button {
  min-height: 44px;
  padding-inline: 9px;
  gap: 5px;
  font-size: 13px;
}
.compact-android-app .order-cart-button svg {
  width: 19px;
  height: 19px;
}
.compact-android-app .order-channel-select {
  gap: 4px;
}
.compact-android-app .order-channel-field select {
  min-height: 44px;
  padding-block: 6px;
}
.compact-android-app .new-order-main :deep(.flow-steps) {
  margin-block-end: 10px;
}
.compact-android-app .new-order-main :deep(.flow-steps li > button) {
  flex-direction: row;
  min-height: 44px;
  padding: 3px;
  gap: 4px;
  font-size: 11px;
  line-height: 1.15;
}
.compact-android-app .new-order-main :deep(.flow-steps li > button > span) {
  width: 18px;
  height: 18px;
}
.compact-android-app .new-order-main .menu-toolbar {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-template-rows: auto auto;
  gap: 5px;
}
.compact-android-app .new-order-main .menu-categories {
  display: grid;
  grid-area: 1 / 1 / 3 / -1;
  grid-template-columns: subgrid;
  grid-template-rows: subgrid;
}
.compact-android-app .new-order-main .menu-categories button {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 44px;
  padding: 3px 2px;
  font-size: 11px;
  line-height: 1.12;
}
.compact-android-app .menu-categories button svg {
  width: 14px;
  height: 14px;
}
.compact-android-app .new-order-main .menu-categories .menu-category-extras {
  grid-area: 2 / 1;
  grid-auto-flow: column;
  justify-content: center;
  align-items: center;
  gap: 4px;
}
.compact-android-app .new-order-main .menu-search {
  grid-area: 2 / 2 / 3 / -1;
  width: 100%;
  min-height: 44px;
  padding-block: 4px;
}
.new-order-main .product-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
/* Los formularios y la revisión crecen con el documento, incluso con el teclado abierto. */
.new-order-scroll-step {
  width: 100%;
  padding-bottom: max(24px, env(safe-area-inset-bottom));
}
.new-order-details-fields {
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.new-order-main .empty-cart {
  min-height: 155px;
  padding-block: 14px;
}

.new-order-main .product-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 5px;
}

.new-order-main .product-photo-button :deep(.menu-photo) {
  height: auto;
  aspect-ratio: 2 / 1;
}

.new-order-main .product-card-copy {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 1fr auto;
  gap: 3px 5px;
  padding: 6px 4px 2px;
}

.new-order-main .product-card h2 {
  grid-column: 1 / -1;
  display: flex;
  align-items: baseline;
  justify-content: flex-start;
  gap: 8px;
  font-size: clamp(14px, 1.2vw, 16px);
  line-height: 1.3;
  margin: 0;
}
.product-card-name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.new-order-main .product-card-copy > p {
  grid-column: 1;
  grid-row: 2;
  font-size: 12px;
  line-height: 1.35;
  min-height: 0;
  margin: 0;
}

/* Ajusta el tamaño y el espacio de «producto · precio». */
.product-price {
  grid-column: 1;
  grid-row: 3;
  align-self: end;
  font-size: clamp(13px, 1.1vw, 15px);
}
.menu-stock-badge {
  flex: none;
  margin-inline-start: auto;
  margin-inline-end: clamp(4px, 6%, 16px);
  white-space: nowrap;
  padding: 3px 7px;
  border-radius: 5px;
  background: #fff0f2;
  color: #a31b34;
  font-size: 12px;
}
html[data-theme="dark"] .menu-stock-badge {
  background: #412835;
  color: #ff9aab;
}
.new-order-main .product-photo-button {
  position: relative;
}
.menu-stock-badge.menu-stock-incomplete {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-inline-size: calc(100% - 16px);
  box-sizing: border-box;
  margin-inline: 0;
  padding: 4px 8px;
  border: 1px solid #e4bc74;
  border-radius: 8px;
  background: #fff6e2;
  color: #754300;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  text-align: start;
  white-space: normal;
}
.menu-stock-incomplete svg {
  inline-size: 14px;
  block-size: 14px;
  flex: none;
}
:global(html[data-theme="dark"] .menu-stock-badge.menu-stock-incomplete) {
  border-color: #916a30;
  background: #392c1c;
  color: #ffdb97;
}
.new-order-main .add-product-button {
  grid-column: 2;
  grid-row: 2 / 4;
  align-self: center;
  width: 44px;
  height: 44px;
}
.new-order-main.new-order-compact-menu .new-order-menu-heading h1 {
  font-size:clamp(1.55rem,7vw,1.85rem);
  line-height:1.15;
}
.new-order-compact-menu .new-order-menu-heading .order-heading-actions .order-cart-button {
  width:46px;
  min-height:46px;
  height:46px;
  padding:0;
  border-radius:10px;
  background:#cf152b;
  border-color:#cf152b;
  font-weight:700;
}
.new-order-compact-menu .new-order-menu-heading .order-heading-actions .order-cart-button:hover:enabled {
  background:#b60f24;
  border-color:#b60f24;
}
.new-order-compact-menu .order-heading-actions .order-cart-button svg {
  width: 26px;
  height: 26px;
}
.new-order-compact-menu .order-channel-select {
  width: min(100%,15rem);
}
.new-order-compact-menu .order-channel-field select {
  -webkit-tap-highlight-color:transparent;
}
.new-order-compact-menu .order-channel-field select:hover:enabled {
  border-color:var(--channel-border,var(--border));
}
.new-order-compact-menu .order-channel-field select:focus-visible {
  outline:0;
  border-color:var(--channel-border,var(--border));
  box-shadow:inset 0 0 0 1px var(--channel-border,var(--muted));
}
.new-order-main.new-order-compact-menu .menu-toolbar {
  grid-template-columns:minmax(0,1fr);
  grid-template-rows:auto auto;
  gap:7px;
}
.new-order-main.new-order-compact-menu .menu-categories {
  display:grid;
  grid-area:auto;
  grid-template-columns:repeat(5,minmax(0,1fr));
  grid-template-rows:auto;
  gap:4px;
}
.new-order-main.new-order-compact-menu .menu-categories button,
.new-order-main.new-order-compact-menu .menu-categories .menu-category-extras {
  display:grid;
  justify-items:center;
  grid-area:auto;
  grid-auto-flow:row;
  grid-template-rows:auto;
  align-content:center;
  align-items:center;
  gap:3px;
  min-height:44px;
  padding:5px 1px;
  font-size:.75rem;
  line-height:1.12;
}
.new-order-compact-menu .menu-categories {
  --compact-category-background:#fff6f5;
  --compact-category-border:#f0d6d9;
  --compact-category-text:#723a47;
}
html[data-theme="dark"] .new-order-compact-menu .menu-categories {
  --compact-category-background:#22222d;
  --compact-category-border:#45556d;
  --compact-category-text:#e6edf8;
}
.new-order-main.new-order-compact-menu .menu-categories button[aria-pressed="false"],
.new-order-main.new-order-compact-menu .menu-categories button[aria-pressed="false"]:hover {
  background:var(--compact-category-background);
  border-color:var(--compact-category-border);
  color:var(--compact-category-text);
}
.new-order-main.new-order-compact-menu .menu-categories button:is(:hover,:focus-visible) {
  background-image: none;
}
.new-order-main.new-order-compact-menu .menu-search {
  grid-area:auto;
  width:100%;
  min-height:38px;
  padding:3px 8px;
}
.new-order-compact-menu .menu-search input {
  min-height: 30px;
  padding-block: 2px;
}
.new-order-main.new-order-compact-menu .product-card {
  cursor: pointer;
}
.new-order-main.new-order-compact-menu .product-photo-button :deep(.menu-photo) {
  aspect-ratio: 1.6 / 1;
}
.new-order-main.new-order-compact-menu .product-card-copy {
  grid-template-rows:1fr auto;
  gap:4px 0;
  padding:8px 2px 5px 4px;
}
.new-order-main.new-order-compact-menu .product-card h2 {
  grid-column: 1;
}
.new-order-compact-menu .product-price {
  grid-row: 2;
}
.new-order-main.new-order-compact-menu .add-product-button {
  position:relative;
  grid-row:1 / 3;
  isolation:isolate;
  border-radius:50%;
  border:0;
  background:transparent;
  color:#243653;
}
.new-order-main.new-order-compact-menu .add-product-button::before {
  content:'';
  position:absolute;
  inset:5.5px;
  z-index:-1;
  border:1px solid #d7e1ef;
  border-radius:50%;
  background:#edf2fa;
  box-shadow:0 2px 6px #10192826;
}
.new-order-main.new-order-compact-menu .add-product-button:hover {
  background: transparent;
}
.new-order-main.new-order-compact-menu .add-product-button svg {
  width: 15px;
  height: 15px;
}
html[data-theme="dark"] .new-order-main.new-order-compact-menu .add-product-button {
  color: #eef3fb;
}
html[data-theme="dark"] .new-order-main.new-order-compact-menu .add-product-button::before {
  background: #354052;
  border-color: #4e5d75;
}
.new-order-main.new-order-compact-menu .add-product-button[aria-busy="true"] {
  opacity: .65;
}
.quick-add-error {
  margin: 4px;
  color: #aa2035;
  font-size: .8125rem;
  line-height: 1.3;
}
html[data-theme="dark"] .quick-add-error {
  color: #ffa1af;
}
.mobile-stock-notice {
  position:absolute;
  inset-block-start:6px;
  inset-inline-start:6px;
  max-inline-size:calc(100% - 12px);
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
  padding:3px 6px;
  border-radius:5px;
  background:#fff4dc;
  color:#674718;
  font-size:.6875rem;
  font-weight:700;
}
html[data-theme="dark"] .mobile-stock-notice {
  background: #392c1c;
  color: #ffdb97;
}
.new-order-compact-menu.has-mobile-cart-summary {
  padding-bottom: calc(90px + env(safe-area-inset-bottom));
}
.mobile-cart-summary {
  position:fixed;
  z-index:15;
  inset-inline:0;
  inset-block-end:max(8px,env(safe-area-inset-bottom));
  width:min(calc(100% - 24px),460px);
  margin-inline:auto;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  padding:7px 9px 7px 12px;
  border:1px solid #dfe5ef;
  border-radius:12px;
  background:#fff;
  color:#17243b;
  box-shadow:0 5px 24px #10192830;
}
html[data-theme="dark"] .mobile-cart-summary {
  background: #222632;
  color: #eff3fb;
  border-color: #41495d;
}
.new-order-main.new-order-android-tablet .product-grid {
  grid-template-columns:repeat(auto-fill,minmax(min(100%, 155px),1fr));
}
.new-order-main.new-order-android-tablet .menu-categories button {
  font-size: .875rem;
}
.tablet-cart-summary {
  width: min(calc(100% - 32px),560px);
}
.mobile-cart-summary [role="status"] {
  display: grid;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.mobile-cart-summary [role="status"] span {
  font-size: .8125rem;
}
.mobile-cart-summary [role="status"] strong {
  font-size: 1rem;
}
.mobile-cart-summary button {
  flex: none;
  min-height: 44px;
  padding: 5px 10px;
  font-size: .875rem;
  font-weight: 700;
}
@media (prefers-reduced-motion:no-preference) {
  .mobile-cart-summary-enter-active, .mobile-cart-summary-leave-active {
    transition: opacity 180ms ease, transform 180ms ease;
  }
  .mobile-cart-summary-enter-from, .mobile-cart-summary-leave-to {
    opacity: 0;
    transform: translateY(10px);
  }
}

/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 700px) {
  /* Ajusta la posición y la distribución de «pedido». */
  .new-order-main .product-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 520px) {
  /* Ajusta la posición y la distribución de «pedido». */
  .new-order-main .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .new-order-main .menu-search {
    width: 100%;
  }
}

</style>

<style scoped>
/* Ajusta la posición y la distribución de «pedido · borrador · contenido». */
.order-draft-content {
  display: contents;
}
.order-draft-notification-enter-active,
.order-draft-notification-leave-active {
  transition: opacity 200ms ease;
}
.order-draft-notification-enter-from,
.order-draft-notification-leave-to {
  opacity: 0;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: reduce) {
  /* Ajusta el aspecto de «pedido · borrador · notificación · activo». */
  .order-draft-notification-enter-active,
  .order-draft-notification-leave-active {
    transition: none;
  }
}
/* Ajusta el tamaño y el espacio de «pedido · ventana». */
.order-ended-dialog {
  box-sizing: border-box;
  width: min(420px,calc(100vw - 32px));
  padding: 22px 24px;
  border-radius: 14px;
}
.order-ended-dialog h2 {
  margin: 0 0 10px;
  font-size: 22px;
  line-height: 1.25;
}
.order-ended-dialog p {
  margin: 0;
  font-size: 15px;
  line-height: 1.5;
}
.order-ended-dialog footer {
  margin-top: 18px;
}
.order-channel-dialog h2 {
  font-size: 21px;
}
.order-channel-dialog p {
  font-size: 15px;
}
</style>

<style scoped>
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «pedido». */
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:1025px) and (pointer:fine){
 /* Ajusta la posición y la distribución, el tamaño y el espacio de «pedido · menú». */
}

/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container(max-width:720px){
 /* Ajusta la posición y la distribución, el tamaño y el espacio de «pedido». */
}
</style>

<style scoped>
/* El contenedor desplazable no es el control que abrió el diálogo. */
/* Ajusta el aspecto de «menú · productos». */
.menu-products-scroll {
  overflow-anchor: none;
  overflow-x: clip;
}

/* Resalta la tarjeta completa al recorrer el menú con el cursor o el teclado. */
.new-order-main .product-card {
  position: relative;
  --product-highlight-border: #8396b0;
  --product-highlight-surface: #f3f7fd;
  --product-highlight-shadow: rgb(27 45 73 / 23%);
  transition: transform 160ms ease, background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}
:global(html[data-theme="dark"] .new-order-main .product-card) {
  --product-highlight-border: #7185a2;
  --product-highlight-surface: #2e3748;
  --product-highlight-shadow: rgb(0 0 0 / 48%);
}
.new-order-main .product-card:has(:focus-visible) {
  background-color: var(--product-highlight-surface);
  border-color: var(--product-highlight-border);
  box-shadow: 0 6px 16px var(--product-highlight-shadow);
}
@media (hover: hover) {
  .new-order-main .product-card:hover {
    z-index: 1;
    transform: translateY(-4px);
    background-color: var(--product-highlight-surface);
    border-color: var(--product-highlight-border);
    box-shadow: 0 6px 16px var(--product-highlight-shadow);
  }
}
.new-order-main .product-photo-button:hover :deep(.menu-photo) {
  filter: none;
}
@media (prefers-reduced-motion: reduce) {
  .new-order-main .product-card {
    transition: none;
  }
  .new-order-main .product-card:hover {
    transform: none;
  }
}

.menu-empty h2.menu-empty-category-title {
  font-size: clamp(18px, 2cqi, 24px);
  line-height: 1.3;
}

.menu-empty .menu-empty-create {
  min-height: 44px;
  padding: 8px 12px;
  font-size: clamp(16px, 1.65cqi, 19px);
  font-weight: 600;
  line-height: 1.3;
}
/* Ajusta el aspecto de «producto · botón». */
.product-photo-button:focus:not(:focus-visible),.add-product-button:focus:not(:focus-visible) {
  outline: none;
}
</style>
