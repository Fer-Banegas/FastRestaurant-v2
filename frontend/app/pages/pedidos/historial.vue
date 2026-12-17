<script setup>
import { ticketDocument } from '~/utils/kitchenTicketPdf'
import { operationUuid } from '~/utils/operationUuid'

/* Pide al servidor diez pedidos históricos por página. */
definePageMeta({ middleware: ['auth'] })
useHead({ title: 'Historial de pedidos | FastRestaurant' })
const { session } = useAuth()
const androidPhone = useAndroidPhone()
const route = useRoute()
const recentOrderId = computed(() => typeof route.query.reciente === 'string' ? route.query.reciente : '')
const page = ref(1)
const dateFilter = ref({ periodo: 'todos' })
const query = computed(() => ({ pagina: page.value, ...dateFilter.value }))
function aplicarFiltroDeFecha(filter) {
  page.value = 1;
  dateFilter.value = filter;
}
const { data, pending, error, refresh } = await useFetch('/api/pedidos/historial', {
  server: false, cache: 'no-store', query,
})
const pages = computed(() => Math.max(1, Math.ceil((data.value?.total ?? 0) / 10)))
const renderedPage = computed(() => data.value?.page ?? 1)
const orders = computed(() => data.value?.orders ?? [])
watch(data, value => {
  if (value && page.value > pages.value) page.value = pages.value
})
const timeZone = computed(() => session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const date = computed(() => new Intl.DateTimeFormat('es-HN', { dateStyle: 'short', timeZone: timeZone.value }))
const time = computed(() => new Intl.DateTimeFormat('es-HN', { timeStyle: 'short', timeZone: timeZone.value }))
const money = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
const stateNames = {
  confirmado: 'Confirmado',
  en_preparacion: 'En preparación',
  listo: 'Listo',
  servido: 'Servido',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
}
const types = { local: 'Local', delivery: 'Delivery', pickup: 'Pickup' }

/* El ojo abre el pedido seleccionado y obtiene sus documentos desde el historial. */
const detailDialog = ref(null)
const orderDialog = ref(null)
const closingTicket = ref(false)
let ticketOpener
let ticketAnimation
const downloading = ref(false)
const ticketMessage = ref(null)
const selectedOrder = shallowRef(null)
const detail = shallowRef(null)
const detailPending = ref(false)
const detailError = ref('')
const documentPreview = shallowRef(null)
const documentStatus = ref('')
const documentError = ref('')
const printing = ref(false)
let documentRequest = 0
let printKey
const historyPrintKeys = new Map()
const paymentLabels = {cash:'Efectivo',card:'Tarjeta',transfer:'Transferencia'}
const paymentFieldLabels = {
  marca: 'Marca de tarjeta', banco: 'Banco / Emisor', ultimos_digitos: 'Últimos 4 dígitos',
  autorizacion: 'N.º de autorización', tipo_tarjeta: 'Tipo de tarjeta', referencia: 'N.º de referencia',
  titular: 'Titular', fecha: 'Fecha de transferencia', hora: 'Hora de transferencia', recibido: 'Monto recibido',
}
const paymentFields = computed(() => {
  const payment = detail.value?.cobro
  const fields = Object.entries(paymentFieldLabels)
    .filter(([key]) => payment?.datos_pago?.[key])
    .map(([key, label]) => {
      const value = payment.datos_pago[key]
      return {label, value: key === 'recibido' ? money.format(value) : value}
    })
  if (payment?.comprobante) fields.push({label: 'Comprobante', value: payment.comprobante})
  if (payment?.notas) fields.push({label: 'Notas', value: payment.notas})
  return fields
})

function limpiarDocumento() {
  documentRequest++;
  if (documentPreview.value?.url) URL.revokeObjectURL(documentPreview.value.url);
  documentPreview.value?.images?.forEach(url => URL.revokeObjectURL(url));
  documentPreview.value = null;
}

async function previewDocument(title, lines, prebill = false, receipt = false, commandId = null) {
  limpiarDocumento()
  const request = documentRequest
  documentStatus.value = ''
  documentError.value = ''
  documentPreview.value = {title,prebill,receipt,commandId}
  if (!detailDialog.value.open) detailDialog.value.showModal()
  try {
    const result = await ticketDocument(lines,215.43,{archiveSection:receipt ? 'comprobantes-internos-de-cobro' : prebill ? 'precuentas' : 'comandas'})
    if (request !== documentRequest) return
    documentPreview.value = {
      title,prebill,receipt,commandId,url:URL.createObjectURL(result.pdf),
      images:result.previews.map(image=>URL.createObjectURL(image)),
    }
  } catch {
    if (request === documentRequest) documentError.value = 'No se pudo generar el PDF.'
  }
}

async function printDocument(documentView = documentPreview.value) {
  if (printing.value) return
  const order = selectedOrder.value
  const report = (message, error = true) => {
    if (selectedOrder.value !== order) return
    if (!documentView) ticketMessage.value = {message, error}
    else if (documentPreview.value === documentView) {
      if (error) documentError.value = message
      else documentStatus.value = message
    }
  }
  ticketMessage.value = null
  documentError.value = ''
  documentStatus.value = ''
  if (documentView && !documentView.prebill && !documentView.receipt) {
    if (!order?.id || !documentView.commandId) {
      report('No se pudo identificar la comanda guardada.')
      return
    }
    printing.value = true
    try {
      const {commandId} = documentView
      const key = historyPrintKeys.get(commandId) ?? operationUuid()
      historyPrintKeys.set(commandId, key)
      await $fetch('/api/pedidos/comandas/imprimir', {
        method: 'POST', headers: {'X-FastRestaurant-Request':'1'},
        body: {orderId:order.id, commandId, destination:'kitchen', key},
      })
      historyPrintKeys.delete(commandId)
      report('Comanda en cola de Cocina.', false)
    } catch (error) {
      report(error.data?.message || 'No se pudo confirmar el envío. Revisa la cola antes de repetirlo.')
    } finally {
      printing.value = false
    }
    return
  }
  const target = detail.value?.reimpresion
  const external = order?.tipo !== 'local' && (!documentView || documentView.prebill)
  if ((documentView && !documentView.prebill) || (!target && !external)) {
    const printWindow = window.open('', '_blank', 'popup')
    if (!printWindow) {
      report('Permite las ventanas emergentes para imprimir el documento.')
      return
    }
    printWindow.opener = null
    printWindow.document.title = documentView?.title ?? prebillTitle.value
    const style = printWindow.document.createElement('style')
    style.textContent = '@page{size:A4 portrait}img{display:block;width:76mm;max-width:100%;margin:auto}img+img{break-before:page}'
    printWindow.document.head.append(style)
    printing.value = true
    const temporaryUrls = []
    try {
      if (!documentView) {
        const {previews} = await ticketDocument(detail.value.precuenta, 215.43,{archiveSection:'precuentas'})
        for (const preview of previews) temporaryUrls.push(URL.createObjectURL(preview))
      }
      await Promise.all((documentView?.images ?? temporaryUrls).map(url => {
        const image = printWindow.document.createElement('img')
        image.src = url
        printWindow.document.body.append(image)
        return image.decode()
      }))
      if (!printWindow.closed) printWindow.print()
    } catch {
      printWindow.close()
      report('No se pudo preparar el documento para imprimir.')
    } finally {
      temporaryUrls.forEach(url => URL.revokeObjectURL(url))
      printing.value = false
    }
    return
  }
  printing.value = true
  try {
    const url = external ? `/api/pedidos/externos/${encodeURIComponent(order.id)}/imprimir`
      : `/api/pedidos/cuentas/${encodeURIComponent(target.id)}/precuenta`
    const result = await $fetch(url,{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},
      body: external ? {key:printKey ??= operationUuid(),document:documentView?.receipt ? 'comprobante_interno' : 'precuenta'}
        : {key:printKey ??= operationUuid(),revision:target.revision,pagada:target.pagada ?? true},
    })
    printKey = undefined
    report(result?.estado === 'enviado' ? 'El comprobante ya fue enviado al servicio de impresión.'
      : ['fallido','incierto'].includes(result?.estado) ? 'Revisa el estado de la impresora de precuentas.'
      : 'Documento en cola de impresión.', ['fallido','incierto'].includes(result?.estado))
  } catch (error) {
    report(error.data?.message || 'No se pudo imprimir la precuenta.')
  } finally {
    printing.value = false
  }
}
onBeforeUnmount(() => {
  ticketAnimation?.cancel()
  limpiarDocumento()
})
let detailRequest = 0
const prebillTitle = computed(() => 'Precuenta ' + (selectedOrder.value?.folio || selectedOrder.value?.codigo))

async function downloadPrebill() {
  const account = detail.value
  if (!account?.precuenta || downloading.value) return
  downloading.value = true
  ticketMessage.value = null
  try {
    const {pdf} = await ticketDocument(account.precuenta, 215.43,{archiveSection:'precuentas'})
    if (detail.value !== account) return
    const url = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = url
    link.download = prebillTitle.value + '.pdf'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    if (detail.value === account) ticketMessage.value = {message: 'No se pudo descargar la precuenta.', error: true}
  } finally {
    downloading.value = false
  }
}

function animateTicket(closing = false) {
  const dialog = orderDialog.value
  const current = getComputedStyle(dialog)
  const start = { transform: current.transform, opacity: current.opacity }
  ticketAnimation?.cancel()
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !dialog.animate) return

  const button = ticketOpener?.isConnected ? ticketOpener.getBoundingClientRect() : null
  const ticket = dialog.getBoundingClientRect()
  const centered = { transform: 'none', opacity: 1 }
  const minimized = button && ticket.width && ticket.height ? {
    transform: `translate(${button.x + button.width / 2 - ticket.x - ticket.width / 2}px, ${button.y + button.height / 2 - ticket.y - ticket.height / 2}px) scale(${button.width / ticket.width}, ${button.height / ticket.height})`,
    opacity: .15,
  } : { transform: 'scale(.96)', opacity: 0 }
  ticketAnimation = dialog.animate(closing ? [start, minimized] : [minimized, centered], {
    duration: closing ? 280 : 340,
    easing: closing ? 'cubic-bezier(.5, 0, .7, .35)' : 'cubic-bezier(.2, .75, .25, 1)',
    fill: closing ? 'forwards' : 'none',
  })
  return ticketAnimation.finished.catch(() => {})
}

async function closeTicket() {
  const dialog = orderDialog.value
  if (!dialog?.open || closingTicket.value) return
  closingTicket.value = true
  await animateTicket(true)
  if (orderDialog.value === dialog && dialog.open) dialog.close()
}

async function showDetail(order, opener) {
  if (closingTicket.value) return
  const request = ++detailRequest
  if (opener) ticketOpener = opener
  selectedOrder.value = order
  detail.value = null
  detailError.value = ''
  printKey = undefined
  detailPending.value = true
  ticketMessage.value = null
  try {
    const path = order.recent ? '/api/pedidos/historial/recientes' : '/api/pedidos/historial'
    const result = await $fetch(`${path}/${encodeURIComponent(order.id)}`, { cache: 'no-store' })
    if (request === detailRequest) {
      detail.value = result
      if (order.recent) selectedOrder.value = { ...order, ...result, cliente: result.cliente_nombre }
    }
  } catch {
    if (request === detailRequest) detailError.value = 'No se pudo consultar el detalle del pedido.'
  } finally {
    if (request === detailRequest) detailPending.value = false
  }
  await nextTick()
  const dialog = orderDialog.value
  if (request !== detailRequest || !dialog || dialog.open) return
  ticketOpener?.focus({ preventScroll: true })
  dialog.showModal()
  animateTicket()
}

onMounted(() => {
  watch(recentOrderId, id => {
    if (id) void showDetail({ id, recent: true })
  }, { immediate: true })
})

function limpiarDetalle() {
  const returnToDashboard = selectedOrder.value?.recent;
  ticketAnimation?.cancel();
  ticketAnimation = undefined;
  closingTicket.value = false;
  ticketOpener?.focus({
    preventScroll: true
  });
  ticketOpener = undefined;
  detailRequest++;
  selectedOrder.value = null;
  detail.value = null;
  limpiarDocumento();
  if (returnToDashboard) void navigateTo('/dashboard', {
    replace: true
  });
}
</script>

<template>
  <EstructuraSistema v-if="session" view="historial" :show-search="false">
    <main class="dashboard-main account-history" :class="{ 'account-history-android': androidPhone }">
      <h1>Historial de pedidos</h1>
      <FiltroFechaHistorial :model-value="dateFilter" :time-zone="timeZone" :compact="androidPhone" @update:model-value="aplicarFiltroDeFecha" />
      <p v-if="error" role="alert">No se pudo cargar el historial. <button type="button" class="secondary-button" @click="refresh()">Reintentar</button></p>
      <p v-else-if="pending && !data" role="status">Consultando pedidos…</p>
      <p v-else-if="!orders.length">{{ dateFilter.periodo === 'todos' ? 'Aún no hay pedidos en el historial.' : 'No hay pedidos en el periodo seleccionado.' }}</p>
      <template v-else>
        <div class="history-list" :aria-busy="pending">
        <div class="account-table-scroll" tabindex="0" role="region" aria-label="Historial de pedidos">
          <table class="account-table history-orders-table">
            <thead><tr>
              <th v-if="!androidPhone" scope="col">Código de orden</th><th scope="col">{{ androidPhone ? 'Fecha y hora' : 'Hora' }}</th><th scope="col">Tipo</th><th v-if="!androidPhone" scope="col">Mesa</th>
              <th scope="col">Cliente</th>
              <template v-if="!androidPhone"><th scope="col">Estado</th><th scope="col">Total</th><th scope="col">Mesero</th></template>
              <th scope="col">Acciones</th>
            </tr></thead>
            <tbody v-preserve-table-scroll="renderedPage">
              <tr v-for="order in orders" :key="order.id">
                <th v-if="!androidPhone" scope="row"><strong>{{ order.folio || order.codigo }}</strong><small v-if="order.fecha_pedido">{{ date.format(new Date(order.fecha_pedido)) }}</small></th>
                <td>{{ order.fecha_pedido ? time.format(new Date(order.fecha_pedido)) : '—' }}<small v-if="androidPhone && order.fecha_pedido">{{ date.format(new Date(order.fecha_pedido)) }}</small></td>
                <td>{{ types[order.tipo] ?? order.tipo }}</td><td v-if="!androidPhone">{{ order.numero_mesa ?? order.mesa ?? '—' }}</td>
                <th v-if="androidPhone" scope="row">{{ order.cliente?.trim() || 'Consumidor final' }}</th>
                <template v-else>
                <td>{{ order.cliente || 'Sin nombre de cliente' }}</td><td><span class="history-status">{{ order.pagada && order.estado === 'finalizado' ? 'Pagado' : (stateNames[order.estado] ?? order.estado) }}</span></td>
                <td><strong>{{ order.total == null ? '—' : money.format(order.total) }}</strong></td><td>{{ order.mesero }}</td>
                </template>
                <td><button type="button" class="icon-button history-action" title="Ver detalle"
                  :aria-busy="detailPending && selectedOrder?.id === order.id"
                  :aria-label="`Ver detalle del pedido ${order.folio || order.codigo}`" @click="showDetail(order, $event.currentTarget)">
                  <IconoAplicacion name="eye" />
                </button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginacionSistema v-if="!androidPhone || pages > 1" v-model="page" :pages="pages" :busy="pending" label="Paginación del historial de pedidos">
          <span v-if="!androidPhone">Mostrando {{ (renderedPage - 1) * 10 + 1 }} a {{ (renderedPage - 1) * 10 + orders.length }} de {{ data.total }} pedidos</span>
        </PaginacionSistema>
        </div>
      </template>
      <dialog ref="orderDialog" class="history-ticket" :class="{ 'is-closing': closingTicket }"
        aria-labelledby="history-detail-title" @cancel.prevent="closeTicket" @close="limpiarDetalle">
        <div v-if="selectedOrder" class="history-panel">
          <header>
            <h2 id="history-detail-title">{{ selectedOrder.folio || selectedOrder.codigo ? 'Pedido ' + (selectedOrder.folio || selectedOrder.codigo) : 'Detalle del pedido' }}</h2>
            <button type="button" class="icon-button history-action" aria-label="Cerrar detalle" autofocus @click="closeTicket"><IconoAplicacion name="close" /></button>
          </header>
          <div class="history-ticket-body" tabindex="0" role="region" aria-label="Contenido del pedido">
            <dl class="history-facts">
              <div v-if="selectedOrder.tipo !== 'local'"><dt>Canal</dt><dd>{{ types[selectedOrder.tipo] }}</dd></div>
              <div v-else><dt>Mesa</dt><dd>{{ selectedOrder.numero_mesa ?? selectedOrder.mesa ?? '—' }}<small v-if="selectedOrder.ubicacion_mesa">{{ selectedOrder.ubicacion_mesa }}</small></dd></div>
              <div><dt>Cliente</dt><dd>{{ selectedOrder.cliente || 'Consumidor final' }}</dd></div>
              <div><dt>Mesero</dt><dd>{{ selectedOrder.mesero }}</dd></div>
              <div><dt>Fecha y hora</dt><dd v-if="selectedOrder.confirmado_en">{{ date.format(new Date(selectedOrder.confirmado_en)) }}<small>{{ time.format(new Date(selectedOrder.confirmado_en)) }}</small></dd><dd v-else>—</dd></div>
            </dl>
            <p v-if="detailPending" role="status">Consultando el pedido…</p>
            <p v-else-if="detailError" role="alert">{{ detailError }} <button type="button" class="secondary-button" @click="showDetail(selectedOrder)">Reintentar</button></p>
            <template v-else-if="detail">
              <h3 id="history-products-title">Productos del pedido</h3>
              <ul v-if="detail.items.length" class="history-detail-list" aria-labelledby="history-products-title"
                :tabindex="detail.items.length > 7 ? 0 : undefined">
                <li v-for="(item, index) in detail.items" :key="index">
                  <span>{{ Number(item.cantidad) }} × {{ item.producto }}<small v-if="item.observaciones">{{ item.observaciones }}</small></span>
                  <strong v-if="item.importe != null">{{ money.format(item.importe) }}</strong>
                </li>
              </ul>
              <p v-else>No hay productos registrados.</p>
              <h3 id="history-command-title">Comandas ({{ detail.comandas.length }})</h3>
              <div v-if="detail.comandas.length" class="history-commands" role="region"
                aria-labelledby="history-command-title" :tabindex="detail.comandas.length > 5 ? 0 : undefined">
                <details v-for="(command, index) in detail.comandas" :key="command.id" name="history-command" class="history-command">
                  <summary>
                    <span class="history-command-heading">
                      <strong>Comanda {{ command.folio || command.codigo }}</strong>
                      <time v-if="command.enviado_en" :datetime="command.enviado_en">{{ time.format(new Date(command.enviado_en)) }}</time>
                    </span>
                  </summary>
                  <div>
                    <dl class="history-command-info">
                      <div v-if="command.estacion"><dt>Estación</dt><dd>{{ command.estacion }}</dd></div>
                      <div class="history-command-number"><dt>Número de comanda</dt><dd>{{ index + 1 }}</dd></div>
                      <div v-if="command.enviado_en"><dt>Fecha de envío</dt><dd>{{ date.format(new Date(command.enviado_en)) }}</dd></div>
                    </dl>
                    <button type="button" class="secondary-button history-ticket-action history-command-action"
                      @click="previewDocument('Comanda ' + (command.folio || command.codigo), command.lineas, false, false, command.id)"><IconoAplicacion name="eye" />Ver comanda</button>
                  </div>
                </details>
              </div>
              <p v-else>No hay comandas registradas para este pedido.</p>
              <div v-if="detail.cobro" class="history-total"><strong>Total pagado</strong><strong>{{ money.format(detail.cobro.total) }}</strong></div>
              <dl v-if="detail.cobro" class="history-facts history-payment-facts">
                <div><dt>Método de pago</dt><dd>{{ paymentLabels[detail.cobro.metodo] ?? detail.cobro.metodo }}</dd></div>
                <div><dt>Cajero</dt><dd>{{ detail.cobro.cajero }}</dd></div>
                <div><dt>Fecha de cobro</dt><dd>{{ date.format(new Date(detail.cobro.pagado_en)) }}<small>{{ time.format(new Date(detail.cobro.pagado_en)) }}</small></dd></div>
                <div v-for="field in paymentFields" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></div>
              </dl>
            </template>
          </div>
          <p v-if="ticketMessage" class="history-ticket-message" :role="ticketMessage.error ? 'alert' : 'status'">{{ ticketMessage.message }}</p>
          <footer v-if="detail?.precuenta" class="history-ticket-actions">
            <button v-if="detail.comprobante_interno" type="button" class="secondary-button history-ticket-action" @click="previewDocument('Comprobante interno de cobro', detail.comprobante_interno, true, true)"><IconoAplicacion name="receipt" />Ver comprobante interno</button>
            <button type="button" class="secondary-button history-ticket-action history-view-action" @click="previewDocument(prebillTitle, detail.precuenta, true)"><IconoAplicacion name="receipt" />Ver precuenta</button>
            <button type="button" class="secondary-button history-ticket-action history-print-action" :disabled="printing" @click="printDocument(null)"><IconoAplicacion name="print" />{{ printing ? 'Enviando…' : 'Imprimir precuenta' }}</button>
            <button type="button" class="primary-button" :disabled="downloading" @click="downloadPrebill"><IconoAplicacion name="download" />{{ downloading ? 'Generando…' : 'Descargar PDF' }}</button>
          </footer>
        </div>
      </dialog>
      <dialog ref="detailDialog" class="history-detail"
        :class="{ 'history-command-preview': documentPreview && !documentPreview.prebill }"
        aria-labelledby="history-document-title" @close="limpiarDocumento">
        <header>
          <h2 id="history-document-title">{{ documentPreview?.title }}</h2>
          <button type="button" class="icon-button history-action" aria-label="Cerrar vista previa" autofocus @click="detailDialog.close()"><IconoAplicacion name="close" /></button>
        </header>
        <p v-if="documentError" role="alert">{{ documentError }}</p>
        <p v-if="documentStatus" role="status">{{ documentStatus }}</p>
        <p v-if="!documentError && !documentPreview?.url" role="status">Generando documento…</p>
        <div v-if="documentPreview?.url" class="history-document">
          <img v-for="(url,index) in documentPreview.images" :key="url" :src="url" :alt="'Vista previa, página ' + (index + 1)">
        </div>
        <footer v-if="documentPreview?.url" class="history-document-actions">
          <button type="button" class="secondary-button" :disabled="printing" @click="printDocument()"><IconoAplicacion name="print" />{{ printing ? 'Enviando…' : documentPreview.receipt ? 'Imprimir comprobante' : documentPreview.prebill ? 'Imprimir precuenta' : 'Imprimir comanda' }}</button>
          <a class="primary-button" :href="documentPreview.url" :download="documentPreview.title + '.pdf'"><IconoAplicacion name="download" />Descargar PDF</a>
        </footer>
      </dialog>
    </main>
  </EstructuraSistema>
</template>

<style scoped src="../../assets/css/order-account-table.css"></style>
<style scoped>
.account-history {
  --account-surface: #fff;
  --account-header: #f5f8fd;
  min-width: 0;
}
:global(html[data-theme="dark"] .account-history) {
  --account-surface: #22222d;
  --account-header: #1a2434;
}
.account-history h1 {
  margin: 0 0 18px;
}
.history-status {
  display: inline-block;
  padding: 4px 9px;
  border-radius: 12px;
  background: #e2f4e8;
  color: #176030;
  font-weight: 650;
}
.history-pages, .history-pages nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.history-pages {
  margin-top: 12px;
  justify-content: space-between;
  color: var(--muted);
}
.history-pages .icon-button {
  width: 44px;
  height: 44px;
}
.history-pages button:disabled {
  opacity: .45;
}
.previous svg {
  transform: rotate(90deg);
}
.next svg {
  transform: rotate(-90deg);
}
.history-action {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}
.history-detail {
  width: min(40rem, calc(100% - 2rem));
  max-height: calc(100dvh - 2rem);
  overflow: auto;
  padding: clamp(1rem, 4vw, 1.5rem);
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 14px;
  background: var(--account-surface);
  color: inherit;
  overflow-wrap: anywhere;
}
.history-detail.history-command-preview {
  width: min(27.5rem, calc(100% - 2rem));
}
.history-detail::backdrop {
  background: #17243d66;
}
.history-panel header, .history-detail header, .history-detail-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
}
.history-panel header h2, .history-detail header h2 {
  margin: 0;
}
.history-detail-list {
  list-style: none;
  padding: 0;
}
.history-detail-list li {
  flex-wrap: wrap;
  padding: .5rem 0;
  border-bottom: 1px solid var(--border, #dfe5ef);
}
.history-detail-list small {
  display: block;
  color: var(--muted);
}
.history-detail .secondary-button {
  min-height: 44px;
}
.history-list, .history-panel {
  min-width: 0;
}
html[data-theme="dark"] .history-orders-table .history-status {
  background: #18392e;
  color: #a7e6ca;
}
.history-list .history-orders-table tr > :is(:nth-child(4),:nth-child(6),:nth-child(7),:last-child) {
  text-align: center;
}
.history-orders-table tbody td:nth-child(7) {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.history-list .history-orders-table :is(th,td):last-child {
  position: sticky;
  inset-inline-end: 0;
  border-inline-start: 1px solid var(--border);
}
.history-list .history-orders-table thead th:last-child {
  border-inline-start-color: transparent;
}
.history-list .account-table-scroll {
  -webkit-tap-highlight-color: transparent;
}
.history-list .account-table-scroll:focus {
  outline: none;
}
.history-list .account-table-scroll:focus-visible {
  outline: 2px solid var(--muted, #647189);
  outline-offset: -2px;
}
.account-history-android h1 {
  margin-block-end: 12px;
}
.account-history-android .history-orders-table {
  table-layout: fixed;
  min-width: 0;
  font-size: .8125rem;
  line-height: 1.25;
}
.account-history-android .history-orders-table :is(th,td) {
  padding: 3px 4px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.account-history-android .history-orders-table thead th {
  font-size: .75rem;
}
.account-history-android .history-orders-table thead th:first-child {
  width: 26%;
}
.account-history-android .history-orders-table thead th:nth-child(2) {
  width: 20%;
}
.account-history-android .history-orders-table thead th:last-child {
  width: 60px;
}
.account-history-android .history-list .history-orders-table :is(th,td):last-child {
  position: static;
  padding-inline: 0;
  border-inline-start: 0;
}
.account-history-android .history-orders-table small {
  margin-top: 2px;
  font-size: .75rem;
}
.account-history-android .history-orders-table .history-action {
  margin-inline: auto;
  border-color: transparent;
  background: transparent;
}

.history-panel h2 {
  font-size: 1.15rem;
}
.history-panel h3 {
  margin: 16px 0 8px;
  font-size: 1rem;
}
.history-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(min(100%,105px),1fr));
  gap: 10px;
  padding: 10px;
  border-radius: 8px;
  background: var(--account-header);
}
.history-facts dt, .history-facts small {
  color: var(--muted);
}
.history-facts dd {
  margin: 4px 0 0;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.history-facts small {
  display: block;
}
.history-commands {
  display: grid;
  gap: 5px;
}
.history-commands[tabindex] {
  max-block-size: min(calc(5 * 44px + 4 * 5px), 42dvh);
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}
.history-command {
  border: 1px solid var(--border);
  border-radius: 8px;
}
.history-command summary {
  min-height: 42px;
  padding: 10px;
  cursor: pointer;
  background: var(--account-header);
  border-radius: 7px;
}
.history-command-heading {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  max-width: calc(100% - 1.5rem);
  vertical-align: middle;
}
.history-command-heading strong {
  overflow-wrap: anywhere;
}
.history-command-heading time, .history-command-info dt {
  color: var(--muted);
}
.history-command-info {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  flex: 1 1 16rem;
  min-inline-size: 0;
  gap: 8px;
  margin: 0;
  font-size: .82rem;
  overflow-wrap: anywhere;
}
.history-command-number {
  text-align: center;
}
.history-command-info dd {
  margin: 2px 0 0;
  font-weight: 650;
}
.history-command > div, .history-total {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 10px;
}
.history-command-action {
  margin-inline-start: auto;
}
.history-total {
  margin-top: 12px;
  border-radius: 8px;
  background: var(--account-header);
}
.history-document {
  padding: 8px;
  border-radius: 8px;
  background: var(--account-header);
}
.history-document img {
  display: block;
  width: min(100%,320px);
  margin-inline: auto;
}
.history-document-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: end;
  margin-top: 12px;
}
.history-document-actions a {
  text-decoration: none;
}
.history-document-actions svg, .history-ticket-actions svg {
  width: 16px;
  height: 16px;
}
:global(html:has(.account-history)) {
  scrollbar-gutter: stable;
}
.history-ticket {
  width: min(38rem, calc(100% - 1.5rem));
  max-height: calc(100dvh - 1.5rem);
  margin: auto;
  padding: 8px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  filter: drop-shadow(0 12px 24px #17243d40);
  overflow: hidden;
}
.history-ticket:focus {
  outline: none;
}
.history-ticket::backdrop {
  background: #17243d55;
  transition: background-color 240ms ease;
}
.history-ticket.is-closing::backdrop {
  background-color: transparent;
}
@starting-style {
  .history-ticket[open]::backdrop {
    background-color: transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  .history-ticket::backdrop {
    transition: none;
  }
}
.history-ticket::before,
.history-ticket::after {
  position: absolute;
  inset: auto 0 0;
  height: 8px;
  background: conic-gradient(from 315deg at 50% 100%, var(--account-surface) 90deg, transparent 0) 0 0 / 16px 8px repeat-x;
  content: '';
  pointer-events: none;
}
.history-ticket::before {
  inset: 0 0 auto;
  transform: scaleY(-1);
}
.history-panel {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 1.5rem - 16px);
  padding: 10px clamp(10px, 3vw, 20px);
  background: var(--account-surface);
}
.history-panel header {
  flex-shrink: 0;
  padding-bottom: 4px;
  border-bottom: 1px dashed var(--border);
}
.history-ticket-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.history-ticket-body:focus {
  outline: none;
}
.history-ticket-body .history-facts {
  margin: 8px 0;
  padding: 8px;
  gap: 6px;
  font-size: .83rem;
}
.history-ticket-body .history-facts dd {
  margin-top: 2px;
}
.history-ticket-body h3 {
  margin: 9px 0 4px;
  font-size: .92rem;
}
.history-detail-list {
  margin: 0;
}
.history-detail-list[tabindex] {
  max-block-size: min(12.25rem, 34dvh);
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}
.history-detail-list li {
  min-block-size: 1.75rem;
  padding: 4px 0;
  gap: 4px 10px;
  font-size: .9rem;
}
.history-detail-list strong {
  margin-inline-start: auto;
  white-space: nowrap;
}
.history-ticket-body .history-payment-facts {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
@media (max-width: 440px) {
  .history-ticket-body .history-payment-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.history-ticket .history-ticket-action {
  background: var(--ticket-action-bg);
  border: 1px solid var(--ticket-action-ink);
  color: var(--ticket-action-ink);
  min-height: 44px;
}
.history-ticket-action:not(:disabled):hover {
  filter: brightness(.93);
}
.history-command-action {
  --ticket-action-bg: #e1f5ec;
  --ticket-action-ink: #0f694e;
}
.history-view-action {
  --ticket-action-bg: #e9efff;
  --ticket-action-ink: #23479a;
}
.history-print-action {
  --ticket-action-bg: #fff4e5;
  --ticket-action-ink: #85400c;
}
.history-command-action svg {
  width: 16px;
  height: 16px;
}
.history-total {
  margin-top: 8px;
}
.history-ticket-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex-shrink: 0;
  gap: 5px;
  padding-top: 9px;
  border-top: 1px dashed var(--border);
}
.history-ticket-actions button {
  min-width: 0;
  min-height: 44px;
  padding: 5px 3px;
  gap: 4px;
  white-space: normal;
  justify-content: center;
  font-size: clamp(.72rem, 2.5vw, .85rem);
}
.history-ticket-actions svg {
  flex-shrink: 0;
}
.history-ticket-message {
  margin: 4px 0;
  font-size: .85rem;
}
</style>
