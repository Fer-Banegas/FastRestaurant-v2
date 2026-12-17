<script setup>
/* Este archivo reúne la apertura, el arqueo, el cierre y el historial de turnos. */
import { cashDenominations } from '../../../../shared/cash-shift.mjs'
import { ticketDocument } from '~/utils/kitchenTicketPdf.js'
import { operationUuid } from '~/utils/operationUuid'

/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props = defineProps({ historyView: Boolean, pendingAccounts: { type: Array, default: () => [] } })
const emit = defineEmits(['view-payment', 'opened'])
const { session } = useAuth()
/* Consulta /api/pedidos/caja/turnos para obtener los datos que muestra esta vista. */
const { data, pending, error, refresh } = await useFetch('/api/pedidos/caja/turnos', { server: false, cache: 'no-store' })
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const dialog = ref(null)
const mode = ref('abrir')
const shiftId = ref('')
const historyId = ref('')
const historyDialog = ref(null)
const historyError = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const month = ref('')
const cashier = ref('')
const page = ref(1)
const boxId = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const fund = ref('')
const note = ref('')
const counts = ref([])
const counted = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const retained = ref('')
const busy = ref(false)
const message = ref('')
const formError = ref('')
let attempt
const titles = { abrir: 'Apertura de caja', arqueo: 'Arqueo de caja (Conteo de efectivo)', cerrar: 'Cierre definitivo de caja' }
const money = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const timezone = computed(() => session.value.sucursal.zonaHoraria || 'America/Tegucigalpa')
/* Da formato a los datos que corresponden a fecha. */
const formatDate = (value, options) => new Intl.DateTimeFormat('es-HN', { ...options, timeZone: timezone.value }).format(new Date(value))
/* Prepara los datos de fecha que usa esta operación. */
const date = value => formatDate(value, { dateStyle: 'short' })
/* Prepara los datos de hora que usa esta operación. */
const time = value => formatDate(value, { timeStyle: 'short' })
const timestamp = value => `${date(value)} · ${time(value)}`
/* Prepara los datos de clave que usa esta operación. */
const monthKey = value => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: timezone.value }).format(new Date(value))
/* Toma los turnos cerrados de la respuesta para construir la lista histórica. */
const history = computed(() => data.value?.history ?? [])
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const months = computed(() => [...new Map(history.value.map(row => [monthKey(row.cerrado_en), formatDate(row.cerrado_en, { month: 'long', year: 'numeric' })]))])
const cashiers = computed(() => [...new Set(history.value.map(row => row.cajero))].sort())
const shifts = computed(() => data.value?.open ?? [])
/* Elige el turno que se está consultando en «Sesión de caja actual». Usa el primero si no hay otro elegido. */
const active = computed(() => shifts.value.find(row => row.id === shiftId.value) ?? shifts.value[0])
/* Muestra los cobros recientes del turno seleccionado, en el orden que devuelve el servidor. */
const recent = computed(() => (data.value?.recent ?? []).filter(row => row.turno_id === active.value?.id))
/* Recupera el cierre elegido para mostrar su efectivo contado y ofrecer su PDF. */
const selectedHistory = computed(() => history.value.find(row => row.id === historyId.value))
function mostrarCierreDelHistorial(id) {
  historyId.value = id;
  historyError.value = '';
  if (selectedHistory.value && !historyDialog.value.open) historyDialog.value.showModal();
}
const recordedMoney = value => value == null ? 'Sin registro' : money.format(value)
/* Conserva los cierres que coinciden con el mes y el cajero elegidos. */
const filtered = computed(() => history.value.filter(row => (!month.value || monthKey(row.cerrado_en) === month.value) && (!cashier.value || row.cajero === cashier.value)))
/* Mantiene al día los datos de páginas cuando cambia la información de la que dependen. */
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / 5)))
/* Muestra hasta cinco cierres de la página actual, después de filtrar por mes y cajero. */
const rows = computed(() => filtered.value.slice((page.value - 1) * 5, page.value * 5))
/* Muestra únicamente las cajas asignadas que pueden abrir un turno. */
const boxes = computed(() => (data.value?.boxes ?? []).filter(box => box.disponible))
const now = ref('')
// Las denominaciones se expresan en lempiras. El arqueo suma centavos para evitar
// acumular fracciones de moneda al sumar billetes y monedas de distinta denominación.
const centavosPorLempira = 100
function convertirACentavos(importe) {
  return Math.round(Number(importe || 0) * centavosPorLempira)
}

const countTotal = computed(() => {
  const totalEnCentavos = counts.value.reduce((acumulado, cantidad, indice) => {
    const valorDenominacion = convertirACentavos(cashDenominations[indice])
    return acumulado + Number(cantidad || 0) * valorDenominacion
  }, 0)
  return totalEnCentavos / centavosPorLempira
})

const difference = computed(() => {
  const efectivoContado = convertirACentavos(counted.value)
  const saldoEsperado = convertirACentavos(active.value?.saldo)
  return (efectivoContado - saldoEsperado) / centavosPorLempira
})

const delivery = computed(() => {
  const efectivoContado = convertirACentavos(counted.value)
  const fondoRetenido = convertirACentavos(retained.value)
  return (efectivoContado - fondoRetenido) / centavosPorLempira
})
const summaryRows = [
  ['Total de cobros','total','coins'], ['Efectivo','efectivo','banknote'], ['Tarjeta','tarjeta','payment-card'],
  ['Transferencia','transferencia','transfer'], ['Retiros (egresos)','retiros','minus'], ['Fondo inicial','fondo_inicial','coins'],
]
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([month, cashier], () => { page.value = 1 })
watch(pages, value => { page.value = Math.min(page.value, value) })

/* Actualiza la información antes de abrir el formulario de la operación elegida. */
async function show(action) {
  await refresh()
  if (error.value) {
    message.value = 'No se pudo actualizar la información del turno.'
    return
  }
  if (action === 'abrir' ? !boxes.value.length || active.value : active.value?.estado !== 'abierto') return
  mode.value = action
  now.value = data.value?.now ?? new Date().toISOString()
  boxId.value = boxes.value[0]?.id ?? ''
  fund.value = ''
  note.value = ''
  counts.value = cashDenominations.map(() => '')
  /* Recupera el conteo guardado si no hubo movimientos de efectivo posteriores. */
  counted.value = active.value?.arqueo_vigente ? active.value.ultimo_arqueo : ''
  retained.value = '0.00'
  attempt = null
  formError.value = ''
  dialog.value.showModal()
}

defineExpose({ openCash: () => show('abrir') })

/* Envía la apertura, el arqueo o el cierre. Si se repite el mismo intento, conserva la clave para evitar duplicados. */
async function save() {
  if (busy.value) return
  /* Cada acción envía solo sus propios datos: fondo, cantidades del conteo o conciliación del cierre. */
  const body = mode.value === 'abrir' ? { id: boxId.value, fund: String(fund.value), note: note.value }
    : mode.value === 'arqueo' ? { id: active.value.id, counts: counts.value.map(Number) }
      : { id: active.value.id, counted: String(counted.value), retained: String(retained.value) }
  const fingerprint = JSON.stringify(body)
  if (attempt?.fingerprint !== fingerprint) attempt = { key: operationUuid(), fingerprint }
  busy.value = true
  formError.value = ''
  try {
    const { shift } = await $fetch(`/api/pedidos/caja/turnos/${mode.value}`, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' }, body: { ...body, key: attempt.key },
    })
    if (mode.value === 'abrir') shiftId.value = shift.id
    if (mode.value === 'cerrar') historyId.value = shift.id
    message.value = { abrir: 'Caja abierta.', arqueo: 'Arqueo guardado.', cerrar: 'Cierre confirmado.' }[mode.value]
    dialog.value.close()
    await refresh()
    if (mode.value === 'abrir') emit('opened')
  } catch (fault) {
    formError.value = fault.data?.message || 'No se pudo confirmar la operación. Reintenta con los mismos datos.'
  } finally { busy.value = false }
}

/* Genera un PDF A4 con la conciliación del turno y distingue la vista previa del cierre ya confirmado. */
async function downloadClose(shift) {
  /* Distingue un PDF de vista previa de un cierre que ya se guardó en el historial. */
  const closed = Boolean(shift.cerrado_en)
  const lines = [
    closed ? 'CIERRE DE CAJA' : 'VISTA PREVIA DEL CIERRE', '', 'Sesión ' + shift.id,
    `Caja: ${shift.caja}`, `Cajero: ${shift.cajero}`, `Apertura: ${timestamp(shift.abierto_en)}`,
    `${closed ? 'Cierre' : 'Fecha de vista previa'}: ${timestamp(shift.cerrado_en ?? now.value)}`, '',
    ...summaryRows.map(([label, key]) => `${label}: ${money.format(shift[key])}`), '',
    `Efectivo esperado: ${money.format(shift.efectivo_esperado ?? shift.saldo)}`,
    `Efectivo contado: ${money.format(closed ? shift.efectivo_contado : counted.value)}`,
    `Fondo retenido: ${money.format(closed ? shift.fondo_retenido : retained.value)}`,
    `Efectivo a entregar: ${money.format(closed ? shift.efectivo_entregado : delivery.value)}`,
  ]
  try {
    const { pdf } = await ticketDocument(lines, undefined, { a4: true, archiveSection: closed ? 'cierres-de-caja' : undefined })
    const url = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = url
    link.download = `${closed ? 'Cierre' : 'Vista-previa-cierre'}-${shift.id.slice(0, 8)}.pdf`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  } catch {
    const target = historyDialog.value?.open ? historyError : dialog.value?.open ? formError : message
    target.value = 'No se pudo generar el PDF.'
  }
}
const {page:recentPage,pages:recentPages,visible:recentRows}=usePagedList(recent,10,[() => active.value?.id])
</script>

<template>
  <p v-if="error" role="alert">{{ error.data?.message || 'No se pudieron consultar los turnos de caja.' }} <button type="button" class="secondary-button" @click="refresh()">Reintentar</button></p>
  <p v-else-if="pending && !data" role="status">Consultando turnos…</p>
  <template v-else-if="data">
    <p v-if="message" role="status">{{ message }}</p>
    <!-- Cuando falta un turno, la sección muestra solo el aviso y la acción de apertura. -->
    <section v-if="!props.historyView && !active" class="shift-card shift-empty" aria-label="Apertura de caja">
      <h2>Tu usuario no tiene un turno abierto en esta sucursal.</h2>
      <button v-if="boxes.length" type="button" class="primary-button" @click="show('abrir')">Abrir caja</button>
    </section>
    <div v-else class="shift-layout" :class="{ 'shift-history-only': props.historyView }">
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section v-if="props.historyView" class="shift-card">
        <template v-if="data?.openAudit?.length">
          <h2>Turnos en curso</h2>
          <ul>
            <li v-for="shift in data.openAudit" :key="shift.id">{{ shift.cajero }} · {{ shift.caja }} · {{ timestamp(shift.abierto_en) }}</li>
          </ul>
        </template>
        <h2>Historial de cierres</h2>
        <div class="shift-grid">
          <!-- Selector «Mes de cierre». La opción elegida se usa en la lista o el formulario. -->
          <select v-model="month" aria-label="Mes de cierre"><option value="">Todos los meses</option><option v-for="[key, label] in months" :key="key" :value="key">{{ label }}</option></select>
          <!-- Selector «Filtrar por cajero». La opción elegida se usa en la lista o el formulario. -->
          <select v-model="cashier" aria-label="Filtrar por cajero"><option value="">Todos los cajeros</option><option v-for="name in cashiers" :key="name">{{ name }}</option></select>
        </div>
        <div v-if="rows.length" class="shift-table-region" tabindex="0" role="region" aria-label="Historial de cierres">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table>
            <thead><tr><th># Sesión</th><th>Apertura</th><th>Cierre</th><th>Cajero</th><th>Total cobrado</th><th scope="col">Acciones</th></tr></thead>
            <tbody v-preserve-table-scroll="page">
              <!-- Repite esta fila una vez por cada registro disponible. -->
              <tr v-for="row in rows" :key="row.id" :class="{ chosen: historyId === row.id }" @click="mostrarCierreDelHistorial(row.id)">
                <th scope="row"><button type="button" class="shift-link" aria-haspopup="dialog" @click.stop="mostrarCierreDelHistorial(row.id)">{{ row.id.slice(0, 8).toUpperCase() }}</button></th>
                <td>{{ date(row.abierto_en) }}<br>{{ time(row.abierto_en) }}</td>
                <td>{{ date(row.cerrado_en) }}<br>{{ time(row.cerrado_en) }}</td>
                <td>{{ row.cajero }}</td><td><strong>{{ money.format(row.total) }}</strong></td>
                <td>
                  <button type="button" class="secondary-button shift-history-action shift-voucher-view" aria-haspopup="dialog"
                    :aria-label="'Ver detalles del cierre ' + row.id.slice(0, 8).toUpperCase()" @click.stop="mostrarCierreDelHistorial(row.id)">
                    <IconoAplicacion name="eye" />Ver detalles
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else>No hay cierres para estos filtros.</p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <PaginacionSistema v-if="rows.length" v-model="page" :pages="pages" label="Paginación de cierres de caja" />
      </section>

      <section v-else class="shift-card shift-recent">
        <h2>Últimos cobros realizados</h2>
        <div v-if="recent.length" class="shift-table-region" tabindex="0" role="region" aria-label="Últimos cobros realizados">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table>
            <thead><tr><th scope="col">Precuenta</th><th scope="col">Fecha y hora</th><th scope="col">Método</th><th scope="col">Total</th><th scope="col" class="shift-recent-action">Acciones</th></tr></thead>
            <tbody v-preserve-table-scroll="recentPage">
              <!-- Repite esta fila una vez por cada registro disponible. -->
              <tr v-for="row in recentRows" :key="row.id">
                <th scope="row">{{ row.folio }}</th>
                <td>{{ date(row.pagado_en) }}<small>{{ time(row.pagado_en) }}</small></td>
                <td>{{ row.metodo }}</td>
                <td class="shift-recent-total"><strong>{{ money.format(row.total) }}</strong></td>
                <td class="shift-recent-action">
                  <button type="button" class="icon-button" :disabled="!row.cuenta_id"
                    :aria-label="'Ver detalle del cobro ' + row.folio" @click="emit('view-payment', row.cuenta_id)">
                    <IconoAplicacion name="eye" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
<PaginacionSistema v-if="recentPages>1" v-model="recentPage" :pages="recentPages" label="Paginación de cobros del turno"></PaginacionSistema>
        </div>
        <p v-else>Aún no hay cobros en este turno.</p>
      </section>

      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section v-if="!props.historyView" class="shift-card">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="shift-heading"><h2>Sesión de caja actual</h2><span v-if="active" class="shift-badge">{{ active.estado === 'abierto' ? 'Abierta' : 'En cierre' }}</span></header>
        <!-- Selector «Turno actual». La opción elegida se usa en la lista o el formulario. -->
        <select v-if="shifts.length > 1" v-model="shiftId" aria-label="Turno actual"><option value="">Turno más reciente</option><option v-for="shift in shifts" :key="shift.id" :value="shift.id">{{ shift.caja }}</option></select>
        <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
        <template v-if="active">
          <dl class="shift-summary">
            <div><dt>Caja</dt><dd>{{ active.caja }}</dd></div>
            <div><dt>Apertura</dt><dd>{{ timestamp(active.abierto_en) }}</dd></div>
            <div><dt>Cajero</dt><dd>{{ active.cajero }}</dd></div>
            <div><dt>Fondo inicial</dt><dd>{{ money.format(active.fondo_inicial) }}</dd></div>
            <div v-if="active.fecha_arqueo"><dt>Último arqueo</dt><dd>{{ money.format(active.ultimo_arqueo) }} · {{ timestamp(active.fecha_arqueo) }}</dd></div>
          </dl>
          <h3>Resumen de cobros del turno</h3>
          <dl class="shift-summary">
            <div v-for="[label, key, icon] in summaryRows" :key="key" :class="{ total: key === 'total' || key === 'retiros' }"><dt><IconoAplicacion :name="icon" />{{ label }}</dt><dd>{{ money.format(active[key]) }}</dd></div>
          </dl>
        </template>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer class="shift-actions">
          <!-- Botón «Abrir caja». Actualiza la información antes de abrir el formulario de la operación elegida. -->
          <button v-if="boxes.length" type="button" class="secondary-button" @click="show('abrir')">Abrir caja</button>
          <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
          <template v-if="active?.estado === 'abierto'">
            <!-- Botón «Realizar arqueo». Actualiza la información antes de abrir el formulario de la operación elegida. -->
            <button type="button" class="secondary-button" @click="show('arqueo')">Realizar arqueo</button>
            <!-- Botón «Cerrar caja». Actualiza la información antes de abrir el formulario de la operación elegida. -->
            <button type="button" class="primary-button" @click="show('cerrar')">Cerrar caja</button>
          </template>
        </footer>
      </section>
    </div>
  </template>

  <dialog ref="historyDialog" class="shift-voucher-dialog" aria-labelledby="shift-history-title" @close="historyId = ''">
    <article class="cashier-voucher-paper shift-voucher">
      <header class="shift-heading shift-voucher-heading">
        <h2 id="shift-history-title">Cierre {{ selectedHistory?.id.slice(0, 8).toUpperCase() }}</h2>
        <button type="button" class="icon-button" aria-label="Cerrar" autofocus @click="historyDialog.close()"><IconoAplicacion name="close" /></button>
      </header>
      <template v-if="selectedHistory">
        <dl class="shift-voucher-facts">
          <div><dt>Caja</dt><dd>{{ selectedHistory.caja }}</dd></div>
          <div><dt>Cajero</dt><dd>{{ selectedHistory.cajero }}</dd></div>
          <div><dt>Apertura</dt><dd>{{ date(selectedHistory.abierto_en) }}<br>{{ time(selectedHistory.abierto_en) }}</dd></div>
          <div><dt>Cierre</dt><dd>{{ date(selectedHistory.cerrado_en) }}<br>{{ time(selectedHistory.cerrado_en) }}</dd></div>
          <div v-if="selectedHistory.observaciones" class="shift-wide"><dt>Observaciones de apertura</dt><dd>{{ selectedHistory.observaciones }}</dd></div>
        </dl>

        <h3>Resumen de cobros</h3>
        <table class="shift-voucher-amounts">
          <thead><tr><th scope="col">Concepto</th><th scope="col">Monto</th></tr></thead>
          <tbody>
            <tr v-for="[label, key] in summaryRows.filter(([, key]) => key !== 'total')" :key="key">
              <th scope="row">{{ label }}</th><td>{{ recordedMoney(selectedHistory[key]) }}</td>
            </tr>
          </tbody>
        </table>

        <h3>Conciliación de efectivo</h3>
        <dl class="shift-voucher-reconciliation">
          <div><dt>Efectivo esperado</dt><dd>{{ recordedMoney(selectedHistory.efectivo_esperado) }}</dd></div>
          <div><dt>Efectivo contado</dt><dd>{{ recordedMoney(selectedHistory.efectivo_contado) }}</dd></div>
          <div><dt>Fondo retenido</dt><dd>{{ recordedMoney(selectedHistory.fondo_retenido) }}</dd></div>
          <div><dt>Efectivo entregado</dt><dd>{{ recordedMoney(selectedHistory.efectivo_entregado) }}</dd></div>
        </dl>

        <details v-if="Array.isArray(selectedHistory.pendientes_relevo)" class="shift-voucher-pending">
          <summary>Pendientes al cerrar ({{ selectedHistory.pendientes_relevo.length }})</summary>
          <ul v-if="selectedHistory.pendientes_relevo.length">
            <li v-for="row in selectedHistory.pendientes_relevo" :key="row.id">{{ row.folio }} · Mesa {{ row.mesa }} · {{ money.format(row.total) }}</li>
          </ul>
          <p v-else>Sin cuentas pendientes al cerrar.</p>
        </details>

        <dl class="shift-voucher-total"><dt>Total cobrado</dt><dd>{{ recordedMoney(selectedHistory.total) }}</dd></dl>
        <p v-if="historyError" class="field-error" role="alert">{{ historyError }}</p>
        <footer class="shift-actions shift-voucher-footer">
          <button type="button" class="primary-button" @click="downloadClose(selectedHistory)"><IconoAplicacion name="download" />Descargar cierre (PDF)</button>
        </footer>
      </template>
      <p v-else>El cierre ya no está disponible.</p>
    </article>
  </dialog>

  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="dialog" class="cart-confirm-dialog shift-dialog" aria-labelledby="shift-dialog-title" @cancel="busy && $event.preventDefault()">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="shift-heading"><h2 id="shift-dialog-title"><IconoAplicacion name="register" />{{ titles[mode] }}</h2><button type="button" class="icon-button" aria-label="Cerrar" :disabled="busy" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form @submit.prevent="save">
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="mode === 'abrir'">
        <p>Inicia un turno para registrar los cobros de tu caja.</p>
        <div class="shift-grid">
          <label>Cajero<input :value="session.usuario.nombre" readonly></label>
          <label>Caja<select v-model="boxId" required><option v-for="box in boxes" :key="box.id" :value="box.id">{{ box.nombre }}</option></select></label>
          <label>Fecha de apertura<input :value="now ? date(now) : ''" readonly></label>
          <label>Hora de apertura<input :value="now ? time(now) : ''" readonly></label>
          <label>Fondo inicial (L)<input v-model="fund" type="number" inputmode="decimal" min="0" max="9999999.99" step=".01" required></label>
          <label class="shift-wide">Observaciones (opcional)<textarea v-model="note" maxlength="200" rows="3" placeholder="Ej. Fondo inicial para inicio de jornada…"></textarea><small>{{ note.length }} / 200</small></label>
        </div>
      </template>
      <template v-else-if="mode === 'arqueo'">
        <p>El conteo guarda el efectivo declarado para control del turno.</p>
        <div class="shift-table-region">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table>
            <thead><tr><th>Denominación</th><th>Cantidad</th><th>Subtotal</th></tr></thead>
            <tbody>
              <!-- Repite esta fila una vez por cada registro disponible. -->
              <tr v-for="(value, index) in cashDenominations" :key="value"><th scope="row">{{ money.format(value) }}</th><td><input v-model="counts[index]" type="number" inputmode="numeric" min="0" max="99999" step="1" :aria-label="'Cantidad de ' + money.format(value)" placeholder="0"></td><td>{{ money.format(value * Number(counts[index] || 0)) }}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="shift-total"><strong>Total contado</strong><strong>{{ money.format(countTotal) }}</strong></div>
      </template>
      <template v-else-if="active">
        <p>Confirma el efectivo contado y cuánto quedará como fondo para la próxima apertura.</p>
        <div class="shift-grid">
          <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
          <section>
            <h3>Resumen de la sesión</h3>
            <dl class="shift-summary">
              <div><dt>Apertura</dt><dd>{{ timestamp(active.abierto_en) }}</dd></div>
              <div><dt>Cierre previsto</dt><dd>{{ timestamp(now) }}</dd></div>
              <div><dt>Cajero</dt><dd>{{ active.cajero }}</dd></div>
              <div v-for="[label, key, icon] in summaryRows" :key="key"><dt><IconoAplicacion :name="icon" />{{ label }}</dt><dd>{{ money.format(active[key]) }}</dd></div>
            </dl>
          </section>
          <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
          <section class="shift-reconcile">
            <h3>Conciliación de efectivo</h3>
            <label>Efectivo esperado<input :value="money.format(active.saldo)" readonly></label>
            <label>Efectivo contado<input :value="counted === '' ? '—' : money.format(counted)" readonly></label>
            <p v-if="counted === ''">Guarda un arqueo actualizado antes de cerrar.</p>
            <div class="shift-total" :class="{ balanced: counted !== '' && difference === 0 }"><strong>Diferencia</strong><strong>{{ counted === '' ? '—' : money.format(difference) }}</strong></div>
            <h3>Fondo para próxima apertura</h3>
            <label>Fondo retenido (L)<input v-model="retained" type="number" inputmode="decimal" min="0" :max="counted || 0" step=".01" required></label>
            <label>Efectivo a entregar<input :value="counted === '' || delivery < 0 ? '—' : money.format(delivery)" readonly></label>
            <small v-if="counted !== '' && difference !== 0">Revisa el conteo. Las diferencias requieren autorización.</small>
          </section>
        </div>
      </template>
      <p v-if="mode === 'cerrar'">Al confirmar se guardarán las cuentas pendientes para el relevo. En la cola aparecen {{ pendingAccounts.length }} en este momento.</p>
      <p v-if="formError" role="alert">{{ formError }}</p>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer class="shift-actions">
        <!-- Botón «Cancelar». Prepara los datos de ventana que usa esta operación. -->
        <button type="button" class="secondary-button" :disabled="busy" @click="dialog.close()">Cancelar</button>
        <!-- Botón «Generar cierre (PDF)». Genera un PDF A4 con la conciliación del turno y distingue la vista previa del cierre ya confirmado. -->
        <button v-if="mode === 'cerrar' && active" type="button" class="secondary-button" :disabled="busy || counted === '' || retained === '' || delivery < 0" @click="downloadClose(active)">Generar cierre (PDF)</button>
        <button type="submit" class="primary-button" :disabled="busy || (mode === 'cerrar' && (!active || counted === '' || retained === '' || difference !== 0 || delivery < 0))">
          {{ busy ? 'Guardando…' : { abrir: 'Abrir caja', arqueo: 'Guardar conteo', cerrar: 'Confirmar cierre' }[mode] }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «turno». */
.shift-layout, .shift-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.shift-layout {
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}
.shift-empty {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 14px;
  min-height: 200px;
  padding: 24px 16px;
  text-align: center;
}
.shift-empty h2 {
  margin: 0;
}
.shift-empty .primary-button {
  min-height: 44px;
}
.shift-layout.shift-history-only {
  grid-template-columns: minmax(0, 1fr);
}
/* Ajusta el aspecto de «turno · reciente». */
.shift-recent table {
  table-layout: fixed;
}
.shift-recent :is(th, td) {
  overflow-wrap: anywhere;
}
.shift-recent .shift-recent-total {
  text-align: end;
}
.shift-recent .shift-recent-action {
  width: 72px;
  padding-inline: 2px;
  text-align: center;
  white-space: normal;
}
.shift-recent-action button {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
}
.shift-recent :is(th, td):first-child {
  width: 31%;
}
.shift-recent small {
  display: block;
  color: var(--cash-muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «turno». */
.shift-card {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--cash-border);
  border-radius: 12px;
  background: var(--cash-surface);
}
h2, h3 {
  margin: 0 0 10px;
}
h2 {
  font-size: 1.12rem;
}
h3 {
  font-size: 1rem;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «turno». */
.shift-heading, .shift-heading h2, .shift-actions, .shift-total {
  display: flex;
  align-items: center;
  gap: 8px;
}
.shift-heading, .shift-total {
  justify-content: space-between;
}
.shift-heading svg {
  color: var(--cash-accent);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «turno». */
.shift-badge {
  padding: 5px 9px;
  border-radius: 20px;
  background: #e5f6ec;
  color: #137347;
  font-size: .8rem;
  font-weight: 700;
}
.shift-table-region {
  overflow: auto;
  margin-top: 10px;
}
.shift-table-region table {
  width: 100%;
  border-spacing: 0;
  font-size: .85rem;
}
.shift-table-region :is(th, td) {
  padding: 8px;
  text-align: start;
  border-bottom: 1px solid var(--cash-border);
}
.shift-table-region thead {
  background: #c91930;
  color: white;
}
.shift-table-region td:last-child {
  white-space: nowrap;
}
.shift-history-action {
  min-height: 44px;
}
.shift-voucher-view.secondary-button {
  --view-ink: #23479a;
  --view-bg: #e9efff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding-inline: 12px;
  border: 1px solid var(--view-ink);
  background: var(--view-bg);
  color: var(--view-ink);
  font-weight: 650;
}
.shift-voucher-view.secondary-button:hover {
  filter: brightness(.94);
}
html[data-theme="dark"] .shift-voucher-view.secondary-button {
  --view-ink: #c6d5ff;
  --view-bg: #25375c;
}
.shift-voucher-dialog {
  width: min(38rem, calc(100% - 24px));
  max-width: none;
  max-height: calc(100dvh - 24px);
  margin: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--cash-ink);
  overflow: hidden;
}
.shift-voucher-dialog::backdrop {
  background: #17243d55;
}
.shift-voucher {
  box-sizing: border-box;
  max-height: inherit;
  overflow: auto;
  overscroll-behavior: contain;
  padding: calc(12px + var(--ticket-edge, 8px)) clamp(12px, 3vw, 20px);
  background: var(--cash-surface);
}
.shift-voucher-heading, .shift-voucher-reconciliation {
  border-bottom: 1px dashed var(--cash-border);
}
.shift-voucher-heading {
  padding-bottom: 8px;
}
.shift-voucher-heading h2 {
  margin: 0;
  font-size: clamp(1.25rem, 4vw, 1.5rem);
  overflow-wrap: anywhere;
}
.shift-voucher-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 12px;
  padding: 10px;
  background: var(--cash-soft);
  border: 1px solid var(--cash-border);
  border-radius: 8px;
}
.shift-voucher-facts dt {
  color: var(--cash-muted);
  font-size: .82rem;
}
.shift-voucher dd {
  margin: 0;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.shift-voucher-amounts {
  width: 100%;
  margin-bottom: 14px;
  border-spacing: 0;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  overflow: hidden;
}
.shift-voucher-amounts thead {
  background: #c91930;
  color: #fff;
}
.shift-voucher-amounts :is(th, td) {
  text-align: start;
  padding: 8px;
}
.shift-voucher-amounts tbody tr + tr > * {
  border-top: 1px solid var(--cash-border);
}
.shift-voucher-amounts tr > :last-child {
  text-align: end;
}
.shift-voucher-reconciliation {
  display: grid;
  gap: 6px;
  padding: 0 8px 10px;
}
.shift-voucher-reconciliation > div, .shift-voucher-total {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
}
.shift-voucher-pending {
  background: var(--cash-soft);
  padding: 8px 10px;
  border-radius: 8px;
}
.shift-voucher-pending summary {
  font-weight: 650;
  cursor: pointer;
}
.shift-voucher-total {
  padding: 10px;
  background: var(--cash-tint);
  border-radius: 8px;
  font-weight: 750;
}
.shift-voucher-footer {
  border-top: 1px dashed var(--cash-border);
  padding-top: 12px;
}
@media (max-width: 540px) {
  .shift-voucher-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.shift-history-action svg {
  width: 16px;
  height: 16px;
}
.shift-table-region .chosen {
  background: var(--cash-tint);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «turno». */
.shift-link {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 700;
  min-height: 44px;
}
.shift-summary {
  display: grid;
  gap: 6px;
  margin: 10px 0;
  padding: 8px;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  background: var(--cash-soft);
}
.shift-summary div {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  justify-content: space-between;
  padding: 4px;
}
.shift-summary dt {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.shift-summary svg, .shift-actions svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.shift-summary dd {
  margin: 0;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.shift-summary .total, .shift-total {
  padding: 8px;
  border-radius: 7px;
  background: var(--cash-tint);
}
/* Ajusta los colores y bordes de «turno · total». */
.shift-total.balanced {
  color: #137347;
  background: #e5f6ec;
}
.shift-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-top: 12px;
}
.shift-actions button {
  min-height: 44px;
}
/* Ajusta el aspecto de «turno». */
.shift-wide {
  grid-column: 1 / -1;
}
label {
  display: grid;
  gap: 5px;
  text-align: start;
}
:is(input, select, textarea) {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  color: inherit;
  background: var(--cash-surface);
  border: 1px solid var(--cash-border);
  border-radius: 7px;
  padding: 8px;
  font: inherit;
}
:is(input, select, textarea):focus-visible {
  outline: 2px solid var(--cash-muted);
  outline-offset: 0;
}
select {
  height: 44px;
  min-height: 44px;
}
textarea {
  resize: vertical;
}
/* Ajusta el tamaño y el espacio de «turno · ventana». */
.shift-dialog {
  width: min(740px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  overflow: auto;
}
.shift-dialog p {
  margin-bottom: 12px;
}
.shift-reconcile {
  display: grid;
  align-content: start;
  gap: 8px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 900px) { /* Ajusta la posición y la distribución de «turno». */ .shift-layout {
    grid-template-columns: minmax(0, 1fr);
  } }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 540px) { /* Ajusta la posición y la distribución de «turno · cuadrícula». */ .shift-grid {
    grid-template-columns: minmax(0, 1fr);
  } }
</style>
