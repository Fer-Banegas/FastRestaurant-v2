<script setup>
/* Este archivo reúne las cuentas pendientes, las cobradas y los turnos de caja. */
import TurnosCaja from '~/components/caja/TurnosCaja.vue'
import { prebillBreakdown, prebillLines, promotionDiscount, seniorBirthDateStatus, seniorDiscount } from '../../../shared/prebill.mjs'
import { ticketDocument } from '~/utils/kitchenTicketPdf.js'
import { operationUuid } from '~/utils/operationUuid'

/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({ middleware: ['auth', 'cashier'] })
/* Define el título que muestra el navegador. */
useHead({ title: 'Caja | FastRestaurant' })
const { session } = useAuth()
const cashierCountKey = 'cashier-pending-count'
/* Consulta /api/pedidos/caja/pendientes para obtener los datos que muestra esta vista. */
const { data, status, error, refresh } = await useFetch('/api/pedidos/caja/pendientes', { server: false, cache: 'no-store' })
/* Consulta /api/pedidos/caja/cobradas para obtener los datos que muestra esta vista. */
const { data: paidData, status: paidStatus, error: paidError, refresh: refreshPaid } = await useFetch('/api/pedidos/caja/cobradas', { server: false, cache: 'no-store' })
/* Comparte el estado del turno con la pestaña de apertura y cierre. */
const { data: shiftData, refresh: refreshShifts } = await useFetch('/api/pedidos/caja/turnos', { server: false, cache: 'no-store' })
const shiftPanel = ref(null)
const openShift = computed(() => shiftData.value?.open?.find(shift => shift.estado === 'abierto'))
// Las cajas de prueba llevan el usuario al final del nombre. En la franja se muestra en su propia línea.
const shiftBoxName = computed(() => {
  const name = openShift.value?.caja ?? ''
  const username = session.value?.usuario?.identificador
  const suffix = username ? ` · ${username}` : ''
  return suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name
})
/* Toma la lista de cuentas pendientes que devolvió el servidor. Usa una lista vacía mientras se carga. */
const pendingAccounts = computed(() => data.value?.accounts ?? [])
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const search = ref('')
const waiter = ref('')
const androidPhone = useAndroidPhone()
const androidTablet = useAndroidTablet()
const periodDialog = ref(null)
const dateRange = ref({ from: '', to: '' })
const draftRange = ref({ from: '', to: '' })
function validarPeriodo({
  from,
  to
}) {
  const today = localDay.value.format(new Date());
  if (from > today || to > today) return 'El periodo no puede incluir fechas futuras.';
  if (from && to && from > to) return 'La fecha final debe ser igual o posterior a la inicial.';
  return '';
}
const invalidRange = computed(() => validarPeriodo(draftRange.value))

function openPeriod() {
  draftRange.value = { ...dateRange.value }
  periodDialog.value.showModal()
}

function aplicarPeriodo(range = draftRange.value) {
  if (validarPeriodo(range)) return;
  dateRange.value = {
    ...range
  };
  periodDialog.value.close();
}

function applyCurrentPeriod(unit) {
  const today = localDay.value.format(new Date())
  aplicarPeriodo({ from: unit === 'month' ? today.slice(0, 7) + '-01' : today, to: today })
}
/* Guarda el método elegido para filtrar Cobradas. Vacío significa que se muestran todos. */
const paidMethod = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const attachmentDialog = ref(null)
const tab = ref('pending')
const cashierTabs = ref(null)
watch(tab, () => {
  const rail = cashierTabs.value
  if (!rail?.closest('.compact-android-app') || rail.scrollWidth <= rail.clientWidth) return
  rail.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })
/* Distingue las pestañas de turnos de las pestañas que muestran precuentas. */
const viewingShifts = computed(() => tab.value === 'shifts' || tab.value === 'shiftHistory')
const detailInDialog = computed(() => tab.value !== 'paid' || androidTablet.value)
/* Conserva la ventana que se abre con el ojo de Últimos cobros. */
const recentPaymentDialog = shallowRef(null)
/* Guarda la referencia al detalle solo cuando se muestra como una ventana emergente. */
const setAccountDetail = element => { recentPaymentDialog.value = element?.tagName === 'DIALOG' ? element : null }
/* Selecciona las cuentas de la pestaña activa para alimentar la tabla. */
const accounts = computed(() => tab.value === 'paid' ? paidData.value?.accounts ?? [] : pendingAccounts.value)
/* Mantiene al día los datos de lista, error cuando cambia la información de la que dependen. */
const listError = computed(() => tab.value === 'paid' ? paidError.value : error.value)
/* Decide cuándo mostrar «Consultando precuentas» mientras llega la primera respuesta. */
const loadingList = computed(() => tab.value === 'paid' ? paidStatus.value === 'pending' && !paidData.value : status.value === 'pending' && !data.value)
const descending = ref(false)
const accountDate = account => account.pagado_en ?? account.terminado_en ?? account.confirmado_en
watch(tab, value => { descending.value = value === 'paid' })

async function openShiftPanel() {
  tab.value = 'shifts'
  if (openShift.value) return
  await nextTick()
  await shiftPanel.value?.openCash()
}

async function goToPending() {
  tab.value = 'pending'
  await Promise.all([refresh(), refreshShifts()])
}
const page = ref(1)
const nativeApp = ref(false)
onMounted(() => { nativeApp.value = Boolean(window.FastRestaurantAndroid) })
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const pendingPageSize = ref(10)
/* Controla cuántas cuentas cobradas se ven en una página. Pendientes tiene su propio tamaño. */
const paidPageSize = ref(5)
const pageSize = computed({
  get: () => nativeApp.value ? 10 : tab.value === 'paid' ? paidPageSize.value : pendingPageSize.value,
  set: value => { if (tab.value === 'paid') paidPageSize.value = value; else pendingPageSize.value = value },
})
const selectedId = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const selected = ref(null)
const taxBreakdown = computed(() => prebillBreakdown(selected.value?.items ?? [], true))
/* Guarda el aviso que se muestra si falla la consulta del detalle. */
const detailError = ref('')
const printing = ref(false)
const printMessage = ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const pdfDialog = ref(null)
/* Conserva la referencia de la ventana de cobro y los datos de la cuenta que se está cobrando. */
const paymentClose = ref(null)
const prebillCommands = ref(null)
const paymentTrigger = ref(null)
const paymentSuccess = ref('')
const paymentAccount = ref(null)
const paymentTaxSummary = computed(() => prebillBreakdown(paymentAccount.value?.items ?? [], true).summary)
const paymentMethod = ref('cash')
const paymentMethods = [
  { id: 'cash', label: 'Efectivo', icon: 'banknote', title: 'Datos del pago en efectivo', note: 'Ej. Pago con billete de L 1,200.00…' },
  { id: 'card', label: 'Tarjeta', icon: 'payment-card', title: 'Pago con Tarjeta', note: 'Ej. Pago con tarjeta Visa…' },
  { id: 'transfer', label: 'Transferencia', icon: 'transfer', title: 'Datos del Pago por Transferencia', note: 'Ej. Transferencia desde BAC…' },
]
/* Elige los campos y el texto de ayuda del método de pago activo. */
const paymentDetails = computed(() => paymentMethods.find(method => method.id === paymentMethod.value))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const paymentNotes = ref('')
const banks = ['BAC', 'Banco Atlántida', 'Banco Ficohsa', 'Banco de Occidente', 'Otro']
const cardBanks = ['Banco Atlántida', ...banks.filter(bank => bank !== 'Banco Atlántida')]
/* Guarda el importe que teclea el cajero para calcular el cambio. */
const cashReceived = ref('')
const tipRate = ref(null)
const customTip = ref('0')
// La precuenta llega en lempiras. El formulario opera en centavos enteros.
const centavosPorLempira = 100
const escalaPorcentaje = 100
// Un porcentaje con dos decimales se lee como centésimas de punto: 100,00 % equivale a 10 000.
const escalaPorcentajeConDecimales = 10000
// L 9 999 999,99, incluido el importe de la propina.
const limiteCobroEnCentavos = 999999999

const paymentSubtotal = computed(() => {
  const totalEnLempiras = Number(paymentAccount.value?.total ?? 0)
  return Math.round(totalEnLempiras * centavosPorLempira)
})
const tipInput = ref(null)
const tipCents = computed(() => {
  if (tipRate.value === null) {
    return customTip.value === '' ? 0 : interpretarImporteEnCentavos(customTip.value)
  }

  const principalEnCentavos = paymentPrincipal.value
  if (principalEnCentavos === null) {
    return null
  }
  // La propina porcentual se calcula después del descuento y se redondea al centavo.
  const propinaSinRedondear = principalEnCentavos * tipRate.value / escalaPorcentaje
  return Math.round(propinaSinRedondear)
})
const displayedTip = computed(() => tipRate.value === null
  ? customTip.value
  : tipCents.value === null ? '' : (tipCents.value / centavosPorLempira).toFixed(2))

function elegirPorcentajePropina(rate) {
  tipRate.value = rate;
  if (rate === null) {
    customTip.value = '0';
    tipInput.value?.focus();
    void nextTick(() => tipInput.value?.select());
    return;
  }
}
const discountEnabled = ref(false)
const discountType = ref('')
const discountMode = ref('percent')
const discountValue = ref('')
const discountComments = ref('')
const discountIdentity = ref('')
const seniorBirthDate = ref('')
const birthDateTouched = ref(false)
const birthDateStatus = computed(() => seniorBirthDateStatus(seniorBirthDate.value, todayInBranch()))
const seniorPortions = ref({})
const seniorItems = computed(() => prebillBreakdown(paymentAccount.value?.items ?? [], true).lines
  .filter(item => [15, 18].includes(item.tasa_isv)))
const seniorCalculation = computed(() => birthDateStatus.value.error ? null : seniorDiscount(seniorItems.value, seniorPortions.value))
const promotionCalculation = computed(() => promotionDiscount(prebillBreakdown(paymentAccount.value?.items ?? [], true).lines))
const appliedCalculation = computed(() => discountType.value === 'promotion' ? promotionCalculation.value
  : discountType.value === 'senior' ? seniorCalculation.value : null)
const canChargeDiscount = computed(() => appliedCalculation.value !== null &&
  (discountType.value === 'promotion' || /^\d+$/.test(discountIdentity.value)))
function asignarPorcionesBeneficiario(id, quantity) {
  if (quantity) seniorPortions.value[id] = Number(quantity);else delete seniorPortions.value[id];
}
const discountOptions = [
  { id: 'senior', label: 'Tercera edad (25%)', name: 'Tercera edad', rate: 25 },
  { id: 'promotion', label: 'Promoción (10%)', name: 'Promoción', rate: 10 },
  { id: 'business', label: 'Descuento del comercio (15%)', name: 'Comercio', rate: 15 },
  { id: 'manual', label: 'Manual (monto o porcentaje)', name: 'Manual' },
]
const discountOption = computed(() => discountOptions.find(option => option.id === discountType.value))
const discountBase = computed(() => {
  const baseEnLempiras = paymentTaxSummary.value?.subtotal ?? paymentSubtotal.value / centavosPorLempira
  return Math.round(Number(baseEnLempiras) * centavosPorLempira)
})
const manualDiscountLimit = computed(() => {
  return discountMode.value === 'amount' ? discountBase.value : escalaPorcentajeConDecimales
})
const manualDiscountError = computed(() => {
  if (!discountValue.value) {
    return ''
  }

  const importe = interpretarImporteEnCentavos(discountValue.value.replace(/\.$/, ''))
  const limite = manualDiscountLimit.value
  if (discountMode.value === 'amount' && importe !== null && importe > limite) {
    return 'No puede colocar un valor superior al subtotal.'
  }
  if (importe !== null && importe > 0 && importe <= limite) {
    return ''
  }
  return discountMode.value === 'amount'
    ? 'Ingresa un monto mayor que cero.'
    : 'Ingresa un porcentaje mayor que cero y hasta 100 %.'
})
const discountCents = computed(() => {
  if (!discountEnabled.value || !discountOption.value) {
    return null
  }
  if (['senior', 'promotion'].includes(discountType.value)) {
    return appliedCalculation.value?.amount ?? null
  }

  const porcentajeFijo = discountOption.value.rate
  if (porcentajeFijo != null) {
    return Math.round(discountBase.value * porcentajeFijo / escalaPorcentaje)
  }

  const importe = interpretarImporteEnCentavos(discountValue.value)
  if (importe === null || importe <= 0 || importe > manualDiscountLimit.value) {
    return null
  }
  if (discountMode.value === 'amount') {
    return importe
  }
  return Math.round(discountBase.value * importe / escalaPorcentajeConDecimales)
})
const paymentPrincipal = computed(() => {
  if (!discountEnabled.value) {
    return paymentSubtotal.value
  }
  if (discountCents.value === null) {
    return null
  }

  // El descuento reduce la base y, cuando existe un desglose, también el ISV.
  const rebajaDeIsv = (appliedCalculation.value?.tax15 ?? 0) + (appliedCalculation.value?.tax18 ?? 0)
  return paymentSubtotal.value - discountCents.value - rebajaDeIsv
})
const previewPaymentTotal = computed(() => {
  const principal = paymentPrincipal.value
  if (principal === null) {
    return null
  }
  const propina = tipCents.value
  if (propina === null) {
    return null
  }
  return principal + propina
})

function interpretarImporteEnCentavos(texto) {
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(texto)) {
    return null
  }

  const importeEnLempiras = Number(texto.replace(',', '.'))
  return Math.round(importeEnLempiras * centavosPorLempira)
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const paymentError = ref('')
const savingPayment = ref(false)
const transferDate = ref('')
/* Conserva el campo de hora para abrir su selector con el botón del reloj. */
const transferTime = ref(null)
let paymentKey

/* Obtiene la fecha de hoy según la zona horaria de la sucursal, aunque el dispositivo esté en otra zona. */
function todayInBranch() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: session.value?.sucursal?.zonaHoraria || 'America/Tegucigalpa',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

/* Conserva siete dígitos de lempiras y dos decimales. Acepta coma o punto como separador. */
function filterPaymentAmount(event) {
  const input = event.target
  const [whole, ...fraction] = input.value.replace(/[^0-9.,]/g, '').split(/[.,]/)
  return input.value = whole.slice(0, 7) + (fraction.length ? '.' + fraction.join('').slice(0, 2) : '')
}

/* Quita letras y símbolos de los campos que solo aceptan dígitos. */
function digitsOnly(event) {
  event.target.value = event.target.value.replace(/[^0-9]/g, '')
}

/* Da foco al campo de hora e intenta abrir el reloj que ofrece el navegador. */
function openTimePicker() {
  transferTime.value.focus()
  try { transferTime.value.showPicker?.() } catch { /* El campo admite entrada mediante el teclado. */ }
}

/* Revisa que el archivo cumpla el formato y el límite de 5 MB antes de enviarlo. */
function validateAttachment(input) {
  const file = input.files[0]
  const invalid = file && (file.size < 1 || file.size > 5 * 1024 * 1024 || !/\.(png|jpe?g|pdf)$/i.test(file.name))
  input.setCustomValidity(invalid ? 'Selecciona un comprobante PNG, JPG o PDF de hasta 5 MB.' : '')
  return input.reportValidity()
}

/* Convierte el archivo elegido en texto para poder enviarlo junto con el formulario. */
function encodeAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, data: reader.result.split(',')[1] })
    reader.onerror = () => reject(new Error('No se pudo leer el comprobante. Selecciónalo de nuevo.'))
    reader.readAsDataURL(file)
  })
}

/* Reúne los datos de pago y los envía al servidor. Si el mismo intento se repite, reutiliza su identificador. */
async function savePayment(event) {
  if (savingPayment.value || !paymentAccount.value || paymentBlockReason.value) return
  const form = new FormData(event.currentTarget)
  const account = paymentAccount.value
  if (paymentMethod.value === 'transfer') {
    transferDate.value = todayInBranch()
    if (form.get('date') !== transferDate.value) {
      paymentError.value = 'La fecha de transferencia debe ser la de hoy.'
      return
    }
  }
  /* El archivo se prepara por separado para que el envío incluya su contenido y su nombre. */
  const file = form.get('attachment')
  form.delete('attachment')
  const values = Object.fromEntries(form)
  const body = { ...values, received: cashReceived.value, tip: ((tipCents.value ?? 0) / 100).toFixed(2), method: paymentMethod.value, revision: account.revision, notes: paymentNotes.value }
  if (discountEnabled.value && discountType.value === 'promotion') body.promotion = paymentPrincipal.value
  if (discountEnabled.value && discountType.value === 'senior') body.senior = { identity: discountIdentity.value, birthDate: seniorBirthDate.value, expectedPrincipal: paymentPrincipal.value, portions: { ...seniorPortions.value } }
  savingPayment.value = true
  paymentError.value = ''
  try {
    if (file?.name) body.attachment = await encodeAttachment(file)
    /* Compara lo que se va a enviar con el intento anterior. Una corrección del formulario empieza un intento distinto. */
    const fingerprint = JSON.stringify(body)
    if (paymentKey?.fingerprint !== fingerprint) paymentKey = { fingerprint, key: operationUuid() }
    const result = await $fetch(`/api/pedidos/caja/${encodeURIComponent(account.id)}/cobro`, {
      method: 'POST',
      headers: { 'X-FastRestaurant-Request': '1' },
      body: { ...body, key: paymentKey.key },
    })
    /* Después de confirmar el cobro, pasa a Cobradas y vuelve a consultar las dos listas. */
    recentPaymentDialog.value?.close()
    paymentAccount.value = null
    paymentKey = null
    paymentSuccess.value = `Cobro de la precuenta ${code(account)} procesado correctamente.`
    tab.value = 'paid'
    search.value = ''
    waiter.value = ''
    dateRange.value = { from: '', to: '' }
    paidMethod.value = ''
    await nextTick()
    if (result?.comprobante_interno?.length) {
      void viewDocument('Comprobante interno de cobro ' + code(account), result.comprobante_interno,
        { receipt: true, paymentConfirmed: true, printStatus: result.impresion_comprobante, receiptAccountId: account.id })
    }
    await Promise.allSettled([refresh(), refreshPaid(), refreshNuxtData(cashierCountKey)])
  } catch (error) {
    paymentError.value = error.data?.message || (error instanceof Error && !('statusCode' in error) ? error.message : '') || 'No se pudo confirmar el cobro. Reintenta con los mismos datos.'
  } finally {
    savingPayment.value = false
  }
}
/* Convierte el efectivo escrito en centavos después de comprobar su formato. */
const receivedCents = computed(() => interpretarImporteEnCentavos(cashReceived.value))
/* Resta el importe de la cuenta al efectivo recibido. Si falta dinero, el resultado es negativo. */
const displayedChange = computed(() => receivedCents.value === null || previewPaymentTotal.value === null
  ? null : receivedCents.value - previewPaymentTotal.value)
const paymentBlockReason = computed(() => {
  if (discountEnabled.value && !canChargeDiscount.value) {
    if (!discountType.value) return 'Selecciona un tipo de descuento o desactiva el descuento.'
    if (discountType.value === 'senior') return 'Completa la identidad, la fecha de nacimiento y el consumo de la persona beneficiaria.'
    if (discountType.value === 'promotion') return 'La promoción requiere el desglose de ISV de los productos.'
    return 'El descuento elegido todavía no admite cobros. Selecciona otro o desactívalo.'
  }
  if (previewPaymentTotal.value === null) return 'Revisa el importe de la propina.'
  if (previewPaymentTotal.value > limiteCobroEnCentavos) return 'El total supera el límite admitido para el cobro.'
  if (paymentMethod.value === 'cash' && displayedChange.value === null) return 'Ingresa el monto recibido.'
  if (paymentMethod.value === 'cash' && displayedChange.value < 0) return 'El monto recibido debe cubrir el total a cobrar.'
  return ''
})


/* Prepara el formulario de cobro con la cuenta seleccionada y los valores iniciales. */
async function openPayment() {
  if (paymentAccount.value || !selected.value || !openShift.value) return
  paymentSuccess.value = ''
  paymentAccount.value = selected.value
  paymentMethod.value = 'cash'
  paymentNotes.value = ''
  cashReceived.value = ''
  tipRate.value = null
  customTip.value = '0'
  discountEnabled.value = false
  discountType.value = ''
  discountMode.value = 'percent'
  discountValue.value = ''
  discountComments.value = ''
  discountIdentity.value = ''
  seniorBirthDate.value = ''
  birthDateTouched.value = false
  seniorPortions.value = {}
  paymentError.value = ''
  paymentKey = null
  transferDate.value = todayInBranch()
  await nextTick()
  const commands = prebillCommands.value
  if (commands) {
    commands.open = true
    for (const command of commands.querySelectorAll('li > details')) command.open = false
  }
  paymentClose.value?.focus()
}

async function cancelPayment() {
  if (savingPayment.value) return
  paymentAccount.value = null
  paymentKey = null
  await nextTick()
  paymentTrigger.value?.focus()
}

function cancelAccountDialog(event) {
  if (!paymentAccount.value) return
  event.preventDefault()
  cancelPayment()
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const pdfPages = ref([])
const pdfDownload = ref('')
const downloadingPrebill = ref(false)
const pdfLoading = ref(false)
const pdfTitle = ref('Precuenta')
const pdfPaymentConfirmed = ref(false)
const pdfReceiptPrintStatus = ref('')
const pdfReceiptJob = ref('')
const canResendReceipt = computed(() => Boolean(pdfReceiptJob.value) && ['enviado', 'incierto', 'fallido'].includes(pdfReceiptPrintStatus.value))
const pdfReceiptAccountId = ref('')
const printingReceipt = ref(false)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const receiptPreview = ref(false)
const pdfError = ref('')
let printKey
let pdfRequest = 0
const money = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
/* Da formato a la hora según la sucursal para que coincida con los demás cobros. */
const localTime = computed(() => new Intl.DateTimeFormat('es-HN', {
  timeStyle: 'short', timeZone: session.value?.sucursal?.zonaHoraria || 'America/Tegucigalpa',
}))
/* Da formato a la fecha sin cambiar la zona horaria de la sucursal. */
const localDate = computed(() => new Intl.DateTimeFormat('es-HN', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: session.value?.sucursal?.zonaHoraria || 'America/Tegucigalpa',
}))
const localDay = computed(() => new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: session.value?.sucursal?.zonaHoraria || 'America/Tegucigalpa',
}))
const rangeText = computed(() => {
  const { from, to } = dateRange.value
  const display = day => day.split('-').reverse().join('/')
  if (from && to) return from === to ? display(from) : `${display(from)} – ${display(to)}`
  if (from) return `Desde ${display(from)}`
  if (to) return `Hasta ${display(to)}`
  return ''
})

function coincideConPeriodo(account) {
  const date = new Date(accountDate(account));
  const {
    from,
    to
  } = dateRange.value;
  if (!from && !to) return true;
  if (!accountDate(account) || Number.isNaN(date.getTime())) return false;
  const day = localDay.value.format(date);
  return (!from || day >= from) && (!to || day <= to);
}
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const methodLabels = Object.fromEntries(paymentMethods.map(method => [method.id, method]))
/* Une las comandas archivadas con sus importes para enseñar cada una en el detalle. */
const commandRows = computed(() => (selected.value?.respaldo?.comandas ?? selected.value?.comandas_historicas ?? selected.value?.comandas_pendientes ?? []).map(command => ({
  ...command,
  total: selected.value.comandas.find(item => item.id === command.id)?.total,
})))
/* Usa el nombre voucher para tarjeta y comprobante para los demás pagos con adjunto. */
const proofLabel = computed(() => selected.value?.comprobante?.metodo === 'card' ? 'voucher' : 'comprobante')
/* Forma la dirección del voucher o comprobante cuando el cobro tiene un archivo guardado. */
const proofUrl = computed(() => selected.value?.comprobante
  ? `/api/pedidos/caja/cobradas/${encodeURIComponent(selected.value.id)}/comprobante` : '')
/* Prepara los datos de código que usa esta operación. */
const code = account => account.folio || account.codigo
/* Prepara los datos de cliente, nombre que usa esta operación. */
const clientName = name => name?.trim() || 'Consumidor final'
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const waiters = computed(() => [...new Set(accounts.value.map(account => account.mesero).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, 'es')))
/* Aplica la búsqueda y los filtros elegidos, y ordena las cuentas por fecha. */
const filtered = computed(() => {
  const query = normalize(search.value.trim())
  return accounts.value.filter(account => (!waiter.value || account.mesero === waiter.value) &&
    coincideConPeriodo(account) &&
    (tab.value !== 'paid' || !paidMethod.value || account.metodo === paidMethod.value) &&
    normalize([code(account), account.codigo, ...(account.codigos_comandas ?? []), 'Mesa ' + account.mesa, clientName(account.cliente)].join(' ')).includes(query))
    .sort((a, b) => (descending.value ? -1 : 1) * (Date.parse(accountDate(a)) - Date.parse(accountDate(b))))
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize.value)))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const offset = computed(() => (page.value - 1) * pageSize.value)
/* Recorta la lista filtrada al tramo que corresponde a la página actual. */
const rows = computed(() => filtered.value.slice(offset.value, offset.value + pageSize.value))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([search, waiter, dateRange, androidPhone, paidMethod, tab, pageSize, descending], () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })
watch(tab, () => {
  selectedId.value = ''
  dateRange.value = { from: '', to: '' }
}, { flush: 'sync' })
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(rows, items => {
  if (!viewingShifts.value && !items.some(item => item.id === selectedId.value)) selectedId.value = ''
}, { immediate: true })

/* Abre el detalle de la fila pulsada. Si esa cuenta ya está abierta, vuelve a mostrar solo la tabla. */
async function seleccionarCuenta(id) {
  if (!detailInDialog.value) {
    selectedId.value = selectedId.value === id ? '' : id;
    await nextTick();
    if (selectedId.value === id) document.getElementById('cashier-account-detail')?.scrollIntoView({
      block: 'nearest'
    });
    return;
  }
  selectedId.value = id;
  await nextTick();
  if (detailInDialog.value && selectedId.value === id && !recentPaymentDialog.value?.open) {
    recentPaymentDialog.value?.showModal();
  }
}

/* Abre el detalle de un cobro reciente en una ventana encima de la pantalla. El panel de sesión queda debajo. */
async function abrirCobroReciente(id) {
  if (!id) return;
  selectedId.value = id;
  await nextTick();
  if (viewingShifts.value && selectedId.value === id && !recentPaymentDialog.value?.open) recentPaymentDialog.value?.showModal();
}

/* Cierra el panel de precuenta y devuelve el foco al botón de la fila para seguir usando el teclado. */
async function cerrarDetalleCuenta() {
  if (savingPayment.value) return;
  if (paymentAccount.value) return cancelPayment();
  if (recentPaymentDialog.value?.open) recentPaymentDialog.value.close();
  const id = selectedId.value;
  selectedId.value = '';
  await nextTick();
  document.getElementById(`cashier-account-${id}`)?.focus({
    preventScroll: true
  });
}

/* Forma la dirección donde se consulta una cuenta por su identificador. */
function accountEndpoint(id) {
  return `/api/pedidos/cuentas/${encodeURIComponent(id)}`
}

/* Pide al servidor la precuenta pendiente o el detalle de Cobradas, según la pestaña actual. */
async function consultarDetalleCuenta(id, signal, paid) {
  const endpoint = `/api/pedidos/caja/${paid ? 'cobradas' : 'pendientes'}/${encodeURIComponent(id)}`;
  const account = await $fetch(endpoint, {
    signal
  });
  if (!account.servicio_terminado) throw Error('La cuenta todavía no está disponible para cobro.');
  return account;
}

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([selectedId, tab], async ([id, currentTab], _, onCleanup) => {
  selected.value = null
  detailError.value = ''
  printMessage.value = ''
  printKey = undefined
  if (!id) return
  /* Si la persona cambia de fila, cancela la consulta anterior para que no aparezca el detalle equivocado. */
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const account = await consultarDetalleCuenta(id, controller.signal, currentTab !== 'pending')
    if (!controller.signal.aborted) selected.value = account
  } catch (error) {
    if (!controller.signal.aborted) detailError.value = error.data?.message || error.message
  }
}, { immediate: true })

/* Libera las imágenes y el PDF temporal cuando la vista previa se cierra. */
function clearPdf() {
  pdfRequest++
  pdfPages.value.forEach(url => URL.revokeObjectURL(url))
  pdfPages.value = []
  if (pdfDownload.value) URL.revokeObjectURL(pdfDownload.value)
  pdfDownload.value = ''
  pdfLoading.value = false
}

function cashierPrebillLines(account) {
  return account.precuenta_caja ?? account.respaldo?.precuenta ?? prebillLines(account, { includeEstimates: true })
}

function viewPdf() {
  if (selected.value) return viewDocument('Precuenta', cashierPrebillLines(selected.value))
}

async function downloadPaidPrebill() {
  const account = selected.value
  if (!account?.pagada || downloadingPrebill.value) return
  downloadingPrebill.value = true
  printMessage.value = ''
  try {
    const { pdf } = await ticketDocument(cashierPrebillLines(account), 215.43, { archiveSection: 'precuentas' })
    if (selected.value !== account) return
    const url = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = url
    link.download = `Precuenta-${code(account)}.pdf`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    if (selected.value === account) printMessage.value = 'No se pudo descargar la precuenta. Reintenta.'
  } finally {
    downloadingPrebill.value = false
  }
}

/* Genera la vista previa y el PDF del mismo documento. Si se cierra la ventana durante la generación, ignora el resultado. */
async function viewDocument(title, lines, { receipt = false, paymentConfirmed = false, printStatus = '', receiptAccountId = '' } = {}) {
  clearPdf()
  /* Recuerda qué vista previa está activa para no usar el PDF de una ventana que ya se cerró. */
  const request = pdfRequest
  pdfTitle.value = title
  receiptPreview.value = receipt
  pdfPaymentConfirmed.value = paymentConfirmed
  pdfReceiptPrintStatus.value = printStatus
  pdfReceiptJob.value = ''
  pdfReceiptAccountId.value = receiptAccountId
  pdfError.value = ''
  pdfLoading.value = true
  if (!pdfDialog.value.open) pdfDialog.value.showModal()
  try {
    const result = await ticketDocument(lines, 215.43, { a4: receipt, archiveSection: receipt ? 'comprobantes-internos-de-cobro' : 'precuentas' })
    if (request === pdfRequest) {
      pdfPages.value = result.previews.map(blob => URL.createObjectURL(blob))
      pdfDownload.value = URL.createObjectURL(result.pdf)
    }
  } catch {
    if (request === pdfRequest) pdfError.value = 'No se pudo visualizar el documento.'
  } finally {
    if (request === pdfRequest) pdfLoading.value = false
  }
}

function viewPaidReceipt() {
  const account = selected.value
  if (account?.comprobante_interno?.length) {
    return viewDocument('Comprobante interno de cobro ' + code(account), account.comprobante_interno, { receipt: true, receiptAccountId: account.id })
  }
}

async function printDocumentPreview() {
  if (!pdfReceiptAccountId.value || printingReceipt.value) return
  const request = pdfRequest
  printingReceipt.value = true
  pdfError.value = ''
  try {
    const {id, estado} = await $fetch(`/api/pedidos/caja/cobradas/${encodeURIComponent(pdfReceiptAccountId.value)}/comprobante-interno/imprimir`, {
      method: 'POST', headers: { 'X-FastRestaurant-Request': '1' },
      body: canResendReceipt.value ? { retryJob: pdfReceiptJob.value } : {},
    })
    if (request === pdfRequest) {
      pdfReceiptPrintStatus.value = estado
      pdfReceiptJob.value = id
    }
  } catch (error) {
    if (request === pdfRequest) pdfError.value = error.data?.message || 'No se pudo enviar el comprobante a la impresora de precuentas.'
  } finally {
    printingReceipt.value = false
  }
}

function openAndPrintPrebill() {
  if (!selected.value || printing.value) return
  void viewPdf()
  void printPrebill()
}

/* Envía la precuenta a la estación configurada. */
async function printPrebill() {
  const account = selected.value
  if (!account || printing.value) return
  const key = printKey ??= operationUuid()
  printing.value = true
  printMessage.value = ''
  try {
    await $fetch(`${accountEndpoint(account.id)}/precuenta`, {
      method: 'POST',
      headers: { 'X-FastRestaurant-Request': '1' },
      body: { key, revision: account.revision, isvVistaPrevia: !account.pagada, pagada: Boolean(account.pagada) },
    })
    if (selected.value === account) {
      printKey = undefined
      printMessage.value = 'Precuenta enviada a la cola de impresión.'
    }
  } catch (error) {
    if (selected.value === account) printMessage.value = error.data?.message || 'No se pudo confirmar la impresión. Reintenta.'
  } finally {
    printing.value = false
  }
}

/* Actualiza el listado que corresponde a la pestaña visible para evitar consultas en segundo plano. */
function refreshPendingAccounts() {
  if (document.visibilityState !== 'visible') return
  void refresh({ dedupe: 'defer' })
  if (tab.value === 'paid') void refreshPaid({ dedupe: 'defer' })
  if (!viewingShifts.value) void refreshShifts({ dedupe: 'defer' })
}

let pendingAccountsTimer
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(() => {
  document.addEventListener('visibilitychange', refreshPendingAccounts)
  pendingAccountsTimer = window.setInterval(refreshPendingAccounts, 5000)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshPendingAccounts)
  window.clearInterval(pendingAccountsTimer)
  clearPdf()
})
</script>

<template>
  <!-- Usa el componente EstructuraSistema para las cuentas pendientes, las cobradas y los turnos de caja. -->
  <EstructuraSistema v-if="session" :show-search="false">
    <main class="dashboard-main cashier-page" :class="{ 'cashier-paid': tab === 'paid' || viewingShifts, 'cashier-android': nativeApp, 'cashier-phone': androidPhone }">
      <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
      <header class="cashier-heading">
        <h1><IconoAplicacion v-if="!androidPhone" name="register" />Caja</h1>
        <p>Gestión de cobros y cuentas pendientes</p>
      </header>
      <section v-if="shiftData" class="cashier-shift-strip" aria-label="Estado del turno">
        <div v-if="openShift" class="cashier-shift-details">
          <h2>Turno Abierto</h2>
          <p>{{ shiftBoxName }}</p>
          <p>{{ session.usuario.identificador || openShift.cajero }}</p>
          <p>Desde {{ localDate.format(new Date(openShift.abierto_en)) }}, {{ localTime.format(new Date(openShift.abierto_en)) }}</p>
        </div>
        <div v-else><strong>Sin turno abierto</strong> · Abre caja para registrar cobros.</div>
        <button type="button" class="secondary-button cashier-shift-action" @click="openShiftPanel">{{ openShift ? 'Ver turno' : 'Abrir caja' }}</button>
      </section>
      <div ref="cashierTabs" class="cashier-tabs" role="group" aria-label="Secciones de caja">
        <!-- Botón «Pendientes de cobro». Prepara los datos de pestaña que usa esta operación. -->
        <button type="button" :aria-pressed="tab === 'pending'" @click="tab = 'pending'">Pendientes de cobro <span v-if="pendingAccounts.length">{{ pendingAccounts.length }}</span></button>
        <!-- Botón «Cobradas». Prepara los datos de pestaña que usa esta operación. -->
        <button type="button" :aria-pressed="tab === 'paid'" @click="tab = 'paid'">Cobradas</button>
        <!-- Botón «Apertura / Cierre de caja». Prepara los datos de pestaña que usa esta operación. -->
        <button type="button" :aria-pressed="tab === 'shifts'" @click="tab = 'shifts'">Apertura / Cierre de caja</button>
        <!-- Botón «Historial de cierres». Prepara los datos de pestaña que usa esta operación. -->
        <button type="button" :aria-pressed="tab === 'shiftHistory'" @click="tab = 'shiftHistory'">Historial de cierres</button>
      </div>

      <p v-if="paymentSuccess" class="cashier-card payment-success" role="status">{{ paymentSuccess }}</p>
      <div class="cashier-layout" :class="{ 'cashier-list-only': detailInDialog || !selectedId }">
        <div v-if="viewingShifts"><TurnosCaja ref="shiftPanel" :history-view="tab === 'shiftHistory'" @view-payment="abrirCobroReciente" @opened="goToPending" :pending-accounts="pendingAccounts" /></div>
        <section v-else class="cashier-card cashier-list" aria-label="Listado de precuentas">
          <div class="cashier-filters paid-filters">
            <div class="paid-filter-top">
              <label class="cashier-filter-search"><IconoAplicacion name="search" /><input v-model="search" type="search" maxlength="100" placeholder="Buscar por cliente, precuenta o comanda…" aria-label="Buscar por cliente, precuenta o comanda"></label>
              <button type="button" class="cashier-filter-period cashier-period-trigger" aria-haspopup="dialog"
                :aria-label="rangeText ? 'Buscar por periodo, filtro activo: ' + rangeText : 'Buscar por periodo'" @click="openPeriod">
                <span>{{ !androidPhone && rangeText ? rangeText : 'Buscar por periodo' }}</span><IconoAplicacion name="chevron" />
              </button>
            </div>
            <div class="paid-filter-bottom">
              <!-- Selector «Filtrar por mesero». La opción elegida se usa en la lista o el formulario. -->
              <select v-model="waiter" :aria-label="androidPhone ? 'Buscar por mesero' : 'Filtrar por mesero'"><option value="">{{ androidPhone ? 'Buscar por mesero' : 'Todos los meseros' }}</option><option v-for="name in waiters" :key="name">{{ name }}</option></select>
              <!-- Selector «Método de pago». La opción elegida se usa en la lista o el formulario. -->
              <select v-if="tab === 'paid'" v-model="paidMethod" aria-label="Método de pago"><option value="">Todos los métodos de pago</option><option v-for="method in paymentMethods" :key="method.id" :value="method.id">{{ method.label }}</option></select>
            </div>
            <div v-if="androidPhone && rangeText" class="cashier-active-period">
              <span>{{ rangeText }}</span>
              <button type="button" class="text-button" @click="dateRange = { from: '', to: '' }">Quitar periodo</button>
            </div>
          </div>
          <dialog ref="periodDialog" class="cashier-period-dialog" aria-labelledby="cashier-period-title">
            <form @submit.prevent="aplicarPeriodo()">
              <header><h2 id="cashier-period-title">Buscar por periodo</h2>
                <button type="button" class="icon-button" aria-label="Cerrar filtro de periodo" @click="periodDialog.close()"><IconoAplicacion name="close" /></button>
              </header>
              <div class="cashier-period-presets" role="group" aria-label="Periodos rápidos">
                <button type="button" @click="applyCurrentPeriod('day')"><IconoAplicacion name="clock" aria-hidden="true" />Hoy</button>
                <button type="button" @click="applyCurrentPeriod('month')"><IconoAplicacion name="calendar" aria-hidden="true" />Este mes</button>
              </div>
              <div class="cashier-period-dates">
                <CalendarioVencimiento v-model="draftRange.from" label="Desde" :max="draftRange.to" :zona-horaria="localDay.resolvedOptions().timeZone" permite-fechas-pasadas hasta-hoy />
                <CalendarioVencimiento v-model="draftRange.to" label="Hasta" :min="draftRange.from" :zona-horaria="localDay.resolvedOptions().timeZone" permite-fechas-pasadas hasta-hoy />
              </div>
              <p v-if="invalidRange" role="alert">{{ invalidRange }}</p>
              <footer class="cashier-period-actions">
                <button type="button" class="cashier-period-clear" @click="aplicarPeriodo({ from: '', to: '' })"><IconoAplicacion name="refresh" aria-hidden="true" />Limpiar</button>
                <button type="submit" class="primary-button" :disabled="Boolean(invalidRange)">Aplicar filtro</button>
              </footer>
            </form>
          </dialog>
          <p v-if="listError" class="cashier-empty" role="alert">No se pudieron consultar las precuentas. <button class="secondary-button" type="button" @click="tab === 'paid' ? refreshPaid() : refresh()">Reintentar</button></p>
          <p v-else-if="loadingList" class="cashier-empty" role="status">Consultando precuentas…</p>
          <p v-else-if="!rows.length" class="cashier-empty" role="status">{{ tab === 'paid' ? 'No hay precuentas cobradas que coincidan.' : 'No hay precuentas pendientes que coincidan.' }}</p>
          <div v-else class="cashier-table-region" tabindex="0" role="region" aria-label="Tabla de precuentas">
            <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
            <table class="cashier-table cashier-account-table">
              <thead><tr>
                <th scope="col">Precuenta</th>
                <th scope="col" :aria-sort="descending ? 'descending' : 'ascending'">
                  <!-- Botón «Fecha y hora». Permite usar esta acción con el ratón o el teclado. -->
                  <button class="cashier-sort" type="button" @click="descending = !descending">{{ tab === 'paid' ? 'Fecha y hora' : 'Enviada a caja' }}</button>
                </th>
                <th scope="col">Mesa</th><th scope="col">Cliente</th><th v-if="tab === 'pending'" scope="col">Mesero</th><th scope="col">Total</th>
                <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
                <template v-if="tab === 'paid'"><th scope="col">Método</th><th scope="col">Cajero</th></template>
                <th scope="col" class="cashier-row-action">Acciones</th>
              </tr></thead>
              <tbody v-preserve-table-scroll="page">
                <!-- Repite esta fila una vez por cada registro disponible. -->
                <tr v-for="account in rows" :key="account.id" :class="{ 'is-selected': selectedId === account.id }" @click="seleccionarCuenta(account.id)">
                  <th scope="row"><button class="cashier-select" :id="`cashier-account-${account.id}`" type="button" :aria-pressed="selectedId === account.id" @click.stop="seleccionarCuenta(account.id)"><span><IconoAplicacion name="receipt" /></span>{{ code(account) }}</button></th>
                  <td class="paid-datetime">{{ localDate.format(new Date(accountDate(account))) }}<small>{{ localTime.format(new Date(accountDate(account))) }}</small></td>
                  <td><strong>{{ account.mesa }}</strong></td><td>{{ clientName(account.cliente) }}</td><td v-if="tab === 'pending'">{{ account.mesero }}</td>
                  <td class="paid-money"><strong>{{ money.format(account.total) }}</strong></td>
                  <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
                  <template v-if="tab === 'paid'">
                    <td><span class="cashier-method" :data-method="account.metodo"><IconoAplicacion v-if="methodLabels[account.metodo]" :name="methodLabels[account.metodo].icon" />{{ methodLabels[account.metodo]?.label ?? '—' }}</span></td>
                    <td>{{ account.cajero }}</td>
                  </template>
                  <td class="cashier-row-action">
                    <!-- Botón del ojo en Caja, al final de cada fila de Pendientes y Cobradas. Abre o cierra el detalle de la misma precuenta. -->
                    <button type="button" class="icon-button cashier-view-detail" :aria-expanded="selectedId === account.id"
                      :aria-haspopup="detailInDialog ? 'dialog' : undefined"
                      :aria-controls="selectedId === account.id ? 'cashier-account-detail' : undefined"
                      :aria-label="`${selectedId === account.id ? 'Cerrar' : 'Ver'} detalle de precuenta ${code(account)}`"
                      title="Detalle de la precuenta" @click.stop="seleccionarCuenta(account.id)">
                      <IconoAplicacion name="eye" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
          <PaginacionSistema v-if="!androidPhone || pageCount > 1" v-model="page" :pages="pageCount" :label="tab === 'paid' ? 'Paginación de cobros' : 'Paginación de precuentas'">
            Mostrando {{ offset + 1 }} a {{ offset + rows.length }} de {{ filtered.length }} {{ tab === 'paid' ? 'cobros' : 'precuentas' }}
            <template v-if="!nativeApp" #options>
            <label>{{ tab === 'paid' ? 'Registros por página' : 'Pedidos por página' }} <select v-model.number="pageSize"><option v-if="tab === 'paid'" :value="5">5</option><option :value="10">10</option><option :value="20">20</option><option :value="50">50</option></select></label>
            </template>
          </PaginacionSistema>
        </section>

        <component v-if="selectedId" :is="detailInDialog ? 'dialog' : 'section'" :ref="setAccountDetail"
          id="cashier-account-detail" :class="tab === 'pending'
            ? ['cashier-checkout', { 'is-processing-payment': paymentAccount }]
            : ['cashier-card cashier-detail', { 'cart-confirm-dialog cashier-recent-dialog': detailInDialog }]"
          aria-label="Detalle de precuenta" @cancel="cancelAccountDialog" @close="selectedId = ''">
          <div :class="{ 'cashier-card cashier-detail cashier-ticket cashier-voucher-paper': tab === 'pending' }">
          <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
          <header v-if="detailInDialog && !selected" class="cashier-detail-heading">
            <h2>{{ tab === 'pending' ? 'Detalle de precuenta' : 'Detalle del cobro' }}</h2>
            <!-- Botón «Cerrar detalle de precuenta». Cierra el panel de precuenta y devuelve el foco al botón de la fila para seguir usando el teclado. -->
            <button class="icon-button cashier-detail-close" :disabled="savingPayment" type="button" autofocus aria-label="Cerrar detalle de precuenta" @click="cerrarDetalleCuenta"><IconoAplicacion name="close" /></button>
          </header>
          <p v-if="detailError" class="cashier-empty" role="alert">{{ detailError }}</p>
          <p v-else-if="!selected" class="cashier-empty" role="status">{{ selectedId ? 'Consultando la precuenta…' : 'Selecciona una precuenta.' }}</p>
          <template v-else>
            <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
            <header class="cashier-detail-heading">
              <div class="cashier-detail-title">
                <h2><IconoAplicacion v-if="selected.pagada" name="receipt" />Precuenta {{ code(selected) }}</h2>
                <span v-if="selected.pagada" class="cashier-paid-badge"><IconoAplicacion name="check" />Pagada</span>
                <span v-else class="cashier-pending">Pendiente de cobro</span>
              </div>
              <!-- Botón «Cerrar detalle de precuenta». Cierra el panel de precuenta y devuelve el foco al botón de la fila para seguir usando el teclado. -->
              <button v-if="!paymentAccount" type="button" class="icon-button cashier-detail-close" aria-label="Cerrar detalle de precuenta" @click="cerrarDetalleCuenta"><IconoAplicacion name="close" /></button>
            </header>
            <dl class="cashier-facts paid-header-facts">
              <div class="cashier-table-fact"><IconoAplicacion v-if="selected.pagada" name="table" /><dt>Mesa</dt><dd>{{ selected.mesa }}</dd></div>
              <div><IconoAplicacion v-if="selected.pagada" name="user" /><dt>Cliente</dt><dd :class="{ 'cashier-final-consumer': clientName(selected.cliente_nombre) === 'Consumidor final' }">{{ clientName(selected.cliente_nombre) }}</dd></div>
              <div class="cashier-waiter-fact"><IconoAplicacion v-if="selected.pagada" name="user" /><dt>Mesero</dt><dd>{{ selected.mesero || '—' }}</dd></div>
              <div class="cashier-date-fact"><IconoAplicacion v-if="selected.pagada" name="calendar" /><dt>Fecha y hora</dt>
                <dd><span class="cashier-date-line">{{ localDate.format(new Date(selected.confirmado_en)) }}</span>{{ localTime.format(new Date(selected.confirmado_en)) }}</dd></div>
            </dl>
            <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
            <template v-if="!selected.pagada">
            <h3>Detalle del consumo</h3>
            <TablaConsumoPedido class="cashier-items" :items="taxBreakdown.lines" />
            </template>
            <component :is="selected.pagada ? 'section' : 'details'" class="cashier-command-list" ref="prebillCommands" :key="selected.id">
              <h3 v-if="selected.pagada" class="paid-command-heading">Comandas de la cuenta ({{ commandRows.length }})</h3>
              <summary v-else class="cashier-command-toggle">Ver comandas ({{ commandRows.length }})</summary>
              <ul v-if="commandRows.length" class="paid-commands" :class="{ 'cashier-command-scroll': commandRows.length > 5 }">
                <li v-for="(command, index) in commandRows" :key="command.id">
                  <details>
                    <summary class="paid-command-row">
                      <IconoAplicacion name="chevron" />
                      <span class="cashier-command-caption">
                        <strong>Comanda {{ command.folio || command.codigo }}</strong>
                        <time v-if="command.enviado_en" :datetime="command.enviado_en">{{ localTime.format(new Date(command.enviado_en)) }}</time>
                      </span>
                      <strong v-if="command.total != null">{{ money.format(command.total) }}</strong>
                    </summary>
                    <div class="paid-command-detail">
                      <dl class="cashier-command-facts">
                        <div v-if="command.estacion"><dt>Estación</dt><dd>{{ command.estacion }}</dd></div>
                        <div class="cashier-command-number"><dt>Número de comanda</dt><dd>{{ index + 1 }}</dd></div>
                        <div v-if="command.enviado_en"><dt>Fecha de envío</dt><dd>{{ localDate.format(new Date(command.enviado_en)) }}</dd></div>
                      </dl>
                      <!-- Botón «Ver comanda». Genera la vista previa y el PDF del mismo documento. Si se cierra la ventana durante la generación, ignora el resultado. -->
                      <button type="button" class="secondary-button paid-command-button" @click="viewDocument('Comanda ' + (command.folio || command.codigo), command.lineas)"><IconoAplicacion name="eye" />Ver comanda</button>
                    </div>
                  </details>
                </li>
              </ul>
              <p v-else class="cashier-empty">Esta cuenta no tiene comandas registradas.</p>
            </component>
            <template v-if="!selected.pagada">
            <dl v-if="taxBreakdown.summary" class="cashier-tax-summary">
              <div><dt>Subtotal sin ISV</dt><dd>{{ money.format(taxBreakdown.summary.subtotal) }}</dd></div>
              <div><dt>ISV 15 %</dt><dd>{{ money.format(taxBreakdown.summary.isv15) }}</dd></div>
              <div><dt>ISV 18 %</dt><dd>{{ money.format(taxBreakdown.summary.isv18) }}</dd></div>
            </dl>
            <div class="cashier-total"><strong>Total de la cuenta</strong><strong>{{ money.format(selected.total) }}</strong></div>
            <p v-if="printMessage" class="cashier-empty" role="status">{{ printMessage }}</p>
            <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
            <footer class="cashier-actions">
              <!-- Botón «Visualizar precuenta». Abre la precuenta. Usa la copia guardada cuando el cobro ya cuenta con respaldo. -->
              <button type="button" class="secondary-button cashier-preview-action" @click="viewPdf"><IconoAplicacion name="eye" />Visualizar precuenta</button>
              <!-- Botón «Imprimir precuenta». Solicita que se imprima la precuenta de la cuenta pendiente que está abierta. -->
              <button type="button" class="secondary-button cashier-print-action" :disabled="printing" @click="openAndPrintPrebill"><IconoAplicacion name="print" />Imprimir precuenta</button>
              <!-- Botón «Realizar cobro». Prepara el formulario de cobro con la cuenta seleccionada y los valores iniciales. -->
              <button v-if="!paymentAccount" ref="paymentTrigger" type="button" class="primary-button" :disabled="!openShift" @click="openPayment">Realizar cobro</button>
            </footer>
            </template>
            <template v-else-if="selected.cobro">
              <div class="cashier-total"><strong>Total pagado</strong><strong>{{ money.format(selected.cobro.total) }}</strong></div>
              <p v-if="selected.cobro.descuento_promocion">Descuentos y rebajas (Promoción) · −{{ money.format(selected.cobro.descuento_promocion.amount / 100) }}</p>
              <p v-if="selected.cobro.descuento_tercera_edad">Descuentos y rebajas (Tercera edad) · −{{ money.format(selected.cobro.descuento_tercera_edad.amount / 100) }}</p>
              <h3 class="paid-info-heading">Información del cobro</h3>
              <dl class="cashier-facts paid-info">
                <div><IconoAplicacion :name="methodLabels[selected.cobro.metodo]?.icon ?? 'receipt'" /><dt>Método de pago</dt><dd>{{ methodLabels[selected.cobro.metodo]?.label ?? '—' }}</dd></div>
                <div><IconoAplicacion name="user" /><dt>Cajero</dt><dd>{{ selected.cobro.cajero }}</dd></div>
                <div><IconoAplicacion name="calendar" /><dt>Fecha de cobro</dt><dd>{{ localDate.format(new Date(selected.cobro.pagado_en)) }}<br>{{ localTime.format(new Date(selected.cobro.pagado_en)) }}</dd></div>
              </dl>
              <p v-if="printMessage" class="cashier-empty" role="status">{{ printMessage }}</p>
              <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
              <footer class="cashier-actions paid-actions">
                <!-- Botón «Ver precuenta». Abre la precuenta. Usa la copia guardada cuando el cobro ya cuenta con respaldo. -->
                <button type="button" class="secondary-button paid-prebill-button" @click="viewPdf"><IconoAplicacion name="receipt" />Ver precuenta</button>
                <button v-if="selected.comprobante_interno?.length" type="button" class="secondary-button" @click="viewPaidReceipt"><IconoAplicacion name="receipt" />Ver comprobante interno</button>
                <button type="button" class="secondary-button" :disabled="printing" @click="openAndPrintPrebill"><IconoAplicacion name="print" />Imprimir precuenta</button>
                <button type="button" class="primary-button" :disabled="downloadingPrebill" @click="downloadPaidPrebill">
                  <IconoAplicacion name="download" />{{ downloadingPrebill ? 'Preparando PDF…' : 'Descargar PDF' }}
                </button>
              </footer>
            </template>
          </template>
          </div>
          <section v-if="paymentAccount" class="cart-confirm-dialog cashier-payment" aria-labelledby="cashier-payment-title">
            <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
            <header class="payment-heading">
              <h2 id="cashier-payment-title"><IconoAplicacion name="payment-card" />Registrar cobro</h2>
              <!-- Botón «Cerrar». Conserva la referencia de la ventana de cobro y los datos de la cuenta que se está cobrando. -->
              <button type="button" class="payment-close" aria-label="Cerrar" ref="paymentClose" :disabled="savingPayment" @click="cancelPayment"><IconoAplicacion name="close" /></button>
            </header>
            <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
            <form @input="paymentError = ''" @submit.prevent="savePayment">
              <dl class="payment-summary">
                <div><IconoAplicacion name="receipt" /><dt>Precuenta:</dt><dd>{{ code(paymentAccount) }}</dd></div>
                <div v-if="paymentMethod === 'transfer' && previewPaymentTotal !== null && (!discountEnabled || canChargeDiscount)"><dt>Total a cobrar:</dt><dd>{{ money.format(previewPaymentTotal / 100) }}</dd></div>
              </dl>
              <fieldset class="payment-methods">
                <legend>Método de pago <b>*</b></legend>
                <div class="payment-options">
                  <label v-for="method in paymentMethods" :key="method.id">
                    <input v-model="paymentMethod" type="radio" name="payment-method" :value="method.id">
                    <IconoAplicacion :name="method.icon" />
                    {{ method.label }}
                    <IconoAplicacion v-if="paymentMethod === method.id" class="payment-check" name="check" />
                  </label>
                </div>
              </fieldset>
              <section v-if="paymentMethod === 'transfer'" class="payment-fields" aria-labelledby="payment-details-title">
                <h3 id="payment-details-title"><IconoAplicacion :name="paymentDetails.icon" />{{ paymentDetails.title }}</h3>
                <label class="payment-field"><span>Banco / Entidad <b>*</b></span><select name="bank" required><option value="">Seleccionar banco</option><option v-for="bank in banks" :key="bank">{{ bank }}</option></select></label>
                <label class="payment-field"><span>Número de referencia <b>*</b></span><input name="reference" required maxlength="60" placeholder="Ej. 9876543210" autocomplete="off"></label>
                <label class="payment-field payment-wide"><span>Nombre del titular / remitente <b>*</b></span><span class="payment-with-icon"><IconoAplicacion name="user" /><input name="sender" required maxlength="120" @input="$event.target.value = $event.target.value.replace(/[^\p{L}\p{M} .'’\x2d]/gu, '')" placeholder="Ej. Juan Carlos Pérez"></span></label>
                <label class="payment-field"><span>Fecha de transferencia <b>*</b></span><input name="date" type="date" :min="transferDate" :max="transferDate" required></label>
                <label class="payment-field"><span>Hora <b>*</b></span><span class="payment-with-icon"><input ref="transferTime" name="time" type="time" required><button type="button" class="payment-close" aria-label="Abrir selector de hora" @click="openTimePicker"><IconoAplicacion name="clock" /></button></span></label>
                <label class="payment-field payment-wide">
                  <span>Comprobante (opcional)</span>
                  <input type="file" name="attachment" accept=".png,.jpg,.jpeg,.pdf" aria-describedby="payment-file-hint" @change="validateAttachment($event.target)">
                  <small id="payment-file-hint">PNG, JPG o PDF (máx. 5 MB)</small>
                </label>
                <label class="payment-field"><span>Estado de la transferencia <b>*</b></span><select name="transferStatus" required><option value="">Seleccionar estado</option><option>Confirmada</option><option>En validación</option><option>Pendiente</option></select></label>
              </section>
              <section class="payment-tip" :class="{ 'payment-tip-transfer': paymentMethod === 'transfer' }" aria-labelledby="payment-tip-title">
                <h3 id="payment-tip-title"><IconoAplicacion name="coins" />Propina</h3>
                <label class="payment-field">
                  <span>Monto de propina (opcional)</span>
                  <span class="payment-with-icon"><span>L</span><input ref="tipInput"
                    :value="displayedTip" inputmode="decimal" maxlength="10" placeholder="0.00"
                    @focus="customTip === '0' && $event.target.select()"
                    @input="tipRate = null; customTip = filterPaymentAmount($event)"></span>
                </label>
                <div class="payment-tip-options">
                  <button v-for="rate in [5, 10, 15, null]" :key="rate ?? 'other'" type="button"
                    :aria-pressed="tipRate === rate" @click="elegirPorcentajePropina(rate)">{{ rate === null ? 'Otro' : rate + '%' }}</button>
                </div>
              </section>
              <section class="payment-tip payment-discount-panel" aria-labelledby="payment-discount-title">
                <div class="payment-discount-heading">
                  <h3 id="payment-discount-title"><IconoAplicacion name="tag" />Descuento</h3>
                  <button type="button" role="switch" class="payment-discount-switch" aria-label="Aplicar descuento"
                    :aria-checked="discountEnabled" aria-controls="payment-discount-fields" @click="discountEnabled = !discountEnabled"></button>
                </div>
                <div id="payment-discount-fields" class="payment-discount-collapse"
                  :class="{ 'is-expanded': discountEnabled }" :inert="!discountEnabled">
                  <div class="payment-discount-clip">
                    <div class="payment-discount-fields">
                      <label class="payment-field"><span>Tipo de descuento <b>*</b></span>
                        <select v-model="discountType" @change="discountMode = 'percent'; discountValue = ''; discountIdentity = ''; seniorBirthDate = ''; birthDateTouched = false">
                          <option value="">Seleccionar descuento</option>
                          <option v-for="option in discountOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
                        </select>
                      </label>
                      <label v-if="discountType === 'manual'" class="payment-field"><span>Unidad</span>
                        <select v-model="discountMode" @change="discountValue = ''">
                          <option value="percent">Porcentaje</option><option value="amount">Monto en lempiras</option>
                        </select>
                      </label>
                      <label v-if="discountType === 'senior'" class="payment-field">
                        <span>Valor del descuento</span>
                        <span class="payment-with-icon"><span>%</span><input :value="discountOption.rate.toFixed(2)" readonly></span>
                      </label>
                      <label v-if="discountType === 'senior'" class="payment-field">
                        <span>Número de identidad <b>*</b></span>
                        <input :value="discountIdentity" inputmode="numeric" maxlength="20" autocomplete="off"
                          @input="digitsOnly($event); discountIdentity = $event.target.value">
                      </label>
                      <label v-else-if="discountOption" class="payment-field manual-discount-field"
                        :class="{ 'manual-discount-invalid': discountType === 'manual' && manualDiscountError }"><span>Valor del descuento</span>
                        <span class="payment-with-icon"><span>{{ discountMode === 'amount' ? 'L' : '%' }}</span>
                          <input v-if="discountType === 'manual'" :value="discountValue" inputmode="decimal" maxlength="10"
                            :aria-invalid="Boolean(manualDiscountError)"
                            :aria-describedby="manualDiscountError ? 'manual-discount-error' : 'manual-discount-limit'"
                            @input="discountValue = filterPaymentAmount($event)">
                          <input v-else :value="discountOption.rate.toFixed(2)" readonly>
                        </span>
                        <small v-if="discountType === 'manual'" id="manual-discount-limit">
                          Máximo {{ discountMode === 'amount' ? money.format(discountBase / 100) : '100 %' }}
                        </small>
                        <small v-if="discountType === 'manual' && manualDiscountError" id="manual-discount-error" class="manual-discount-error" role="alert">{{ manualDiscountError }}</small>
                      </label>
                      <div v-if="discountType === 'senior'" class="payment-field payment-discount-preview senior-consumption">
                        <strong>Consumo de la persona beneficiaria</strong>
                        <small v-if="seniorItems.length && !Object.keys(seniorPortions).length">Indica cuántas unidades consumió la persona para calcular el descuento.</small>
                        <small v-if="!seniorItems.length">No hay productos con un desglose de ISV disponible para aplicar el descuento.</small>
                        <label v-for="item in seniorItems" :key="item.detalle_id" class="payment-field">
                          <span>{{ item.producto }} · hasta {{ Number(item.cantidad) }} unidades</span>
                          <input type="number" min="0" :max="Math.floor(Number(item.cantidad))" step="1" :value="seniorPortions[item.detalle_id] ?? 0"
                            @input="asignarPorcionesBeneficiario(item.detalle_id, $event.target.value)">
                        </label>
                      </div>
                      <label v-if="discountType === 'senior'" class="payment-field payment-discount-preview senior-consumption">
                        <span>Fecha de nacimiento <b>*</b></span>
                        <input v-model="seniorBirthDate" type="date" :max="todayInBranch()" @blur="birthDateTouched = true"
                          :aria-invalid="Boolean((seniorBirthDate || birthDateTouched) && birthDateStatus.error)"
                          aria-describedby="senior-birth-date-status">
                        <span id="senior-birth-date-status" v-show="seniorBirthDate || birthDateTouched" class="payment-field" role="status">
                          <span v-if="birthDateStatus.age !== null">
                            Edad: {{ birthDateStatus.age }} {{ birthDateStatus.age === 1 ? 'año' : 'años' }}
                          </span>
                          <small v-if="birthDateStatus.error" class="field-error">{{ birthDateStatus.error }}</small>
                          <small v-else class="senior-eligible">Cumple el requisito de edad para el descuento de tercera edad.</small>
                        </span>
                      </label>
                      <label v-if="discountOption" class="payment-field payment-wide">
                        <span>Comentarios</span>
                        <textarea v-model="discountComments" rows="2" maxlength="200"></textarea>
                      </label>
                      <small v-if="discountType === 'promotion' && !promotionCalculation" class="field-error payment-discount-preview">La promoción requiere el desglose de ISV de los productos.</small>
                      <small v-if="['manual', 'business'].includes(discountType)" class="payment-discount-preview">Este descuento aún no está habilitado para cobros.</small>
                    </div>
                  </div>
                </div>
              </section>
              <dl v-if="!(discountEnabled && discountType === 'manual' && manualDiscountError)" class="payment-summary payment-totals">
                <div>
                  <dt>{{ paymentTaxSummary ? 'Subtotal sin ISV' : 'Subtotal' }}</dt>
                  <dd>{{ money.format(paymentTaxSummary?.subtotal ?? paymentSubtotal / 100) }}</dd>
                </div>
                <div class="payment-discount-total"><dt>Descuentos y rebajas<span v-if="discountEnabled && discountOption"> ({{ discountOption.name }})</span></dt>
                  <dd>{{ discountEnabled && discountCents === null ? '—' : money.format(discountCents ? -discountCents / 100 : 0) }}</dd></div>
                <div><dt>ISV 15 %</dt><dd>{{ paymentTaxSummary ? money.format(Number(paymentTaxSummary.isv15) - (discountEnabled ? (appliedCalculation?.tax15 ?? 0) / 100 : 0)) : '—' }}</dd></div>
                <div><dt>ISV 18 %</dt><dd>{{ paymentTaxSummary ? money.format(Number(paymentTaxSummary.isv18) - (discountEnabled ? (appliedCalculation?.tax18 ?? 0) / 100 : 0)) : '—' }}</dd></div>
                <div><dt>Propina{{ tipRate === null ? '' : ' (' + tipRate + '%)' }}</dt><dd>{{ tipCents === null ? '—' : money.format(tipCents / 100) }}</dd></div>
                <div><dt>{{ discountEnabled && !['senior', 'promotion'].includes(discountType) ? 'Total previsto' : 'Total a cobrar' }}</dt><dd>{{ previewPaymentTotal === null ? '—' : money.format(previewPaymentTotal / 100) }}</dd></div>
              </dl>
              <section v-if="paymentMethod !== 'transfer'" class="payment-fields" :class="{ 'payment-card-fields': paymentMethod === 'card' }" aria-labelledby="payment-details-title">
                <h3 id="payment-details-title"><IconoAplicacion :name="paymentDetails.icon" />{{ paymentDetails.title }}</h3>
                <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
                <template v-if="paymentMethod === 'cash'">
                  <label class="payment-field"><span>Monto recibido <b>*</b></span><span class="payment-with-icon"><span>L</span><input :value="cashReceived" @input="cashReceived = filterPaymentAmount($event)" inputmode="decimal" maxlength="10" required></span></label>
                  <label class="payment-field"><span>{{ displayedChange < 0 ? 'Monto faltante' : 'Cambio' }}{{ discountEnabled && !['senior', 'promotion'].includes(discountType) ? ' (previsto)' : '' }}</span><output :class="{ 'payment-change-positive': displayedChange !== null && displayedChange >= 0 }">{{ displayedChange === null ? '—' : money.format(Math.abs(displayedChange) / 100) }}</output></label>
                </template>
                <template v-else-if="paymentMethod === 'card'">
                  <label class="payment-field"><span>Marca de la tarjeta</span><select name="brand"><option value="">Seleccionar tipo</option><option>Visa</option><option>Mastercard</option><option>American Express</option><option>Otra</option></select></label>
                  <label class="payment-field"><span>Banco / Emisor</span><select name="bank"><option value="">Seleccionar banco</option><option v-for="bank in cardBanks" :key="bank">{{ bank }}</option></select></label>
                  <label class="payment-field"><span>Últimos 4 dígitos</span><input name="lastFour" inputmode="numeric" @input="digitsOnly" pattern="[0-9]{4}" maxlength="4" placeholder="Ej. 1234" autocomplete="off"></label>
                  <label class="payment-field"><span class="payment-authorization-label">Número de autorización</span><input name="authorization" inputmode="numeric" @input="digitsOnly" pattern="[0-9]{1,10}" maxlength="10" placeholder="Ej. 654321" autocomplete="off"></label>
                  <label class="payment-field payment-wide">
                    <span>Adjuntar voucher (opcional)</span>
                    <input type="file" name="attachment" accept=".png,.jpg,.jpeg,.pdf" aria-describedby="payment-voucher-hint" @change="validateAttachment($event.target)">
                    <small id="payment-voucher-hint">PNG, JPG o PDF (máx. 5 MB)</small>
                  </label>
                </template>
              </section>
              <details class="payment-extras">
                <summary>Cajero y notas</summary>
                <label class="payment-field">
                  <span>Usuario (Cajero) <b>*</b></span>
                  <span class="payment-with-icon"><IconoAplicacion name="user" /><input :value="session.usuario.nombre" readonly></span>
                </label>
                <label class="payment-field payment-notes">
                  <span><IconoAplicacion name="list" />Notas (opcional)</span>
                  <textarea v-model="paymentNotes" maxlength="200" :placeholder="paymentDetails.note" :rows="paymentMethod === 'transfer' ? 1 : 2"></textarea>
                  <small>{{ paymentNotes.length }} / 200</small>
                </label>
              </details>
              <p v-if="paymentError" role="alert">{{ paymentError }}</p>
              <p v-else-if="!savingPayment && paymentBlockReason" role="status">{{ paymentBlockReason }}</p>
              <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
              <footer>
                <!-- Botón «Cancelar». Conserva la referencia de la ventana de cobro y los datos de la cuenta que se está cobrando. -->
                <button type="button" class="secondary-button" :disabled="savingPayment" @click="cancelPayment">Cancelar</button>
                <button type="submit" class="primary-button" :disabled="savingPayment || Boolean(paymentBlockReason)"><IconoAplicacion name="check" />{{ savingPayment ? 'Procesando…' : 'Procesar cobro' }}</button>
              </footer>
            </form>
          </section>
        </component>
      </div>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="pdfDialog" class="cart-confirm-dialog cashier-pdf-dialog" aria-labelledby="cashier-pdf-title" @close="clearPdf">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header><h2 id="cashier-pdf-title">{{ pdfTitle }}</h2><button class="icon-button" type="button" aria-label="Cerrar documento" autofocus @click="pdfDialog.close()"><IconoAplicacion name="close" /></button></header>
        <p v-if="pdfPaymentConfirmed" class="payment-success" role="status">Su cobro ha sido procesado.</p>
        <p v-if="['en_cola', 'pendiente', 'enviando'].includes(pdfReceiptPrintStatus)" role="status">Comprobante enviado a la cola de la impresora de precuentas.</p>
        <p v-else-if="pdfReceiptPrintStatus === 'enviado'" role="status">El servicio de impresión aceptó el comprobante. Si el papel no salió, pulsa Reenviar a impresora.</p>
        <p v-else-if="pdfReceiptPrintStatus === 'incierto'" role="alert">La impresora no confirmó el envío. Revisa si el comprobante salió en la impresora.</p>
        <p v-else-if="pdfReceiptPrintStatus === 'fallido'" role="alert">El servicio de impresión reportó un fallo. Revisa la estación de precuentas.</p>
        <p v-else-if="pdfReceiptPrintStatus === 'no_enviado'" role="alert">El comprobante no se pudo enviar a la impresora de precuentas. Puedes imprimirlo desde esta ventana.</p>
        <p v-if="pdfLoading" role="status">Generando el documento…</p>
        <p v-if="pdfError" role="alert">{{ pdfError }}</p>
        <p v-if="selected && pdfTitle === 'Precuenta' && printMessage" role="status">{{ printMessage }}</p>
        <div v-if="pdfPages.length" class="cashier-pdf-pages" tabindex="0" role="region" :aria-label="`Vista previa de ${pdfTitle}`">
          <img v-for="(image, index) in pdfPages" :key="image" :src="image" :alt="`${pdfTitle}, página ${index + 1}`">
        </div>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer v-if="pdfDownload" class="paid-document-actions cashier-preview-actions">
          <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
          <template v-if="selected?.pagada && pdfTitle === 'Precuenta'">
            <button v-if="selected.comprobante_interno?.length" type="button" class="secondary-button" @click="viewPaidReceipt"><IconoAplicacion name="receipt" />Ver comprobante interno</button>
            <!-- Botón «Abrir». Prepara los datos de adjunto, ventana que usa esta operación. -->
            <button v-if="proofUrl" type="button" class="secondary-button" @click="attachmentDialog.showModal()"><IconoAplicacion name="eye" />Abrir {{ proofLabel }}</button>
          </template>
          <!-- Botón «Imprimir». Carga las páginas del recibo antes de pedir al navegador que las imprima. -->
          <button v-if="receiptPreview" type="button" class="secondary-button" :disabled="printingReceipt" @click="printDocumentPreview">
            <IconoAplicacion name="print" />{{ canResendReceipt ? 'Reenviar a impresora' : 'Imprimir comprobante' }}
          </button>
          <button v-if="selected && pdfTitle === 'Precuenta'" type="button"
            class="primary-button" :disabled="printing" @click="printPrebill">
            <IconoAplicacion name="print" />{{ printing ? 'Enviando…' : 'Imprimir precuenta' }}
          </button>
          <a class="primary-button" :href="pdfDownload" :download="pdfTitle + '.pdf'"><IconoAplicacion name="download" />Descargar PDF</a>
        </footer>
      </dialog>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="attachmentDialog" class="cart-confirm-dialog cashier-pdf-dialog" aria-labelledby="cashier-proof-title">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header><h2 id="cashier-proof-title">{{ proofLabel === 'voucher' ? 'Voucher' : 'Comprobante' }}</h2><button class="icon-button" type="button" aria-label="Cerrar comprobante" autofocus @click="attachmentDialog.close()"><IconoAplicacion name="close" /></button></header>
        <p>{{ selected?.comprobante?.nombre }}</p>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer v-if="proofUrl" class="paid-document-actions">
          <a class="secondary-button" :href="proofUrl" target="_blank" rel="noopener noreferrer"><IconoAplicacion name="eye" />Abrir archivo</a>
          <a class="primary-button" :href="proofUrl + '?descargar=1'"><IconoAplicacion name="download" />Descargar</a>
        </footer>
      </dialog>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->

    </main>
  </EstructuraSistema>
</template>

<style scoped>
/* Ajusta los colores y bordes de «cajero · página». */
.cashier-page {
  --cash-surface: #fff;
  --cash-ink: #18243b;
  --cash-muted: #5d6d86;
  --cash-soft: #f3f5f9;
  --cash-border: #e2e7f0;
  --cash-accent: #c91930;
  --cash-tint: #fcebed;
  color: var(--cash-ink);
}
:global(html[data-theme="dark"] .cashier-page) {
  --cash-surface: #222632;
  --cash-ink: #eff3fb;
  --cash-muted: #b0bdd2;
  --cash-soft: #2c3241;
  --cash-border: #3a4255;
  --cash-tint: #432831;
}
.cashier-heading {
  margin: 0 0 14px;
}
.cashier-heading h1, .cashier-detail-heading h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  overflow-wrap: anywhere;
}
.cashier-heading h1 {
  font-size: clamp(1.65rem, 3vw, 2.15rem);
}
.cashier-heading svg, .cashier-detail-heading svg {
  color: #e31028;
  flex: none;
}
.cashier-heading svg {
  width: 1.1em;
  height: 1.1em;
}
.cashier-heading p {
  margin: 3px 0 0;
  color: var(--cash-muted);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cajero · pestañas». */
.cashier-tabs {
  display: flex;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--cash-border);
  margin-bottom: 14px;
}
.cashier-tabs button {
  min-height: 44px;
  padding: 6px clamp(10px, 2vw, 24px);
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--cash-muted);
  font-weight: 700;
}
.cashier-tabs [aria-pressed="true"] {
  color: #e31028;
  border-bottom-color: currentColor;
}
.cashier-tabs span, .cashier-pagination nav span, .cashier-select span {
  display: inline-grid;
  place-items: center;
  background: var(--cash-tint);
  color: #d71329;
}
.cashier-tabs span {
  border-radius: 50%;
  min-width: 25px;
  min-height: 25px;
  margin-inline-start: 4px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cajero». */
.cashier-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr);
  gap: 12px;
}
.cashier-card {
  min-width: 0;
  padding: clamp(10px, 1vw, 15px);
  border: 1px solid var(--cash-border);
  border-radius: 12px;
  background: var(--cash-surface);
}
.cashier-filters {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(0, 1fr);
  gap: 8px;
  margin-bottom: 8px;
}
.cashier-filters label {
  display: flex;
  align-items: center;
  padding-inline: 9px;
  min-width: 0;
  color: var(--cash-muted);
}
.cashier-filters label, .cashier-filters select, .cashier-pagination label {
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  min-height: 44px;
}
.cashier-filters input, .cashier-filters select, .cashier-pagination select {
  background: transparent;
  color: var(--cash-ink);
}
.cashier-filters input {
  width: 100%;
  min-width: 0;
  padding: 8px;
  border: 0;
  font: inherit;
  font-size: .875rem;
}
.cashier-filters select {
  width: 100%;
  padding-inline: 8px;
  font-size: .875rem;
}
/* Ajusta el aspecto de «cajero · mesa». */
.cashier-table-region {
  overflow-x: auto;
}
.cashier-table {
  width: 100%;
  color: inherit;
  font-size: .875rem;
}
.cashier-table :is(th, td) {
  padding: 8px;
  text-align: start;
}
/* Ajusta el tamaño y el espacio de «cajero · cuenta · mesa». */
.cashier-account-table {
  border-collapse: separate;
  border-spacing: 0 4px;
  min-width: 460px;
}
.cashier-account-table thead {
  background: var(--cash-soft);
}
.cashier-account-table thead th {
  height: 44px;
}
.cashier-account-table tbody tr {
  cursor: pointer;
}
.cashier-account-table tbody :is(th, td) {
  border-block: 1px solid var(--cash-border);
  height: 44px;
}
.cashier-account-table tbody tr:is(.is-selected, :hover) {
  background: var(--cash-tint);
}
.cashier-account-table .is-selected > * {
  border-color: #e98591;
}
.cashier-account-table tr > :first-child {
  border-start-start-radius: 8px;
  border-end-start-radius: 8px;
}
/* Ajusta el aspecto de «cajero · cuenta · mesa». */
.cashier-account-table tr > :last-child {
  border-start-end-radius: 8px;
  border-end-end-radius: 8px;
}
.cashier-account-table tbody tr > :first-child {
  border-inline-start: 1px solid var(--cash-border);
}
.cashier-account-table tbody tr > :last-child {
  border-inline-end: 1px solid var(--cash-border);
}
.cashier-account-table tbody tr.is-selected > :is(:first-child, :last-child) {
  border-inline-color: #e98591;
}
.cashier-account-table td:nth-last-child(-n + 2) {
  white-space: nowrap;
}
.cashier-account-table th:has(.cashier-select) {
  padding-block: 0;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cajero». */
.cashier-select, .cashier-sort {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  white-space: nowrap;
}
.cashier-select span {
  width: 27px;
  height: 27px;
  border-radius: 7px;
}
.cashier-sort svg {
  width: 13px;
  height: 13px;
  color: #1766bf;
  transform: rotate(90deg);
}
.cashier-sort .ascending {
  transform: rotate(-90deg);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cajero · paginación». */
.cashier-pagination, .cashier-pagination nav, .cashier-pagination label {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.cashier-pagination {
  justify-content: space-between;
  margin-top: 14px;
  color: var(--cash-muted);
  font-size: .78rem;
}
.cashier-pagination nav span {
  min-width: 34px;
  min-height: 34px;
  border-radius: 7px;
}
.cashier-pagination label {
  padding-inline: 6px;
}
.cashier-pagination select {
  min-height: 40px;
  border: 0;
}
.cashier-pagination .previous svg {
  transform: rotate(90deg);
}
.cashier-pagination .next svg {
  transform: rotate(-90deg);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cajero · detalle». */
.cashier-detail-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.cashier-detail-heading h2 {
  font-size: 1.13rem;
}
.cashier-detail-title {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  gap: 8px;
}
.cashier-detail-close {
  width: 44px;
  height: 44px;
  flex: none;
}
.cashier-detail-close svg {
  color: var(--cash-muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «cajero · pendiente». */
.cashier-pending {
  border-radius: 20px;
  padding: 6px 9px;
  background: var(--cash-tint);
  color: #c91930;
  font-size: .8rem;
  font-weight: 600;
}
.cashier-pending::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-inline-end: 6px;
  background: currentColor;
  vertical-align: middle;
}
:global(html[data-theme="dark"] .cashier-pending), :global(html[data-theme="dark"] .cashier-tabs [aria-pressed="true"]),
:global(html[data-theme="dark"] .cashier-select span), :global(html[data-theme="dark"] .cashier-pagination nav span) {
  color: #ff9cab;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cajero». */
.cashier-facts {
  display: grid;
  grid-template-columns: auto 1fr 1fr auto;
  margin: 0 0 14px;
  padding-block: 8px;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  background: var(--cash-soft);
}
.cashier-facts div {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 5px;
  padding-inline: 8px;
  min-width: 0;
}
.cashier-facts div + div {
  border-inline-start: 1px solid var(--cash-border);
}
.cashier-facts svg {
  grid-row: span 2;
  align-self: center;
  color: var(--cash-muted);
}
.cashier-facts dt {
  color: var(--cash-muted);
  font-size: .75rem;
}
.cashier-facts dd {
  margin: 2px 0 0;
  font-size: .79rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}
/* Ajusta el tamaño y el espacio de «cajero · detalle». */
.cashier-detail h3 {
  margin: 0 0 10px;
  font-size: 1rem;
}
.cashier-tax-summary {
  margin: 10px 0 0;
}
.cashier-tax-summary div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 10px;
}
.cashier-tax-summary dd {
  margin: 0;
  font-weight: 600;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cajero · total». */
.cashier-total {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  margin-top: 12px;
  padding: 10px;
  border-radius: 8px;
  background: var(--cash-tint);
  font-size: 1.1rem;
}
.cashier-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--cash-border);
}
.cashier-actions button {
  flex: 1 0 auto;
  min-height: 44px;
  padding-inline: 7px;
  font-size: .78rem;
}
.cashier-actions svg, .cashier-facts svg, .cashier-select svg, .cashier-filters svg {
  width: 17px;
  height: 17px;
  flex: none;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «cajero». */
.cashier-empty {
  margin: 10px 0;
  color: var(--cash-muted);
}
.cashier-pdf-dialog header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.cashier-pdf-dialog header h2 {
  margin: 0;
}
.cashier-pdf-pages {
  margin-top: 12px;
  background: var(--cash-soft, #eef1f5);
  padding: 8px;
}
.cashier-pdf-pages img {
  display: block;
  width: min(100%, 320px);
  height: auto;
  margin-inline: auto;
}
.cashier-pdf-pages img + img {
  margin-top: 8px;
}
/* Ajusta el aspecto de «cajero · página». */
.cashier-page :focus-visible {
  outline: 2px solid var(--cash-muted);
  outline-offset: 2px;
}
.cashier-page .cashier-select:focus {
  outline: none;
}
.cashier-page .cashier-select:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.cashier-page :is(input, select, textarea):focus-visible {
  outline-offset: 0;
}
.cashier-filters label:focus-within {
  border-color: var(--cash-muted);
}
.cashier-filters label :is(input, select):focus-visible {
  outline: none;
}
/* Ajusta la posición y la distribución de «cajero». */
.cashier-layout.cashier-list-only {
  grid-template-columns: minmax(0, 1fr);
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 1150px) {
  /* Ajusta la posición y la distribución de «cajero». */
  .cashier-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 8px;
  }
  .cashier-facts div:nth-child(3) {
    border: 0;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 975px) {
  /* Ajusta la posición y la distribución de «cajero». */
  .cashier-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 400px) {
  /* Ajusta la posición y la distribución de «cajero · filtros». */
  .cashier-filters {
    grid-template-columns: minmax(0, 1fr);
  }
}
.cashier-checkout .cashier-payment {
  width: 100%;
  min-width: 0;
  max-width: none;
  max-height: none;
  padding: clamp(12px, 1.5vw, 22px);
  container-type: inline-size;
  overscroll-behavior: contain;
  border-radius: 18px;
  overflow: auto;
}
.cashier-payment form {
  display: grid;
  gap: 10px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago». */
.payment-heading, .payment-heading h2, .payment-summary div, .payment-fields h3 {
  display: flex;
  align-items: center;
  gap: 10px;
}
.payment-heading {
  justify-content: space-between;
  margin-bottom: 8px;
}
.cashier-payment .payment-heading h2 {
  margin: 0;
}
.payment-heading h2 {
  margin: 0;
  font-size: clamp(1.35rem, 3vw, 1.85rem);
}
.payment-heading h2 svg {
  width: 32px;
  height: 32px;
  color: var(--cash-accent);
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «pago». */
.payment-close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--cash-muted);
}
.payment-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 14px;
  margin: 0;
  padding: 12px;
  border-radius: 8px;
  background: var(--cash-soft);
  font-size: .875rem;
}
.payment-summary dd {
  margin: 0;
  font-weight: 750;
  font-size: 1.1rem;
  overflow-wrap: anywhere;
}
.payment-summary dt:first-of-type {
  white-space: nowrap;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago · campo». */
.payment-field {
  display: grid;
  align-content: start;
  gap: 5px;
  min-width: 0;
}
.cashier-payment b {
  color: var(--cash-accent);
}
.payment-methods {
  border: 0;
  margin: 0;
  min-inline-size: 0;
  padding: 0;
}
.payment-methods legend {
  padding: 0;
  margin-bottom: 6px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago · opciones». */
.payment-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.payment-options label {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 5px;
  text-align: center;
  cursor: pointer;
  padding: 10px 3px;
  border: 1px solid var(--cash-border);
  border-radius: 9px;
  font-weight: 650;
  font-size: clamp(.74rem, 2vw, .94rem);
}
.payment-options input {
  position: absolute;
  opacity: 0;
}
.payment-options label:has(:focus-visible) {
  outline: 2px solid var(--cash-accent);
  outline-offset: 2px;
}
.payment-options label:has(:checked) {
  background: var(--cash-tint);
  border-color: var(--cash-accent);
}
.payment-options label:has(:checked) svg, .payment-fields h3 svg {
  color: var(--cash-accent);
}
.payment-options label > svg {
  width: 26px;
  height: 26px;
}
.payment-options label:has(:checked) > .payment-check {
  position: absolute;
  inset: 5px 5px auto auto;
  width: 15px;
  height: 15px;
  padding: 2px;
  border-radius: 50%;
  color: #fff;
  background: var(--cash-accent);
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «pago · campos». */
.payment-tip {
  display: grid;
  align-content: start;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  background: var(--cash-soft);
}
.payment-tip h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 1rem;
}
.payment-tip h3 svg {
  width: 24px;
  height: 24px;
  color: var(--cash-accent);
}
.payment-discount-panel {
  padding-block: 6px 10px;
  gap: 4px;
}
.payment-discount-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.payment-discount-switch {
  position: relative;
  width: 44px;
  min-height: 44px;
  border: 0;
  padding: 0;
  background: transparent;
}
.payment-discount-switch::before, .payment-discount-switch::after {
  content: '';
  position: absolute;
  border-radius: 20px;
}
.payment-discount-switch::before {
  inset: 11px 0;
  background: var(--cash-muted);
}
.payment-discount-switch::after {
  width: 16px;
  height: 16px;
  inset: 14px auto auto 3px;
  background: white;
}
.payment-discount-switch[aria-checked="true"]::before {
  background: var(--cash-accent);
}
.payment-discount-switch[aria-checked="true"]::after {
  inset-inline-start: 25px;
}
.payment-discount-collapse {
  display: grid;
  grid-template-rows: 0fr;
}
.payment-discount-collapse.is-expanded {
  grid-template-rows: 1fr;
}
.payment-discount-clip {
  min-height: 0;
  overflow: clip;
  overflow-clip-margin: 4px;
  opacity: 0;
}
.payment-discount-collapse.is-expanded > .payment-discount-clip {
  opacity: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .payment-discount-collapse {
    transition: grid-template-rows 220ms cubic-bezier(.2, .7, .3, 1);
  }
  .payment-discount-clip {
    transition: opacity 160ms ease;
  }
}
.payment-discount-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}
.senior-consumption {
  width: 100%;
}
.payment-discount-preview {
  grid-column: 1 / -1;
  justify-self: start;
}
.payment-discount-total dd, .payment-field .senior-eligible {
  color: #12704d;
}
.payment-field #senior-birth-date-status .field-error {
  color: #b91c28;
}
html[data-theme="dark"] .payment-discount-total dd,
html[data-theme="dark"] .payment-field .senior-eligible {
  color: #a1ebcb;
}
html[data-theme="dark"] .payment-field #senior-birth-date-status .field-error {
  color: #ff8d9d;
}
@media (max-width: 440px) {
  .payment-discount-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
.payment-tip .payment-with-icon {
  gap: 14px;
}
.payment-tip-transfer .payment-with-icon {
  width: clamp(min(100%, 160px), 40%, 100%);
}
.payment-tip-options {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.payment-tip-options button {
  min-height: 36px;
  padding-inline: 2px;
  border: 1px solid var(--cash-border);
  border-radius: 7px;
  color: inherit;
  background: var(--cash-surface);
}
.payment-tip-options button[aria-pressed="true"] {
  border-color: var(--cash-accent);
  background: var(--cash-tint);
  color: var(--cash-accent);
  font-weight: 700;
}
.payment-summary.payment-totals {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
}
.payment-totals > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  padding: 4px 8px;
}
.payment-totals dd {
  text-align: end;
}
.payment-totals > div:last-child {
  background: var(--cash-tint);
  border-radius: 6px;
  font-weight: 700;
}
.payment-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
  align-content: start;
  padding: 12px;
  border: 1px solid var(--cash-border);
  border-radius: 9px;
  background: var(--cash-soft);
}
.payment-fields h3 {
  margin: 0;
  font-size: 1rem;
}
.payment-card-fields {
  container-type: inline-size;
}
.payment-card-fields > .payment-field {
  align-self: end;
}
.payment-authorization-label {
  font-size: clamp(.68rem, 4.4cqi, .85rem);
}
.payment-fields h3, .payment-wide {
  grid-column: 1 / -1;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago». */
.cashier-payment :is(input:not([type="radio"]), select, textarea, output), .payment-with-icon {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  background: var(--cash-surface);
  color: var(--cash-ink);
  font: inherit;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago». */
.payment-with-icon {
  display: flex;
  gap: 8px;
  align-items: center;
  padding-block: 0;
}
.payment-with-icon svg {
  flex: none;
  color: var(--cash-muted);
}
.payment-with-icon input:not([type="radio"]) {
  border: 0;
  padding: 0;
  min-height: 42px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cajero · pago». */
.cashier-payment output {
  display: flex;
  align-items: center;
  font-weight: 700;
  background: var(--cash-border);
}
.cashier-payment .payment-field select {
  height: 44px;
  min-height: 44px;
}
.cashier-payment .payment-notes textarea {
  resize: vertical;
  min-height: 104px;
}
.cashier-payment :is(button, input, select, textarea):focus-visible {
  outline: 2px solid var(--cash-muted);
  outline-offset: 2px;
}
.cashier-payment .payment-with-icon:focus-within {
  border-color: var(--cash-muted);
}
.cashier-payment .manual-discount-invalid .payment-with-icon {
  border-color: #b91c28;
  box-shadow: 0 0 0 1px #b91c28;
}
.payment-field .manual-discount-error {
  display: block;
  padding: 8px 12px;
  border-inline-start: 3px solid currentColor;
  border-radius: 6px;
  background: #fff0f1;
  color: #a81426;
  font-weight: 700;
}
html[data-theme="dark"] .payment-field .manual-discount-error {
  background: #42202a;
  color: #ffadb6;
}
html[data-theme="dark"] .cashier-payment .manual-discount-invalid .payment-with-icon {
  border-color: #ff8d9d;
  box-shadow: 0 0 0 1px #ff8d9d;
}
.cashier-payment .payment-with-icon input:focus-visible {
  outline: none;
}
.cashier-payment .payment-with-icon input[type="time"]::-webkit-calendar-picker-indicator {
  display: none;
}
/* Ajusta el aspecto de «pago · notas». */
.payment-notes small {
  justify-self: end;
}
.payment-field small {
  color: var(--cash-muted);
}
.payment-field ::file-selector-button {
  margin-inline-end: 8px;
  padding: 5px 8px;
  border: 1px solid currentColor;
  border-radius: 5px;
  background: transparent;
  color: #2464b6;
  font: inherit;
  cursor: pointer;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pago · notas». */
.payment-notes > span {
  display: flex;
  gap: 6px;
  align-items: center;
}
.cashier-payment p {
  margin: 0;
}
.cashier-payment footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr);
  gap: 8px;
}
.cashier-payment footer button {
  min-height: 44px;
  min-width: 0;
  padding-inline: 8px;
}
.cashier-payment footer .secondary-button {
  background: var(--cash-border);
  color: var(--cash-ink);
}
.payment-heading .payment-close {
  flex: 0 0 44px;
  border: 1px solid var(--cash-border);
  border-radius: 50%;
}
.cashier-payment > form > .payment-summary:not(.payment-totals) {
  padding: 5px 10px;
}
.cashier-payment .payment-summary:not(.payment-totals) svg {
  width: 18px;
  height: 18px;
}
.cashier-payment .payment-summary:not(.payment-totals) dd {
  font-size: 1rem;
}
.cashier-payment .payment-totals {
  padding: 6px;
  gap: 0;
}
.cashier-payment .payment-totals > div {
  padding-block: 2px;
}
.cashier-payment .payment-totals > div:last-child {
  margin-top: 3px;
  padding-block: 5px;
}
.cashier-payment .payment-change-positive {
  background: #d9f4e6;
  border-color: #a1d9bd;
}
html[data-theme="dark"] .cashier-payment .payment-change-positive {
  background: #183e32;
  border-color: #346956;
}
.payment-extras {
  font-size: .875rem;
  color: var(--cash-muted);
}
.payment-extras summary {
  cursor: pointer;
  padding-block: 5px;
}
.payment-extras > label {
  margin-top: 8px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 480px) {
  /* Ajusta la posición y la distribución de «pago · campos». */
  .payment-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .cashier-payment footer .primary-button svg {
    width: 18px;
    height: 18px;
  }
}
/* Cobradas */
.cashier-paid .cashier-card {
  padding: clamp(12px, 1.4vw, 20px);
}
.paid-filters {
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin-bottom: 14px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «pagado · filtro». */
.paid-filter-top, .paid-filter-bottom {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.paid-filter-top label, .paid-filter-bottom select {
  box-sizing: border-box;
  height: 44px;
}
.paid-filter-top select {
  border: 0;
  min-width: 0;
  min-height: 42px;
}
/* Ajusta el aspecto de «cajero · detalle». */
.cashier-detail {
  container-type: inline-size;
}
.cashier-recent-dialog {
  width: min(650px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  overflow: auto;
  color: var(--cash-ink);
}
:global(.cashier-voucher-paper) {
  --ticket-edge: 8px;
  mask:
    conic-gradient(from 135deg at 50% 0, #000 90deg, transparent 0) top / 16px var(--ticket-edge) repeat-x,
    linear-gradient(#000 0 0) center / 100% calc(100% - 2 * var(--ticket-edge) + 2px) no-repeat,
    conic-gradient(from 315deg at 50% 100%, #000 90deg, transparent 0) bottom / 16px var(--ticket-edge) repeat-x;
}
.cashier-ticket {
  min-width: 0;
  max-height: inherit;
  border: 0;
  border-radius: 0;
  color: var(--cash-ink);
  overflow: auto;
  overscroll-behavior: contain;
  padding: calc(10px + var(--ticket-edge)) clamp(10px, 3vw, 20px);
}
.cashier-ticket:focus {
  outline: none;
}
.cashier-checkout {
  --checkout-gutter: clamp(12px, 2vw, 24px);
  width: min(38rem, calc(100% - 2 * var(--checkout-gutter)));
  max-width: none;
  max-height: calc(100dvh - max(var(--checkout-gutter), env(safe-area-inset-top)) - max(var(--checkout-gutter), env(safe-area-inset-bottom)));
  position: fixed;
  inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  margin: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--cash-ink);
}
.cashier-checkout::backdrop {
  background: #17243d55;
}
.cashier-checkout.is-processing-payment {
  display: grid;
  gap: 12px;
}
.payment-success {
  margin-block: 0 12px;
  color: #12704d;
}
html[data-theme="dark"] .payment-success {
  color: #a1ebcb;
}
@media (min-width: 65rem) {
  .cashier-checkout[open] {
    --checkout-gap: 12px;
    display: grid;
    width: min(81rem, calc(100% - 2 * var(--checkout-gutter)));
    gap: var(--checkout-gap);
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
  }
  .cashier-checkout.is-processing-payment {
    height: calc(100dvh - 2 * var(--checkout-gutter));
  }
  .cashier-checkout .cashier-ticket {
    transform: translateX(calc(50% + var(--checkout-gap) / 2));
  }
  .cashier-checkout.is-processing-payment .cashier-ticket {
    transform: translateX(0);
  }
}
@container (min-width: 390px) {
  .payment-tip:has(.payment-tip-options) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    align-items: end;
  }
  .payment-tip:has(.payment-tip-options) h3 {
    grid-column: 1 / -1;
  }
  .payment-tip-transfer .payment-with-icon {
    width: 100%;
  }
}
@media (max-width: 64.999rem) {
  .cashier-checkout.is-processing-payment {
    overflow: auto;
  }
  .cashier-checkout.is-processing-payment > :is(.cashier-ticket, .cashier-payment) {
    max-height: none;
    overflow: visible;
  }
}
.cashier-ticket .cashier-detail-heading {
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--cash-border);
}
.cashier-ticket .cashier-detail-heading h2 {
  font-size: clamp(1.25rem, 4vw, 1.5rem);
  overflow-wrap: anywhere;
}
.cashier-ticket .cashier-pending::before {
  content: none;
}
.cashier-ticket .paid-header-facts > div {
  grid-template-columns: minmax(0, 1fr);
}
.cashier-ticket .paid-header-facts :is(dt, dd) {
  grid-column: 1;
}
.cashier-ticket .cashier-items {
  max-height: min(18rem, 40dvh);
  overflow: auto;
}
.cashier-ticket .cashier-tax-summary {
  margin-top: 16px;
  padding-top: 9px;
  border-top: 1px dashed var(--cash-border);
}
.cashier-ticket .cashier-actions {
  justify-content: center;
  border-top-style: dashed;
}
.cashier-preview-action {
  --action-ink: #23479a;
  --action-bg: #e9efff;
}
.cashier-print-action {
  --action-ink: #85400c;
  --action-bg: #fff4e5;
}
.cashier-ticket .cashier-actions :is(.cashier-preview-action, .cashier-print-action) {
  flex: 0 1 12.5rem;
  min-width: 0;
  max-width: 100%;
  padding-inline: 12px;
  white-space: normal;
  background: var(--action-bg);
  color: var(--action-ink);
  border: 1px solid var(--action-ink);
}
.cashier-ticket .cashier-actions :is(.cashier-preview-action, .cashier-print-action):hover:not(:disabled) {
  filter: brightness(.94);
}
@media (prefers-reduced-motion: no-preference) {
  .cashier-checkout[open] {
    animation: cashier-ticket-in 230ms ease-out;
  }
  @media (min-width: 65rem) {
    .cashier-checkout .cashier-ticket {
      transition: transform 240ms ease-out;
    }
    .cashier-checkout .cashier-payment {
      animation: cashier-payment-reveal 240ms ease-out;
    }
    @keyframes cashier-payment-reveal {
      from {
        clip-path: inset(0 0 0 calc(50% - var(--checkout-gap) / 2));
      }
      to {
        clip-path: inset(0);
      }
    }
  }
  @keyframes cashier-ticket-in {
    from {
      opacity: 0;
      transform: translateY(-12px);
    }
  }
}
.cashier-facts.paid-header-facts {
  grid-template-columns: auto minmax(128px, 1.2fr) minmax(0, 1.1fr) minmax(0, 1fr);
}
/* Ajusta el aspecto de «pagado». */
.paid-header-facts div {
  grid-template-rows: auto 1fr;
  row-gap: 3px;
}
.paid-header-facts dt, .paid-header-facts dd {
  grid-column: 2;
  margin: 0;
}
.paid-header-facts svg {
  grid-row: 2;
  align-self: start;
}
.paid-header-facts .cashier-waiter-fact dd {
  text-wrap: balance;
  overflow-wrap: break-word;
}
.paid-header-facts .cashier-table-fact :is(dt, dd) {
  text-align: center;
}
.paid-header-facts .cashier-final-consumer {
  white-space: nowrap;
}
/* Ajusta la posición y la distribución de «cajero · fecha · línea». */
.cashier-date-line {
  display: block;
  white-space: nowrap;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 420px) {
  .cashier-ticket .cashier-actions :is(.cashier-preview-action, .cashier-print-action) {
    flex: 1 1 8.5rem;
  }
  .cashier-ticket .cashier-actions .primary-button {
    flex-basis: 100%;
  }
  .cashier-payment footer button {
    white-space: normal;
  }
  .payment-options label {
    overflow-wrap: anywhere;
  }
  /* Ajusta la posición y la distribución de «cajero». */
  .cashier-facts.paid-header-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .paid-header-facts div:nth-child(3) {
    border-inline-start: 0;
  }
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container (max-width: 285px) {
  /* Ajusta la posición y la distribución de «cajero». */
  .cashier-facts.paid-header-facts {
    grid-template-columns: minmax(0, 1fr);
  }
  .paid-header-facts div + div {
    border-inline-start: 0;
  }
  .paid-header-facts .cashier-table-fact {
    grid-template-columns: auto max-content;
  }
}
.cashier-account-table {
  min-width: 510px;
}
.cashier-paid .cashier-account-table {
  min-width: 610px;
}
/* Ajusta el tamaño y el espacio de «cajero · mesa». */
.cashier-table .cashier-row-action {
  width: 1%;
  text-align: center;
  white-space: nowrap;
}
.cashier-view-detail {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
}
.cashier-view-detail[aria-expanded="true"] {
  background: var(--cash-tint);
  color: var(--cash-ink);
}
/* Ajusta el aspecto de «cajero · pagado». */
.cashier-paid .cashier-account-table tbody td {
  white-space: normal;
}
.cashier-paid .cashier-account-table :is(.paid-datetime, .paid-money) {
  white-space: nowrap;
}
.paid-datetime small {
  display: block;
  color: var(--cash-muted);
  margin-top: 3px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «cajero · método». */
.cashier-method, .cashier-paid-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 20px;
  padding: 5px 8px;
  white-space: nowrap;
  font-size: .78rem;
  font-weight: 650;
  background: var(--cash-soft);
}
.cashier-method svg, .cashier-paid-badge svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.cashier-method[data-method="cash"], .cashier-paid-badge {
  color: #137347;
  background: #e5f6ec;
}
.cashier-method[data-method="card"] {
  color: #244ca3;
  background: #e9efff;
}
.cashier-method[data-method="transfer"] {
  color: #692bad;
  background: #f1e9fa;
}
/* Ajusta el tamaño y el espacio de «cajero · pagado». */
.cashier-paid-badge {
  padding: 8px 12px;
}
.cashier-paid-badge svg {
  color: inherit;
}
.cashier-paid .cashier-list {
  display: flex;
  flex-direction: column;
}
.cashier-paid .cashier-pagination {
  margin-top: auto;
  padding-top: 22px;
}
/* Ajusta los colores y bordes de «cajero · paginación». */
.cashier-pagination [aria-current="page"] {
  color: var(--cash-accent);
  background: var(--cash-tint);
  border-color: transparent;
}
.cashier-paid .cashier-pagination nav button {
  min-width: 33px;
  min-height: 36px;
}
.paid-command-heading, .paid-command-detail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.paid-command-heading {
  margin-bottom: 8px;
}
.paid-command-heading h3 {
  margin: 0;
}
.paid-command-heading button, .paid-command-detail button {
  min-height: 40px;
  font-size: .8rem;
}
.paid-command-heading svg, .paid-command-detail svg {
  width: 16px;
  height: 16px;
}
/* Ajusta el tamaño y el espacio de «pagado». */
.cashier-command-list {
  margin-block: 10px;
}
.cashier-command-toggle {
  padding: 8px 10px;
  color: var(--cash-ink);
  background: var(--cash-soft);
  border-radius: 8px;
  cursor: pointer;
  font-weight: 650;
}
.cashier-command-list[open] > .cashier-command-toggle {
  margin-bottom: 6px;
}
.cashier-ticket .paid-command-button {
  color: #0f694e;
  background: #e1f5ec;
  border: 1px solid #a9dbca;
}
.paid-commands.cashier-command-scroll {
  max-height: min(225px, 34dvh);
  overflow-y: auto;
}
.paid-commands {
  display: grid;
  gap: 5px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.paid-commands li {
  border: 1px solid var(--cash-border);
  border-radius: 8px;
}
.paid-command-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 7px 10px;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  list-style: none;
  background: var(--cash-soft);
  color: inherit;
  text-align: left;
  font: inherit;
  font-size: .85rem;
}
.cashier-command-caption {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 3px 10px;
}
.cashier-command-caption time {
  color: var(--cash-muted);
}
.paid-command-row strong:first-of-type {
  overflow-wrap: anywhere;
}
.paid-command-row::-webkit-details-marker {
  display: none;
}
.paid-command-row:hover {
  background: var(--cash-tint);
}
.paid-command-row svg {
  width: 15px;
  height: 15px;
  transform: rotate(-90deg);
  color: var(--cash-muted);
}
/* Ajusta el aspecto de «pagado». */
.paid-commands details[open] > .paid-command-row svg {
  transform: none;
}
.paid-command-detail {
  padding: 8px 10px;
  border-top: 1px solid var(--cash-border);
  font-size: .8rem;
  color: var(--cash-muted);
}
.cashier-command-facts {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  flex: 1 1 16rem;
  min-width: 0;
  gap: 8px;
  margin: 0;
  overflow-wrap: anywhere;
}
.cashier-command-facts dd {
  margin: 2px 0 0;
  color: var(--cash-ink);
  font-weight: 700;
}
.cashier-command-number {
  text-align: center;
}
.paid-command-detail .paid-command-button {
  margin-inline-start: auto;
  min-height: 44px;
}
.paid-info-heading {
  margin-top: 16px !important;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cajero». */
.cashier-facts.paid-info {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  padding-block: 11px;
}
.paid-info div:nth-child(3) {
  border-inline-start: 1px solid var(--cash-border);
}
.paid-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  border-top: 0;
}
.paid-actions button {
  justify-content: center;
}
/* Ajusta el aspecto de «cajero · pagado». */
.cashier-paid .paid-prebill-button {
  --action-ink: #23479a;
  --action-bg: #e9efff;
  --action-border: #b6c9f4;
}
.cashier-paid .paid-command-button {
  --action-ink: #0f694e;
  --action-bg: #e1f5ec;
  --action-border: #a9dbca;
}
.cashier-paid :is(.paid-prebill-button, .paid-command-button) {
  min-height: 44px;
  background: var(--action-bg);
  color: var(--action-ink);
  border-color: var(--action-border);
}
.cashier-paid :is(.paid-prebill-button, .paid-command-button):hover:not(:disabled) {
  background: var(--action-border);
}
/* Ajusta el tamaño y el espacio de «pagado · documento». */
.paid-document-actions {
  margin-top: 12px;
  flex-wrap: wrap;
}
.paid-document-actions :is(a, button) {
  min-height: 44px;
  text-decoration: none;
}
.paid-document-actions svg {
  width: 16px;
  height: 16px;
}
.cashier-pdf-dialog .cashier-preview-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
}
.cashier-preview-actions > :is(a, button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding-inline: 8px;
  text-align: center;
  white-space: normal;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 480px) {
  /* Ajusta la posición y la distribución de «pagado · filtro». */
  .paid-filter-top, .paid-filter-bottom {
    grid-template-columns: minmax(0, 1fr);
  }
  .cashier-facts.paid-info {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .paid-info div + div, .paid-info div:nth-child(3) {
    border: 0;
  }
}
.cashier-shift-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .75rem;
  margin-block: 1rem;
}
.cashier-shift-details {
  display: grid;
  gap: .25rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.cashier-shift-details h2,
.cashier-shift-details p {
  margin: 0;
}
.cashier-shift-details h2 {
  font-size: 1.5rem;
}
.cashier-shift-details p {
  font-size: 1.125rem;
}
.compact-android-app .cashier-tabs {
  flex-wrap: nowrap;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  scrollbar-width: thin;
}
.compact-android-app .cashier-tabs button {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  padding-inline: 10px;
  white-space: nowrap;
}
.compact-android-app .cashier-tabs button:focus-visible {
  outline-offset: -3px;
}
.compact-android-app .cashier-tabs span {
  min-width: 20px;
  min-height: 20px;
}
.compact-android-app .cashier-account-table thead th {
  padding-block: 0;
}
.cashier-android .paid-filters {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  reading-flow: grid-rows;
}
.cashier-android :is(.paid-filter-top, .paid-filter-bottom) {
  display: contents;
}
.cashier-android .cashier-filter-period {
  grid-area: 1 / 1;
  padding-inline: 7px 2px;
}
.cashier-android .cashier-filter-period select {
  padding-inline-start: 4px;
}
.cashier-android .paid-filter-bottom > select:first-child {
  grid-area: 1 / 2;
}
.cashier-android .cashier-filter-search {
  grid-area: 2 / 1 / 3 / -1;
}
.cashier-android .paid-filter-bottom > select:nth-child(2) {
  grid-column: 1 / -1;
}
.cashier-page .cashier-period-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
  min-height: 44px;
  padding-inline: 8px;
  border: 1px solid var(--cash-border);
  border-radius: 8px;
  background: var(--cash-surface);
  color: var(--cash-ink);
  font: inherit;
  font-size: .875rem;
  text-align: start;
}
.cashier-period-trigger span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cashier-period-trigger svg {
  width: 13px;
  height: 13px;
  flex: none;
}
.cashier-active-period {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 10px;
  color: var(--cash-muted);
  font-size: .8125rem;
}
.cashier-active-period button {
  min-height: 44px;
}
.cashier-period-dialog {
  width: min(390px, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  padding: 14px;
  border: 1px solid var(--cash-border);
  border-radius: 14px;
  background: var(--cash-surface);
  color: var(--cash-ink);
  overflow: auto;
}
.cashier-period-dialog::backdrop {
  background: #17243b75;
}
.cashier-period-dialog form {
  display: grid;
  gap: 12px;
}
.cashier-period-dialog :is(header, .cashier-period-actions) {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cashier-period-dialog header {
  justify-content: space-between;
}
.cashier-period-dialog h2 {
  margin: 0;
  font-size: 1.125rem;
}
.cashier-period-dialog .icon-button {
  width: 44px;
  height: 44px;
}
.cashier-period-dialog :is(.secondary-button, .primary-button) {
  min-height: 44px;
}
.cashier-period-presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.cashier-period-presets button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 6px;
  border: 1px solid color-mix(in srgb, var(--cash-accent) 25%, var(--cash-border));
  border-radius: 9px;
  background: var(--cash-tint);
  color: var(--cash-ink);
  font: inherit;
  font-weight: 700;
}
.cashier-period-presets button svg {
  width: 17px;
  height: 17px;
  flex: none;
  color: var(--cash-accent);
}
html[data-theme="dark"] .cashier-period-presets button svg {
  color: #ff9cab;
}
.cashier-period-presets button:active {
  background: color-mix(in srgb, var(--cash-accent) 18%, var(--cash-tint));
}
.cashier-period-dialog footer {
  justify-content: flex-end;
}
.cashier-period-clear {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 11px;
  border: 1px solid var(--cash-border);
  border-radius: 9px;
  background: linear-gradient(160deg, var(--cash-surface), var(--cash-soft));
  box-shadow: 0 1px 2px #11182718;
  color: var(--cash-ink);
  font: inherit;
  font-size: .875rem;
  font-weight: 700;
}
.cashier-period-clear svg {
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--cash-accent);
}
html[data-theme="dark"] .cashier-period-clear svg {
  color: #ff9cab;
}
.cashier-period-clear:active {
  background: var(--cash-soft);
  box-shadow: none;
}
.cashier-period-dates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.cashier-period-dialog p {
  margin: 0;
  color: inherit;
}
.cashier-phone :deep(.system-pagination) {
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  margin-block-start: 6px;
}
.cashier-phone :deep(.system-pagination-summary) {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.cashier-phone :deep(.system-pagination-controls) {
  gap: 4px;
}
.cashier-phone :deep(.system-pagination-controls button:is(:first-child, :last-child)) {
  display: none;
}
.cashier-phone :deep(.system-pagination-controls button) {
  min-width: 44px;
  min-height: 44px;
}
@media (prefers-reduced-motion: no-preference) {
  .compact-android-app .cashier-tabs button {
    transition: color 180ms ease, border-color 180ms ease;
  }
}
.compact-android-app .cashier-shift-strip {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  margin-block: 12px;
  padding: 10px;
  border: 1px solid var(--cash-border);
  border-radius: 10px;
  background: var(--cash-soft);
}
.compact-android-app .cashier-shift-details {
  gap: 2px;
}
.compact-android-app .cashier-shift-details h2 {
  font-size: 1rem;
}
.compact-android-app .cashier-shift-details p {
  font-size: .8125rem;
}
.compact-android-app .cashier-shift-strip .cashier-shift-action {
  min-height: 44px;
  padding: 6px 10px;
  border-color: var(--cash-border);
  background: var(--cash-surface);
  color: var(--cash-ink);
  font-size: .8125rem;
  font-weight: 700;
}
</style>
