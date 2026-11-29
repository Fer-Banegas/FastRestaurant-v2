<script setup>
/* Este archivo reúne la consulta de pedidos vigentes y sus precuentas. */
import { prebillLines } from '../../../../shared/prebill.mjs'
import { ticketDocument } from '~/utils/kitchenTicketPdf.js'
import { operationUuid } from '~/utils/operationUuid'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({ middleware: ['auth', 'order-preview'] })
/* Define el título que muestra el navegador. */
useHead({ title: 'Pedidos activos | FastRestaurant' })
const { session } = useAuth()
const route = useRoute()
const accountId = computed(() => typeof route.query.cuenta === 'string' ? route.query.cuenta : '')
/* Mantiene al día los datos de cuenta cuando cambia la información de la que dependen. */
const isPaidAccount = computed(() => route.query.pagada === '1')
const isTestAccount = computed(() => route.query.prueba === '1')
const search = ref('')
const selected = ref(null)
const detail = ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const requestAccountDialog = ref(null)
const expandedOrders = ref(new Set())
const quantityFormat = new Intl.NumberFormat('es-HN', { maximumFractionDigits: 6 })
/* Da formato a los datos que corresponden a cantidad. */
const formatQuantity = value => quantityFormat.format(value)
/* Prepara los datos de pedido, código que usa esta operación. */
function shortOrderCode(code, id) {
  const prefix = code?.match(/^[a-z]{3}/i)?.[0].toUpperCase() ?? 'PED'
  let hash = 0
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0
  const letters = Math.floor(hash / 100) % 676
  return prefix + String(hash % 100).padStart(2, '0') + String.fromCharCode(65 + Math.floor(letters / 26), 65 + letters % 26)
}
/* Mantiene al día los datos de grupos cuando cambia la información de la que dependen. */
const consumptionGroups = computed(() => {
  const groups = new Map()
  for (const item of selected.value?.items ?? []) {
    const id = item.pedido ?? selected.value.id
    if (!groups.has(id)) {
      const code = item.codigo_pedido || selected.value.folio || selected.value.codigo
      groups.set(id, { id, code, shortCode: shortOrderCode(code, id), date: item.confirmado_en, items: [] })
    }
    groups.get(id).items.push(item)
  }
  return [...groups.values()].map(group => ({
    ...group,
    quantity: group.items.reduce((sum, item) => sum + Number(item.cantidad), 0),
    total: group.items.reduce((sum, item) => sum + Math.round(Number(item.importe) * 100), 0) / 100,
    prices: [...new Set(group.items.map(item => Number(item.precio_unitario)))],
    names: [...new Set(group.items.map(item => item.producto))],
  }))
})
const consumptionQuantity = computed(() => consumptionGroups.value.reduce((sum, group) => sum + group.quantity, 0))
const distinctProducts = computed(() => new Set((selected.value?.items ?? []).map(item => item.producto)).size)
function toggleConsumption(groupId) {
  if (!expandedOrders.value.delete(groupId)) expandedOrders.value.add(groupId)
}
/* Prepara los datos de ingrediente que usa esta operación. */
function ingredientSummary(ingredients) {
  return ingredients.map(({ nombre, porciones }) => porciones > 1 ? `${nombre} × ${porciones}` : nombre).join(', ')
}
/* Confirma los datos que corresponden a cuenta. */
function confirmAccountRequest() {
  requestAccountDialog.value?.close()
  if (selected.value?.test) void preview()
  else void finishService()
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const loadingAccount = ref(false)
const stateFilter = ref('activo')
const typeFilter = ref('todos')
const dateFilter = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const page = ref(1)
const pageSize = ref(10)
const sortColumn = ref('confirmado_en')
const sortDescending = ref(true)
const {menu,loadMenu,catalogPending,catalogError}=useMenuCatalog()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const product = ref('')
const quantity = ref(1)
const adding = ref(false)
let consumptionKey
/* Prepara los datos de ruta de API que usa esta operación. */
const endpoint = account => `/api/pedidos/cuentas/${account.test?'prueba/':''}${encodeURIComponent(account.id)}`
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const dialog = ref(null)
const pdf = ref('')
const pages = ref([])
const message = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const errorMessage = ref('')
const busy = ref(false)
const printedPrebill = ref(false)
let printKey
/* Consulta /api/pedidos/cuentas para obtener los datos que muestra esta vista. */
const { data, status, error, refresh } = await useFetch('/api/pedidos/cuentas', { server: false })
const states = [
  { id: 'activo', label: 'Activos' },
  { id: 'terminado', label: 'Terminados' },
  { id: 'todos', label: 'Todos' },
]
/* Prepara los datos de cuenta, etiqueta que usa esta operación. */
function accountStateLabel(account) {
  if (account.test) return 'Cuenta de prueba'
  if (account.servicio_terminado) return 'Finalizado'
  return 'Activo'
}
function matchesState(account, state) {
  return state === 'todos' || (!account.test && (state === 'terminado') === Boolean(account.servicio_terminado))
}
/* Define las opciones de columnas que se usan en esta sección. */
const columns = [
  ['codigo', 'Código de orden'], ['confirmado_en', 'Hora'], ['tipo', 'Tipo'],
  ['ubicacion_mesa', 'Ubicación'], ['mesa', 'Mesa'], ['cliente', 'Cliente'], ['estado', 'Estado'],
  ['total', 'Total'], ['mesero', 'Mesero'], ['acciones', 'Acciones'],
]
const accountCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
/* Ordena los datos que corresponden a valor. */
function sortValue(account, column) {
  if (column === 'codigo') return account.folio || account.codigo
  if (column === 'mesa') return account.numero_mesa ?? account.mesa
  if (column === 'tipo') return account.test ? 'Prueba' : 'Local'
  if (column === 'estado') return accountStateLabel(account)
  return account[column]
}
function sortBy(column) {
  sortDescending.value = sortColumn.value === column ? !sortDescending.value : false
  sortColumn.value = column
  page.value = 1
}
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const query = computed(() => normalize(search.value.trim()).replace(/^#/, ''))
const matches = account => normalize([account.codigo, account.folio, account.cliente, account.ubicacion_mesa, `Mesa ${account.numero_mesa ?? account.mesa ?? ''}`, account.mesero].join(' ')).includes(query.value)
const timezone = computed(() => session.value?.sucursal?.zonaHoraria || 'America/Tegucigalpa')
const orderDate = computed(() => new Intl.DateTimeFormat('es-HN', { dateStyle: 'short', timeZone: timezone.value }))
/* Mantiene al día los datos de pedido, hora cuando cambia la información de la que dependen. */
const orderTime = computed(() => new Intl.DateTimeFormat('es-HN', { timeStyle: 'short', timeZone: timezone.value }))
const calendarDate = computed(() => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone.value }))
const matchingAccounts = computed(() => [...(data.value?.accounts ?? [])].filter(account =>
  matches(account) &&
  (typeFilter.value === 'todos' || typeFilter.value === 'local') &&
  (!dateFilter.value || ((account.terminado_en ?? account.confirmado_en) && calendarDate.value.format(new Date(account.terminado_en ?? account.confirmado_en)) === dateFilter.value)),
))
const tabs = computed(() => states.map(state => ({
  ...state,
  count: matchingAccounts.value.filter(account => matchesState(account, state.id)).length,
})))
/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selectedStateIndex = computed(() => states.findIndex(state => state.id === stateFilter.value))
/* Prepara los datos de pestañas que usa esta operación. */
function navigateStateTabs(event) {
  const last = states.length - 1
  const current = selectedStateIndex.value
  let next
  switch (event.key) {
    case 'ArrowLeft': next = current === 0 ? last : current - 1; break
    case 'ArrowRight': next = current === last ? 0 : current + 1; break
    case 'Home': next = 0; break
    case 'End': next = last; break
    default: return
  }
  event.preventDefault()
  stateFilter.value = states[next].id
  event.currentTarget.children[next]?.focus()
}
const accounts = computed(() => {
  const column = sortColumn.value
  return matchingAccounts.value.filter(account => matchesState(account, stateFilter.value))
    .sort((a, b) => {
      const left = sortValue(a, column)
      const right = sortValue(b, column)
      if (left == null || right == null) return Number(left == null) - Number(right == null)
      let comparison
      if (column === 'total') comparison = Number(left) - Number(right)
      else if (column === 'confirmado_en') comparison = Date.parse(left) - Date.parse(right)
      else comparison = accountCollator.compare(left, right)
      return sortDescending.value ? -comparison : comparison
    })
})
/* Mantiene al día los datos de página, conteo cuando cambia la información de la que dependen. */
const pageCount = computed(() => Math.max(1, Math.ceil(accounts.value.length / pageSize.value)))
const pageStart = computed(() => (page.value - 1) * pageSize.value)
const visibleAccounts = computed(() => accounts.value.slice(pageStart.value, pageStart.value + pageSize.value))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([search, dateFilter, typeFilter, stateFilter, pageSize], () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })
const tablePanel = ref(null)
useTabPanelMotion(stateFilter, tablePanel)
const money = value => new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' }).format(value)

let accountRequest = 0
/* Abre los datos que corresponden a cuenta. */
async function openAccount(id, test = false, paid = false) {
  const request = ++accountRequest
  loadingAccount.value = true
  adding.value = false
  errorMessage.value = ''
  message.value = ''
  selected.value = null
  try {
    const account = await $fetch(endpoint({ id, test }), { query: paid ? { pagada: '1' } : undefined })
    if (request !== accountRequest) return false
    selected.value = account
    return true
  } catch (error) {
    if (request === accountRequest) errorMessage.value = error.data?.message || 'No se pudo cargar la cuenta.'
    return false
  } finally {
    if (request === accountRequest) loadingAccount.value = false
  }
}
/* Prepara los datos de vista previa, cuenta que usa esta operación. */
async function previewAccount(account) {
  if (busy.value || loadingAccount.value) return
  if (await openAccount(account.id, account.test, account.pagada)) await preview()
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
    const updated=await $fetch(`${endpoint(account)}/consumos`,{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},
      body:{product:product.value,quantity:quantity.value,key:consumptionKey},
    })
    if (selected.value === account) {
      selected.value = updated
      adding.value = false
    }
    await refresh()
  } catch (error) {
    errorMessage.value=error.data?.message||'No se pudo confirmar el consumo de prueba. Reintenta.'
  } finally { busy.value=false }
}
/* Libera los datos que corresponden a vista previa. */
function releasePreview() {
  if (pdf.value) URL.revokeObjectURL(pdf.value)
  pages.value.forEach(url => URL.revokeObjectURL(url))
  pdf.value = ''
  pages.value = []
}
async function closePrebill() {
  releasePreview()
  stateFilter.value = 'activo'
  if (accountId.value) await navigateTo('/pedidos/activos', { replace: true })
}
/* Prepara los datos de vista previa que usa esta operación. */
async function preview(handoff) {
  if (busy.value || !selected.value) return
  const id = selected.value.id
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  releasePreview()
  try {
    const account = await $fetch(endpoint(selected.value), { query: selected.value.pagada ? { pagada: '1' } : undefined })
    if (selected.value?.id !== id) return
    const result = await ticketDocument(prebillLines(account, { taxExample: Boolean(account.test) }), 215.43)
    if (selected.value?.id !== id || !dialog.value) return
    selected.value = account
    pdf.value = URL.createObjectURL(result.pdf)
    pages.value = result.previews.map(blob => URL.createObjectURL(blob))
    printKey = operationUuid()
    printedPrebill.value = handoff?.queued ?? account.precuenta_en_cola ?? false
    if (handoff) {
      message.value = handoff.queued
        ? 'Cuenta pendiente de cobro en Caja. Precuenta enviada a la cola de impresión.'
        : 'Cuenta pendiente de cobro en Caja. La impresión automática falló. Puedes imprimir desde aquí.'
    }
    dialog.value.showModal()
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo generar la precuenta.'
  } finally { busy.value = false }
}
/* Prepara para imprimir los datos que corresponden a precuenta. */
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
async function finishService() {
  const account = selected.value
  if (!account?.canFinish || busy.value) return
  busy.value = true
  errorMessage.value = ''
  let handoff
  try {
    handoff = await $fetch(`${endpoint(account)}/terminar-servicio`, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' },
      body: { revision: account.revision },
    })
    if (selected.value?.id === account.id) {
      selected.value = { ...account, servicio_terminado: true, canFinish: false, canAdd: false }
    }
    void refresh()
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo enviar la cuenta a Caja. Reintenta.'
    if (error.statusCode === 409 && selected.value?.id === account.id) {
      const errorText = errorMessage.value
      await openAccount(account.id)
      errorMessage.value = errorText
    }
  } finally {
    busy.value = false
  }
  if (handoff && selected.value?.id === account.id) await preview(handoff)
}
/* Sincroniza los datos que corresponden a cuenta, vista. */
async function syncAccountView() {
  requestAccountDialog.value?.close()
  expandedOrders.value.clear()
  if (!accountId.value) {
    accountRequest++
    selected.value = null
    errorMessage.value = ''
    loadingAccount.value = false
    void refresh()
    return
  }
  const openRequest = openAccount(accountId.value, isTestAccount.value, isPaidAccount.value)
  await nextTick()
  detail.value?.focus()
  if (await openRequest && route.query.accion === 'solicitar-cuenta' && selected.value?.canFinish && selected.value.items.length) {
    requestAccountDialog.value?.showModal()
  }
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([accountId, isTestAccount, isPaidAccount, () => route.query.accion], syncAccountView)
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
/* Si Caja está abierta en otra pantalla, recoge allí los cierres sin salir del listado. */
let accountsRefreshTimer
function refreshVisibleAccounts() {
  if (document.visibilityState === 'visible' && !accountId.value) void refresh({ dedupe: 'defer' })
}
onMounted(() => {
  if (accountId.value) syncAccountView()
  document.addEventListener('visibilitychange', refreshVisibleAccounts)
  accountsRefreshTimer = window.setInterval(refreshVisibleAccounts, 5000)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshVisibleAccounts)
  window.clearInterval(accountsRefreshTimer)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(() => {
  accountRequest++
  selected.value = null
  releasePreview()
})
</script>

<template>
  <!-- Usa el componente EstructuraSistema para la consulta de pedidos vigentes y sus precuentas. -->
  <EstructuraSistema v-if="session" :show-search="false" view="activos">
    <main class="dashboard-main account-page">
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="accountId">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="account-heading customer-account-heading">
          <h1 ref="detail" tabindex="-1">Cuenta del cliente</h1>
          <NuxtLink class="account-back" :to="route.query.origen === 'mesas' ? '/mesas' : '/pedidos/activos'">
            <IconoAplicacion name="arrow" />{{ route.query.origen === 'mesas' ? 'Mesas' : 'Pedidos activos' }}
          </NuxtLink>
        </header>
        <p v-if="loadingAccount" role="status">Consultando la cuenta…</p>
        <!-- Agrupa la parte de la pantalla llamada «Consumos de la cuenta». -->
        <section v-if="selected" class="customer-account" aria-label="Consumos de la cuenta">
          <dl class="customer-summary">
            <div><dt>Cliente:</dt> <dd>{{ selected.cliente_nombre?.trim() || 'Consumidor final' }}</dd></div>
            <div><dt>Mesa:</dt> <dd>{{ selected.numero_mesa ?? selected.mesa ?? '—' }}</dd></div>
            <div v-if="selected.ubicacion_mesa"><dt>Ubicación:</dt> <dd>{{ selected.ubicacion_mesa }}</dd></div>
            <div><dt>Inicio del consumo:</dt> <dd>{{ selected.confirmado_en ? orderTime.format(new Date(selected.confirmado_en)) : '—' }}</dd></div>
            <div><dt>Mesero:</dt> <dd>{{ selected.mesero || '—' }}</dd></div>
            <div><dt>Cantidad de comandas:</dt> <dd>{{ selected.test ? '—' : (selected.comandas?.length ?? '—') }}</dd></div>
            <div><dt>Estado:</dt> <dd>{{ selected.test ? 'Cuenta de prueba' : selected.pagada ? 'Cuenta pagada' : selected.servicio_terminado ? 'Servicio finalizado · Pendiente de cobro' : 'Cuenta activa' }}</dd></div>
          </dl>
          <h2 class="customer-consumption-heading">Detalle de consumo</h2>
          <div class="account-detail">
            <p v-if="!selected.items.length" class="account-payment-note">Todavía no hay consumos en esta cuenta.</p>
            <div v-else class="account-table-scroll customer-table-scroll" tabindex="0" role="region" aria-label="Detalle de consumo por pedido">
              <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
              <table class="account-table customer-consumption-table">
                <colgroup><col><col><col class="customer-product-column"><col><col><col></colgroup>
                <thead><tr><th scope="col">Pedido</th><th scope="col">Hora</th><th scope="col">Producto</th><th scope="col">Cant.</th><th scope="col">Precio</th><th scope="col">Subtotal</th></tr></thead>
                <tbody>
                  <!-- Repite esta fila una vez por cada registro disponible. -->
                  <tr v-for="group in consumptionGroups" :key="group.id">
                    <th scope="row">
                      <button type="button" class="customer-expand" :aria-expanded="expandedOrders.has(group.id)"
                        :aria-label="`Detalles del pedido ${group.code || group.shortCode}`" :aria-controls="`items-${group.id}`" :title="group.code" @click="toggleConsumption(group.id)">
                        <IconoAplicacion name="chevron" />{{ group.shortCode }}
                      </button>
                    </th>
                    <td><span class="customer-row-value">{{ group.date ? orderTime.format(new Date(group.date)) : '—' }}</span></td>
                    <td class="customer-product">
                      <span class="customer-row-value">{{ group.names.slice(0, 3).join(', ') }}<template v-if="group.names.length > 3">…</template></span>
                      <div :id="`items-${group.id}`" class="customer-product-details"
                        :class="{ 'is-expanded': expandedOrders.has(group.id) }" :inert="!expandedOrders.has(group.id)">
                        <ul>
                          <li v-for="(item, index) in group.items" :key="item.detalle_id ?? index">
                            <strong>{{ formatQuantity(item.cantidad) }} × {{ item.producto }}</strong>
                            <span v-if="group.prices.length > 1" class="customer-line-price">{{ money(item.precio_unitario) }} por unidad</span>
                            <small v-if="item.ingredientes?.length">Incluye {{ ingredientSummary(item.ingredientes) }}</small>
                            <small v-else-if="Array.isArray(item.ingredientes)">Sin ingredientes registrados en la preparación</small>
                            <small v-if="item.observaciones">{{ item.observaciones }}</small>
                          </li>
                        </ul>
                      </div>
                    </td>
                    <td><span class="customer-row-value">{{ formatQuantity(group.quantity) }}</span></td>
                    <td><span class="customer-row-value">{{ group.prices.length === 1 ? money(group.prices[0]) : 'Varios' }}</span></td>
                    <td><strong class="customer-row-value">{{ money(group.total) }}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="account-total">
              <div>
                <strong>Total de la cuenta</strong>
                <span class="customer-total-summary">{{ formatQuantity(consumptionQuantity) }} {{ consumptionQuantity === 1 ? 'producto pedido' : 'productos pedidos' }} · {{ distinctProducts }} {{ distinctProducts === 1 ? 'producto distinto' : 'productos distintos' }}</span>
              </div>
              <strong>{{ money(selected.total) }}</strong>
            </div>
          </div>
          <div class="account-actions">
            <!-- Botón «Agregar consumo». Permite usar esta acción con el ratón o el teclado. -->
            <button v-if="selected.test && !adding" type="button" class="primary-button add-consumption" :disabled="busy" @click="startTestConsumption"><IconoAplicacion name="plus" />Agregar consumo</button>
            <NuxtLink v-if="selected.canAdd" class="primary-button add-consumption" :to="{path:'/pedidos/nuevo',query:{cuenta:selected.id}}"><IconoAplicacion name="plus" />Agregar consumo</NuxtLink>
            <!-- Botón «Solicitar cuenta». Solicita los datos que corresponden a cuenta, ventana. -->
            <button type="button" v-if="selected.canFinish || selected.test" class="secondary-button request-account" aria-haspopup="dialog" :disabled="busy || !selected.items.length" @click="requestAccountDialog.showModal()"><IconoAplicacion name="receipt" />Solicitar cuenta</button>
          </div>
          <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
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
              <!-- Botón «Cancelar». Permite usar esta acción con el ratón o el teclado. -->
              <button type="button" class="secondary-button" :disabled="busy" @click="adding=false">Cancelar</button>
              <!-- Botón «Añadir a la cuenta de prueba». Permite usar esta acción con el ratón o el teclado. -->
              <button class="primary-button" :disabled="!product || busy">Añadir a la cuenta de prueba</button>
            </div>
          </form>
        </section>
        <!-- Botón «Reintentar». Sincroniza los datos que corresponden a cuenta, vista. -->
        <button v-if="!loadingAccount && !selected && errorMessage" class="secondary-button" type="button" @click="syncAccountView">Reintentar</button>
      </template>
      <template v-else>
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="account-heading">
          <div><h1>Pedidos activos</h1><p>Cuentas de consumo en mesa</p></div>
          <div class="account-filters" role="group" aria-label="Filtros de pedidos activos">
            <label class="account-search"><IconoAplicacion name="search" /><input v-model="search" type="search" maxlength="100" aria-label="Buscar por código, cliente, mesa o mesero" placeholder="Código, cliente, mesa o mesero…"></label>
            <label class="account-filter"><span>Fecha</span><input v-model="dateFilter" type="date"></label>
            <label class="account-filter"><span>Tipo</span><select v-model="typeFilter"><option value="todos">Todos los tipos</option><option value="local">Local</option></select></label>
            <NuxtLink class="primary-button" to="/pedidos/nuevo">Nuevo pedido</NuxtLink>
          </div>
        </header>
        <p v-if="error" role="alert">No se pudieron consultar las cuentas. <button class="secondary-button" @click="refresh()">Reintentar</button></p>
        <div v-else class="account-layout">
          <!-- Agrupa la parte de la pantalla llamada «Cuentas activas». -->
          <section aria-label="Cuentas activas" :aria-busy="status === 'pending'">
            <div class="configuration-tabs-scroll order-status-tabs">
              <div class="configuration-tabs" role="tablist" aria-label="Estado del pedido"
                :style="{ '--selected-tab': selectedStateIndex, '--tab-count': tabs.length }" @keydown="navigateStateTabs">
                <!-- Botón de esta sección. Prepara los datos de filtro que usa esta operación. -->
                <button v-for="tab in tabs" :id="`active-order-tab-${tab.id}`" :key="tab.id" type="button" role="tab"
                  :aria-selected="stateFilter === tab.id" :tabindex="stateFilter === tab.id ? 0 : -1"
                  aria-controls="active-order-panel" @click="stateFilter = tab.id">
                  {{ tab.label }} <span>{{ tab.count }}</span>
                </button>
              </div>
            </div>
            <div id="active-order-panel" ref="tablePanel" class="account-table-panel" role="tabpanel"
              :aria-labelledby="`active-order-tab-${stateFilter}`" tabindex="0">
              <p v-if="status === 'pending' && !data" class="account-empty" role="status">Consultando cuentas…</p>
                <p v-else-if="!accounts.length" class="account-empty" role="status">No hay cuentas que coincidan.</p>
              <template v-else>
                <div class="account-table-scroll" tabindex="0" role="region" aria-label="Tabla de pedidos activos">
                  <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
                  <table class="account-table">
                    <thead><tr>
                      <th v-for="[column, label] in columns" :key="column" :class="{ 'account-table-number': column === 'mesa' }" scope="col" :aria-sort="sortColumn === column ? (sortDescending ? 'descending' : 'ascending') : undefined">
                        <button v-if="column !== 'acciones'" type="button" class="account-sort" :class="{ 'sort-ascending': sortColumn === column && !sortDescending }" @click="sortBy(column)">
                          {{ label }} <IconoAplicacion v-if="sortColumn === column" name="chevron" />
                        </button>
                        <template v-else>{{ label }}</template>
                      </th>
                    </tr></thead>
                    <tbody>
                      <!-- Repite esta fila una vez por cada registro disponible. -->
                      <tr v-for="account in visibleAccounts" :key="account.id" :class="{ 'account-row-selected': selected?.id === account.id }">
                        <th scope="row"><strong>{{ account.folio || account.codigo || '—' }}</strong><small v-if="account.confirmado_en">{{ orderDate.format(new Date(account.confirmado_en)) }}</small></th>
                        <td class="account-nowrap">{{ account.confirmado_en ? orderTime.format(new Date(account.confirmado_en)) : '—' }}</td>
                        <td>{{ account.test ? 'Prueba' : 'Local' }}</td>
                        <td>{{ account.ubicacion_mesa ?? '—' }}</td>
                        <td class="account-table-number">{{ account.numero_mesa ?? account.mesa ?? '—' }}</td>
                        <td>{{ account.cliente || 'Sin nombre de cliente' }}<small v-if="account.personas">{{ account.personas }} {{ Number(account.personas) === 1 ? 'persona' : 'personas' }}</small></td>
                        <td>
                          <span class="account-state" :data-state="account.test ? 'prueba' : account.servicio_terminado ? 'terminado' : 'activo'">{{ accountStateLabel(account) }}</span>
                          <small v-if="account.servicio_terminado">{{ account.pagada ? 'Pagado' : 'Pendiente de cobro' }}</small>
                        </td>
                        <td class="account-nowrap"><strong>{{ money(account.total) }}</strong></td>
                        <td>{{ account.mesero || '—' }}</td>
                        <td><div class="row-actions">
                          <NuxtLink class="icon-button" :to="{ path: '/pedidos/activos', query: { cuenta: account.id, pagada: account.pagada ? '1' : undefined } }" :aria-label="`Ver cuenta de ${account.cliente || 'mesa ' + account.mesa}`" title="Ver cuenta"><IconoAplicacion name="eye" /></NuxtLink>
                          <!-- Botón «Ver precuenta». Prepara los datos de vista previa, cuenta que usa esta operación. -->
                          <button type="button" class="icon-button" :disabled="busy || loadingAccount" :aria-label="`Ver precuenta de ${account.cliente || 'mesa ' + account.mesa}`" title="Ver precuenta" @click="previewAccount(account)"><IconoAplicacion name="print" /></button>
                        </div></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
                <footer class="account-pagination">
                  <span>Mostrando {{ pageStart + 1 }} a {{ pageStart + visibleAccounts.length }} de {{ accounts.length }} pedidos</span>
                  <!-- Navegación que permite cambiar de sección o de página de resultados. -->
                  <nav aria-label="Paginación de pedidos">
                    <!-- Botón «Página anterior». Prepara los datos de página que usa esta operación. -->
                    <button type="button" class="icon-button page-previous" aria-label="Página anterior" :disabled="page === 1" @click="page--"><IconoAplicacion name="chevron" /></button>
                    <span aria-live="polite">{{ page }} de {{ pageCount }}</span>
                    <!-- Botón «Página siguiente». Prepara los datos de página que usa esta operación. -->
                    <button type="button" class="icon-button page-next" aria-label="Página siguiente" :disabled="page === pageCount" @click="page++"><IconoAplicacion name="chevron" /></button>
                  </nav>
                  <label class="account-filter"><span>Pedidos por página</span><select v-model.number="pageSize"><option :value="10">10</option><option :value="20">20</option><option :value="50">50</option></select></label>
                </footer>
              </template>
            </div>
          </section>
        </div>
      </template>
      <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="requestAccountDialog" class="cart-confirm-dialog" aria-labelledby="request-account-title" aria-describedby="request-account-description">
        <h2 id="request-account-title">Solicitar cuenta</h2>
        <p id="request-account-description">
          <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
          <template v-if="selected?.test">Al confirmar se abrirá la precuenta de prueba.</template>
          <template v-else>Al confirmar, la cuenta quedará pendiente de cobro en Caja, se liberará la mesa y se imprimirá la precuenta.</template>
        </p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="account-actions">
          <!-- Botón «Cancelar». Solicita los datos que corresponden a cuenta, ventana. -->
          <button type="button" class="secondary-button request-account-cancel" autofocus @click="requestAccountDialog.close()">Cancelar</button>
          <!-- Botón «Confirmar». Confirma los datos que corresponden a cuenta. -->
          <button type="button" class="primary-button" :disabled="busy" @click="confirmAccountRequest">Confirmar</button>
        </footer>
      </dialog>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="dialog" class="cart-confirm-dialog prebill-dialog" aria-labelledby="prebill-title" @close="closePrebill">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header><h2 id="prebill-title">Precuenta</h2><button class="icon-button prebill-close" type="button" aria-label="Cerrar precuenta" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
        <div class="prebill-pages" tabindex="0" aria-label="Vista previa de la precuenta">
          <img v-for="(page, index) in pages" :key="page" :src="page" :alt="`Precuenta, página ${index + 1}`">
        </div>
        <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
        <p v-if="message" role="status">{{ message }}</p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="account-actions">
          <a v-if="pdf" :href="pdf" download="precuenta.pdf" class="secondary-button">Descargar PDF</a>
          <!-- Botón de esta sección. Prepara para imprimir los datos que corresponden a precuenta. -->
          <button v-if="selected && !selected.pagada" type="button" class="primary-button" :disabled="busy" @click="printPrebill">{{ printedPrebill ? 'Reimprimir precuenta' : 'Imprimir precuenta' }}</button>
        </footer>
      </dialog>
    </main>
  </EstructuraSistema>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta». */
.account-heading, .account-total, .prebill-dialog header { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.account-page { --account-accent: #1767cb; --account-surface: #fff; --account-header: #f5f8fd; min-width: 0; }
:global(html[data-theme="dark"] .account-page) { --account-accent: #8ebfff; --account-surface: #22222d; --account-header: #1a2434; }
/* Ajusta el tamaño y el espacio de «cuenta». */
.account-heading { margin-bottom:24px; flex-wrap:wrap; gap:16px; }
.account-heading h1 { margin:0; }
.account-heading p { margin:.3em 0 0; color:var(--muted); }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · filtros». */
.account-filters, .account-pagination, .account-pagination nav, .row-actions { display:flex; align-items:center; gap:8px; }
.account-filters { flex:1 1 580px; flex-wrap:wrap; justify-content:flex-end; min-width:0; }
.account-search, .account-filter {
  min-height:44px;
  display:flex;
  align-items:center;
  gap:8px;
  padding:0 10px;
  border:1px solid var(--border);
  border-radius:8px;
  background:var(--account-surface);
}
.account-search { flex:1 1 220px; min-width:0; }
.account-search svg { flex:none; width:18px; height:18px; color:var(--muted); }
.account-search input { width:100%; min-width:0; }
.account-search input, .account-filter :is(input,select) {
  min-height:42px;
  border:0;
  background:transparent;
  color:inherit;
  font:inherit;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «cuenta · filtro». */
.account-filter span { color:var(--muted); font-size:12px; }
.account-filters .primary-button { min-height:44px; }
.account-layout { display:grid; grid-template-columns:minmax(0,1fr); gap:16px; }
/* Ajusta el tamaño y el espacio de «pedido · estado · pestañas». */
.order-status-tabs { margin-bottom:12px; }
.order-status-tabs .configuration-tabs { min-width:100%; --border-color:var(--border); }
.order-status-tabs button:focus-visible { outline-offset:-4px; }
.request-account-cancel:focus-visible,
.prebill-close:focus-visible {
  outline:0;
  background-color:color-mix(in srgb, var(--account-accent) 22%, var(--account-surface));
}
.order-status-tabs button span { margin-inline-start:5px; padding:2px 6px; border-radius:10px; background:var(--account-header); }
.order-status-tabs button[aria-selected="true"] span { background:#ffffff30; }
/* Ajusta los colores y bordes de «cuenta · mesa». */
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cuenta». */
.account-sort { display:inline-flex; align-items:center; gap:4px; min-height:32px; padding:0; border:0; color:inherit; background:transparent; font:inherit; font-weight:inherit; text-align:start; }
.account-sort svg { width:12px; height:12px; }
.sort-ascending svg { transform:rotate(180deg); }
/* Ajusta el aspecto de «cuenta · mesa». */
/* Ajusta el aspecto de «cuenta». */
.account-nowrap, .account-state { white-space:nowrap; }
.account-state { display:inline-flex; align-items:center; gap:6px; padding:5px 8px; border-radius:12px; background:var(--account-header); color:var(--account-accent); font-weight:600; }
.account-state::before { content:''; width:7px; height:7px; border-radius:50%; background:currentColor; }
.account-state[data-state="en_preparacion"] { color:#ae2d3c; background:#ffe9ec; }
.account-state[data-state="listo"] { color:#835100; background:#fff1d8; }
.account-state:is([data-state="servido"], [data-state="terminado"]) { color:#176030; background:#e2f4e8; }
.account-state[data-state="prueba"] { color:inherit; }
/* Ajusta el tamaño y el espacio de «fila». */
.row-actions .icon-button, .account-pagination .icon-button { width:44px; height:44px; }
.row-actions .icon-button:disabled, .account-pagination .icon-button:disabled { opacity:.45; }
.account-pagination { flex-wrap:wrap; justify-content:space-between; margin-top:12px; color:var(--muted); font-size:13px; }
/* Ajusta el aspecto de «página». */
.page-previous svg { transform:rotate(90deg); }
.page-next svg { transform:rotate(-90deg); }
.account-empty { margin:0; padding:20px; border:1px dashed var(--border); border-radius:10px; color:var(--muted); }
/* Ajusta los colores y bordes, el tamaño y el espacio de «cuenta · lista». */
.account-list { border:1px solid var(--border); border-radius:12px; padding:16px; }
.account-detail { min-width:0; }
.account-list { display:grid; gap:8px; }
/* Ajusta el tamaño y el espacio de «cuenta». */
.account-previews { margin-top:16px; overflow-wrap:anywhere; }
.account-previews h2 { margin:0; }
.account-previews summary { padding:10px 0; cursor:pointer; }
.account-previews ul { margin-block-start:0; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · lista». */
.account-list small, .account-detail small { display:block; margin-top:4px; white-space:pre-wrap; }
.customer-account-heading { flex-wrap:nowrap; }
.customer-account-heading h1 { min-width:0; }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cuenta». */
.account-back { display:flex; flex:none; align-items:center; gap:8px; min-height:44px; color:var(--muted); white-space:nowrap; }
.account-back svg { transform:rotate(180deg); }
.customer-account { --customer-tint:#fce9eb; display:grid; gap:14px; }
:global(html[data-theme="dark"] .customer-account) { --customer-tint:#39252e; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cliente». */
.customer-summary { display:grid; gap:5px; margin:0; font-size:15px; line-height:1.45; overflow-wrap:anywhere; }
.customer-summary dt { display:inline; font-weight:700; }
.customer-summary dd { display:inline; margin:0; }
/* Ajusta el tamaño y el espacio de «cliente». */
.customer-consumption-heading { margin:4px 0 0; font-size:18px; }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media screen and (min-width:600px) and (min-height:600px) and (pointer:coarse) {
  /* Ajusta el tamaño y el espacio de «cliente». */
  .customer-summary { font-size:16px; }
  .customer-consumption-heading { font-size:19px; }
}
.customer-consumption-table { min-width:720px; }
.customer-product-column { width:49%; }
/* Ajusta el aspecto de «cliente · mesa». */
.customer-consumption-table :is(th,td) { text-align:center; vertical-align:middle; }
.customer-consumption-table tbody :is(th,td) { vertical-align:top; }
.customer-row-value { display:grid; align-items:center; min-height:44px; }
/* Ajusta el aspecto de «cliente · mesa». */
.customer-consumption-table thead th:nth-child(3), .customer-consumption-table .customer-product { text-align:start; }
.customer-consumption-table td:not(.customer-product) { white-space:nowrap; }
.customer-table-scroll:focus { outline:none; }
.customer-table-scroll:focus-visible { outline:2px solid var(--muted); outline-offset:-3px; }
/* Ajusta los colores y bordes de «cuenta · detalle». */
.account-table .account-table-number { text-align:center; }
.account-table-number .account-sort { justify-content:center; }
.account-detail .account-table thead { background:#cb2432; color:#fff; }
.account-detail .account-table thead th { height:52px; font-size:16px; }
.customer-product { overflow-wrap:anywhere; }
.customer-product-details {
  display:grid;
  grid-template-rows:0fr;
  opacity:0;
  transition:grid-template-rows 300ms ease-in-out, opacity 240ms ease-in-out;
}
.customer-product-details.is-expanded { grid-template-rows:1fr; opacity:1; }
.customer-product-details ul { min-height:0; overflow:hidden; list-style:none; margin:0; padding:0; }
.customer-product-details li:first-child { padding-top:8px; }
.customer-product li + li { margin-top:10px; padding-top:10px; border-top:1px solid var(--border); }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cliente · línea · precio». */
.customer-line-price { display:block; margin-top:3px; color:var(--muted); font-size:12px; }
.customer-expand { display:inline-flex; align-items:center; gap:6px; border:0; padding:0 4px; min-height:44px; background:transparent; color:inherit; font-weight:700; white-space:nowrap; }
.customer-expand svg { width:16px; height:16px; transition:transform 300ms ease-in-out; }
.customer-expand[aria-expanded="false"] svg { transform:rotate(-90deg); }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: reduce) {
  /* Ajusta el aspecto de «cliente · producto». */
  .customer-product-details, .customer-expand svg { transition:none; }
}
.account-total { margin:14px 0 0; padding:12px 14px; border-radius:8px; background:var(--customer-tint); font-size:clamp(15px,2cqi,18px); }
.account-total > strong { white-space:nowrap; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cliente · total». */
.customer-total-summary { display:block; margin-top:4px; font-size:15px; }
.request-account { border-color:var(--primary); color:var(--primary); background:transparent; }
.request-account:hover:not(:disabled) { background:var(--customer-tint); }
/* Ajusta el tamaño y el espacio de los elementos que coinciden con add-consumption. */
.add-consumption, .request-account { min-height:44px; }
.account-payment-note { margin:12px 0 0; color:var(--muted); line-height:1.5; }
.account-actions { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · formulario». */
.account-test-form { display:grid; gap:10px; margin-top:16px; }
.account-test-form label { display:grid; gap:4px; }
.account-test-form :is(select,input) { min-height:44px; width:100%; }
/* Ajusta el aspecto de «cuenta · página». */
.account-page a { text-decoration:none; }
#request-account-description { font-size: clamp(1rem, 2vw, 1.125rem); }
.prebill-dialog[open] { display:flex; flex-direction:column; gap:10px; }
.prebill-dialog header h2, .prebill-dialog p { margin:0; }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «precuenta · páginas». */
.prebill-pages { min-height:0; overflow:auto; display:grid; justify-items:center; gap:10px; padding:8px; background:#e9edf4; }
.prebill-pages img { width:min(100%, 320px); height:auto; }
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container sistema (max-width: 600px) {
  /* Ajusta la posición y la distribución de «cuenta · filtros». */
  .account-filters { justify-content:flex-start; }
  .account-search { flex-basis:100%; }
}
</style>
<style scoped src="../../assets/css/order-account-table.css"></style>
