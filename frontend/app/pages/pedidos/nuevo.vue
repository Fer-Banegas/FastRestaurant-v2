<script setup>
import { previewCategories, formatPreviewMoney as money } from '~/data/menuPreview'
import { orderChannels,previewTables,validateOrderDetails } from '~/data/orderFlowPreview'
import { operationUuid } from '~/utils/operationUuid'
definePageMeta({middleware:['auth','order-preview']})
useHead({title:'Nuevo pedido | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const { hasPermission } = usePermissions()
// El permiso de catálogo habilita únicamente la edición del menú de ejemplo en memoria.
const canManageMenu = computed(() => hasPermission('menu.gestionar') || hasPermission('inventario.insumos.editar'))
const showMenuSettings = ref(false)
const menuSettingsButton = ref(null)
const menuSettings = ref(null)

async function toggleMenuSettings(open) {
  showMenuSettings.value = open
  await nextTick()
  if (open) menuSettings.value?.focusHeading()
  else menuSettingsButton.value?.focus()
}
const search=ref('')
const category=ref('alimentos')
const optionsDialog=ref(null)
const clearDialog=ref(null)
const cancelDialog=ref(null)
const channelDialog=ref(null)
const pendingChannel=ref('')
const cartList=ref(null)
const revealingProduct=ref(null)
const feedback=ref('')
const {menu,productFor,lines,total,count,channel,step,details,configure,remove,clear}=useOrderPreview()
const recipeDemand=computed(()=>{
 const required=new Map()
 for(const line of lines.value){
  for(const ingredient of productFor(line.productId)?.ingredients??[]){
   if(!ingredient.inventory)continue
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
const kitchenDialog=ref(null)
const kitchenPreview=ref(null)
const kitchenSending=ref(false)
const kitchenError=ref('')
const pilotUnresolved=ref(false)
const pilotProduct=ref(null)
const pilotStatus=ref('pending')
let pilotRequest
const isPilotProduct=product=>Boolean(pilotProduct.value&&product?.name.trim().toLowerCase()===pilotProduct.value.name.toLowerCase())
const isPilotOrder=computed(()=>lines.value.some(line=>isPilotProduct(productFor(line.productId))))
const needsPilotStatus=computed(()=>session.value?.usuario.identificador==='admin.prueba'&&pilotStatus.value!=='ready'&&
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
const previewSequence=useState('order-preview-sequence', () => 0)
const collapsedProducts=ref(new Set())
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const selectedChannel=computed(()=>orderChannels.find(c=>c.id===channel.value))
const channelTitle=computed(()=>channel.value==='local'?'Comer en restaurante':channel.value==='delivery'?'Delivery':'Pickup')
const pageTitle=computed(()=>step.value===3?`Revisar pedido (${channelTitle.value})`:channel.value==='local'?'Nuevo pedido':`Nuevo pedido (${channelTitle.value})`)
const pageSubtitle=computed(()=>step.value===1?'Selecciona los productos para agregar al pedido.':step.value===3?'Confirma todos los datos de tu vista previa.':channel.value==='local'?'Agrega y confirma el pedido del cliente.':channel.value==='delivery'?'Completa los datos del pedido para entrega a domicilio.':'Completa los datos del pedido para retiro en el restaurante.')
watch(() => route.query.tipo, requestChannelChange, { immediate: true })

function requestChannelChange(nextChannel) {
  if (nextChannel === channel.value || !orderChannels.some(item => item.id === nextChannel)) return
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
watch(channel,()=>{errors.value={}})
watch(details,()=>{
  if(Object.keys(errors.value).length)errors.value=validateOrderDetails(channel.value,details.value,timezone.value)
},{deep:true})
watch(()=>lines.value.length,value=>{if(!value)step.value=1})
function scrollToHeading(){nextTick(()=>{document.querySelector('.new-order-heading h1')?.focus();window.scrollTo({top:0,behavior:'instant'})})}
function goBack(target){step.value=target;errors.value={};scrollToHeading()}
function nextStep(){
  if(!lines.value.length)return
  if(step.value===1){step.value=2;scrollToHeading();return}
  errors.value=validateOrderDetails(channel.value,details.value,timezone.value)
  if(Object.keys(errors.value).length){
    nextTick(()=>{
      const first=document.querySelector('.order-details-form [aria-invalid="true"]') || document.getElementById('error-tableId')
      first?.scrollIntoView({block:'center'});first?.focus()
    });return
  }
  step.value=3;scrollToHeading()
}
function editDetails(id){step.value=2;errors.value={};nextTick(()=>{const field=document.getElementById(id);const disclosure=field?.closest('details');if(disclosure)disclosure.open=true;field?.focus();field?.scrollIntoView({block:'center'})})}
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const products=computed(()=>menu.value.filter(p=>p.active !== false && (category.value==='todos'||p.category===category.value)&&normalize(p.name+' '+p.description).includes(normalize(search.value.trim()))))
const lineOptions=line=>productFor(line.productId).options.filter(o=>line.optionIds.includes(o.id)).map(o=>o.label+(o.price?` (+ ${money(o.price)})`:'')).join(' · ')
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
  if (kitchenPreview.value || kitchenSending.value || !lines.value.length) return
  if(needsPilotStatus.value){
    await loadPilot()
    if(needsPilotStatus.value){
      kitchenError.value='No se pudo consultar el estado del envío real. Reintenta.'
      return
    }
    if(kitchenPreview.value || kitchenSending.value || !kitchenDialog.value?.open)return
  }

  const data = details.value[channel.value]
  const table = previewTables.find(item => item.id === data.tableId)
  const summary = {
    channel: channelTitle.value,
    customer: (data.customer || data.receiver || '').trim() || 'Sin nombre de cliente',
    destination: table?.name || (channel.value === 'delivery' ? data.address : 'Retiro en restaurante'),
    destinationLabel: channel.value === 'local' ? 'Mesa' : 'Entrega',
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
      units: group.units.map(unit => ({ options: unit.options, notes: unit.line.notes })),
    })),
  }
  if(isPilotOrder.value){
    if(channel.value!=='local'||data.tableId!==1||lines.value.some(line=>
      !isPilotProduct(productFor(line.productId))||line.optionIds.length||line.unitPrice!==pilotProduct.value.price)){
      kitchenError.value='El envío real admite únicamente Pollo guisado para Mesa 1, al precio del piloto y sin extras.'
      return
    }
    const body={table:1,product:pilotProduct.value.id,quantity:count.value,people:data.people,
      customer:(data.customer||'').trim(),
      notes:[data.customerNotes,data.instructions,...lines.value.map(line=>line.notes)].filter(Boolean).join('\n')}
    const fingerprint=JSON.stringify(body)
    if(pilotRequest?.fingerprint!==fingerprint)pilotRequest={fingerprint,operation:operationUuid()}
    kitchenError.value=''
    kitchenSending.value=true
    try{
      const result=await $fetch('/api/pedidos/piloto/enviar',{
        method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...body,operation:pilotRequest.operation},
      })
      kitchenPreview.value={...summary,number:result.number,real:true}
      pilotRequest=null
      pilotUnresolved.value=false
    }catch(error){
      const status=error.response?.status
      pilotUnresolved.value=!status||status>=500
      kitchenError.value=error.data?.message||'No se pudo confirmar la respuesta. Reintenta el mismo envío.'
    }finally{
      kitchenSending.value=false
    }
  }else{
    previewSequence.value+=1
    kitchenPreview.value={...summary,number:`PRUEBA-${String(previewSequence.value).padStart(4, '0')}`}
  }
  nextTick(() => document.getElementById('send-kitchen-title')?.focus())
}

function closeKitchenResult(){
 const sent=kitchenPreview.value?.real
 kitchenPreview.value=null
 if(sent){collapsedProducts.value.clear();clear()}
}
async function saveSelection(selection) {
  const { productId, quantity, optionIds, notes, id, unitIndex } = selection
  if (!configure(productId, quantity, optionIds, notes, id, unitIndex)) return

  feedback.value = id === null ? 'Producto agregado al carrito.' : 'Producto actualizado.'
  if (id !== null) return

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
    feedback.value = 'Unidad retirada del pedido.'
    nextTick(() => document.getElementById('current-order-title')?.focus())
  }
}
function clearCart(){collapsedProducts.value.clear();clear();clearDialog.value.close();feedback.value='Carrito vaciado.'}
async function cancelOrder(){clear();cancelDialog.value?.close();await navigateTo('/dashboard')}
</script>
<template>
  <EstructuraSistema v-if="session" v-model:search="search" :show-search="!showMenuSettings || !canManageMenu" view="nuevo" search-placeholder="Buscar platillo, bebida, etc…" search-label="Buscar productos del menú">
    <ConfiguracionMenuPreview
      v-if="showMenuSettings && canManageMenu"
      ref="menuSettings"
      v-model="menu"
      @back="toggleMenuSettings(false)"
    />
    <main v-show="!showMenuSettings || !canManageMenu" class="new-order-main" :class="{ 'local-client-step': step === 2 && channel === 'local', 'new-order-menu-step': step === 1 && (!showMenuSettings || !canManageMenu) }">
      <header class="new-order-heading" :class="{ 'new-order-menu-heading': step === 1 }">
        <div class="order-heading-copy">
          <h1 tabindex="-1">{{ pageTitle }}</h1>
          <p>{{ pageSubtitle }}</p>
        </div>
        <div v-if="step === 1" class="order-channel-switch" role="group" aria-label="Tipo de pedido">
          <button v-for="item in orderChannels" :key="item.id" type="button" :aria-pressed="channel === item.id" :class="{active: channel === item.id}" @click="requestChannelChange(item.id)">
            <IconoAplicacion :name="item.icon" />{{ item.label }}
          </button>
        </div>
        <button v-if="step === 1 && canManageMenu" ref="menuSettingsButton" type="button" class="secondary-button menu-settings-button" title="Configurar menú y recetas" aria-label="Configurar menú y recetas" @click="toggleMenuSettings(true)">
          <IconoAplicacion name="settings" />
        </button>
      </header>
      <PasosPedido :step="step" :details-label="selectedChannel.details" @back="goBack" />
      <div v-if="step===1" class="order-layout">
        <section class="menu-section" aria-label="Menú de productos de ejemplo">
          <div class="menu-toolbar">
            <div class="menu-categories" role="group" aria-label="Categorías del menú">
              <button v-for="item in previewCategories" :key="item.id" type="button" :class="{active: category === item.id}" :aria-pressed="category === item.id" @click="category = item.id">
                <IconoAplicacion :name="item.icon" />{{ item.name }}
              </button>
            </div>
            <label class="menu-search">
              <IconoAplicacion name="search" />
              <input v-model="search" type="search" maxlength="100" placeholder="Buscar en el menú…" aria-label="Buscar en el menú">
            </label>
          </div>
          <div class="menu-products-scroll" tabindex="0" role="region" aria-label="Productos del menú">
            <div v-if="products.length" class="product-grid">
              <article v-for="product in products" :key="product.id" class="product-card">
                <button class="product-photo-button" :aria-label="`Personalizar ${product.name}`" @click="optionsDialog.open(product)">
                  <FotoProductoMenu :product="product" />
                </button>
                <div class="product-card-copy">
                  <h2>{{ product.name }}</h2>
                  <p>{{ product.description }}</p>
                  <strong class="product-price">{{ money(product.price) }}</strong>
                  <button class="add-product-button" :aria-label="`Agregar ${product.name}`" @click="optionsDialog.open(product)">
                    <IconoAplicacion name="plus" />
                  </button>
                </div>
              </article>
            </div>
            <div v-else class="menu-empty"><IconoAplicacion name="search" /><h2>No encontramos productos</h2><p>Prueba otra búsqueda o categoría.</p><button class="text-button" @click="search='';category='alimentos'">Restablecer menú</button></div>
            <p class="menu-preview-note"><IconoAplicacion name="info" />Productos, precios y opciones de ejemplo para revisar la interfaz.</p>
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
                          @click="optionsDialog.open(group.product, unit.line, unit.index, index + 1)"
                        >Editar</button>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </li>
          </ul>
          <div class="cart-summary"><div class="cart-subtotal"><span>{{ count }} {{ count===1?'producto':'productos' }}</span><strong>{{ money(total) }}</strong></div><div class="cart-total"><span>Total del pedido</span><strong>{{ money(total) }}</strong></div><p class="cart-help"><IconoAplicacion name="info" /><span>Este carrito es una vista previa. No se guarda ni se envía a cocina.</span></p><div class="cart-actions"><button class="secondary-button" @click="lines.length?cancelDialog.showModal():cancelOrder()">Cancelar</button><button class="primary-button" :disabled="!lines.length" @click="nextStep">Siguiente <IconoAplicacion name="arrow" /></button></div></div>
        </aside>
      </div>
      <template v-else-if="step===2">
        <p v-if="Object.keys(errors).length" class="flow-validation-banner" role="alert">Revisa los campos indicados para continuar.</p>
        <DatosCanalPedido :channel="channel" :details="details" :errors="errors" :timezone="timezone" />
        <footer class="flow-navigation"><button class="secondary-button" @click="goBack(1)">Atrás</button><button class="primary-button" @click="nextStep">Siguiente <IconoAplicacion name="arrow" /></button></footer>
      </template>
      <template v-else>
        <RevisionPedido :groups="orderProducts" :channel="channel" :details="details" :total="total" :count="count" :attended-by="session.usuario.nombre" :timezone="timezone" @edit="editDetails" @menu="goBack(1)" />
        <details v-if="canManageMenu && hasPermission('inventario.ver') && recipeDemand.length" class="inventory-list-panel order-recipe-demand">
          <summary>Porciones requeridas por las recetas vinculadas</summary>
          <p>Estimación de las recetas base del carrito.</p>
          <ul>
            <li v-for="item in recipeDemand" :key="item.id">{{ item.name }} · {{ item.portions }} {{ item.portions===1 ? 'porción' : 'porciones' }}</li>
          </ul>
        </details>
        <footer class="flow-navigation kitchen-navigation">
          <button class="secondary-button" @click="goBack(2)">Atrás</button>
          <button class="primary-button" @click="kitchenError='';kitchenDialog.showModal()">
            <IconoAplicacion name="check" />Enviar a cocina
          </button>
        </footer>
        <dialog ref="kitchenDialog" class="cart-confirm-dialog kitchen-confirm-dialog" aria-labelledby="send-kitchen-title" @cancel="(kitchenSending || pilotUnresolved) && $event.preventDefault()" @close="closeKitchenResult">
          <template v-if="kitchenPreview">
            <ResultadoEnvioPedido :order="kitchenPreview" />
            <footer><button class="secondary-button" @click="kitchenDialog.close()">{{ kitchenPreview.real ? 'Nuevo pedido' : 'Volver al pedido' }}</button></footer>
          </template>
          <template v-else>
            <h2 id="send-kitchen-title">{{ isPilotOrder || needsPilotStatus ? '¿Confirmar envío a cocina?' : '¿Desea confirmar el envío de prueba?' }}</h2>
            <p v-if="isPilotOrder">Se registrará el pedido y se rebajarán las porciones de Freezer cocina.</p>
            <p v-else-if="needsPilotStatus">El sistema verificará si el envío real está habilitado.</p>
            <p v-else>Podrá revisar el resumen del pedido y las comandas de cocina y recepción en vista previa.</p>
            <p v-if="kitchenError" role="alert">{{ kitchenError }}</p>
            <p v-if="pilotUnresolved">Reintenta este mismo envío para recuperar su resultado.</p>
            <footer>
              <button class="secondary-button" :disabled="kitchenSending || pilotUnresolved" autofocus @click="kitchenDialog.close()">Volver al pedido</button>
              <button class="primary-button" :disabled="kitchenSending" @click="confirmKitchenPreview">{{ kitchenSending ? 'Confirmando…' : 'Confirmar envío' }}</button>
            </footer>
          </template>
        </dialog>
      </template>
    </main>
    <DialogoOpcionesProducto ref="optionsDialog" @save="saveSelection" @remove="removeSelection" />
    <dialog ref="channelDialog" class="cart-confirm-dialog" aria-labelledby="change-channel-title" @close="pendingChannel = ''">
      <h2 id="change-channel-title">¿Cambiar la modalidad del pedido a {{ orderChannels.find(item => item.id === pendingChannel)?.label }}?</h2>
      <p>Se conservarán los productos, las cantidades y las indicaciones. Podrás completar los datos de la nueva modalidad al pulsar Siguiente.</p>
      <footer>
        <button type="button" class="secondary-button" autofocus @click="channelDialog.close()">Cancelar</button>
        <button type="button" class="primary-button" @click="confirmChannelChange">Confirmar cambio</button>
      </footer>
    </dialog>
    <dialog ref="clearDialog" class="cart-confirm-dialog" aria-labelledby="clear-title"><h2 id="clear-title">¿Vaciar el carrito?</h2><p>Se quitarán los productos y sus personalizaciones de esta vista previa.</p><footer><button class="secondary-button" @click="clearDialog.close()">Conservar</button><button class="primary-button" @click="clearCart">Vaciar carrito</button></footer></dialog>
    <dialog ref="cancelDialog" class="cart-confirm-dialog" aria-labelledby="cancel-title"><h2 id="cancel-title">¿Cancelar este pedido?</h2><p>Se vaciará el carrito y volverás al inicio. No hay un pedido guardado.</p><footer><button class="secondary-button" @click="cancelDialog.close()">Continuar editando</button><button class="primary-button" @click="cancelOrder">Cancelar pedido</button></footer></dialog>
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
.kitchen-confirm-dialog:has(.order-dispatch-preview) { width: 680px; }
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
  grid-template-areas: "title channels settings";
  align-items: center;
  gap: 12px clamp(16px, 4cqi, 56px);
}

.order-heading-copy { grid-area: title; }
.new-order-menu-heading .order-channel-switch { grid-area: channels; justify-self: start; margin: 0; }
.new-order-menu-heading .order-channel-switch button { min-height: 44px; }
.menu-settings-button { grid-area: settings; min-width: 44px; min-height: 44px; }

@container (max-width: 720px) {
  .new-order-menu-heading {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "title settings" "channels channels";
    column-gap: 12px;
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
