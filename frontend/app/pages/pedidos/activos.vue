<script setup>
import { prebillLines } from '../../../../shared/prebill.mjs'
import { ticketDocument } from '~/utils/kitchenTicketPdf.js'
import { operationUuid } from '~/utils/operationUuid'
definePageMeta({ middleware: ['auth', 'order-preview'] })
useHead({ title: 'Pedidos activos | FastRestaurant' })
const { session } = useAuth()
const route = useRoute()
const search = ref('')
const selected = ref(null)
const {menu,loadMenu,catalogPending,catalogError}=useMenuCatalog()
const product = ref('')
const quantity = ref(1)
const adding = ref(false)
let consumptionKey
const endpoint = account => `/api/pedidos/cuentas/${account.test?'prueba/':''}${encodeURIComponent(account.id)}`
const dialog = ref(null)
const pdf = ref('')
const pages = ref([])
const message = ref('')
const errorMessage = ref('')
const busy = ref(false)
const printedPrebill = ref(false)
let printKey
const { data, status, error, refresh } = await useFetch('/api/pedidos/cuentas', { server: false })
const matches = account => `${account.cliente ?? ''} Mesa ${account.mesa}`
  .toLocaleLowerCase('es').includes(search.value.trim().toLocaleLowerCase('es'))
const accounts = computed(() => [...(data.value?.accounts ?? []), ...(data.value?.testAccounts ?? [])].filter(matches))
const previews = computed(() => (data.value?.previews ?? []).filter(matches))
const money = value => new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' }).format(value)

async function openAccount(id,test=false) {
  adding.value = false
  errorMessage.value = ''
  message.value = ''
  selected.value = null
  try {
    selected.value = await $fetch(endpoint({id,test}))
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo cargar la cuenta.'
  }
}
function startTestConsumption() {
  product.value=''
  quantity.value=1
  consumptionKey=undefined
  adding.value=true
  void loadMenu()
}
async function addTestConsumption() {
  const account=selected.value
  if (!account?.test || busy.value) return
  busy.value=true
  errorMessage.value=''
  try {
    consumptionKey??=operationUuid()
    selected.value=await $fetch(`${endpoint(account)}/consumos`,{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},
      body:{product:product.value,quantity:quantity.value,key:consumptionKey},
    })
    adding.value=false
    await refresh()
  } catch (error) {
    errorMessage.value=error.data?.message||'No se pudo confirmar el consumo de prueba. Reintenta.'
  } finally { busy.value=false }
}
function releasePreview() {
  if (pdf.value) URL.revokeObjectURL(pdf.value)
  pages.value.forEach(url => URL.revokeObjectURL(url))
  pdf.value = ''
  pages.value = []
}
async function preview() {
  if (busy.value || !selected.value) return
  const id = selected.value.id
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  releasePreview()
  try {
    const account = await $fetch(endpoint(selected.value))
    if (selected.value?.id !== id) return
    const result = await ticketDocument(prebillLines(account, { taxExample: Boolean(account.test) }), 215.43)
    if (selected.value?.id !== id) return
    selected.value = account
    pdf.value = URL.createObjectURL(result.pdf)
    pages.value = result.previews.map(blob => URL.createObjectURL(blob))
    printKey = operationUuid()
    printedPrebill.value = false
    dialog.value.showModal()
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo generar la precuenta.'
  } finally { busy.value = false }
}
async function printPrebill() {
  if (!selected.value || busy.value) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    await $fetch(`${endpoint(selected.value)}/precuenta`, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' },
      body: { key: printKey, revision: selected.value.revision },
    })
    printedPrebill.value = true
    printKey = operationUuid()
    message.value = 'Precuenta enviada a la cola de impresión.'
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo confirmar la solicitud. Puedes reintentar desde esta vista.'
  } finally { busy.value = false }
}
onMounted(() => { if (typeof route.query.cuenta === 'string') void openAccount(route.query.cuenta) })
onBeforeUnmount(releasePreview)
</script>

<template>
  <EstructuraSistema v-if="session" v-model:search="search" view="activos" search-label="Buscar cuenta" search-placeholder="Buscar cliente o mesa">
    <main class="dashboard-main account-page">
      <header class="account-heading">
        <div><h1>Pedidos activos</h1><p>Cuentas de consumo en mesa</p></div>
        <NuxtLink class="primary-button" to="/pedidos/nuevo">Nuevo pedido</NuxtLink>
      </header>
      <p v-if="error" role="alert">No se pudieron consultar las cuentas. <button class="secondary-button" @click="refresh()">Reintentar</button></p>
      <div v-else class="account-layout">
        <section class="account-list" aria-label="Cuentas activas" :aria-busy="status === 'pending'">
          <p v-if="status === 'pending'">Consultando cuentas…</p>
          <p v-else-if="!accounts.length">No hay cuentas activas que coincidan.</p>
          <button v-for="account in accounts" :key="account.id" type="button" :aria-pressed="selected?.id === account.id" :disabled="busy" @click="openAccount(account.id, account.test)">
            <span><strong>{{ account.cliente || 'Sin nombre de cliente' }}</strong><small>Mesa {{ account.mesa }}<template v-if="account.test"> · Prueba · {{ account.folio }}</template></small></span>
            <strong>{{ money(account.total) }}</strong>
          </button>
        </section>
        <section v-if="selected" class="account-detail">
          <header><h2>{{ selected.cliente_nombre || 'Sin nombre de cliente' }}</h2><p>Mesa {{ selected.mesa }} · {{ selected.test ? `Cuenta de prueba · ${selected.folio}` : 'Consumo en local' }}</p></header>
          <ul>
            <li v-for="(item, index) in selected.items" :key="index">
              <div><strong>{{ Number(item.cantidad) }} × {{ item.producto }}</strong><small v-if="item.observaciones">{{ item.observaciones }}</small></div>
              <strong>{{ money(item.importe) }}</strong>
            </li>
          </ul>
          <p class="account-total"><strong>Total</strong><strong>{{ money(selected.total) }}</strong></p>
          <div class="account-actions">
            <button v-if="selected.test && !adding" class="secondary-button" :disabled="busy" @click="startTestConsumption">Agregar consumo</button>
            <NuxtLink v-if="selected.canAdd" class="secondary-button" :to="{path:'/pedidos/nuevo',query:{cuenta:selected.id}}">Agregar consumo</NuxtLink>
            <button class="primary-button" :disabled="busy || !selected.items.length" @click="preview">Ver precuenta</button>
          </div>
          <form v-if="selected.test && adding" class="account-test-form" @submit.prevent="addTestConsumption">
            <p v-if="catalogError" role="alert">{{ catalogError }}</p>
            <label>Platillo
              <select v-model="product" required :disabled="catalogPending || busy" @change="consumptionKey=undefined">
                <option value="">Selecciona un platillo</option>
                <option v-for="item in menu.filter(item => item.active)" :key="item.id" :value="item.id">{{ item.name }} · {{ money(item.price / 100) }}</option>
              </select>
            </label>
            <label>Cantidad <input v-model.number="quantity" type="number" min="1" max="99" required :disabled="busy" @input="consumptionKey=undefined"></label>
            <div class="account-actions">
              <button type="button" class="secondary-button" :disabled="busy" @click="adding=false">Cancelar</button>
              <button class="primary-button" :disabled="!product || busy">Añadir a la cuenta de prueba</button>
            </div>
          </form>
        </section>
      </div>
      <section v-if="!error && previews.length" class="account-list account-previews" aria-labelledby="account-previews-title">
        <h2 id="account-previews-title">Mis envíos de prueba</h2>
        <details v-for="ticket in previews" :key="ticket.id">
          <summary><strong>{{ ticket.cliente || 'Sin nombre de cliente' }}</strong> · Mesa {{ ticket.mesa }} · {{ ticket.folio || 'Envío de prueba' }}</summary>
          <ul>
            <li v-for="(group, index) in ticket.grupos" :key="index">
              <strong>{{ group.units.length }} × {{ group.name }}</strong>
              <template v-for="(unit, unitIndex) in group.units" :key="unitIndex">
                <small v-if="unit.options || unit.notes">{{ [unit.options, unit.notes].filter(Boolean).join('\n') }}</small>
              </template>
            </li>
          </ul>
        </details>
      </section>
      <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <dialog ref="dialog" class="cart-confirm-dialog prebill-dialog" aria-labelledby="prebill-title" @close="releasePreview">
        <header><h2 id="prebill-title">Precuenta</h2><button class="icon-button" type="button" aria-label="Cerrar precuenta" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
        <div class="prebill-pages" tabindex="0" aria-label="Vista previa de la precuenta">
          <img v-for="(page, index) in pages" :key="page" :src="page" :alt="`Precuenta, página ${index + 1}`">
        </div>
        <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
        <p v-if="message" role="status">{{ message }}</p>
        <footer class="account-actions">
          <a v-if="pdf" :href="pdf" download="precuenta.pdf" class="secondary-button">Descargar PDF</a>
          <button v-if="selected" type="button" class="primary-button" :disabled="busy" @click="printPrebill">{{ printedPrebill ? 'Reimprimir precuenta' : 'Imprimir precuenta' }}</button>
        </footer>
      </dialog>
    </main>
  </EstructuraSistema>
</template>

<style scoped>
.account-heading, .account-total, .account-list button, .account-detail li, .prebill-dialog header { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.account-heading { margin-bottom:20px; flex-wrap:wrap; }
.account-heading h1, .account-detail h2 { margin:0; }
.account-heading p, .account-detail header p { margin:.3em 0 0; }
.account-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.6fr); gap:16px; align-items:start; }
.account-list, .account-detail { border:1px solid var(--border); border-radius:12px; padding:16px; }
.account-list { display:grid; gap:8px; }
.account-previews { margin-top:16px; overflow-wrap:anywhere; }
.account-previews h2 { margin:0; }
.account-previews summary { padding:10px 0; cursor:pointer; }
.account-previews ul { margin-block-start:0; }
.account-list button { text-align:left; width:100%; min-height:48px; border:1px solid var(--border); border-radius:8px; background:transparent; color:inherit; padding:10px; }
.account-list button[aria-pressed=true] { border-color:#e51b2d; }
.account-list small, .account-detail small { display:block; margin-top:4px; white-space:pre-wrap; }
.account-list span, .account-detail li div { min-width:0; overflow-wrap:anywhere; }
.account-detail ul { list-style:none; margin:12px 0; padding:0; }
.account-detail li { border-bottom:1px solid var(--border); padding:10px 0; align-items:start; }
.account-total { font-size:18px; }
.account-actions { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; }
.account-test-form { display:grid; gap:10px; margin-top:16px; }
.account-test-form label { display:grid; gap:4px; }
.account-test-form :is(select,input) { min-height:44px; width:100%; }
.account-page a { text-decoration:none; }
.prebill-dialog[open] { display:flex; flex-direction:column; gap:10px; }
.prebill-dialog header h2, .prebill-dialog p { margin:0; }
.prebill-pages { min-height:0; overflow:auto; display:grid; justify-items:center; gap:10px; padding:8px; background:#e9edf4; }
.prebill-pages img { width:min(100%, 320px); height:auto; }
@media(max-width:700px){.account-layout {grid-template-columns:minmax(0,1fr);}}
</style>
