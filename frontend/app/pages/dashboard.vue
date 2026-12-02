<script setup>
/* Este archivo reúne el resumen de actividad de la sucursal. */
definePageMeta({middleware:'auth'})
/* Define el título que muestra el navegador. */
useHead({title:'Inicio | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {canPreviewOrder}=usePermissions()
const route=useRoute()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const search=ref('')
const querySearch=ref('')
const status=ref(route.query.estado==='activos'?'activos':'todos')
if (route.query.estado === 'historial') await navigateTo('/pedidos/historial', { replace: true })
const type=ref('todos')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const page=ref(1)
let debounce
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,value=>{clearTimeout(debounce);debounce=setTimeout(()=>{page.value=1;querySearch.value=value.trim()},300)})
watch([status,type],()=>{page.value=1})
const query=computed(()=>({search:querySearch.value,status:status.value,type:type.value,page:page.value}))
/* Consulta /api/dashboard para obtener los datos que muestra esta vista. */
const {data,pending,error,refresh}=await useFetch('/api/dashboard',{query,server:false,cache:'no-store'})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(error,value=>{if(value?.statusCode===401){session.value=null;navigateTo('/login')}})
let timer
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
function refreshVisible(){if(!document.hidden)void refresh({dedupe:'defer'})}
onMounted(()=>{
  timer=setInterval(refreshVisible,10000)
  document.addEventListener('visibilitychange',refreshVisible)
  window.addEventListener('focus',refreshVisible)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
  clearInterval(timer)
  clearTimeout(debounce)
  document.removeEventListener('visibilitychange',refreshVisible)
  window.removeEventListener('focus',refreshVisible)
})
const canMoney=computed(()=>session.value?.permisos.includes('dashboard.finanzas.ver'))
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const dateLabel=computed(()=>data.value?.actualizadoEn ? new Intl.DateTimeFormat('es-HN',{weekday:'long',day:'numeric',month:'long',timeZone:timezone.value}).format(new Date(data.value.actualizadoEn)) : '')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const greeting=computed(()=>{
 const hour=Number(new Intl.DateTimeFormat('es-HN',{hour:'numeric',hourCycle:'h23',timeZone:timezone.value}).format(new Date(data.value?.actualizadoEn || Date.now())))
 return hour<12?'Buenos días':hour<19?'Buenas tardes':'Buenas noches'
})
const firstName=computed(()=>session.value?.usuario.nombre.split(' ')[0])
const pages=computed(()=>Math.max(1,Math.ceil((data.value?.total || 0)/10)))
const scope=computed(()=>data.value?.alcance==='propios'?'Tus pedidos':'Toda la sucursal')
const stateNames={borrador:'Borrador',confirmado:'Pendiente',en_preparacion:'En preparación',listo:'Listo',servido:'Servido',pendiente_cobro:'Pendiente de cobro',finalizado:'Finalizado',cancelado:'Cancelado'}
const types={local:'Consumo en local',delivery:'Delivery',pickup:'Para llevar'}
const money=value=>value===null || value===undefined?'—':new Intl.NumberFormat('es-HN',{style:'currency',currency:session.value?.moneda || 'HNL'}).format(value)
/* Prepara los datos de hora que usa esta operación. */
const time=value=>new Intl.DateTimeFormat('es-HN',{hour:'numeric',minute:'2-digit',timeZone:timezone.value}).format(new Date(value))
/* Selecciona los datos que corresponden a vista. */
function serviceTime(order){
  if(order.tipo!=='local')return 'N/A'
  const seconds=order.servicio_segundos
  if(seconds==null)return '—'
  if(seconds<60)return 'Menos de 1 min'
  const minutes=Math.floor(seconds/60)
  return minutes<60 ? `${minutes} min` : `${Math.floor(minutes/60)} h ${minutes%60} min`
}
function selectView(view){status.value=view;page.value=1}
/* Restablece los datos que corresponden a filtros. */
function resetFilters(){search.value='';querySearch.value='';status.value='todos';type.value='todos';page.value=1}
</script>
<template>
  <!-- Usa el componente EstructuraSistema para el resumen de actividad de la sucursal. -->
  <EstructuraSistema v-if="session" v-model:search="search" :view="status" @select="selectView">
      <main class="dashboard-main" id="dashboard-content">
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="dashboard-welcome" aria-labelledby="dashboard-title">
          <div><p class="dashboard-date">{{ dateLabel || 'Tu restaurante, en un solo lugar' }}</p><h1 id="dashboard-title">{{ greeting }}, {{ firstName }}</h1><p>Este es el resumen de tu restaurante hoy.</p></div>
          <NuxtLink v-if="canPreviewOrder" to="/pedidos/nuevo" class="new-sale-button available"><IconoAplicacion name="plus" />Nuevo pedido</NuxtLink>
        </section>
        <div v-if="error" class="dashboard-error" role="alert"><IconoAplicacion name="info" /><div><strong>No pudimos cargar el resumen.</strong><p>Comprueba la conexión con el servidor y vuelve a intentarlo.</p></div><button @click="refresh()">Reintentar</button></div>
        <template v-else>
          <!-- Agrupa la parte de la pantalla llamada «Resumen de hoy». -->
          <section class="stat-grid" aria-label="Resumen de hoy" :aria-busy="pending">
            <article class="stat-card"><span class="stat-icon red"><IconoAplicacion name="money" /></span><div><h2>Ventas de hoy</h2><strong>{{ pending && !data ? '…' : canMoney ? money(data?.finance?.ventas) : 'Restringido' }}</strong><p>{{ canMoney ? 'Principal cobrado · sin propinas' : 'Disponible para caja y administración' }}</p></div></article>
            <article class="stat-card"><span class="stat-icon amber"><IconoAplicacion name="clock" /></span><div><h2>Pedidos activos</h2><strong>{{ data?.stats.activos ?? '…' }}</strong><p class="amber-text">{{ data?.stats.listos ?? 0 }} listos para entregar</p></div></article>
            <article class="stat-card"><span class="stat-icon green"><IconoAplicacion name="check" /></span><div><h2>Pedidos completados</h2><strong>{{ data?.stats.completados ?? '…' }}</strong><p>Finalizados hoy</p></div></article>
            <article class="stat-card"><span class="stat-icon blue"><IconoAplicacion name="trend" /></span><div><h2>Ticket promedio</h2><strong>{{ pending && !data ? '…' : canMoney ? money(data?.finance?.promedio) : 'Restringido' }}</strong><p>{{ canMoney ? 'Por pago · sin propinas' : 'Según tus permisos' }}</p></div></article>
          </section>
          <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
          <section class="orders-panel" aria-labelledby="orders-title" :aria-busy="pending">
            <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
            <header class="orders-heading"><div><h2 id="orders-title">{{ status==='activos'?'Pedidos activos':status==='historial'?'Historial de pedidos':'Pedidos recientes' }}</h2><p>{{ scope }} · Solo hoy</p></div><button class="text-button" @click="resetFilters">Ver todos <IconoAplicacion name="arrow" /></button></header>
            <div class="orders-filters">
              <div class="filter-controls"><label>Estado<select v-model="status"><option value="todos">Todos los estados</option><option value="activos">Activos</option><option v-for="(label,value) in stateNames" :key="value" :value="value">{{ label }}</option></select></label><label>Tipo<select v-model="type"><option value="todos">Todos los tipos</option><option v-for="(label,value) in types" :key="value" :value="value">{{ label }}</option></select></label></div>
              <!-- Botón «Actualizar». Permite usar esta acción con el ratón o el teclado. -->
              <button class="refresh-button" :disabled="pending" @click="refresh()"><IconoAplicacion name="refresh" />Actualizar</button>
            </div>
            <div v-if="!data && pending" class="orders-empty" role="status"><span class="empty-symbol"><IconoAplicacion name="receipt" /></span><h3>Cargando tus pedidos…</h3><p>Consultando la sucursal.</p></div>
            <div v-else-if="!data?.orders.length" class="orders-empty"><span class="empty-symbol"><IconoAplicacion name="receipt" /></span><h3>{{ querySearch || status!=='todos' || type!=='todos' ? 'No hay pedidos con estos filtros' : 'Todavía no hay pedidos hoy' }}</h3><p>{{ querySearch || status!=='todos' || type!=='todos' ? 'Prueba otra búsqueda o limpia los filtros.' : 'Aquí aparecerán los pedidos cuando registres operaciones en esta sucursal.' }}</p><button v-if="querySearch || status!=='todos' || type!=='todos'" class="text-button" @click="resetFilters">Limpiar filtros</button></div>
            <div v-else class="orders-table-wrap">
              <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
              <table class="orders-table"><thead><tr><th>Pedido</th><th>Cliente / mesa</th><th>Tipo</th><th>Hora</th><th>Tiempo del servicio</th><th v-if="canMoney">Total</th><th>Estado</th></tr></thead><tbody v-preserve-table-scroll="data?.page ?? page"><tr v-for="order in data.orders" :key="order.id"><td data-label="Pedido"><strong>#{{ order.folio || order.codigo }}</strong></td><td data-label="Cliente / mesa"><span class="customer-initials">{{ (order.cliente_nombre || order.mesa || '—').slice(0,2).toUpperCase() }}</span>{{ order.cliente_nombre || (order.mesa ? `Mesa ${order.mesa}` : 'Sin cliente') }}</td><td data-label="Tipo">{{ types[order.tipo] }}</td><td data-label="Hora">{{ time(order.creado_en) }}</td><td data-label="Tiempo del servicio">{{ serviceTime(order) }}</td><td v-if="canMoney" data-label="Total" :title="order.total===null?'El pedido aún no tiene importe':'Importe registrado del pedido'">{{ money(order.total) }}</td><td data-label="Estado"><span class="order-status" :class="order.estado">{{ stateNames[order.estado] }}</span></td></tr></tbody></table>
            </div>
            <!-- Usa el componente PaginacionSistema para el resumen de actividad de la sucursal. -->
            <PaginacionSistema v-model="page" :pages="pages" :busy="pending" label="Paginación de pedidos">
              <span role="status">{{ data?.total ?? 0 }} pedidos<span v-if="pending"> · Actualizando…</span></span>
            </PaginacionSistema>
          </section>
          <p class="dashboard-footnote"><span class="status-dot" />{{ session.sucursal.nombre }}<span>Actualización cada 10 segundos</span></p>
        </template>
      </main>
  </EstructuraSistema>
</template>
