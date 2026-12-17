<script setup>
definePageMeta({ middleware: 'auth' })
useHead({ title: 'Inicio | FastRestaurant', htmlAttrs: { lang: 'es' } })

const tabletaAndroid = useAndroidTablet()
const anchoDeTelefono = useAndroidPhone()
const telefonoAndroid = computed(() => anchoDeTelefono.value && !tabletaAndroid.value)
const ventasFiltranPedidos = computed(() => !telefonoAndroid.value)
const fechaVentaSeleccionada = ref('')

const { session } = useAuth()
const { canPreviewOrder, canReadInventory, canViewCashier } = usePermissions()
const ruta = useRoute()

// El historial tiene una pantalla propia. La vista de activos se conserva como filtro inicial.
const search = ref('')
const busquedaAplicada = ref('')
const status = ref(ruta.query.estado === 'activos' ? 'activos' : 'todos')
if (ruta.query.estado === 'historial') {
  await navigateTo('/pedidos/historial', { replace: true })
}
const type = ref('todos')
const page = ref(1)
let temporizadorBusqueda

// Espera una pausa al escribir y vuelve a la primera página de resultados.
watch(search, function actualizarBusqueda(texto) {
  clearTimeout(temporizadorBusqueda)
  temporizadorBusqueda = setTimeout(() => {
    page.value = 1
    busquedaAplicada.value = texto.trim()
  }, 300)
})
watch([status, type], () => {
  page.value = 1
})

const consulta = computed(() => {
  const filtros = {
    search: busquedaAplicada.value,
    status: status.value,
    type: type.value,
    page: page.value,
  }
  // En teléfonos Android la fecha seleccionada afecta solo la gráfica.
  if (ventasFiltranPedidos.value && fechaVentaSeleccionada.value) {
    filtros.fecha = fechaVentaSeleccionada.value
  }
  return filtros
})

const { data, pending, error, refresh } = await useFetch('/api/dashboard', {
  query: consulta,
  server: false,
  cache: 'no-store',
})

watch(error, function revisarSesion(respuesta) {
  if (respuesta?.statusCode === 401) {
    session.value = null
    navigateTo('/login')
  }
})

const duracionIndicadorActualizacion = 1400
const actualizacionManual = ref(false)
let temporizadorIndicador

async function actualizarPedidos() {
  actualizacionManual.value = true
  await Promise.allSettled([
    refresh(),
    new Promise(resolve => {
      temporizadorIndicador = setTimeout(resolve, duracionIndicadorActualizacion)
    }),
  ])
  actualizacionManual.value = false
}

let intervaloActualizacion

// Evita consultas periódicas mientras la pestaña está oculta.
function actualizarSiVisible() {
  if (!document.hidden) {
    void refresh({ dedupe: 'defer' })
  }
}
onMounted(() => {
  intervaloActualizacion = setInterval(actualizarSiVisible, 10000)
  document.addEventListener('visibilitychange', actualizarSiVisible)
  window.addEventListener('focus', actualizarSiVisible)
})
onBeforeUnmount(() => {
  clearInterval(intervaloActualizacion)
  clearTimeout(temporizadorBusqueda)
  clearTimeout(temporizadorIndicador)
  document.removeEventListener('visibilitychange', actualizarSiVisible)
  window.removeEventListener('focus', actualizarSiVisible)
})

const puedeVerImportes=computed(()=>session.value?.permisos.includes('dashboard.finanzas.ver'))
const {data:inventory,refresh:refreshInventorySummary}=useFetch('/api/inventario',{
 server:false,immediate:false,
 watch:false,key:'dashboard-inventory-summary',
})
function loadInventorySummary() {
 if (!telefonoAndroid.value && canReadInventory.value && !inventory.value) void refreshInventorySummary()
}
onMounted(loadInventorySummary)
watch([telefonoAndroid, canReadInventory], loadInventorySummary)
const zonaHoraria=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const saludo = computed(() => {
  const formatoHora = new Intl.DateTimeFormat('es-HN', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: zonaHoraria.value,
  })
  const fecha = new Date(data.value?.actualizadoEn || Date.now())
  const hora = Number(formatoHora.format(fecha))
  if (hora < 12) return 'Buenos días'
  if (hora < 19) return 'Buenas tardes'
  return 'Buenas noches'
})

const primerNombre = computed(() => session.value?.usuario.nombre.split(' ')[0])
const pages = computed(() => Math.max(1, Math.ceil((data.value?.total || 0) / 10)))
const hayPedidosDelDia = computed(() => {
  const cantidad = ventasFiltranPedidos.value
    ? data.value?.stats.pedidos_dia
    : data.value?.stats.pedidos_hoy
  return (cantidad ?? 0) > 0
})
const scope = computed(() => data.value?.alcance === 'propios' ? 'Tus pedidos' : 'Toda la sucursal')
const nombresEstados = {
  borrador: 'Borrador',
  confirmado: 'Pendiente',
  en_preparacion: 'En preparación',
  listo: 'Listo',
  servido: 'Servido',
  pendiente_cobro: 'Pendiente de cobro',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
}
const types = { local: 'Consumo en local', delivery: 'Delivery', pickup: 'Para llevar' }

function rutaDetallePedido(id) {
  return { path: '/pedidos/historial', query: { reciente: id } }
}

function formatearImporte(valor) {
  if (valor === null || valor === undefined) return '—'

  const formato = new Intl.NumberFormat('es-HN', {
    style: 'currency',
    currency: session.value?.moneda || 'HNL',
  })
  return formato.format(valor)
}

const textoFechaDeHoy = computed(() => {
  if (!data.value?.actualizadoEn) return ''

  const fecha = new Date(data.value.actualizadoEn)
  const formato = new Intl.DateTimeFormat('es-HN', {
    day: 'numeric',
    month: telefonoAndroid.value ? 'short' : 'long',
    year: 'numeric',
    weekday: 'long',
    timeZone: zonaHoraria.value,
  })
  const partes = Object.fromEntries(formato.formatToParts(fecha).map(({ type, value }) => [type, value]))
  if (telefonoAndroid.value) {
    const mes = partes.month.replace(/\.$/, '')
    return `${partes.weekday} ${partes.day} ${mes} ${partes.year}`
  }
  return `${partes.weekday} ${partes.day} de ${partes.month} de ${partes.year}`
})
const indicadoresDelDia=computed(()=>[
 ...(puedeVerImportes.value ? [{label:'Ventas de hoy',value:formatearImporte(data.value?.finance?.ventas),note:'Principal cobrado · sin propinas',icon:'coins',tone:'red'}] : []),
 {label:'Pedidos activos',value:data.value?.stats.activos,note:data.value ? `${data.value.stats.listos} listos para entregar` : '',icon:'orders',tone:'amber'},
 {label:'Pedidos completados',value:data.value?.stats.completados,note:'Finalizados hoy',icon:'check',tone:'green'},
 ...(puedeVerImportes.value ? [{label:'Ticket promedio',value:formatearImporte(data.value?.finance?.promedio),note:'Por pago · sin propinas',icon:'receipt',tone:'blue'}] : []),
])
// Usa UTC para operar con fechas del calendario sin desplazar el día de la sucursal.
const ventasSemanales = computed(() => {
  if (!data.value?.fecha || !data.value.finance?.ventas_semana) {
    return []
  }

  const hoy = new Date(data.value.fecha + 'T00:00:00Z')
  const domingo = new Date(hoy)
  domingo.setUTCDate(hoy.getUTCDate() - hoy.getUTCDay())
  const formatoDia = new Intl.DateTimeFormat('es-HN', { weekday: 'short', timeZone: 'UTC' })
  const diasDeVentas = []

  for (let indice = 0; indice < 7; indice += 1) {
    const dia = new Date(domingo)
    dia.setUTCDate(domingo.getUTCDate() + indice)
    const fecha = dia.toISOString().slice(0, 10)

    // Los días futuros carecen de importe. Los días transcurridos sin ventas muestran cero.
    let importe = null
    if (dia <= hoy) {
      importe = Number(data.value.finance.ventas_semana[fecha] ?? 0)
    }

    diasDeVentas.push({
      key: fecha,
      label: formatoDia.format(dia),
      number: dia.getUTCDate(),
      current: fecha === data.value.fecha,
      amount: importe,
    })
  }

  return diasDeVentas
})

const diaDeVentasSeleccionado = computed(() => ventasSemanales.value.find(dia => dia.key === fechaVentaSeleccionada.value))
const fechaResaltada = computed(() => diaDeVentasSeleccionado.value?.key ?? data.value?.fecha)
const formatoFechaVentas = new Intl.DateTimeFormat('es-HN', {
  day: 'numeric',
  month: 'long',
  weekday: 'long',
  timeZone: 'UTC',
})

function formatearFechaVentas(fecha) {
  return formatoFechaVentas.format(new Date(fecha + 'T00:00:00Z'))
}

const pedidosDeOtraFecha = computed(() => (
  ventasFiltranPedidos.value && data.value?.fechaPedidos && data.value.fechaPedidos !== data.value.fecha
))

function seleccionarDiaDeVentas(dia) {
  fechaVentaSeleccionada.value = dia.key
  if (ventasFiltranPedidos.value) {
    page.value = 1
  }
}

const escalaGrafica = computed(() => {
  const importes = ventasSemanales.value.map(dia => dia.amount ?? 0)
  const importeMaximo = Math.max(0, ...importes)
  if (!importeMaximo) {
    return { top: 0, ticks: [0] }
  }

  // Redondea el intervalo hacia arriba a un múltiplo fácil de leer.
  const intervaloMinimo = importeMaximo / 4
  const magnitud = 10 ** Math.floor(Math.log10(intervaloMinimo))
  const intervalos = [1, 2, 5, 10].map(factor => factor * magnitud)
  const intervalo = intervalos.find(valor => valor >= intervaloMinimo)
  return {
    top: intervalo * 4,
    ticks: [4, 3, 2, 1, 0].map(factor => intervalo * factor),
  }
})

const accionesRapidas=computed(()=>[
 {label:'Nuevo pedido',to:'/pedidos/nuevo',icon:'plus',tone:'red',visible:canPreviewOrder.value},
 {label:'Gestionar mesas',to:'/mesas',icon:'table',tone:'blue',visible:canPreviewOrder.value},
 {label:'Ver inventario',to:'/inventario',icon:'box',tone:'green',visible:canReadInventory.value},
 {label:'Ver reportes',to:canViewCashier.value?'/reportes/financiero':'/reportes/insumos',icon:'chart',tone:'purple',visible:canViewCashier.value||canReadInventory.value},
].filter(action=>action.visible))
const resumenGeneral=computed(()=>[
 ...(canReadInventory.value ? [
  {label:'Insumos en ubicaciones',value:inventory.value?.summary?.total,icon:'box',tone:'blue'},
  {label:'Insumos con stock bajo',value:inventory.value?.summary?.bajo,icon:'warning',tone:'amber'},
 ] : []),
 {label:'Pedidos de hoy',value:data.value?.stats.pedidos_hoy,icon:'calendar',tone:'blue'},
 {label:'Pedidos completados',value:data.value?.stats.completados,icon:'check',tone:'green'},
])
function formatearHora(valor) {
  const formato = new Intl.DateTimeFormat('es-HN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zonaHoraria.value,
  })
  return formato.format(new Date(valor))
}

function tiempoDeServicio(pedido) {
  if (pedido.tipo !== 'local') return 'N/A'

  const segundos = pedido.servicio_segundos
  if (segundos == null) return '—'
  if (segundos < 60) return 'Menos de 1 min'

  const minutos = Math.floor(segundos / 60)
  if (minutos < 60) return `${minutos} min`

  const horas = Math.floor(minutos / 60)
  return `${horas} h ${minutos % 60} min`
}

function seleccionarVista(vista) {
  status.value = vista
  page.value = 1
}

function limpiarFiltros() {
  search.value = ''
  busquedaAplicada.value = ''
  status.value = 'todos'
  type.value = 'todos'
  page.value = 1
}
</script>
<template>
  <!-- Usa el componente EstructuraSistema para el resumen de actividad de la sucursal. -->
  <EstructuraSistema v-if="session" v-model:search="search" :view="status" @select="seleccionarVista">
      <main class="dashboard-main" :class="{ 'dashboard-android-phone': telefonoAndroid, 'dashboard-android-tablet': tabletaAndroid }" id="dashboard-content">
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="dashboard-welcome" aria-labelledby="dashboard-title">
          <div><h1 id="dashboard-title">{{ saludo }}, {{ primerNombre }}</h1><p v-if="!telefonoAndroid">Aquí tienes el resumen de las operaciones de tu restaurante.</p></div>
          <time v-if="textoFechaDeHoy" class="dashboard-today" :datetime="data.fecha"><IconoAplicacion name="calendar" />Hoy, {{ textoFechaDeHoy }}</time>
        </section>
        <div v-if="error" class="dashboard-error" role="alert"><IconoAplicacion name="info" /><div><strong>No pudimos cargar el resumen.</strong><p>Comprueba la conexión con el servidor y vuelve a intentarlo.</p></div><button @click="refresh()">Reintentar</button></div>
        <template v-else>
          <!-- Agrupa la parte de la pantalla llamada «Resumen de hoy». -->
          <section class="stat-grid" aria-label="Resumen de hoy" :aria-busy="pending">
            <article v-for="metric in indicadoresDelDia" :key="metric.label" class="stat-card" :data-tone="metric.tone">
              <span class="stat-icon" :class="metric.tone"><IconoAplicacion :name="metric.icon" /></span>
              <div><h2>{{ metric.label }}</h2><strong>{{ pending && !data ? '…' : metric.value ?? '—' }}</strong><p>{{ metric.note }}</p></div>
              <IconoAplicacion class="dashboard-metric-mark" :name="metric.tone==='red' || metric.tone==='blue' ? 'trend' : metric.icon" />
            </article>
          </section>
          <div class="dashboard-panels" :class="{'without-sales':!puedeVerImportes,'without-actions':!accionesRapidas.length}">
            <section v-if="puedeVerImportes" class="dashboard-panel dashboard-sales" aria-labelledby="dashboard-sales-title">
              <header class="dashboard-sales-heading">
                <h2 id="dashboard-sales-title"><IconoAplicacion name="chart" />Ventas de la semana</h2>
                <output v-if="!telefonoAndroid && !tabletaAndroid" class="dashboard-web-day-sales" aria-live="polite">
                  <template v-if="diaDeVentasSeleccionado">{{ formatearFechaVentas(diaDeVentasSeleccionado.key) }} · <strong>{{ formatearImporte(diaDeVentasSeleccionado.amount) }}</strong></template>
                </output>
              </header>
              <p v-if="!ventasSemanales.length" role="status">{{ pending ? 'Consultando ventas…' : 'Las ventas de la semana no están disponibles.' }}</p>
              <div v-else class="dashboard-chart">
                <div class="dashboard-chart-scale" aria-hidden="true">
                  <span v-for="tick in escalaGrafica.ticks" :key="tick">{{ formatearImporte(tick) }}</span>
                </div>
                <ul class="dashboard-chart-days">
                  <li v-for="day in ventasSemanales" :key="day.key" :title="day.amount===null ? 'Día futuro' : formatearImporte(day.amount)"
                    :class="{ 'sales-day-selected': day.key === fechaVentaSeleccionada }">
                    <div class="dashboard-chart-track" aria-hidden="true">
                      <span v-if="day.amount && escalaGrafica.top" :style="{height:day.amount/escalaGrafica.top*100+'%'}" />
                    </div>
                    <time :datetime="day.key" :aria-current="day.current ? 'date' : undefined"
                      :class="{ 'sales-date-highlight': day.key === fechaResaltada }">
                      <span>{{ day.label }}</span><small>{{ day.number }}</small>
                    </time>
                    <button type="button" class="sales-day-trigger"
                      :aria-label="`${ventasFiltranPedidos ? 'Ventas y pedidos' : 'Ventas'} del ${formatearFechaVentas(day.key)}`"
                      :aria-pressed="day.key === fechaResaltada" :disabled="ventasFiltranPedidos && day.amount === null"
                      @click="seleccionarDiaDeVentas(day)"></button>
                  </li>
                </ul>
              </div>
              <div v-if="telefonoAndroid || tabletaAndroid" class="dashboard-day-sales" aria-live="polite">
                <template v-if="diaDeVentasSeleccionado">
                  <span>{{ formatearFechaVentas(diaDeVentasSeleccionado.key) }}</span>
                  <strong>{{ diaDeVentasSeleccionado.amount === null ? 'Día futuro' : formatearImporte(diaDeVentasSeleccionado.amount) }}</strong>
                </template>
              </div>
            </section>
            <section v-if="accionesRapidas.length" class="dashboard-panel dashboard-quick" aria-labelledby="dashboard-quick-title">
              <h2 id="dashboard-quick-title"><IconoAplicacion v-if="!telefonoAndroid" name="plus" />Acciones rápidas</h2>
              <div class="dashboard-quick-grid">
                <NuxtLink v-for="action in accionesRapidas" :key="action.to" :to="action.to" :data-tone="action.tone">
                  <IconoAplicacion :name="action.icon" aria-hidden="true" /><span>{{ action.label }}</span>
                </NuxtLink>
              </div>
            </section>
          <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
          <section class="orders-panel dashboard-orders" aria-labelledby="orders-title" :aria-busy="pending">
            <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
            <header class="orders-heading"><div><h2 id="orders-title"><IconoAplicacion name="list" />{{ status==='activos'?'Pedidos activos':'Pedidos recientes' }}</h2><p>{{ scope }} · {{ pedidosDeOtraFecha ? formatearFechaVentas(data.fechaPedidos) : 'Solo hoy' }}</p></div><NuxtLink v-if="canPreviewOrder" class="text-button dashboard-orders-link" to="/pedidos/activos">Ver todos <IconoAplicacion name="arrow" /></NuxtLink></header>
            <div v-if="hayPedidosDelDia" class="orders-filters">
              <label>Estado
                <select v-model="status" class="dashboard-orders-control">
                  <option value="todos">{{ telefonoAndroid ? 'Todos' : 'Todos los estados' }}</option>
                  <option value="activos">Activos</option>
                  <option v-for="(label,value) in nombresEstados" :key="value" :value="value">{{ label }}</option>
                </select>
              </label>
              <label>Tipo
                <select v-model="type" class="dashboard-orders-control">
                  <option value="todos">{{ telefonoAndroid ? 'Todos' : 'Todos los tipos' }}</option>
                  <option v-for="(label,value) in types" :key="value" :value="value">{{ label }}</option>
                </select>
              </label>
              <button
                type="button"
                class="refresh-button dashboard-orders-control"
                :class="{ 'is-refreshing': actualizacionManual }"
                :style="{ '--refresh-spin-duration': refreshSpinDuration + 'ms' }"
                :disabled="pending || actualizacionManual"
                aria-label="Actualizar pedidos"
                title="Actualizar pedidos"
                @click="actualizarPedidos"
              >
                <IconoAplicacion name="refresh" aria-hidden="true" />
              </button>
            </div>
            <div v-if="!data && pending" class="orders-empty" role="status"><span class="empty-symbol"><IconoAplicacion name="receipt" /></span><h3>Cargando tus pedidos…</h3><p>Consultando la sucursal.</p></div>
            <div v-else-if="!data?.orders.length" class="orders-empty"><span class="empty-symbol"><IconoAplicacion name="receipt" /></span><h3>{{ busquedaAplicada || status!=='todos' || type!=='todos' ? 'No hay pedidos con estos filtros' : pedidosDeOtraFecha ? 'No hubo pedidos este día' : 'Todavía no hay pedidos hoy' }}</h3><p v-if="busquedaAplicada || status!=='todos' || type!=='todos' || !pedidosDeOtraFecha">{{ busquedaAplicada || status!=='todos' || type!=='todos' ? 'Prueba otra búsqueda o limpia los filtros.' : 'Aquí aparecerán los pedidos cuando registres operaciones en esta sucursal.' }}</p><button v-if="busquedaAplicada || status!=='todos' || type!=='todos'" class="text-button" @click="limpiarFiltros">Limpiar filtros</button></div>
            <div v-else class="dashboard-orders-scroll" role="region" aria-labelledby="orders-title" tabindex="0">
              <table class="dashboard-orders-table">
                <thead>
                  <tr>
                    <th scope="col">Pedido</th>
                    <th scope="col">Cliente / mesa</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Hora</th>
                    <th scope="col">Tiempo de servicio</th>
                    <th v-if="puedeVerImportes" scope="col" class="order-total">Total</th>
                    <th scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody v-preserve-table-scroll="data?.page ?? page">
                  <tr v-for="order in data.orders" :key="order.id" class="recent-order-row" @click="navigateTo(rutaDetallePedido(order.id))">
                    <td><NuxtLink class="recent-order-link" :to="rutaDetallePedido(order.id)" @click.stop>#{{ order.folio || order.codigo }}</NuxtLink></td>
                    <td>{{ order.cliente_nombre || (order.mesa ? `Mesa ${order.mesa}` : 'Sin cliente') }}</td>
                    <td>{{ types[order.tipo] }}</td>
                    <td>{{ formatearHora(order.creado_en) }}</td>
                    <td>{{ tiempoDeServicio(order) }}</td>
                    <td v-if="puedeVerImportes" class="order-total" :title="order.total === null ? 'El pedido aún no tiene importe' : 'Importe registrado del pedido'">
                      <strong>{{ formatearImporte(order.total) }}</strong>
                    </td>
                    <td><span class="order-status" :class="order.estado">{{ nombresEstados[order.estado] }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <!-- Usa el componente PaginacionSistema para el resumen de actividad de la sucursal. -->
            <PaginacionSistema v-if="pages > 1" v-model="page" :pages="pages" :busy="pending" label="Paginación de pedidos">
              <span role="status">{{ data?.total ?? 0 }} pedidos<span v-if="pending"> · Actualizando…</span></span>
            </PaginacionSistema>
          </section>
          <section v-if="!telefonoAndroid" class="dashboard-panel dashboard-summary" aria-labelledby="dashboard-summary-title">
            <h2 id="dashboard-summary-title"><IconoAplicacion name="list" />Resumen general</h2>
            <dl>
              <div v-for="item in resumenGeneral" :key="item.label">
                <dt><IconoAplicacion :name="item.icon" :data-tone="item.tone" />{{ item.label }}</dt>
                <dd>{{ item.value ?? '—' }}</dd>
              </div>
            </dl>
          </section>
          </div>
          <p v-if="!telefonoAndroid" class="dashboard-footnote"><span class="status-dot" />{{ session.sucursal.nombre }}<span>Actualización cada 10 segundos</span></p>
        </template>
      </main>
  </EstructuraSistema>
</template>

<style scoped>
/* Composición del Dashboard y variantes para teléfono y tableta Android. */

.recent-order-row {
  cursor: pointer;
}

.recent-order-link {
  color: inherit;
  font-weight: 700;
  text-underline-offset: 3px;
}

.dashboard-main {
  --dashboard-surface: #fff;
  --dashboard-chart-track: #e6eaf2;
  --dashboard-accent: #ed1727;
  container: dashboard-content / inline-size;
}

html[data-theme="dark"] .dashboard-main {
  --dashboard-surface: #22222d;
  --dashboard-chart-track: #394155;
  --dashboard-accent: #ff5d6d;
}

.dashboard-welcome {
  align-items: flex-start;
  margin-bottom: 18.9px;
}

.dashboard-welcome h1 {
  font-size: clamp(26.25px, 3.36cqi, 35.7px);
}

.dashboard-main .dashboard-welcome p,
.dashboard-main .orders-heading p {
  font-size: calc(var(--readable-copy, 12px) * 1.05);
}

.dashboard-today {
  display: inline-flex;
  align-items: center;
  gap: 8.4px;
  padding: 9.45px 12.6px;
  min-height: 42px;
  border: 1px solid var(--border);
  border-radius: 9.45px;
  background: var(--dashboard-surface);
  font-size: 13.65px;
  white-space: nowrap;
}

.dashboard-today svg,.dashboard-summary svg {
  width: 17.85px;
  height: 17.85px;
  flex: none;
}

.stat-grid {
  grid-template-columns: repeat(auto-fit,minmax(min(100%, 199.5px),1fr));
  margin-bottom: 16.8px;
}

[data-tone="red"] {
  --dashboard-tone: #d9162c;
}

[data-tone="amber"] {
  --dashboard-tone: #c47507;
}

[data-tone="green"] {
  --dashboard-tone: #147956;
}

[data-tone="blue"] {
  --dashboard-tone: #245dbb;
}

[data-tone="purple"] {
  --dashboard-tone: #6544b5;
}

html[data-theme="dark"] .dashboard-main [data-tone="red"] {
  --dashboard-tone: #ff7a87;
}

html[data-theme="dark"] .dashboard-main [data-tone="amber"] {
  --dashboard-tone: #ffc572;
}

html[data-theme="dark"] .dashboard-main [data-tone="green"] {
  --dashboard-tone: #79d7b0;
}

html[data-theme="dark"] .dashboard-main [data-tone="blue"] {
  --dashboard-tone: #90b8ff;
}

html[data-theme="dark"] .dashboard-main [data-tone="purple"] {
  --dashboard-tone: #c4a8ff;
}

.dashboard-main .stat-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  flex-direction: row;
  align-items: flex-start;
  min-height: 109.2px;
  padding: 13.65px;
  border-radius: 12.6px;
  gap: 10.5px;
  background: color-mix(in srgb,var(--dashboard-tone) 7%,var(--dashboard-surface));
  border-color: color-mix(in srgb,var(--dashboard-tone) 15%,var(--border));
}

.dashboard-main .stat-card h2 {
  margin: 0 0 6.3px;
  color: inherit;
  font-weight: 650;
}

.dashboard-main .stat-card p {
  color: var(--muted);
  margin-top: 6.3px;
}

.dashboard-main .stat-card :is(h2,p) {
  font-size: calc(var(--readable-secondary, 11px) * 1.05);
}

.dashboard-main .stat-card strong {
  font-size: clamp(21px, 2.625cqi, 25.2px);
}

.dashboard-main .stat-icon {
  width: 39.9px;
  height: 39.9px;
  border-radius: 50%;
}

.dashboard-main .stat-icon svg {
  width: 21px;
  height: 21px;
}

.dashboard-metric-mark {
  position: absolute;
  inset: auto 12.6px 12.6px auto;
  width: 48.3px;
  height: 48.3px;
  z-index: -1;
  color: var(--dashboard-tone);
  opacity: .16;
}

.dashboard-main.dashboard-android-phone .stat-card {
  min-height: 92px;
  padding: 10px;
}

.dashboard-main.dashboard-android-phone .stat-card > div {
  width: 100%;
}

.dashboard-main.dashboard-android-phone .stat-card h2 {
  min-height: 24px;
  margin: 0 28px 2px 0;
  line-height: 1.25;
}

.dashboard-main.dashboard-android-phone .stat-card p {
  margin: 3px 0 0;
  line-height: 1.3;
}

.dashboard-main.dashboard-android-phone .stat-icon {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
  width: 24px;
  height: 24px;
}

.dashboard-main.dashboard-android-phone .stat-icon svg {
  width: 15px;
  height: 15px;
}

.dashboard-android-phone .dashboard-metric-mark {
  width: 34px;
  height: 34px;
  inset: auto 8px 8px auto;
}

.dashboard-panels {
  display: grid;
  grid-template-columns: minmax(0,2.63fr) minmax(0,1fr);
  grid-template-areas: "sales quick" "orders summary";
  gap: 16.8px;
}

.dashboard-panels.without-sales {
  grid-template-areas: "quick quick" "orders summary";
}

.dashboard-panels.without-actions {
  grid-template-areas: "sales sales" "orders summary";
}

.dashboard-panels.without-actions.without-sales {
  grid-template-areas: "orders summary";
}

.dashboard-panel {
  min-width: 0;
  padding: 14.7px 16.8px;
  background: var(--dashboard-surface);
  border: 1px solid var(--border);
  border-radius: 12.6px;
}

.dashboard-panel h2,.dashboard-orders .orders-heading h2 {
  display: flex;
  align-items: center;
  gap: 8.4px;
  margin: 0;
  font-size: clamp(15.75px,1.785cqi,19.95px);
}

.dashboard-panel h2 svg,.dashboard-orders h2 svg {
  width: 22.05px;
  height: 22.05px;
  flex: none;
  color: var(--dashboard-accent);
}

.dashboard-panel > p {
  color: var(--muted);
  font-size: 13.65px;
}

.dashboard-sales {
  grid-area: sales;
}

.dashboard-quick {
  grid-area: quick;
}

.dashboard-orders {
  grid-area: orders;
  min-width: 0;
  border-radius: 12.6px;
}

.dashboard-summary {
  grid-area: summary;
}

.dashboard-chart {
  display: grid;
  grid-template-columns: auto minmax(0,1fr);
  gap: 8.4px;
  margin-top: 18.9px;
}

.dashboard-chart-scale {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-end;
  min-height: 111.3px;
  padding-bottom: 26.25px;
  color: var(--muted);
  font-size: 10.5px;
}

.dashboard-chart-scale > span:only-child {
  margin-top: auto;
}

.dashboard-chart-days {
  display: grid;
  grid-template-columns: repeat(7,minmax(0,1fr));
  gap: 0;
  padding: 0;
  margin: 0;
  list-style: none;
}

.dashboard-chart-days li {
  min-width: 0;
  display: grid;
  grid-template-rows: 111.3px 26.25px;
  text-align: center;
  font-size: 11.55px;
}

.dashboard-chart-track {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  border-bottom: 1px solid var(--border);
  background: repeating-linear-gradient(to top,transparent 0 calc(25% - 1px),var(--border) calc(25% - 1px) 25%);
}

.dashboard-chart-track span {
  display: block;
  width: 72%;
  min-height: 2.1px;
  border-radius: 5.25px 5.25px 0 0;
  background: color-mix(in srgb,var(--dashboard-accent) 45%,var(--dashboard-surface));
}

.dashboard-chart-days time {
  align-self: center;
  justify-self: center;
  padding: 2.1px 4.2px;
}

.dashboard-chart-days time.sales-date-highlight {
  border-radius: 6.3px;
  background: #d9162c;
  color: white;
}

.dashboard-android-phone .dashboard-chart {
  --sales-chart-height: 132px;
  --sales-date-height: 42px;
}

.dashboard-android-phone .dashboard-chart-scale {
  padding-bottom: var(--sales-date-height);
}

.dashboard-android-phone .dashboard-chart-days li {
  position: relative;
  grid-template-rows: var(--sales-chart-height) var(--sales-date-height);
}

.dashboard-android-phone .dashboard-chart-days time {
  display: grid;
  gap: 1px;
  padding: 2px 3px;
  line-height: 1.2;
}

.dashboard-android-phone .dashboard-chart-days time small {
  font-size: .7rem;
  font-weight: 700;
}

.dashboard-chart-days li {
  position: relative;
}

.dashboard-sales-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.dashboard-web-day-sales {
  color: var(--muted);
  font-size: .75rem;
}

.dashboard-web-day-sales strong {
  color: var(--dashboard-ink, inherit);
}

.dashboard-main:not(.dashboard-android-phone) .dashboard-chart-days time {
  display: grid;
  line-height: 1.05;
}

.dashboard-main:not(.dashboard-android-phone) .dashboard-chart-days time small {
  font-size: .6875rem;
}

.sales-day-trigger {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
}

.sales-day-trigger:focus-visible {
  outline: 2px solid var(--dashboard-accent);
  outline-offset: -2px;
}

.sales-day-trigger:disabled {
  cursor: default;
}

.sales-day-selected .dashboard-chart-track {
  box-shadow: inset 0 0 0 1px color-mix(in srgb,var(--dashboard-accent) 34%,transparent);
}

.dashboard-day-sales:not(:empty) {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  font-size: .8125rem;
}

.dashboard-summary dl > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8.4px;
}

.dashboard-summary dd {
  margin: 0;
  font-weight: 700;
  white-space: nowrap;
}

.dashboard-quick-grid {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 8.4px;
  margin-top: 12.6px;
}

.dashboard-quick-grid a {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4.2px;
  min-height: 63px;
  padding: 8.4px 4.2px;
  border-radius: 8.4px;
  text-align: center;
  font-size: 12.6px;
  font-weight: 700;
  text-decoration: none;
  color: var(--dashboard-tone);
  background: color-mix(in srgb,var(--dashboard-tone) 11%,var(--dashboard-surface));
}

.dashboard-quick-grid a:hover {
  background: color-mix(in srgb,var(--dashboard-tone) 18%,var(--dashboard-surface));
}

.dashboard-quick-grid svg {
  width: 21px;
  height: 21px;
}

.dashboard-summary dl {
  margin: 12.6px 0 0;
  font-size: 13.65px;
}

.dashboard-summary dl > div {
  border-top: 1px solid var(--border);
  padding: 10.5px 0;
}

.dashboard-summary dt {
  display: flex;
  align-items: center;
  gap: 8.4px;
}

.dashboard-summary dt svg {
  color: var(--dashboard-tone);
}

.dashboard-main .orders-heading {
  padding: 14.7px 16.8px 10.5px;
}

.dashboard-main .orders-heading p {
  margin-top: 3.15px;
}

.dashboard-orders-link {
  text-decoration: none;
}

.dashboard-orders-link:hover {
  text-decoration: underline;
}

.dashboard-main .orders-filters {
  display: grid;
  grid-template-columns: repeat(3,minmax(0,1fr));
  align-items: end;
  gap: 12.6px;
  max-width: 756px;
  padding: 2.1px 16.8px 14.7px;
}

.dashboard-main .orders-filters label {
  display: grid;
  gap: 6.3px;
  min-width: 0;
  color: var(--muted);
  font-size: 13.65px;
  font-weight: 600;
}

.dashboard-main .orders-filters .dashboard-orders-control {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 44.919px;
  padding: 0 12.6px;
  border: 1px solid var(--border);
  border-radius: 9.45px;
  background: var(--dashboard-surface);
  color: inherit;
  font: inherit;
  font-size: 16.8px;
  cursor: pointer;
}

.dashboard-main .orders-filters .refresh-button {
  width: 44.919px;
  justify-content: center;
  padding: 0;
}

.dashboard-orders-control.refresh-button :deep(svg) {
  width: 17.85px;
  height: 17.85px;
  flex: none;
}

@media (prefers-reduced-motion: no-preference) {
  .dashboard-orders-control.is-refreshing :deep(svg) {
    animation: dashboard-refresh-spin var(--refresh-spin-duration) linear infinite;
  }
}

@keyframes dashboard-refresh-spin {
  to {
    transform: rotate(360deg);
  }
}

.dashboard-main .orders-filters .dashboard-orders-control:hover:enabled {
  border-color: var(--muted);
}

.dashboard-main .orders-filters .dashboard-orders-control:focus-visible {
  outline: 2.1px solid var(--dashboard-tone,#3568ba);
  outline-offset: 2.1px;
}

.dashboard-main .orders-filters .dashboard-orders-control:disabled {
  cursor: default;
}

.dashboard-main .orders-empty {
  min-height: 172.2px;
  padding: 16.8px;
}

.dashboard-orders-scroll {
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.dashboard-orders-scroll:focus-visible {
  outline: 2px solid var(--dashboard-accent);
  outline-offset: -2px;
}

.dashboard-orders-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
  font-size: calc(var(--readable-secondary, 11px) * 1.05);
  line-height: 1.4;
}

.dashboard-orders-table :is(th,td) {
  padding: 10.5px clamp(8px, 0.9cqi, 12.6px);
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
  white-space: nowrap;
}

.dashboard-orders-table th {
  background: color-mix(in srgb, var(--dashboard-chart-track) 44%, var(--dashboard-surface));
  font-weight: 650;
}

.dashboard-orders-table .order-total {
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.dashboard-orders-table .order-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  font-size: inherit;
  font-weight: 600;
}

.dashboard-orders-table .order-status::before {
  content: "";
  inline-size: 6px;
  block-size: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

.dashboard-main :is(.text-button,.orders-empty p) {
  font-size: 12.6px;
}

.dashboard-main .text-button svg {
  width: 15.75px;
  height: 15.75px;
}

.dashboard-main .orders-empty h3 {
  font-size: 15.75px;
}

.dashboard-main .empty-symbol {
  width: 60.9px;
  height: 60.9px;
}

.dashboard-main .empty-symbol svg {
  width: 27.3px;
  height: 27.3px;
}

.dashboard-main .dashboard-footnote {
  font-size: 11.55px;
}

.dashboard-main .status-dot {
  width: 7.35px;
  height: 7.35px;
}

.dashboard-orders :deep(.system-pagination) {
  font-size: 12.6px;
}

.dashboard-orders :deep(.system-pagination-controls button) {
  font-size: 16.8px;
  min-width: 37.8px;
  min-height: 37.8px;
}

@media (pointer:coarse) {
  .dashboard-orders :deep(.system-pagination-controls button) {
    min-width: 46.2px;
    min-height: 46.2px;
  }
}

@container dashboard-content (max-width:850px) {
  .dashboard-panels,.dashboard-panels.without-sales,.dashboard-panels.without-actions,.dashboard-panels.without-actions.without-sales {
    grid-template-columns: repeat(2,minmax(0,1fr));
    grid-template-areas: none;
  }
  .dashboard-panels > * {
    grid-area: auto;
  }
  .dashboard-orders,
  .dashboard-panels.without-sales .dashboard-quick,
  .dashboard-panels.without-actions .dashboard-sales {
    grid-column: 1 / -1;
  }
}

@container dashboard-content (max-width:560px) {
  .dashboard-panels,.dashboard-panels.without-sales,.dashboard-panels.without-actions,.dashboard-panels.without-actions.without-sales {
    grid-template-columns: minmax(0,1fr);
  }
  .stat-grid {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }
  .dashboard-main .stat-card {
    flex-wrap: wrap;
  }
  .dashboard-today {
    white-space: normal;
  }
  .dashboard-main .orders-filters {
    grid-template-columns: minmax(0,1fr);
  }
}

@media (orientation:portrait) {
  .dashboard-android-tablet .dashboard-panels {
    grid-template-areas: "sales quick" "orders orders" "summary summary";
  }
  .dashboard-android-tablet .dashboard-panels.without-sales {
    grid-template-areas: "quick quick" "orders orders" "summary summary";
  }
  .dashboard-android-tablet .dashboard-panels.without-actions {
    grid-template-areas: "sales sales" "orders orders" "summary summary";
  }
  .dashboard-android-tablet .dashboard-panels.without-actions.without-sales {
    grid-template-areas: "orders orders" "summary summary";
  }
  .dashboard-android-tablet .dashboard-summary {
    grid-column: 1 / -1;
  }
  @container dashboard-content (max-width:850px) {
    .dashboard-android-tablet .dashboard-panels {
      grid-template-areas: none;
    }
  }
}

.dashboard-android-phone .dashboard-quick {
  padding-inline: 10px;
}

.dashboard-android-phone .dashboard-quick-grid {
  gap: 7px;
  margin-top: 9px;
}

.dashboard-android-phone .dashboard-quick-grid a {
  gap: 5px;
  min-height: 62px;
  padding: 8px 6px;
  font-size: .875rem;
  line-height: 1.25;
}

.dashboard-android-phone .dashboard-quick-grid a:focus-visible {
  outline-offset: -2px;
}

.dashboard-android-phone .dashboard-quick-grid svg {
  width: 18px;
  height: 18px;
  flex: none;
}

.dashboard-main.dashboard-android-phone .orders-filters {
  grid-template-columns: repeat(2,minmax(0,1fr)) auto;
  gap: 6px;
  padding: 2px 10px 10px;
}

.dashboard-android-phone .orders-filters label {
  gap: 4px;
}

.dashboard-main.dashboard-android-phone .orders-filters select {
  padding-inline: 6px;
  font-size: .875rem;
  text-overflow: ellipsis;
}

.dashboard-android-phone .dashboard-orders :deep(.system-pagination) {
  grid-template-columns: minmax(0,1fr);
  margin: 8px;
}

.dashboard-android-phone .dashboard-orders :deep(.system-pagination-controls) {
  gap: 4px;
}

.dashboard-android-phone .dashboard-orders :deep(.system-pagination-controls button) {
  min-width: 44px;
  min-height: 44px;
}

.dashboard-android-phone .dashboard-orders :deep(.system-pagination-controls button:is(:first-child, :last-child)) {
  display: none;
}
</style>
