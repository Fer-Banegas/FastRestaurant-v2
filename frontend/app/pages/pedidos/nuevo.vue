<script setup>
import {compositionChanges} from '~/utils/orderComposition.js'
import { previewCategories, formatPreviewMoney as money } from '~/data/menuPreview'
import { orderChannels,previewTables,validateOrderDetails } from '~/data/orderFlowPreview'
import { operationUuid } from '~/utils/operationUuid'
definePageMeta({middleware:['auth','order-preview']})
useHead({title:'Nuevo pedido | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const { hasPermission } = usePermissions()
// La configuración del menú requiere permisos efectivos y confirmación del servidor.
const canManageMenu = computed(() => hasPermission('menu.gestionar') || hasPermission('inventario.insumos.editar'))
const showMenuSettings = ref(false)
const menuSettingsButton = ref(null)
const menuSettings = ref(null)

async function toggleMenuSettings(open, newProductCategory) {
  showMenuSettings.value = open
  await nextTick()
  if (open && newProductCategory) await menuSettings.value?.openNewProduct(newProductCategory)
  else if (open) menuSettings.value?.focusHeading()
  else menuSettingsButton.value?.focus()
}
const search=ref('')
const category=ref('alimentos')
const menuProductsScroll=ref(null)

async function selectCategory(id) {
  if (category.value === id) return

  const productList = menuProductsScroll.value
  const workspace = productList?.closest('.dashboard-workspace')
  const pageTop = window.scrollY
  const workspaceTop = workspace?.scrollTop
  const productsTop = productList?.scrollTop

  category.value = id
  await nextTick()

  if (productList?.scrollTop !== productsTop) productList.scrollTo({ top: productsTop, behavior: 'instant' })
  if (workspace?.scrollTop !== workspaceTop) workspace.scrollTo({ top: workspaceTop, behavior: 'instant' })
  if (window.scrollY !== pageTop) window.scrollTo({ top: pageTop, behavior: 'instant' })
}
const optionsDialog=ref(null)
const clearDialog=ref(null)
const cancelDialog=ref(null)
const cancellingOrder=ref(false)
const cancelError=ref('')
const channelDialog=ref(null)
const pendingChannel=ref('')
const cartList=ref(null)
const revealingProduct=ref(null)
const feedback=ref('')
const {menu,menuError,menuPending,loadMenu,productFor,lines,total,count,channel,step,details,accountId,configure,configureBatch,remove,clear,draftData,restoreDraft,draftOwner}=useOrderPreview()
const {data:tableCatalog,status:tableStatus,refresh:refreshTables}=useAsyncData(
  computed(()=>`pedido-mesas:${draftOwner.value}`),
  ()=> $fetch('/api/pedidos/mesas'),
  {server:false},
)
const orderTables=computed(()=>tableCatalog.value?.tables===null?previewTables:tableCatalog.value?.tables??[])
const usingPreviewTables=computed(()=>tableCatalog.value?.tables===null)
const usesHold=computed(()=>hasPermission('pedidos.enviar_cocina'))
let holdId, holdQueue=Promise.resolve(), holdHeartbeat
const holdError=ref('')

function updateHold(items, productId){
  holdId??=operationUuid()
  const body={selection:holdId,lines:items.map(({productId,quantity,composition,optionIds})=>({
    productId,quantity,composition:composition?.map(({supplyId,portions})=>({supplyId,portions})),optionIds,
  })),productId}
  const result=holdQueue.then(()=>$fetch('/api/pedidos/operativo/apartado',{
    method:'PUT',headers:{'X-FastRestaurant-Request':'1'},body,
  }))
  holdQueue=result.catch(()=>{})
  return result
}

function reserveSelection(productId,quantity,id,unitIndex,composition,staged=[]){
  const proposed=lines.value.flatMap(line=>{
    if(line.id!==id)return [line]
    return unitIndex!==null&&line.quantity>1?[{...line,quantity:line.quantity-1}]:[]
  })
  proposed.push(...staged,{productId,quantity,composition})
  return updateHold(proposed,productId)
}

async function restoreCartHold(){
  if(!holdId)return
  try{await updateHold(usesHold.value?lines.value:[]);holdError.value=''}
  catch(error){holdError.value=error.data?.message||'No se pudo sincronizar el apartado. Se comprobará el inventario al continuar.'}
}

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
onBeforeUnmount(()=>{
  clearInterval(holdHeartbeat)
  if(holdId)void updateHold([]).catch(()=>{})
})
const endedOrderDialog=ref(null)
let restoringOrder=false
const orderDraft=useReceiptDraftSync({endpoint:'/api/pedidos/borradores',subject:'pedido',location:()=> 'actual',owner:draftOwner,getData:draftData,hasLocal:()=>lines.value.length>0,
 restore:async stored=>{restoringOrder=true;channelDialog.value?.close();pendingChannel.value='';restoreDraft(stored.data);await nextTick();restoringOrder=false},
 clearLocal:async result=>{restoringOrder=true;if(result.revision||lines.value.length)clear();await nextTick();restoringOrder=false},onEnded:showEndedOrder})
watch([lines,channel,step,details,menu],()=>{if(!restoringOrder)orderDraft.change()},{deep:true,flush:'post'})
const accountLinkError=ref('')
onMounted(async ()=>{
 await orderDraft.load()
 const requested=route.query.cuenta
 if(typeof requested!=='string')return
 try{
  const account=await $fetch(`/api/pedidos/cuentas/${encodeURIComponent(requested)}`)
  if(!account.canAdd)throw new Error('Tu acceso permite consultar esta cuenta.')
  if(lines.value.length&&accountId.value!==account.id)throw new Error('Tienes otro pedido abierto. Termínalo antes de agregar a esta cuenta.')
  if(!lines.value.length){
   channel.value='local'
   accountId.value=account.id
   Object.assign(details.value.local,{customer:account.cliente_nombre??'',people:account.personas,tableId:Number(account.mesa)})
  }
 }catch(error){accountLinkError.value=error.data?.message||error.message}
})
async function ensureOrderCurrent(){
 try{await orderDraft.flush();return await orderDraft.checkCurrent()}
 catch(e){if(e.data?.code==='DRAFT_COMPLETED')orderDraft.markEnded();feedback.value=e.data?.message||e.message||'No se pudo comprobar el pedido.';kitchenError.value=feedback.value;return false}
}
async function showEndedOrder(){
 restoringOrder=true
 kitchenDialog.value?.close();channelDialog.value?.close();cancelDialog.value?.close();clearDialog.value?.close()
 await nextTick()
 if(endedOrderDialog.value&&!endedOrderDialog.value.open)endedOrderDialog.value.showModal()
}
async function finishEndedOrder(){clear();endedOrderDialog.value?.close();await navigateTo('/dashboard')}
async function openKitchen(){
 if(!await ensureOrderCurrent())return
 kitchenError.value='';kitchenDialog.value.showModal()
}
const recipeDemand=computed(()=>{
 const required=new Map()
 for(const line of lines.value){
  for(const ingredient of line.composition??productFor(line.productId)?.ingredients??[]){
   if(!ingredient.inventory&&line.composition==null)continue
   const previous=required.get(ingredient.supplyId)
   required.set(ingredient.supplyId,{
    id:ingredient.supplyId,name:ingredient.name,
    portions:(previous?.portions??0)+ingredient.portions*line.quantity,
   })
  }
 }
 return [...required.values()]
})
const route=useRoute()
const errors=ref({})
const stepError=ref('')
const kitchenDialog=ref(null)
const kitchenPreview=ref(null)
const kitchenSending=ref(false)
const kitchenChecking=ref(false),stepChecking=ref(false)
const kitchenError=ref('')
const receiptPrintError=ref('')
const receiptPrinting = ref(false)
const printDestination = ref('kitchen')
const pilotUnresolved=ref(false)
const pilotProduct=ref(null)
const pilotStatus=ref('pending')
let pilotRequest
let operationalRequest
const isPilotProduct=product=>Boolean(pilotProduct.value&&product?.name.trim().toLowerCase()===pilotProduct.value.name.toLowerCase())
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
onMounted(loadPilot)
const collapsedProducts=ref(new Set())
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const selectedChannel=computed(()=>orderChannels.find(c=>c.id===channel.value))
const channelTitle=computed(()=>channel.value==='local'?'Comer en restaurante':channel.value==='delivery'?'Delivery':'Pickup')
const pageTitle=computed(()=>step.value===3?`Revisar pedido - ${selectedChannel.value.label}`:`Nuevo Pedido - ${selectedChannel.value.label}`)
const pageSubtitle=computed(()=>step.value===1?'Selecciona los productos para agregar al pedido.':step.value===3?(usesHold.value?'Revisa los datos antes de enviar el pedido a cocina.':'Confirma todos los datos de tu vista previa.'):channel.value==='local'?'Agrega y confirma el pedido del cliente.':channel.value==='delivery'?'Completa los datos del pedido para entrega a domicilio.':'Completa los datos del pedido para retiro en el restaurante.')
watch(() => route.query.tipo, requestChannelChange, { immediate: true })

function requestChannelChange(nextChannel) {
  if (accountId.value || nextChannel === channel.value || !orderChannels.some(item => item.id === nextChannel)) return
  if (!lines.value.length) {
    channel.value = nextChannel
    return
  }
  pendingChannel.value = nextChannel
  nextTick(() => {
    if (channelDialog.value && !channelDialog.value.open) channelDialog.value.showModal()
  })
}

function confirmChannelChange() {
  channel.value = pendingChannel.value
  channelDialog.value.close()
  scrollToHeading()
}
watch(channel,()=>{errors.value={};void restoreCartHold()})
watch(details,()=>{
  if(Object.keys(errors.value).length)errors.value=validateOrderDetails(channel.value,details.value,timezone.value,orderTables.value)
},{deep:true})
watch(()=>lines.value.length,value=>{if(!value)step.value=1})
function scrollToHeading(){
  nextTick(()=>{
    const heading=document.querySelector('.new-order-heading h1')
    heading?.focus({preventScroll:true})
    heading?.closest('.dashboard-workspace')?.scrollTo({top:0,behavior:'instant'})
    window.scrollTo({top:0,behavior:'instant'})
  })
}
function goBack(target){step.value=target;errors.value={};stepError.value='';scrollToHeading()}
async function nextStep(){
  if(stepChecking.value||accountLinkError.value||!lines.value.length)return
  stepError.value=''
  if(step.value===2){
    if(channel.value==='local'&&tableStatus.value!=='success'){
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
  if(step.value===1){step.value=2;scrollToHeading();return}
  step.value=3;scrollToHeading()
  }finally{stepChecking.value=false}
}
function editDetails(id){step.value=2;errors.value={};nextTick(()=>{const field=document.getElementById(id);const disclosure=field?.closest('details');if(disclosure)disclosure.open=true;field?.focus();field?.scrollIntoView({block:'center'})})}
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const categoryProducts = computed(() => menu.value.filter(product =>
  product.active !== false && (category.value === 'todos' || product.category === category.value),
))
const products = computed(() => {
  const query = normalize(search.value.trim())
  return categoryProducts.value.filter(product => normalize(product.name + ' ' + product.description).includes(query))
})
const lineOptionLabels=line=>[...productFor(line.productId).options.filter(o=>line.optionIds.includes(o.id)).map(o=>o.label+(o.price?` (+ ${money(o.price)})`:'')),...compositionChanges(productFor(line.productId).ingredients,line.composition)]
const lineOptions=line=>lineOptionLabels(line).join(' · ')
const orderProducts = computed(() => {
  const groups = new Map()
  for (const line of lines.value) {
    if (!groups.has(line.productId)) {
      groups.set(line.productId, { product: productFor(line.productId), units: [], subtotal: 0 })
    }
    const group = groups.get(line.productId)
    const options = lineOptions(line)
    for (let index = 0; index < line.quantity; index++) {
      group.units.push({ line, index, options })
    }
    group.subtotal += line.unitPrice * line.quantity
  }
  return [...groups.values()]
})
async function confirmKitchenPreview() {
  if (accountLinkError.value || kitchenPreview.value || kitchenSending.value || kitchenChecking.value || !lines.value.length) return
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
    channel: channelTitle.value,
    customer: (data.customer || data.receiver || '').trim() || 'Sin nombre de cliente',
    destination: table?.name || (channel.value === 'delivery' ? [data.address,data.city].filter(Boolean).join(', ') : 'Retiro en restaurante'),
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
      units: group.units.map(unit => ({ options: lineOptionLabels(unit.line).join('\n'), notes: unit.line.notes })),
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

async function closeKitchenResult(){
 const sent=Boolean(kitchenPreview.value)
 const completedAccount=kitchenPreview.value?.accountId
 const wasAdding=Boolean(accountId.value)
 kitchenPreview.value=null
 if(sent&&!orderDraft.ended.value){restoringOrder=true;collapsedProducts.value.clear();clear();await nextTick();restoringOrder=false;await orderDraft.load()}
 if(wasAdding&&completedAccount)await navigateTo(`/pedidos/activos?cuenta=${completedAccount}`)
}
async function saveSelection(selection) {
  const { productId, quantity, optionIds, notes, id, unitIndex, composition, extraPrices } = selection
  if (!configure(productId, quantity, optionIds, notes, id, unitIndex, composition, extraPrices)) {
    void restoreCartHold()
    return
  }

  feedback.value = id === null ? 'Producto agregado al carrito.' : 'Producto actualizado.'
  if (id !== null) return

  await revealCartProduct(productId)
}
function saveDishBatch(selections) {
  if (!configureBatch(selections)) return false
  feedback.value = selections.length === 1 ? 'Platillo agregado al carrito.' : `${selections.length} platillos agregados al carrito.`
  void revealCartProduct(selections[0].productId)
  return true
}
async function revealCartProduct(productId) {
  revealingProduct.value = productId
  collapsedProducts.value.delete(productId)
  await nextTick()
  const list = cartList.value
  const group = document.getElementById('cart-product-' + productId)
  revealingProduct.value = null
  if (!list || !group || list.scrollHeight <= list.clientHeight) return

  const top = group.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
  const bottom = top + group.offsetHeight
  const target = group.offsetHeight > list.clientHeight ? bottom - list.clientHeight : top
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  list.scrollTo({ top: target, behavior: reducedMotion ? 'instant' : 'smooth' })
}
function removeSelection(selection) {
  if (remove(selection.id, selection.unitIndex)) {
    void restoreCartHold()
    feedback.value = 'Unidad retirada del pedido.'
    nextTick(() => document.getElementById('current-order-title')?.focus())
  }
}
async function clearCart(){
 if(!await ensureOrderCurrent())return
 if(holdId){try{await updateHold([])}catch{holdError.value='No se pudo liberar el apartado. Reintenta.';return}}
 collapsedProducts.value.clear();clear();await nextTick();orderDraft.change();try{await orderDraft.flush();clearDialog.value.close();await orderDraft.load();feedback.value='Carrito vaciado.'}catch{}
}
function requestOrderCancellation(){
  cancelError.value=''
  cancelDialog.value?.showModal()
}
async function cancelOrder(){
  if(cancellingOrder.value)return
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
    cancelDialog.value?.close()
    await navigateTo('/dashboard')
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
  <EstructuraSistema v-if="session" v-model:search="search" :show-search="!showMenuSettings || !canManageMenu" view="nuevo" search-placeholder="Buscar platillo, bebida, etc…" search-label="Buscar productos del menú">
    <p v-if="menuError" role="alert" class="inventory-validation-banner">{{ menuError }} <button type="button" @click="loadMenu">Reintentar</button></p>
    <ConfiguracionMenuPreview
      v-if="showMenuSettings && canManageMenu"
      ref="menuSettings"
      v-model="menu"
      @back="toggleMenuSettings(false)"
    />
    <main v-show="!showMenuSettings || !canManageMenu" class="new-order-main" :class="{ 'local-client-step': step === 2 && channel === 'local', 'new-order-scroll-step': step !== 1 && (!showMenuSettings || !canManageMenu), 'new-order-menu-step': step === 1 && (!showMenuSettings || !canManageMenu) }">
      <header class="new-order-heading" :class="{ 'new-order-menu-heading': step === 1 }">
        <div class="order-heading-copy">
          <h1 tabindex="-1">{{ pageTitle }}</h1>
          <p>{{ pageSubtitle }}</p>
        </div>
        <div class="order-draft-status" role="status"><span>{{ orderDraft.message.value }}</span>
          <button v-if="!orderDraft.ready.value||orderDraft.conflict.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
          <button v-else-if="orderDraft.message.value.startsWith('No se pudo guardar')" type="button" class="secondary-button" @click="orderDraft.flush().catch(()=>{})">Reintentar guardado</button>
        </div>
        <div v-if="step === 1 && !accountId" class="order-channel-switch" :inert="orderDraft.blocked.value" role="group" aria-label="Tipo de pedido">
          <button v-for="item in orderChannels" :key="item.id" type="button" :aria-pressed="channel === item.id" :class="{active: channel === item.id}" @click="requestChannelChange(item.id)">
            <IconoAplicacion :name="item.icon" />{{ item.label }}
          </button>
        </div>
        <div class="order-heading-actions">
          <button v-if="step === 1 && canManageMenu" ref="menuSettingsButton" type="button" class="secondary-button menu-settings-button" :disabled="orderDraft.blocked.value" aria-label="Recetas, configurar menú" @click="toggleMenuSettings(true)">
            <IconoAplicacion name="recipe-edit" />
            <span>Recetas</span>
          </button>
          <button type="button" class="icon-button close-new-order" :disabled="orderDraft.blocked.value || kitchenSending" aria-label="Cerrar y descartar pedido" @click="requestOrderCancellation">
            <IconoAplicacion name="close" />
          </button>
        </div>
      </header>

      <p v-if="accountLinkError" class="inventory-validation-banner" role="alert">{{ accountLinkError }} <NuxtLink to="/pedidos/nuevo">Ir al pedido abierto</NuxtLink></p>
      <p v-else-if="accountId" role="status">Agregando a la cuenta de {{ details.local.customer || 'consumo' }} · Mesa {{ details.local.tableId }}</p>
      <p v-if="feedback && step!==1" role="status">{{ feedback }}</p>
      <p v-if="holdError" class="inventory-validation-banner" role="alert">{{ holdError }}</p>
      <div :inert="step === 1 && orderDraft.blocked.value" class="order-draft-content">
      <PasosPedido :step="step" :details-label="selectedChannel.details" @back="goBack" />
      <div v-if="step===1" class="order-layout">
        <section class="menu-section" aria-label="Menú de productos">
          <div class="menu-toolbar">
            <div class="menu-categories" role="group" aria-label="Categorías del menú">
              <button v-for="item in previewCategories" :key="item.id" type="button" :class="{active: category === item.id}" :aria-pressed="category === item.id" @click="selectCategory(item.id)">
                <IconoAplicacion :name="item.icon" />{{ item.name }}
              </button>
            </div>
            <label class="menu-search">
              <IconoAplicacion name="search" />
              <input v-model="search" type="search" maxlength="100" placeholder="Buscar en el menú…" aria-label="Buscar en el menú">
            </label>
          </div>
          <div ref="menuProductsScroll" class="menu-products-scroll" tabindex="0" role="region" aria-label="Productos del menú">
            <div v-if="products.length" class="product-grid">
              <article v-for="product in products" :key="product.id" class="product-card">
                <button class="product-photo-button" :aria-label="`Personalizar ${product.name}`" @click="optionsDialog.open(product,null,null,null,$event.currentTarget)">
                  <FotoProductoMenu :product="product" />
                </button>
                <div class="product-card-copy">
                  <h2>{{ product.name }}</h2>
                  <p>{{ product.description }}</p>
                  <strong class="product-price">{{ money(product.price) }}</strong>
                  <button class="add-product-button" :aria-label="`Agregar ${product.name}`" @click="optionsDialog.open(product,null,null,null,$event.currentTarget)">
                    <IconoAplicacion name="plus" />
                  </button>
                </div>
              </article>
            </div>
            <div v-else-if="menuPending" class="menu-empty" role="status"><p>Cargando menú…</p></div>
            <div v-else-if="!menuError" class="menu-empty">
              <IconoAplicacion name="search" />
              <template v-if="!categoryProducts.length">
                <h2 class="menu-empty-category-title">No hay platillos disponibles en esta categoría</h2>
                <button v-if="canManageMenu" type="button" class="text-button menu-empty-create" @click="toggleMenuSettings(true, category)">Ingresar platillos</button>
              </template>
              <template v-else>
                <h2>No encontramos productos</h2>
                <p>Prueba otra búsqueda o categoría.</p>
                <button type="button" class="text-button" @click="search = ''">Limpiar búsqueda</button>
              </template>
            </div>
          </div>
        </section>
        <aside class="current-order" aria-labelledby="current-order-title">
          <header class="cart-heading"><h2 id="current-order-title" tabindex="-1">Pedido actual<span v-if="count" class="cart-count">{{ count }}</span></h2><button class="icon-button" aria-label="Vaciar carrito" :disabled="!lines.length" @click="clearDialog.showModal()"><IconoAplicacion name="trash" /></button></header>
          <p class="sr-only" role="status">{{ feedback }}</p>
          <div v-if="!lines.length" class="empty-cart"><span><IconoAplicacion name="bag" /></span><h3>Tu pedido empieza aquí</h3><p>Agrega productos del menú y personalízalos a tu gusto.</p></div>
          <ul v-else ref="cartList" class="cart-lines" tabindex="0" aria-label="Productos del pedido actual">
            <li v-for="group in orderProducts" :id="'cart-product-' + group.product.id" :key="group.product.id" class="cart-line">
              <div class="cart-group" :class="{ 'is-collapsed': collapsedProducts.has(group.product.id), 'is-revealing': revealingProduct === group.product.id }">
                <button type="button" class="cart-group-heading"
                  :aria-expanded="!collapsedProducts.has(group.product.id)"
                  :aria-controls="'cart-units-' + group.product.id"
                  @click="collapsedProducts.has(group.product.id) ? collapsedProducts.delete(group.product.id) : collapsedProducts.add(group.product.id)">
                  <IconoAplicacion name="chevron" class="cart-group-chevron" aria-hidden="true" />
                  <span class="cart-group-name">{{ group.product.name }} <span>× {{ group.units.length }}</span></span>
                  <strong>{{ money(group.subtotal) }}</strong>
                </button>
                <div :id="'cart-units-' + group.product.id" class="cart-group-detail" :inert="collapsedProducts.has(group.product.id)">
                  <div class="cart-group-detail-inner">
                    <ul class="cart-unit-list">
                      <li v-for="(unit, index) in group.units" :key="`${unit.line.id}-${unit.index}`" class="cart-unit">
                        <div class="cart-unit-copy">
                          <span class="cart-unit-number">Unidad {{ index + 1 }}</span>
                          <p v-if="unit.options" class="cart-line-options">{{ unit.options }}</p>
                          <p v-if="unit.line.notes" class="cart-line-notes">{{ unit.line.notes }}</p>
                        </div>
                        <strong>{{ money(unit.line.unitPrice) }}</strong>
                        <button
                          class="edit-line"
                          :aria-label="`Editar unidad ${index + 1} de ${group.product.name}`"
                          @click="optionsDialog.open(group.product, unit.line, unit.index, index + 1,$event.currentTarget)"
                        >Editar</button>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </li>
          </ul>
          <div class="cart-summary"><div class="cart-subtotal"><span>{{ count }} {{ count===1?'producto':'productos' }}</span><strong>{{ money(total) }}</strong></div><div class="cart-total"><span>Total del pedido</span><strong>{{ money(total) }}</strong></div><p class="cart-help"><IconoAplicacion name="info" /><span>Borrador privado. Guardarlo no confirma el pedido ni lo envía a cocina.</span></p><div class="cart-actions"><button class="secondary-button" @click="requestOrderCancellation">Cancelar</button><button class="primary-button" :disabled="!lines.length" @click="nextStep">Siguiente <IconoAplicacion name="arrow" /></button></div></div>
        </aside>
      </div>
      <template v-else-if="step===2">
        <p v-if="Object.keys(errors).length" class="flow-validation-banner" role="alert">Revisa los campos indicados para continuar.</p>
        <fieldset class="new-order-details-fields" :disabled="orderDraft.blocked.value || stepChecking">
          <DatosCanalPedido :channel="channel" :details="details" :account-linked="Boolean(accountId)" :errors="errors" :timezone="timezone" :tables="orderTables" :preview="usingPreviewTables" :table-status="tableStatus" @retry-tables="refreshTables()" />
        </fieldset>
        <p v-if="stepError" class="flow-validation-banner" role="alert">{{ stepError }}</p>
        <footer class="flow-navigation">
          <button type="button" class="secondary-button" :disabled="stepChecking" @click="goBack(1)">Atrás</button>
          <button v-if="orderDraft.blocked.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
          <button v-else type="button" class="primary-button" :disabled="stepChecking" @click="nextStep">{{ stepChecking?'Comprobando…':'Siguiente' }} <IconoAplicacion name="arrow" /></button>
        </footer>
      </template>
      <template v-else>
        <RevisionPedido :groups="orderProducts" :channel="channel" :details="details" :total="total" :count="count" :attended-by="session.usuario.nombre" :timezone="timezone" :tables="orderTables" @edit="editDetails" @menu="goBack(1)" />
        <details v-if="canManageMenu && hasPermission('inventario.ver') && recipeDemand.length" class="inventory-list-panel order-recipe-demand">
          <summary>Porciones requeridas por las recetas vinculadas</summary>
          <p>Estimación de las recetas base del carrito.</p>
          <ul>
            <li v-for="item in recipeDemand" :key="item.id">{{ item.name }} · {{ item.portions }} {{ item.portions===1 ? 'porción' : 'porciones' }}</li>
          </ul>
        </details>
        <footer class="flow-navigation kitchen-navigation">
          <button class="secondary-button" @click="goBack(2)">Atrás</button>
          <button v-if="orderDraft.blocked.value" type="button" class="secondary-button" :disabled="orderDraft.loading.value" @click="orderDraft.load()">Cargar versión del servidor</button>
          <button v-else class="primary-button" @click="openKitchen">
            <IconoAplicacion name="check" />Enviar a cocina
          </button>
        </footer>
        <dialog ref="kitchenDialog" class="cart-confirm-dialog kitchen-confirm-dialog" aria-labelledby="send-kitchen-title" @cancel="(kitchenSending || pilotUnresolved) && $event.preventDefault()" @close="closeKitchenResult">
          <template v-if="kitchenPreview">
            <ResultadoEnvioPedido :order="kitchenPreview" v-model:destination="printDestination" @close="kitchenDialog.close()">
              <template #actions="{ pdfUrl }">
                <p v-if="receiptPrintError" class="kitchen-print-error" role="alert">{{ receiptPrintError }}</p>
                <p v-else-if="kitchenPreview.printQueued" class="kitchen-print-error" role="status">Comanda en cola de impresión.</p>
                <p v-else-if="!kitchenPreview.repeated" class="kitchen-print-error" role="status">La comanda quedó guardada. Configura la estación de impresión y usa Imprimir comanda.</p>
                <footer class="kitchen-result-actions">
                  <a v-if="pdfUrl" class="secondary-button" :href="pdfUrl" :download="`comanda-${kitchenPreview.folio || kitchenPreview.number}.pdf`">Descargar PDF</a>
                  <button type="button" class="primary-button" :disabled="receiptPrinting" @click="printConfirmedKitchenOrder">Imprimir comanda · {{ printDestination === 'reception' ? 'Recepción' : 'Cocina' }}</button>
                  <button type="button" class="secondary-button" @click="kitchenDialog.close()">Nuevo pedido</button>
                </footer>
              </template>
            </ResultadoEnvioPedido>
          </template>
          <template v-else>
            <h2 id="send-kitchen-title">{{ usesHold || isPilotOrder || needsPilotStatus ? '¿Confirmar envío a cocina?' : '¿Desea confirmar el envío de prueba?' }}</h2>
            <p v-if="usesHold">Se registrará la comanda y se descontarán los insumos del pedido.</p>
            <p v-else-if="isPilotOrder">Se registrará el pedido y se rebajarán las porciones de Freezer cocina.</p>
            <p v-else-if="needsPilotStatus">El sistema verificará si el envío real está habilitado.</p>
            <p v-else>Podrá revisar el resumen del pedido y las comandas de cocina y recepción en vista previa.</p>
            <p v-if="kitchenError" role="alert">{{ kitchenError }}</p>
            <p v-if="pilotUnresolved">Reintenta este mismo envío para recuperar su resultado.</p>
            <footer>
              <button class="secondary-button" :disabled="kitchenSending || pilotUnresolved" autofocus @click="kitchenDialog.close()">Volver al pedido</button>
              <button class="primary-button" :disabled="kitchenSending||kitchenChecking" @click="confirmKitchenPreview">{{ kitchenSending ? 'Confirmando…' : 'Confirmar envío' }}</button>
            </footer>
          </template>
        </dialog>
      </template>
      </div>
    </main>
    <dialog ref="endedOrderDialog" class="cart-confirm-dialog order-ended-dialog" aria-labelledby="order-ended-title" @cancel.prevent="finishEndedOrder">
      <h2 id="order-ended-title">Este pedido ya terminó</h2><p>El pedido ya fue finalizado desde otro dispositivo. Se cerrará el formulario para evitar un envío duplicado.</p>
      <footer><button type="button" class="primary-button" autofocus @click="finishEndedOrder">Cerrar</button></footer>
    </dialog>
    <DialogoOpcionesProducto ref="optionsDialog" :max-units="Math.max(0, 100 - lines.length)" :add-dishes="saveDishBatch" :reserve="usesHold ? reserveSelection : undefined" @discard="restoreCartHold" @save="saveSelection" @remove="removeSelection" />
    <dialog ref="channelDialog" class="cart-confirm-dialog" aria-labelledby="change-channel-title" @close="pendingChannel = ''">
      <h2 id="change-channel-title">¿Cambiar la modalidad del pedido a {{ orderChannels.find(item => item.id === pendingChannel)?.label }}?</h2>
      <p>Se conservarán los productos, las cantidades y las indicaciones. Podrás completar los datos de la nueva modalidad al pulsar Siguiente.</p>
      <footer>
        <button type="button" class="secondary-button" autofocus @click="channelDialog.close()">Cancelar</button>
        <button type="button" class="primary-button" @click="confirmChannelChange">Confirmar cambio</button>
      </footer>
    </dialog>
    <dialog ref="clearDialog" class="cart-confirm-dialog" aria-labelledby="clear-title"><h2 id="clear-title">¿Vaciar el carrito?</h2><p>Se quitarán los productos y sus personalizaciones del carrito.</p><footer><button class="secondary-button" @click="clearDialog.close()">Conservar</button><button class="primary-button" @click="clearCart">Vaciar carrito</button></footer></dialog>
    <dialog ref="cancelDialog" class="cart-confirm-dialog" aria-labelledby="cancel-title" @cancel="cancellingOrder && $event.preventDefault()">
      <h2 id="cancel-title">¿Descartar este pedido?</h2>
      <p>Se descartará el carrito y volverás al inicio. Al entrar de nuevo tendrás que empezar otro pedido.</p>
      <p v-if="cancelError" class="field-error" role="alert">{{ cancelError }}</p>
      <footer>
        <button class="secondary-button" :disabled="cancellingOrder" @click="cancelDialog.close()">Continuar editando</button>
        <button class="primary-button" :disabled="cancellingOrder" @click="cancelOrder">{{ cancellingOrder ? 'Descartando…' : 'Descartar pedido' }}</button>
      </footer>
    </dialog>
  </EstructuraSistema>
</template>

<style scoped>
.order-recipe-demand {
  margin-top: 12px;
}
.order-recipe-demand summary {
  min-height: 44px;
  padding-block: 10px;
  cursor: pointer;
}
.order-recipe-demand :is(p, ul) { margin: 4px 0 8px; }
.kitchen-confirm-dialog {
  width: 590px;
  padding: clamp(18px, 3vw, 30px);
}
.kitchen-confirm-dialog[open]:has(.order-dispatch-preview) { display: flex; flex-direction: column; overflow: hidden; width: 680px; }
.kitchen-result-actions { flex: none; }
.kitchen-result-actions a { text-decoration: none; min-height: 44px; font-size: 16px; }
.kitchen-confirm-dialog .kitchen-print-error { margin: 0; }
.kitchen-confirm-dialog h2 { font-size: clamp(22px, 3vw, 28px); }
.kitchen-confirm-dialog p { font-size: clamp(16px, 2vw, 18px); }
.kitchen-confirm-dialog footer { flex-wrap: wrap; }
.kitchen-confirm-dialog footer button { font-size: 16px; min-height: 44px; }
.current-order .cart-heading h2 { font-size: 20px; }
.current-order .cart-lines {
  margin-inline-end: -10px;
  padding-inline-end: 22px;
  scrollbar-gutter: stable;
}
.cart-group-heading {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  min-height: 36px;
}
.cart-group-heading:focus-visible { outline-offset: -2px; }
.cart-group-chevron { width: 16px; height: 16px; transition: transform 200ms ease; }
.cart-group-detail { display: grid; grid-template-rows: 1fr; opacity: 1; transition: grid-template-rows 200ms ease, opacity 200ms ease; }
.cart-group.is-revealing .cart-group-detail { transition: none; }
.cart-group-detail-inner { min-height: 0; overflow: hidden; }
.cart-group.is-collapsed .cart-group-chevron { transform: rotate(-90deg); }
.cart-group.is-collapsed .cart-group-detail { grid-template-rows: 0fr; opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .cart-group-chevron, .cart-group-detail { transition: none; }
}
.kitchen-navigation :is(.primary-button, .secondary-button) { font-size: 15px; }
.cart-group-name { font-size: 16px; font-weight: 650; overflow-wrap: anywhere; }
.cart-group-name > span { font-size: 13px; white-space: nowrap; }
.cart-group-heading > strong { font-size: 16px; }
.cart-unit {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px 10px;
}
.cart-unit-copy { flex: 1 1 110px; min-width: 0; }
.cart-unit-list { list-style: none; padding: 0; margin: 8px 0 0; }
.cart-unit + .cart-unit { margin-top: 8px; }
.cart-unit-number, .cart-unit > strong { font-size: 14px; }
.cart-group-heading > strong, .cart-unit > strong { white-space: nowrap; }
.current-order .cart-unit-copy p { margin: 2px 0 0; font-size: 13px; }
.cart-unit .edit-line { min-height: 32px; font-size: 13px; }
@container sistema (min-width: 850px) {
  .new-order-main .order-layout {
    grid-template-columns: minmax(0, 1fr) clamp(340px, 34%, 430px);
  }
  .new-order-main .current-order { padding: 20px; }
  .new-order-main .current-order .cart-lines { margin-inline-end: -18px; }
}

.new-order-main { container-type: inline-size; }

.new-order-menu-heading {
  display: grid;
  grid-template-columns: fit-content(48%) minmax(0, 1fr) auto;
  grid-template-areas: "title channels settings" "status status status";
  align-items: center;
  gap: 12px clamp(16px, 4cqi, 56px);
}

.order-heading-copy { grid-area: title; }
.new-order-menu-heading .order-channel-switch { grid-area: channels; justify-self: start; margin: 0; }
.new-order-menu-heading .order-channel-switch button { min-height: 44px; }
.order-heading-actions { grid-area: settings; display: flex; align-items: flex-start; justify-content: flex-end; gap: 8px; }
.close-new-order { width: 44px; height: 44px; }
.menu-settings-button { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-width: 44px; min-height: 44px; padding: 6px 10px; font-size: 12px; }

@container (max-width: 720px) {
  .new-order-menu-heading {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "title settings" "channels channels" "status status";
    column-gap: 12px;
  }
}

/* Escritorio: modalidades debajo del encabezado y antes de los pasos. */
@media (min-width: 1025px) and (pointer: fine) {
  .new-order-menu-heading {
    grid-template-columns: fit-content(60%) minmax(0, 1fr) auto;
    grid-template-areas: "title status settings" "channels channels channels";
    row-gap: 16px;
  }
}

.menu-settings-button svg { width: 22px; height: 22px; }

.new-order-main .order-layout {
  grid-template-columns: minmax(0, 2fr) minmax(250px, 1fr);
  align-items: start;
  gap: 12px;
}

.new-order-main .menu-toolbar { flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
.new-order-main .menu-categories { width: auto; flex-wrap: wrap; flex-shrink: 1; }
.new-order-main .menu-categories button { min-height: 44px; padding-inline: 10px; }
.new-order-main .menu-search { display: flex; min-height: 44px; flex: 1 1 150px; }
.new-order-main .product-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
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
@media (min-width: 651px) and (min-height: 520px) {
  :global(.dashboard-workspace:has(> .new-order-menu-step)) {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100dvh;
    overflow-y: auto;
  }

  .new-order-menu-step {
    display: flex;
    flex-direction: column;
    min-height: 0;
    width: 100%;
  }

  .new-order-menu-step > :not(.order-layout) { flex-shrink: 0; }

  @container (min-width: 651px) {
    .new-order-menu-step .order-layout {
      flex: 1;
      min-height: 0;
      grid-template-rows: minmax(0, 1fr);
      align-items: stretch;
    }

    .new-order-menu-step .menu-section {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    .new-order-menu-step .menu-toolbar { flex-shrink: 0; }

    .new-order-menu-step .menu-products-scroll {
      min-height: 0;
      overflow: auto;
      overscroll-behavior-y: contain;
    }

    .new-order-menu-step .current-order {
      position: static;
      align-self: start;
      display: flex;
      flex-direction: column;
      min-height: 0;
      max-height: 100%;
      overflow: auto;
      overscroll-behavior-y: contain;
    }

    .new-order-menu-step .cart-lines { min-height: 3rem; }
    .new-order-menu-step :is(.cart-heading, .cart-summary) { flex-shrink: 0; }
  }
}

@media (max-height: 420px) {
  .new-order-main .current-order { overflow-y: auto; }
}
.new-order-main .empty-cart { min-height: 155px; padding-block: 14px; }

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
  font-size: 13px;
  line-height: 1.3;
  margin: 0;
}

.new-order-main .product-card-copy > p {
  grid-column: 1 / -1;
  font-size: 11px;
  line-height: 1.35;
  min-height: 0;
  margin: 0;
}

.product-price { align-self: end; font-size: 14px; }
.new-order-main .add-product-button { width: 44px; height: 44px; }

@container (min-width: 970px) {
  .new-order-main .menu-toolbar { flex-wrap: nowrap; }
  .new-order-main .menu-search { flex-basis: 0; }
}

@container (max-width: 820px) {
  .new-order-main .product-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@container (max-width: 650px) {
  .new-order-main .order-layout { grid-template-columns: minmax(0, 1fr); }
  .new-order-main .current-order { position: static; }
  .new-order-main .current-order .cart-lines { max-height: 50dvh; min-height: 0; }
}

@container (max-width: 420px) {
  .new-order-main .menu-search { flex-basis: 100%; }
}
</style>

<style scoped>
.order-draft-content{display:contents}
.order-draft-status{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0 16px;color:var(--muted,#78849a);font-size:13px}
.order-draft-status button{min-height:44px}
.order-ended-dialog{box-sizing:border-box;width:min(420px,calc(100vw - 32px));padding:22px 24px;border-radius:14px}
.order-ended-dialog h2{margin:0 0 10px;font-size:22px;line-height:1.25}
.order-ended-dialog p{margin:0;font-size:15px;line-height:1.5}
.order-ended-dialog footer{margin-top:18px}
</style>

<style scoped>
.new-order-heading .order-draft-status{grid-area:status;justify-self:end;justify-content:flex-end;text-align:right;min-width:0;max-width:340px;margin:0;font-size:13px;line-height:1.4;color:var(--muted,#78849f)}
.new-order-heading .order-draft-status:empty{display:none}
@media(min-width:1025px) and (pointer:fine){
 .new-order-menu-heading .order-draft-status{justify-self:start;justify-content:flex-start;align-self:start;text-align:left;margin-top:12px;max-width:100%}
}

@container(max-width:720px){
 .new-order-heading .order-draft-status{justify-self:start;justify-content:flex-start;text-align:left;max-width:100%}
}
</style>

<style scoped>
/* El contenedor desplazable no es el control que abrió el diálogo. */
.menu-products-scroll{overflow-anchor:none}
.menu-products-scroll:focus{outline:none}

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
.product-photo-button:focus:not(:focus-visible),.add-product-button:focus:not(:focus-visible){outline:none}
</style>
