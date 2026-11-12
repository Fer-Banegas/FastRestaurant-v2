<script setup>
import { previewCategories, formatPreviewMoney as money } from '~/data/menuPreview'
import { orderChannels,validateOrderDetails } from '~/data/orderFlowPreview'
definePageMeta({middleware:['auth','order-preview']})
useHead({title:'Nuevo pedido | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const { hasPermission } = usePermissions()
// El permiso de catálogo habilita únicamente la edición del menú de ejemplo en memoria.
const canManageMenu = computed(() => hasPermission('menu.gestionar') || hasPermission('inventario.insumos.editar'))
const menuDialog = ref(null)
const search=ref('')
const category=ref('alimentos')
const optionsDialog=ref(null)
const clearDialog=ref(null)
const cancelDialog=ref(null)
const feedback=ref('')
const {menu,productFor,lines,total,count,channel,step,details,configure,changeQuantity,remove,clear}=useOrderPreview()
const route=useRoute()
const errors=ref({})
const previewNotice=ref(false)
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const selectedChannel=computed(()=>orderChannels.find(c=>c.id===channel.value))
const channelTitle=computed(()=>channel.value==='local'?'Comer en restaurante':channel.value==='delivery'?'Delivery':'Pickup')
const pageTitle=computed(()=>step.value===3?`Revisar pedido (${channelTitle.value})`:channel.value==='local'?'Nuevo pedido':`Nuevo pedido (${channelTitle.value})`)
const pageSubtitle=computed(()=>step.value===1?'Selecciona los productos para agregar al pedido.':step.value===3?'Confirma todos los datos de tu vista previa.':channel.value==='local'?'Agrega y confirma el pedido del cliente.':channel.value==='delivery'?'Completa los datos del pedido para entrega a domicilio.':'Completa los datos del pedido para retiro en el restaurante.')
watch(()=>route.query.tipo,value=>{if(orderChannels.some(c=>c.id===value))channel.value=value},{immediate:true})
watch(channel,()=>{errors.value={};previewNotice.value=false})
watch(details,()=>{
  if(Object.keys(errors.value).length)errors.value=validateOrderDetails(channel.value,details.value,timezone.value)
},{deep:true})
watch(()=>lines.value.length,value=>{if(!value)step.value=1})
function scrollToHeading(){nextTick(()=>{document.querySelector('.new-order-heading h1')?.focus();window.scrollTo({top:0,behavior:'instant'})})}
function goBack(target){step.value=target;errors.value={};previewNotice.value=false;scrollToHeading()}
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
function editDetails(id){step.value=2;errors.value={};previewNotice.value=false;nextTick(()=>{const field=document.getElementById(id);const disclosure=field?.closest('details');if(disclosure)disclosure.open=true;field?.focus();field?.scrollIntoView({block:'center'})})}
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const products=computed(()=>menu.value.filter(p=>p.active !== false && (category.value==='todos'||p.category===category.value)&&normalize(p.name+' '+p.description).includes(normalize(search.value.trim()))))
const lineOptions=line=>productFor(line.productId).options.filter(o=>line.optionIds.includes(o.id)).map(o=>o.label+(o.price?` (+ ${money(o.price)})`:'')).join(' · ')
function saveSelection(selection){
  if(configure(selection.productId,selection.quantity,selection.optionIds,selection.notes,selection.id))feedback.value=selection.id===null?'Producto agregado al carrito.':'Producto actualizado.'
}
function clearCart(){clear();clearDialog.value.close();feedback.value='Carrito vaciado.'}
async function cancelOrder(){clear();cancelDialog.value?.close();await navigateTo('/dashboard')}
</script>
<template>
  <EstructuraSistema v-if="session" v-model:search="search" view="nuevo" search-placeholder="Buscar platillo, bebida, etc…" search-label="Buscar productos del menú">
    <main class="new-order-main" :class="{'local-client-step':step===2 && channel==='local'}">
      <header class="new-order-heading" :class="{ 'new-order-menu-heading': step === 1 }">
        <div class="order-heading-copy">
          <h1 tabindex="-1">{{ pageTitle }}</h1>
          <p>{{ pageSubtitle }}</p>
        </div>
        <div v-if="step === 1" class="order-channel-switch" role="group" aria-label="Tipo de pedido">
          <button v-for="item in orderChannels" :key="item.id" type="button" :aria-pressed="channel === item.id" :class="{active: channel === item.id}" @click="channel = item.id">
            <IconoAplicacion :name="item.icon" />{{ item.label }}
          </button>
        </div>
        <button v-if="step === 1 && canManageMenu" type="button" class="secondary-button menu-settings-button" title="Configurar menú y recetas" aria-label="Configurar menú y recetas" @click="menuDialog.open()">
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
        </section>
        <aside class="current-order" aria-labelledby="current-order-title">
          <header class="cart-heading"><h2 id="current-order-title">Pedido actual<span v-if="count" class="cart-count">{{ count }}</span></h2><button class="icon-button" aria-label="Vaciar carrito" :disabled="!lines.length" @click="clearDialog.showModal()"><IconoAplicacion name="trash" /></button></header>
          <p class="sr-only" role="status">{{ feedback }}</p>
          <div v-if="!lines.length" class="empty-cart"><span><IconoAplicacion name="bag" /></span><h3>Tu pedido empieza aquí</h3><p>Agrega productos del menú y personalízalos a tu gusto.</p></div>
          <ul v-else class="cart-lines"><li v-for="line in lines" :key="line.id" class="cart-line"><div class="cart-line-product"><FotoProductoMenu :product="productFor(line.productId)" /><div><h3>{{ productFor(line.productId).name }}</h3><strong>{{ money(line.unitPrice) }}</strong></div><div class="cart-line-controls"><div class="quantity-control"><button :disabled="line.quantity<=1" :aria-label="`Disminuir ${productFor(line.productId).name}`" @click="changeQuantity(line.id,-1)"><IconoAplicacion name="minus" /></button><span>{{ line.quantity }}</span><button :disabled="line.quantity>=99" :aria-label="`Aumentar ${productFor(line.productId).name}`" @click="changeQuantity(line.id,1)"><IconoAplicacion name="plus" /></button></div><button class="edit-line" :aria-label="`Editar ${productFor(line.productId).name}`" @click="optionsDialog.open(productFor(line.productId),line)">Editar</button></div></div><p v-if="lineOptions(line)" class="cart-line-options">{{ lineOptions(line) }}</p><p v-if="line.notes" class="cart-line-notes">{{ line.notes }}</p><footer><button class="remove-line" :aria-label="`Quitar ${productFor(line.productId).name}`" @click="remove(line.id);feedback='Producto retirado del carrito.'"><IconoAplicacion name="trash" />Quitar</button><strong>{{ money(line.unitPrice*line.quantity) }}</strong></footer></li></ul>
          <div class="cart-summary"><div class="cart-subtotal"><span>{{ count }} {{ count===1?'producto':'productos' }}</span><strong>{{ money(total) }}</strong></div><div class="cart-total"><span>Total del pedido</span><strong>{{ money(total) }}</strong></div><p class="cart-help"><IconoAplicacion name="info" /><span>Este carrito es una vista previa. No se guarda ni se envía a cocina.</span></p><div class="cart-actions"><button class="secondary-button" @click="lines.length?cancelDialog.showModal():cancelOrder()">Cancelar</button><button class="primary-button" :disabled="!lines.length" @click="nextStep">Siguiente <IconoAplicacion name="arrow" /></button></div></div>
        </aside>
      </div>
      <template v-else-if="step===2">
        <p v-if="Object.keys(errors).length" class="flow-validation-banner" role="alert">Revisa los campos indicados para continuar.</p>
        <DatosCanalPedido :channel="channel" :details="details" :errors="errors" :timezone="timezone" />
        <footer class="flow-navigation"><button class="secondary-button" @click="goBack(1)">Atrás</button><button class="primary-button" @click="nextStep">Siguiente <IconoAplicacion name="arrow" /></button></footer>
      </template>
      <template v-else>
        <RevisionPedido :product-for="productFor" :channel="channel" :details="details" :lines="lines" :total="total" :count="count" :attended-by="session.usuario.nombre" :timezone="timezone" @edit="editDetails" @menu="goBack(1)" />
        <p v-if="previewNotice" class="preview-finish-notice" role="status"><IconoAplicacion name="info" />Vista previa completada. No se ha guardado el pedido, registrado un pago ni enviado a cocina.</p>
        <footer class="flow-navigation"><button class="secondary-button" @click="goBack(2)">Atrás</button><div class="finish-preview-actions"><span>Envío real a cocina pendiente de implementación</span><button class="primary-button" @click="previewNotice=true"><IconoAplicacion name="check" />Finalizar vista previa</button></div></footer>
      </template>
    </main>
    <DialogoOpcionesProducto ref="optionsDialog" @save="saveSelection" />
    <GestionMenuPreview v-if="canManageMenu" ref="menuDialog" v-model="menu" />
    <dialog ref="clearDialog" class="cart-confirm-dialog" aria-labelledby="clear-title"><h2 id="clear-title">¿Vaciar el carrito?</h2><p>Se quitarán los productos y sus personalizaciones de esta vista previa.</p><footer><button class="secondary-button" @click="clearDialog.close()">Conservar</button><button class="primary-button" @click="clearCart">Vaciar carrito</button></footer></dialog>
    <dialog ref="cancelDialog" class="cart-confirm-dialog" aria-labelledby="cancel-title"><h2 id="cancel-title">¿Cancelar este pedido?</h2><p>Se vaciará el carrito y volverás al inicio. No hay un pedido guardado.</p><footer><button class="secondary-button" @click="cancelDialog.close()">Continuar editando</button><button class="primary-button" @click="cancelOrder">Cancelar pedido</button></footer></dialog>
  </EstructuraSistema>
</template>

<style scoped>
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
.new-order-main .current-order { margin-top: 0; }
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
}

@container (max-width: 420px) {
  .new-order-main .menu-search { flex-basis: 100%; }
}
</style>
