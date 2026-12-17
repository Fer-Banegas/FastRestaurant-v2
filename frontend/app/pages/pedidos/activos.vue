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
const androidPhone = useAndroidPhone()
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
/* Confirma los datos que corresponden a cuenta. */
function confirmAccountRequest() {
  requestAccountDialog.value?.close()
  mostrarResumenPrecuenta()
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const loadingAccount = ref(false)
const stateFilter = ref('activo')
const typeFilter = ref('todos')
const dateFilter = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const page = ref(1)
const desktopPageSize = ref(10)
const pageSize = computed(() => androidPhone.value ? 10 : desktopPageSize.value)
const sortColumn = ref('confirmado_en')
const sortDescending = ref(true)
const {menu,loadMenu,catalogPending,catalogError}=useMenuCatalog()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const product = ref('')
const quantity = ref(1)
const adding = ref(false)
let consumptionKey
/* Prepara los datos de ruta de API que usa esta operación. */
const accountType = account => account.test ? 'Prueba' : ({delivery:'Delivery',pickup:'Pickup'})[account.tipo] ?? 'Local'
const endpoint = account => `/api/pedidos/cuentas/${account.test?'prueba/':''}${encodeURIComponent(account.id)}`
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const dialog = ref(null)
const prebillSummary = ref(null)
const pdf = ref('')
const pages = ref([])
const message = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const errorMessage = ref('')
const busy = ref(false)
const printedPrebill = ref(false)
const receiptPreview = ref(false)
const finalizedPrebillPreview = ref(false)
const commandPreview = ref(null)
const commandPrintKeys = new Map()
const canPrintCommand = computed(() => session.value?.permisos.includes('pedidos.enviar_cocina') && !commandPreview.value?.cancelled)
const previewTitle = computed(() => commandPreview.value?.title ?? (receiptPreview.value ? 'Comprobante interno de cobro' : 'Precuenta'))
let printKey
/* Consulta /api/pedidos/cuentas para obtener los datos que muestra esta vista. */
const { data, status, error, refresh } = await useFetch('/api/pedidos/cuentas', { server: false })
const states = [
  { id: 'activo', label: 'Activos' },
  { id: 'terminado', label: 'Terminados' },
  { id: 'todos', label: 'Todos' },
]
/* Prepara los datos de cuenta, etiqueta que usa esta operación. */
function textoEstadoCuenta(account) {
  if (account.tipo) return {
    confirmado: 'Confirmado',
    en_preparacion: 'En preparación',
    listo: 'Listo',
    servido: 'Entregado'
  }[account.estado] ?? 'Activo';
  if (account.test) return 'Cuenta de prueba';
  if (account.servicio_terminado) return 'Finalizado';
  return 'Activo';
}
function coincideConEstado(cuenta, estado) {
  if (estado === 'todos') {
    return true
  }
  if (cuenta.test) {
    return false
  }
  const buscaTerminados = estado === 'terminado'
  const servicioTerminado = Boolean(cuenta.servicio_terminado)
  return buscaTerminados === servicioTerminado
}
/* Define las opciones de columnas que se usan en esta sección. */
const columns = [
  ['codigo', 'Código de orden'], ['confirmado_en', 'Hora'], ['tipo', 'Tipo'],
  ['ubicacion_mesa', 'Ubicación'], ['mesa', 'Mesa'], ['cliente', 'Cliente'], ['estado', 'Estado'],
  ['total', 'Total'], ['mesero', 'Mesero'], ['acciones', 'Acciones'],
]
const visibleColumns = computed(() => androidPhone.value
  ? columns.filter(([id]) => ['confirmado_en', 'tipo', 'cliente', 'acciones'].includes(id))
  : columns)
const accountCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
/* Ordena los datos que corresponden a valor. */
function sortValue(account, column) {
  if (column === 'codigo') return account.folio || account.codigo
  if (column === 'mesa') return account.numero_mesa ?? account.mesa
  if (column === 'tipo') return accountType(account)
  if (column === 'estado') return textoEstadoCuenta(account)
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
  (typeFilter.value === 'todos' || typeFilter.value === (account.tipo ?? 'local')) &&
  (!dateFilter.value || ((account.terminado_en ?? account.confirmado_en) && calendarDate.value.format(new Date(account.terminado_en ?? account.confirmado_en)) === dateFilter.value)),
))
const tabs = computed(() => states.map(state => ({
  ...state,
  count: matchingAccounts.value.filter(account => coincideConEstado(account, state.id)).length,
})))
/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selectedStateIndex = computed(() => states.findIndex(state => state.id === stateFilter.value))
/* Prepara los datos de pestañas que usa esta operación. */
function navegarPestanasDeEstado(event) {
  const last = states.length - 1;
  const current = selectedStateIndex.value;
  let next;
  switch (event.key) {
    case 'ArrowLeft':
      next = current === 0 ? last : current - 1;
      break;
    case 'ArrowRight':
      next = current === last ? 0 : current + 1;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = last;
      break;
    default:
      return;
  }
  event.preventDefault();
  stateFilter.value = states[next].id;
  event.currentTarget.children[next]?.focus();
}
const accounts = computed(() => {
  const column = sortColumn.value
  return matchingAccounts.value.filter(account => coincideConEstado(account, stateFilter.value))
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
const money = value => value == null ? '—' : new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' }).format(value)

let accountRequest = 0
/* Abre los datos que corresponden a cuenta. */
async function openAccount(id, test = false, paid = false, external = false) {
  const request = ++accountRequest
  loadingAccount.value = true
  adding.value = false
  errorMessage.value = ''
  message.value = ''
  selected.value = null
  try {
    const url = external ? `/api/pedidos/externos/activos/${encodeURIComponent(id)}` : endpoint({ id, test })
    const account = await $fetch(url, { query: paid ? { pagada: '1' } : undefined })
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
  if (await openAccount(account.id, account.test, account.pagada, Boolean(account.tipo))) mostrarResumenPrecuenta()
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
  const wasCommand = Boolean(commandPreview.value)
  const wasFinalizedPrebill = finalizedPrebillPreview.value
  finalizedPrebillPreview.value = false
  commandPreview.value = null
  releasePreview()
  if (wasFinalizedPrebill && prebillSummary.value?.open) {
    prebillSummary.value.close()
    return
  }
  if (wasCommand || prebillSummary.value?.open) return
  await salirDeCuentaFinalizada()
}
async function salirDeCuentaFinalizada() {
  stateFilter.value = 'activo'
  const cuenta = selected.value
  if (accountId.value && cuenta?.estado === 'finalizado' && !cuenta.pagada && !cuenta.tipo) {
    await navigateTo('/pedidos/activos', { replace: true })
  }
}

// Conserva la cuenta seleccionada al preparar la vista previa o la impresión de su precuenta.
function mostrarResumenPrecuenta() {
  if (!selected.value || prebillSummary.value?.open) {
    return
  }
  errorMessage.value = ''
  message.value = ''
  printKey = operationUuid()
  printedPrebill.value = Boolean(selected.value.precuenta_en_cola)
  receiptPreview.value = false
  prebillSummary.value?.showModal()
}
function startPrebillReview() {
  if (!selected.value || busy.value) return
  if (selected.value.canFinish) requestAccountDialog.value?.showModal()
  else mostrarResumenPrecuenta()
}
async function preview(receipt = false, handoff = null) {
  if (busy.value || !selected.value) return
  const id = selected.value.id
  busy.value = true
  errorMessage.value = handoff && !handoff.queued ? 'La precuenta se generó, pero no pudo ponerse en cola. Usa Reimprimir precuenta para intentarlo de nuevo.' : ''
  message.value = ''
  releasePreview()
  try {
    if (handoff) {
      finalizedPrebillPreview.value = true
      receiptPreview.value = false
      dialog.value.showModal()
    }
    const account = selected.value
    const lines = receipt ? account.comprobante_interno
      : account.precuenta ?? prebillLines(account, { taxExample: Boolean(account.test) })
    if (!lines?.length) throw new Error('El documento no está disponible.')
    const result = await ticketDocument(lines, 215.43, { archiveSection: account.test ? undefined : receipt ? 'comprobantes-internos-de-cobro' : 'precuentas' })
    if (selected.value?.id !== id || !dialog.value || (!receipt && !prebillSummary.value?.open)) return
    receiptPreview.value = receipt
    if (receipt) printKey = operationUuid()
    pdf.value = URL.createObjectURL(result.pdf)
    pages.value = result.previews.map(blob => URL.createObjectURL(blob))
    if (!dialog.value.open) dialog.value.showModal()
  } catch (error) {
    errorMessage.value = error.data?.message || error.message || 'No se pudo generar el documento.'
  } finally { busy.value = false }
}

async function previewCommand(command) {
  const account = selected.value
  if (busy.value || !account || !command.id) return
  busy.value = true
  message.value = ''
  errorMessage.value = ''
  releasePreview()
  const path = `/api/pedidos/cuentas/${encodeURIComponent(account.id)}/comandas/${encodeURIComponent(command.id)}`
  const external = Boolean(account.tipo)
  const paid = Boolean(account.pagada)
  try {
    const document = await $fetch(path, { query: { externo: external ? '1' : undefined, pagada: paid ? '1' : undefined } })
    if (selected.value !== account) return
    const result = await ticketDocument(document.lineas, 215.43, { archiveSection:'comandas' })
    if (selected.value !== account || !dialog.value) return
    receiptPreview.value = false
    commandPreview.value = { id:command.id, title:`Comanda ${document.folio || document.codigo || ''}`.trim(),
      path, external, paid, cancelled:document.cancelled }
    pdf.value = URL.createObjectURL(result.pdf)
    pages.value = result.previews.map(blob => URL.createObjectURL(blob))
    dialog.value.showModal()
  } catch (error) {
    if (selected.value === account) errorMessage.value = error.data?.message || 'No se pudo abrir la comanda.'
  } finally { busy.value = false }
}

async function reprintCommand() {
  const command = commandPreview.value
  if (!command || !canPrintCommand.value || busy.value) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  const key = commandPrintKeys.get(command.id) ?? operationUuid()
  commandPrintKeys.set(command.id,key)
  try {
    await $fetch(`${command.path}/imprimir`, {
      method:'POST', headers:{'X-FastRestaurant-Request':'1'},
      body:{ key, external:command.external, paid:command.paid },
    })
    commandPrintKeys.delete(command.id)
    if (commandPreview.value === command) message.value = 'Comanda en cola de Cocina.'
  } catch (error) {
    if (commandPreview.value === command) errorMessage.value = error.data?.message || 'No se pudo confirmar el envío a Cocina.'
  } finally { busy.value = false }
}
/* Prepara para imprimir los datos que corresponden a precuenta. */
async function printPrebill() {
  if (!selected.value || busy.value) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    const external = Boolean(selected.value.tipo)
    const url = external ? `/api/pedidos/externos/${encodeURIComponent(selected.value.id)}/imprimir`
      : `${endpoint(selected.value)}/precuenta`
    const result = await $fetch(url, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' },
      body: external ? { key: printKey, document: receiptPreview.value ? 'comprobante_interno' : 'precuenta' }
        : { key: printKey, revision: selected.value.revision },
    })
    printedPrebill.value = true
    printKey = operationUuid()
    message.value = result?.estado === 'enviado' ? 'El comprobante ya fue enviado al servicio de impresión.'
      : ['fallido', 'incierto'].includes(result?.estado) ? 'Revisa el estado de la impresora de precuentas.'
      : previewTitle.value + ' en cola de impresión.'
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo confirmar la solicitud. Puedes reintentar desde esta vista.'
  } finally { busy.value = false }
}
async function finishService() {
  const account = selected.value
  if (!account?.canFinish || busy.value) return
  busy.value = true
  errorMessage.value = ''
  let handoffForPreview
  try {
    const handoff = await $fetch(`${endpoint(account)}/terminar-servicio`, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' },
      body: { revision: account.revision },
    })
    if (selected.value?.id === account.id) {
      selected.value = { ...account, precuenta: handoff.precuenta, servicio_terminado: true, estado: 'finalizado', canFinish: false, canAdd: false }
      printedPrebill.value = handoff.queued
      handoffForPreview = handoff
    }
    void refresh()
  } catch (error) {
    errorMessage.value = error.data?.message || 'No se pudo finalizar el pedido. Reintenta.'
    if (error.statusCode === 409 && selected.value?.id === account.id) {
      const errorText = errorMessage.value
      await openAccount(account.id)
      errorMessage.value = errorText
    }
  } finally {
    busy.value = false
  }
  if (handoffForPreview) await preview(false, handoffForPreview)
}
/* Sincroniza los datos que corresponden a cuenta, vista. */
async function syncAccountView() {
  requestAccountDialog.value?.close()
  if (!accountId.value) {
    accountRequest++
    selected.value = null
    errorMessage.value = ''
    loadingAccount.value = false
    void refresh()
    return
  }
  const openRequest = openAccount(accountId.value, isTestAccount.value, isPaidAccount.value, route.query.externo === '1')
  await nextTick()
  detail.value?.focus()
  if (await openRequest && route.query.accion === 'solicitar-cuenta' && selected.value?.canFinish && selected.value.items.length) {
    startPrebillReview()
  }
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([accountId, isTestAccount, isPaidAccount, () => route.query.externo, () => route.query.accion], syncAccountView)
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
    <main class="dashboard-main account-page" :class="{ 'account-page-android': androidPhone }">
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="accountId">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="account-heading customer-account-heading">
          <h1 ref="detail" tabindex="-1">{{ androidPhone ? 'Cuenta del Cliente' : selected?.tipo ? 'Detalle del pedido' : 'Cuenta del cliente' }}</h1>
          <NuxtLink v-if="!androidPhone" class="account-back" :to="route.query.origen === 'mesas' ? '/mesas' : '/pedidos/activos'">
            <IconoAplicacion name="arrow" />{{ route.query.origen === 'mesas' ? 'Mesas' : 'Pedidos activos' }}
          </NuxtLink>
        </header>
        <p v-if="loadingAccount" role="status">Consultando la cuenta…</p>
        <!-- Agrupa la parte de la pantalla llamada «Consumos de la cuenta». -->
        <section v-if="selected" class="customer-account" aria-label="Consumos de la cuenta">
          <DetalleConsumoPedido :order="selected" :date="orderDate" :time="orderTime" :compact="androidPhone" preview-commands @view-command="previewCommand" />
          <div class="account-actions">
            <button v-if="!selected.tipo || selected.precuenta" type="button" class="secondary-button account-preview-button" :disabled="busy || !selected.items.length" @click="startPrebillReview"><IconoAplicacion :name="androidPhone ? 'receipt' : 'print'" />{{ selected.canFinish ? 'Generar precuenta' : androidPhone ? 'Consultar precuenta' : 'Ver precuenta' }}</button>
            <button v-if="selected.comprobante_interno" type="button" class="secondary-button" :disabled="busy" @click="preview(true)"><IconoAplicacion name="receipt" />Ver comprobante interno</button>
            <!-- Botón «Agregar consumo». Permite usar esta acción con el ratón o el teclado. -->
            <button v-if="selected.test && !adding" type="button" class="primary-button add-consumption" :disabled="busy" @click="startTestConsumption"><IconoAplicacion name="plus" />Agregar consumo</button>
            <NuxtLink v-if="selected.canAdd" class="primary-button add-consumption" :to="{path:'/pedidos/nuevo',query:{cuenta:selected.id}}"><IconoAplicacion name="plus" />Agregar consumo</NuxtLink>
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
        <header class="account-heading active-orders-heading">
          <div><h1>Pedidos activos</h1><p>Pedidos en mesa, Delivery y Pickup</p></div>
          <NuxtLink class="primary-button account-new-order" to="/pedidos/nuevo"><IconoAplicacion v-if="androidPhone" name="plus" aria-hidden="true" />Nuevo pedido</NuxtLink>
        </header>
        <p v-if="error" role="alert">No se pudieron consultar las cuentas. <button class="secondary-button" @click="refresh()">Reintentar</button></p>
        <div v-else class="account-layout">
          <!-- Agrupa la parte de la pantalla llamada «Cuentas activas». -->
          <section aria-label="Cuentas activas" :aria-busy="status === 'pending'">
            <div class="configuration-tabs-scroll order-status-tabs">
              <div class="configuration-tabs" role="tablist" aria-label="Estado del pedido"
                :style="{ '--selected-tab': selectedStateIndex, '--tab-count': tabs.length }" @keydown="navegarPestanasDeEstado">
                <!-- Botón de esta sección. Prepara los datos de filtro que usa esta operación. -->
                <button v-for="tab in tabs" :id="`active-order-tab-${tab.id}`" :key="tab.id" type="button" role="tab"
                  :aria-selected="stateFilter === tab.id" :tabindex="stateFilter === tab.id ? 0 : -1"
                  aria-controls="active-order-panel" @click="stateFilter = tab.id">
                  {{ tab.label }} <span>{{ tab.count }}</span>
                </button>
              </div>
            </div>
            <div class="account-filters" role="group" aria-label="Filtros de pedidos activos">
              <label class="account-search"><IconoAplicacion name="search" /><input v-model="search" type="search" maxlength="100" aria-label="Buscar por código, cliente, mesa o mesero" placeholder="Código, cliente, mesa o mesero…"></label>
              <CalendarioVencimiento v-if="androidPhone" v-model="dateFilter" class="account-date-filter"
                label="Filtrar por fecha" texto-vacio="Fecha" :zona-horaria="timezone" permite-fechas-pasadas hasta-hoy />
              <label v-else class="account-filter"><span>Fecha</span><input v-model="dateFilter" type="date" :max="calendarDate.format(new Date())"></label>
              <label class="account-filter"><span>Tipo</span><select v-model="typeFilter"><option value="todos">{{ androidPhone ? 'Todos' : 'Todos los tipos' }}</option><option value="local">Local</option><option value="delivery">Delivery</option><option value="pickup">Pickup</option></select></label>
            </div>
            <div id="active-order-panel" ref="tablePanel" class="account-table-panel" role="tabpanel"
              :aria-labelledby="`active-order-tab-${stateFilter}`" tabindex="0">
              <p v-if="status === 'pending' && !data" class="account-empty" role="status">Consultando cuentas…</p>
                <p v-else-if="!accounts.length" class="account-empty" role="status">No hay cuentas que coincidan.</p>
              <template v-else>
                <div class="account-table-scroll" tabindex="0" role="region" aria-label="Tabla de pedidos activos">
                  <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
                  <table class="account-table active-orders-table">
                    <thead><tr>
                      <th v-for="[column, label] in visibleColumns" :key="column" :class="{ 'account-table-number': column === 'mesa' }" scope="col" :aria-sort="sortColumn === column ? (sortDescending ? 'descending' : 'ascending') : undefined">
                        <button v-if="column !== 'acciones'" type="button" class="account-sort" :class="{ 'sort-ascending': sortColumn === column && !sortDescending }" @click="sortBy(column)">
                          {{ label }} <IconoAplicacion v-if="sortColumn === column" name="chevron" />
                        </button>
                        <template v-else>{{ label }}</template>
                      </th>
                    </tr></thead>
                    <tbody v-preserve-table-scroll="page">
                      <!-- Repite esta fila una vez por cada registro disponible. -->
                      <tr v-for="account in visibleAccounts" :key="account.id" :class="{ 'account-row-selected': selected?.id === account.id }">
                        <th v-if="!androidPhone" scope="row"><strong>{{ account.folio || account.codigo || '—' }}</strong><small v-if="account.confirmado_en">{{ orderDate.format(new Date(account.confirmado_en)) }}</small></th>
                        <td class="account-nowrap">{{ account.confirmado_en ? orderTime.format(new Date(account.confirmado_en)) : '—' }}</td>
                        <td>{{ accountType(account) }}</td>
                        <th v-if="androidPhone" scope="row">{{ account.cliente?.trim() || 'Consumidor final' }}</th>
                        <template v-if="!androidPhone">
                        <td>{{ account.ubicacion_mesa ?? '—' }}</td>
                        <td class="account-table-number">{{ account.numero_mesa ?? account.mesa ?? '—' }}</td>
                        <td>{{ account.cliente || 'Sin nombre de cliente' }}<small v-if="account.personas">{{ account.personas }} {{ Number(account.personas) === 1 ? 'persona' : 'personas' }}</small></td>
                        <td>
                          <span class="account-state" :data-state="account.test ? 'prueba' : account.servicio_terminado ? 'terminado' : 'activo'">{{ textoEstadoCuenta(account) }}</span>
                          <small v-if="account.servicio_terminado">{{ account.pagada ? 'Pagado' : 'Pendiente de cobro' }}</small>
                        </td>
                        <td class="account-nowrap"><strong>{{ money(account.total) }}</strong></td>
                        <td>{{ account.mesero || '—' }}</td>
                        </template>
                        <td><div class="row-actions">
                          <NuxtLink class="icon-button" :to="{ path: '/pedidos/activos', query: { cuenta: account.id, externo: account.tipo ? '1' : undefined, pagada: account.pagada ? '1' : undefined } }" :aria-label="`Ver cuenta de ${account.cliente || account.folio || account.codigo}`" title="Ver cuenta"><IconoAplicacion name="eye" /></NuxtLink>
                          <!-- Botón «Ver precuenta». Prepara los datos de vista previa, cuenta que usa esta operación. -->
                          <button v-if="!androidPhone && (!account.tipo || account.total != null)" type="button" class="icon-button" :disabled="busy || loadingAccount" :aria-label="`Ver precuenta de ${account.cliente || account.folio || account.codigo}`" title="Ver precuenta" @click="previewAccount(account)"><IconoAplicacion name="print" /></button>
                        </div></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
                <PaginacionSistema v-if="!androidPhone || pageCount > 1" v-model="page" :pages="pageCount" label="Paginación de pedidos">
                  <span v-if="!androidPhone">Mostrando {{ pageStart + 1 }} a {{ pageStart + visibleAccounts.length }} de {{ accounts.length }} pedidos</span>
                  <template v-if="!androidPhone" #options>
                  <label class="account-filter"><span>Pedidos por página</span><select v-model.number="desktopPageSize"><option :value="10">10</option><option :value="20">20</option><option :value="50">50</option></select></label>
                  </template>
                </PaginacionSistema>
              </template>
            </div>
          </section>
        </div>
      </template>
      <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="prebillSummary" class="cart-confirm-dialog order-prebill-summary" aria-labelledby="order-prebill-summary-title" @cancel="busy && $event.preventDefault()" @close="salirDeCuentaFinalizada">
        <template v-if="selected">
          <header>
            <div>
              <h2 id="order-prebill-summary-title" :tabindex="androidPhone ? -1 : undefined" :autofocus="androidPhone || undefined">Precuenta {{ selected.folio || selected.codigo }}</h2>
              <span v-if="selected.estado === 'finalizado'" class="order-prebill-status">Pedido finalizado</span>
            </div>
            <button v-if="!androidPhone" type="button" class="icon-button" autofocus aria-label="Cerrar precuenta" :disabled="busy" @click="prebillSummary.close()"><IconoAplicacion name="close" /></button>
          </header>
          <DetalleConsumoPedido :order="selected" :date="orderDate" :time="orderTime" :compact="androidPhone" :prebill-review="androidPhone" />
          <p v-if="message" role="status">{{ message }}</p>
          <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
          <footer class="account-actions">
            <button v-if="androidPhone" type="button" class="secondary-button order-preview-action" :disabled="busy" @click="prebillSummary.close()">Cerrar</button>
            <button v-else type="button" class="secondary-button order-preview-action" :disabled="busy || !selected.items.length" @click="preview()"><IconoAplicacion name="eye" />Visualizar precuenta</button>
            <button v-if="!selected.pagada && (selected.canFinish || selected.servicio_terminado || selected.tipo || selected.test)" type="button" :class="[androidPhone ? 'primary-button' : 'secondary-button', 'order-print-action']" :disabled="busy || !selected.items.length"
              @click="selected.canFinish ? finishService() : printPrebill()">
              <IconoAplicacion v-if="!androidPhone" name="print" />{{ selected.canFinish ? 'Generar Precuenta' : printedPrebill ? 'Reimprimir precuenta' : 'Imprimir precuenta' }}
            </button>
          </footer>
        </template>
      </dialog>
      <dialog ref="requestAccountDialog" class="cart-confirm-dialog" aria-labelledby="request-account-title" aria-describedby="request-account-description">
        <h2 id="request-account-title">Cerrar pedido</h2>
        <p id="request-account-description">
          Estás por cerrar este pedido y liberar la mesa. ¿Seguro que deseas continuar?
        </p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="account-actions">
          <!-- Botón «Cancelar». Solicita los datos que corresponden a cuenta, ventana. -->
          <button type="button" class="secondary-button request-account-cancel" autofocus @click="requestAccountDialog.close()">Cancelar</button>
          <!-- Botón «Confirmar». Confirma los datos que corresponden a cuenta. -->
          <button type="button" class="primary-button" :disabled="busy" @click="confirmAccountRequest">Siguiente</button>
        </footer>
      </dialog>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="dialog" class="cart-confirm-dialog prebill-dialog" aria-labelledby="prebill-title" @cancel="finalizedPrebillPreview && busy && $event.preventDefault()" @close="closePrebill">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header><h2 id="prebill-title">{{ previewTitle }}</h2><button v-if="!finalizedPrebillPreview" class="icon-button prebill-close" type="button" aria-label="Cerrar documento" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
        <p v-if="finalizedPrebillPreview && busy && !pages.length" role="status">Preparando la precuenta…</p>
        <div class="prebill-pages" tabindex="0" :aria-label="`Vista previa de ${previewTitle}`">
          <img v-for="(page, index) in pages" :key="page" :src="page" :alt="`${previewTitle}, página ${index + 1}`">
        </div>
        <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
        <p v-if="message" role="status">{{ message }}</p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="account-actions" :class="{ 'command-preview-actions': androidPhone && (commandPreview || finalizedPrebillPreview) }">
          <button v-if="finalizedPrebillPreview" type="button" class="secondary-button prebill-result-close" :disabled="busy" @click="dialog.close()">Cerrar</button>
          <a v-else-if="pdf" :href="pdf" :download="previewTitle + '.pdf'" class="secondary-button"><IconoAplicacion v-if="androidPhone && commandPreview" name="download" aria-hidden="true" />Descargar PDF</a>
          <button v-if="finalizedPrebillPreview" type="button" class="primary-button" :disabled="busy" @click="printPrebill">Reimprimir precuenta</button>
          <button v-else-if="commandPreview && canPrintCommand" type="button" class="primary-button" :disabled="busy" @click="reprintCommand">Reimprimir comanda</button>
          <button v-else-if="receiptPreview && selected && !selected.pagada" type="button" class="primary-button" :disabled="busy" @click="printPrebill">{{ receiptPreview ? 'Imprimir comprobante' : printedPrebill ? 'Reimprimir precuenta' : 'Imprimir precuenta' }}</button>
        </footer>
      </dialog>
    </main>
  </EstructuraSistema>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta». */
.account-heading, .prebill-dialog header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.account-page {
  --account-accent: #1767cb;
  --account-surface: #fff;
  --account-header: #f5f8fd;
  min-width: 0;
}
:global(html[data-theme="dark"] .account-page) {
  --account-accent: #8ebfff;
  --account-surface: #22222d;
  --account-header: #1a2434;
}
/* Ajusta el tamaño y el espacio de «cuenta». */
.account-heading {
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;
}
.account-heading h1 {
  margin: 0;
}
.account-heading p {
  margin: .3em 0 0;
  color: var(--muted);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · filtros». */
.account-filters, .account-pagination, .account-pagination nav, .row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.account-filters {
  flex-wrap: wrap;
  min-width: 0;
  margin-bottom: 12px;
}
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
.account-search {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 500px;
}
.account-search svg {
  flex: none;
  width: 18px;
  height: 18px;
  color: var(--muted);
}
.account-search input {
  width: 100%;
  min-width: 0;
}
.account-search input, .account-filter :is(input,select) {
  min-height:42px;
  border:0;
  background:transparent;
  color:inherit;
  font:inherit;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «cuenta · filtro». */
.account-filter span {
  color: var(--muted);
  font-size: 12px;
}
.account-new-order {
  align-self: flex-start;
  margin-inline-start: auto;
  margin-inline-end: 76px;
  min-height: 44px;
}
.account-page-android .active-orders-heading {
  display:grid;
  grid-template-columns:minmax(0,1fr) auto;
  align-items:start;
  gap:8px;
  margin-bottom:16px;
}
.account-page-android .active-orders-heading h1 {
  font-size: clamp(1.375rem,6.5vw,1.75rem);
}
.account-page-android .account-new-order {
  position:relative;
  isolation:isolate;
  gap:5px;
  margin-inline:0;
  padding:4px 8px;
  border:0;
  background:transparent;
  font-size:.75rem;
  font-weight:700;
  line-height:1.2;
  white-space:nowrap;
}
.account-page-android .account-new-order::before {
  content:'';
  position:absolute;
  inset:3px 0;
  z-index:-1;
  border-radius:8px;
  background:#ee1025;
}
.account-page-android .account-new-order:hover {
  background: transparent;
}
.account-page-android .account-new-order:hover::before {
  background: #d9162a;
}
.account-page-android .account-new-order svg {
  width: 14px;
  height: 14px;
  flex: none;
}
@container sistema (max-width: 600px) {
  .account-new-order {
    margin-inline-end: 0;
  }
}
.account-layout {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 16px;
}
/* Ajusta el tamaño y el espacio de «pedido · estado · pestañas». */
.order-status-tabs {
  margin-bottom: 12px;
}
.order-status-tabs .configuration-tabs {
  min-width: 100%;
  --border-color: var(--border);
}
.order-status-tabs button:focus-visible {
  outline-offset: -4px;
}
.request-account-cancel:focus-visible,
.prebill-close:focus-visible {
  outline:0;
  background-color:color-mix(in srgb, var(--account-accent) 22%, var(--account-surface));
}
.order-status-tabs button span {
  margin-inline-start: 5px;
  padding: 2px 6px;
  border-radius: 10px;
  background: var(--account-header);
}
.order-status-tabs button[aria-selected="true"] span {
  background: #ffffff30;
}
/* Ajusta los colores y bordes de «cuenta · mesa». */
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cuenta». */
.account-sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  font-weight: inherit;
  text-align: start;
}
.account-sort svg {
  width: 12px;
  height: 12px;
}
.sort-ascending svg {
  transform: rotate(180deg);
}
/* Ajusta el aspecto de «cuenta · mesa». */
/* Ajusta el aspecto de «cuenta». */
.account-nowrap, .account-state {
  white-space: nowrap;
}
.account-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 12px;
  background: var(--account-header);
  color: var(--account-accent);
  font-weight: 600;
}
.account-state::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.account-state[data-state="en_preparacion"] {
  color: #ae2d3c;
  background: #ffe9ec;
}
.account-state[data-state="listo"] {
  color: #835100;
  background: #fff1d8;
}
.account-state:is([data-state="servido"], [data-state="terminado"]) {
  color: #176030;
  background: #e2f4e8;
}
.account-state[data-state="prueba"] {
  color: inherit;
}
/* Ajusta el tamaño y el espacio de «fila». */
.row-actions .icon-button, .account-pagination .icon-button {
  width: 44px;
  height: 44px;
}
.row-actions .icon-button:disabled, .account-pagination .icon-button:disabled {
  opacity: .45;
}
.account-pagination {
  flex-wrap: wrap;
  justify-content: space-between;
  margin-top: 12px;
  color: var(--muted);
  font-size: 13px;
}
/* Ajusta el aspecto de «página». */
.page-previous svg {
  transform: rotate(90deg);
}
.page-next svg {
  transform: rotate(-90deg);
}
.account-empty {
  margin: 0;
  padding: 20px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  color: var(--muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «cuenta · lista». */
.account-list {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px;
}
.account-list {
  display: grid;
  gap: 8px;
}
/* Ajusta el tamaño y el espacio de «cuenta». */
.account-previews {
  margin-top: 16px;
  overflow-wrap: anywhere;
}
.account-previews h2 {
  margin: 0;
}
.account-previews summary {
  padding: 10px 0;
  cursor: pointer;
}
.account-previews ul {
  margin-block-start: 0;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · lista». */
.account-list small {
  display: block;
  margin-top: 4px;
  white-space: pre-wrap;
}
.customer-account-heading {
  flex-wrap: nowrap;
}
.customer-account-heading h1 {
  min-width: 0;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cuenta». */
.account-back {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  color: var(--muted);
  white-space: nowrap;
}
.account-back svg {
  transform: rotate(180deg);
}
.customer-account {
  display: grid;
  gap: 14px;
}
.account-table .account-table-number {
  text-align: center;
}
.account-table.active-orders-table {
  font-size: 15px;
}
.account-table.active-orders-table :is(th,td) {
  white-space: nowrap;
}
.account-table.active-orders-table thead th {
  font-size: 14px;
}
.account-table.active-orders-table small {
  display: inline;
  margin: 0 0 0 .45em;
  font-size: 13px;
}
.account-table.active-orders-table .row-actions {
  flex-wrap: nowrap;
}
.account-table.active-orders-table tr > :is(:nth-child(7),:nth-child(8),:last-child) {
  text-align: center;
}
.account-table.active-orders-table tr > :is(:nth-child(7),:nth-child(8)) .account-sort,
.account-table.active-orders-table .row-actions {
  justify-content: center;
}
.account-table.active-orders-table td:nth-child(8) {
  font-variant-numeric: tabular-nums;
}
.account-table-number .account-sort {
  justify-content: center;
}
.add-consumption {
  min-height: 44px;
}
.account-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cuenta · formulario». */
.account-test-form {
  display: grid;
  gap: 10px;
  margin-top: 16px;
}
.account-test-form label {
  display: grid;
  gap: 4px;
}
.account-test-form :is(select,input) {
  min-height: 44px;
  width: 100%;
}
/* Ajusta el aspecto de «cuenta · página». */
.account-page a {
  text-decoration: none;
}
#request-account-description {
  font-size: clamp(1rem, 2vw, 1.125rem);
}
.order-prebill-summary {
  width: min(40rem, calc(100% - 2rem));
  max-height: calc(100dvh - 2rem);
  overflow: auto;
}
.order-prebill-summary header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px dashed var(--border, #dfe5ef);
  padding-bottom: 10px;
  margin-bottom: 12px;
}
.order-prebill-summary header h2 {
  margin: 0;
  overflow-wrap: anywhere;
}
.order-prebill-summary header button {
  flex: none;
  width: 44px;
  height: 44px;
}
.order-prebill-status {
  display: inline-block;
  margin-top: 4px;
  border-radius: 1rem;
  padding: 3px 8px;
  background: #41a96524;
}
.order-prebill-summary footer {
  flex-wrap: wrap;
  border-top: 1px dashed var(--border, #dfe5ef);
  padding-top: 12px;
}
.order-prebill-summary footer button {
  min-height: 44px;
  white-space: normal;
}
.order-preview-action {
  border-color: #4464ae;
}
.order-print-action {
  border-color: #ab642e;
}
.account-page-android .order-prebill-summary {
  padding: 12px;
}
.account-page-android .order-prebill-summary header {
  justify-content: flex-start;
  margin-bottom: 8px;
  padding-bottom: 0;
  border-bottom: 0;
  text-align: start;
}
.account-page-android .order-prebill-summary header h2 {
  font-size: clamp(1.35rem,6vw,1.55rem);
  line-height: 1.2;
  outline: none;
}
.account-page-android .order-prebill-summary :deep(.order-consumption h3) {
  font-size: 1.0625rem;
}
.account-page-android .order-prebill-summary footer {
  display:grid;
  grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);
  width:min(100%,18rem);
  gap:6px;
  margin:8px auto 0;
  padding:0;
  border:0;
}
.account-page-android .order-prebill-summary footer button {
  min-width: 0;
  min-height: 44px;
  padding: 4px 6px;
  font-size: .875rem;
  font-weight: 700;
  white-space: nowrap;
}
.account-page-android .order-preview-action {
  color: var(--account-accent);
  background: var(--account-surface);
  border-color: color-mix(in srgb,var(--account-accent) 35%,var(--border));
}
.account-page-android .order-print-action {
  border-color: transparent;
}
.prebill-dialog[open] {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.prebill-dialog .command-preview-actions {
  gap: 8px;
  flex-wrap: nowrap;
}
.prebill-dialog .command-preview-actions :is(a,button) {
  flex:0 1 auto;
  min-width:0;
  min-height:44px;
  padding:7px 9px;
  font-size:13.2px;
  font-weight:700;
  text-align:center;
}
.prebill-dialog .command-preview-actions :is(a,.prebill-result-close) {
  border-color:color-mix(in srgb,var(--account-accent) 36%,var(--border));
  background:var(--account-surface);
  color:var(--account-accent);
}
.command-preview-actions a svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.prebill-dialog .command-preview-actions button {
  width: 54%;
}
.prebill-dialog .command-preview-actions .prebill-result-close {
  width: auto;
  min-width: 80px;
}
.prebill-dialog header h2, .prebill-dialog p {
  margin: 0;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «precuenta · páginas». */
.prebill-pages {
  min-height: 0;
  overflow: auto;
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 8px;
  background: #e9edf4;
}
.prebill-pages img {
  width: min(100%, 320px);
  height: auto;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container sistema (max-width: 600px) {
  .account-search {
    flex-basis: 100%;
    max-width: none;
  }
}
.account-page-android .order-status-tabs .configuration-tabs {
  width:100%;
  grid-template-columns:repeat(3,minmax(0,1fr));
}
.account-page-android .order-status-tabs button {
  min-width:0;
  padding:4px 2px;
  font-size:.8125rem;
  white-space:normal;
}
.account-page-android .order-status-tabs button span {
  margin-inline-start: 2px;
  padding: 2px 4px;
}
.account-page-android .account-filters {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:6px;
  reading-flow:grid-rows;
}
.account-page-android .account-filters .account-search {
  grid-area: 2 / 1 / 3 / -1;
}
.account-page-android .account-filters .account-filter {
  min-width: 0;
  padding-inline: 6px;
  gap: 3px;
}
.account-page-android .account-filter :is(input,select) {
  flex: 1;
  width: 100%;
  min-width: 0;
}
.account-date-filter :deep(> span) {
  display: none;
}
.account-date-filter :deep(.calendario-entrada) {
  width:100%;
  min-height:44px;
  padding:5px 8px;
  border:1px solid var(--border);
  border-radius:8px;
  background:var(--account-surface);
  color:inherit;
  font-size:.875rem;
}
.account-date-filter :deep(.calendario-entrada:focus-visible),
.account-date-filter :deep(.calendario-dialogo button:focus-visible) {
  outline:2px solid var(--account-accent);
  outline-offset:-2px;
}
.account-page-android .account-table.active-orders-table {
  table-layout:fixed;
  min-width:0;
  font-size:.8125rem;
  line-height:1.25;
}
.account-page-android .active-orders-table :is(th,td) {
  padding:3px 4px;
  white-space:normal;
  overflow-wrap:anywhere;
}
.account-page-android .active-orders-table thead th {
  font-size: .75rem;
}
.account-page-android .active-orders-table thead th:first-child {
  width: 23%;
}
.account-page-android .active-orders-table thead th:nth-child(2) {
  width: 20%;
}
.account-page-android .active-orders-table thead th:last-child {
  width: 60px;
}
.account-page-android .active-orders-table :is(th,td):last-child {
  padding-inline: 0;
}
.account-page-android .active-orders-table small {
  display: block;
  margin: 2px 0 0;
  font-size: .75rem;
}
.account-page-android .active-orders-table .row-actions {
  gap: 0;
}
.account-page-android .active-orders-table .row-actions .icon-button {
  width: 44px;
  height: 44px;
  border-color: transparent;
}
.account-page-android .customer-account-heading h1 {
  font-size: clamp(1.625rem,6.5vw,1.875rem);
}
.account-page-android .account-filter select:focus {
  outline: none;
  box-shadow: none;
}
.account-page-android .account-filter:has(select:focus-visible) {
  outline: 2px solid var(--account-accent);
  outline-offset: -2px;
}
.account-page-android .account-preview-button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  background: color-mix(in srgb,var(--account-accent) 10%,var(--account-surface));
  color: var(--account-accent);
  border: 1px solid color-mix(in srgb,var(--account-accent) 38%,var(--border));
  font-weight: 700;
}
.account-page-android .account-preview-button svg {
  width: 18px;
  height: 18px;
}
</style>
<style scoped src="../../assets/css/order-account-table.css"></style>
