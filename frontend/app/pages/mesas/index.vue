<script setup>
/* Este archivo reúne el plano de mesas y sus acciones. */
import {branchLocalMinute} from '~/data/orderFlowPreview'
import {formatTableElapsed,previewTablesAt,tableStatusLabels} from '~/data/tablesPreview'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','order-preview']})
/* Define el título que muestra el navegador. */
useHead({title:'Mesas | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {channel,step,details}=useOrderPreview()
const search=ref('')
const startedAt=Date.now()
const now=ref(startedAt)
const {data:catalog,status:catalogStatus,refresh}=useFetch('/api/pedidos/mesas',{server:false})
let clock,refreshTimer
onMounted(()=>{
  clock=window.setInterval(()=>{now.value=Date.now()},1000)
  refreshTimer=window.setInterval(()=>{void refresh({dedupe:'defer'})},5000)
})
onBeforeUnmount(()=>{
  clearInterval(clock)
  clearInterval(refreshTimer)
  tableAccountRequest?.abort()
})
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const preview=computed(()=>catalog.value?.tables===null)
const floorTables=computed(()=>{
  if(preview.value)return previewTablesAt(
    branchLocalMinute(timezone.value,new Date(now.value)), Math.floor((now.value-startedAt)/1000),
  )
  return (catalog.value?.tables??[]).map(table=>({
    ...table,
    elapsed:table.status==='occupied' && table.openedAt ? formatTableElapsed(Math.max(0,Math.floor((now.value-Date.parse(table.openedAt))/1000))) : '',
    reservation:table.reservationAt ? new Intl.DateTimeFormat('es-HN',{
      timeZone:timezone.value,hour:'numeric',minute:'2-digit',
    }).format(new Date(table.reservationAt)) : '',
  }))
})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const status=ref('all')
const locations=computed(()=>catalog.value?.locations??[])
const selectedLocationId=ref('')
const activeLocation=computed(()=>locations.value.find(location=>location.id===selectedLocationId.value)
  ??locations.value.find(location=>locationTableCounts.value.has(location.id))
  ??locations.value[0])
const locationTableCounts=computed(()=>{
  const totals=new Map()
  for(const table of floorTables.value)totals.set(table.locationId,(totals.get(table.locationId)??0)+1)
  return totals
})
const locationTables=computed(()=>activeLocation.value
  ? floorTables.value.filter(table=>table.locationId===activeLocation.value.id)
  : floorTables.value)
const locationCapacity=computed(()=>locationTables.value.reduce((total,table)=>total+table.capacity,0))
function selectLocation(id){
  selectedLocationId.value=id
  status.value='all'
}
const locationsDialog=ref(null)
const createTableDialog=ref(null)
const tableDraft=ref({locationId:'',number:'',capacity:4})
const tableSaving=ref(false)
const tableCreateError=ref('')
function openCreateTable(){
  tableDraft.value={locationId:activeLocation.value?.id??'',number:'',capacity:4}
  tableCreateError.value=''
  createTableDialog.value.showModal()
}
async function saveNewTable(){
  if(tableSaving.value||!catalog.value?.canManageLocations)return
  tableSaving.value=true
  tableCreateError.value=''
  try{
    await $fetch('/api/pedidos/mesas',{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:tableDraft.value,
    })
    const locationId=tableDraft.value.locationId
    createTableDialog.value.close()
    selectLocation(locationId)
    search.value=''
    await refresh({dedupe:'cancel'})
  }catch(error){
    tableCreateError.value=error.data?.message||'No se pudo crear la mesa.'
  }finally{tableSaving.value=false}
}
const locationDraft=ref({id:'',name:'',tableId:'',destination:''})
const locationTab=ref('locations')
const editingLocation=ref(false)
const locationNameInput=ref(null)
const locationBusy=ref(false)
const locationError=ref('')
const locationMessage=ref('')
function openLocations(){
  locationDraft.value={id:'',name:'',tableId:'',destination:''}
  locationTab.value='locations'
  editingLocation.value=false
  locationError.value=''
  locationMessage.value=''
  locationsDialog.value.showModal()
}
function selectLocationTab(tab){
  locationTab.value=tab
  locationError.value=''
  locationMessage.value=''
}
async function editLocation(location){
  locationDraft.value.id=location?.id??''
  locationDraft.value.name=location?.name??''
  locationError.value=''
  locationMessage.value=''
  editingLocation.value=true
  await nextTick()
  locationNameInput.value?.focus()
}
async function saveLocation(body){
  if(!catalog.value?.canManageLocations||locationBusy.value)return
  locationBusy.value=true
  locationError.value=''
  locationMessage.value=''
  try{
    const result=await $fetch('/api/pedidos/mesas/ubicaciones',{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},body,
    })
    await refresh({dedupe:'cancel'})
    if(result.tableId){
      locationDraft.value.tableId=''
      locationDraft.value.destination=''
      locationMessage.value='Mesa asignada.'
    }else{
      editingLocation.value=false
      locationMessage.value='Ubicación guardada.'
    }
  }catch(error){
    locationError.value=error.data?.message||'No se pudo guardar el cambio.'
  }finally{locationBusy.value=false}
}
const actionsDialog=ref(null)
const activeTableDialog = ref(null)
const activeTable = ref(null)
const tableAccount = ref(null)
const tableAccountError = ref('')
let tableAccountRequest

function rutaCuentaDeMesa(table, action) {
  return {
    path: '/pedidos/activos',
    query: {
      cuenta: table.accountId,
      origen: 'mesas',
      accion: action
    }
  };
}

function rutaPedidoParaCuenta(accountId) {
  return {
    path: '/pedidos/nuevo',
    query: {
      cuenta: accountId
    }
  };
}

async function loadTableAccount(accountId) {
  tableAccountRequest?.abort()
  tableAccount.value = null
  tableAccountError.value = ''
  if (!accountId) return
  const request = new AbortController()
  tableAccountRequest = request
  try {
    const account = await $fetch(`/api/pedidos/cuentas/${encodeURIComponent(accountId)}`, { signal: request.signal })
    if (request.signal.aborted) return
    if (account.servicio_terminado) {
      tableAccountError.value = 'El servicio de esta mesa ya terminó.'
      void refresh()
      return
    }
    tableAccount.value = account
  } catch (error) {
    if (!request.signal.aborted) tableAccountError.value = error.data?.message || 'No se pudo consultar el pedido.'
  }
}
const openingOrder=ref(false)
const filters=[{id:'all',label:'Todas'},{id:'available',label:'Disponibles'},{id:'occupied',label:'Ocupadas'},{id:'reserved',label:'Reservadas'}]
/* Mantiene al día los datos de cantidades cuando cambia la información de la que dependen. */
const counts=computed(()=>Object.fromEntries(filters.map(f=>[f.id,f.id==='all'?locationTables.value.length:locationTables.value.filter(t=>t.status===f.id).length])))
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const statusLabel=table=>table.apartada ? 'Apartada' : tableStatusLabels[table.status]
const tables=computed(()=>locationTables.value.filter(table=>(status.value==='all'||table.status===status.value)&&normalize(`${table.name} ${statusLabel(table)}`).includes(normalize(search.value.trim()))))
const selectedTableId = ref(null)
const tableDetailHeading = ref(null)
const selectedTable = computed(() => catalogStatus.value !== 'error' && tables.value.find(table => table.id === selectedTableId.value))
watch([() => activeLocation.value?.id, status], () => { selectedTableId.value = null })
const selectedAccountId = computed(() => selectedTable.value?.accountId)
watch(selectedAccountId, loadTableAccount)

const reservationVersion = ref(0)
const tableReservations = ref([])
const tableReservationsStatus = ref('idle')
const reservationTableId = computed(() => catalog.value?.canManageLocations && !preview.value ? selectedTable.value?.id : null)
const reservationDateTime = computed(() => new Intl.DateTimeFormat('es-HN', {
  timeZone: timezone.value, dateStyle: 'short', timeStyle: 'short',
}))
watch([reservationTableId, reservationVersion], async ([id], _previous, onCleanup) => {
  tableReservations.value = []
  tableReservationsStatus.value = id ? 'loading' : 'idle'
  if (!id) return
  const request = new AbortController()
  onCleanup(() => request.abort())
  try {
    const { reservations } = await $fetch(`/api/pedidos/mesas/${encodeURIComponent(id)}/reservas`, { signal: request.signal })
    if (request.signal.aborted) return
    tableReservations.value = reservations
    tableReservationsStatus.value = 'ready'
  } catch {
    if (!request.signal.aborted) tableReservationsStatus.value = 'error'
  }
})

function refreshAfterReservation() {
  reservationVersion.value++
  return refresh({ dedupe: 'cancel' })
}

async function selectTable(table) {
  selectedTableId.value = table.id
  await nextTick()
  tableDetailHeading.value?.focus()
}

async function cerrarDetalleMesa() {
  const cardId = `floor-table-${selectedTableId.value}`;
  selectedTableId.value = null;
  await nextTick();
  document.getElementById(cardId)?.focus();
}

/* Muestra los datos que corresponden a mesa. */
function mostrarOpcionesDelPedido(table) {
  activeTable.value = table;
  if (tableAccountError.value) void loadTableAccount(table.accountId);
  activeTableDialog.value.showModal();
}

function crearPedidoParaMesa(mesa) {
  const datosDeSalon = details.value.local
  const yaSeleccionada = channel.value === 'local' && datosDeSalon.tableId === mesa.id
  // Al volver a la misma mesa, recupera el número de personas del pedido en curso.
  const personas = yaSeleccionada ? datosDeSalon.people : mesa.people || 1
  return prepareOrder({ table: mesa, people: personas })
}
/* Prepara los datos de pedido que usa esta operación. */
async function prepareOrder({table,people}){
  if(!floorTables.value.some(item=>item.id===table.id&&item.status==='available')||openingOrder.value)return
  openingOrder.value=true
  try{
    channel.value='local';details.value.local.tableId=table.id;details.value.local.people=people;step.value=1
    await navigateTo('/pedidos/nuevo?tipo=local')
  }finally{openingOrder.value=false}
}
</script>
<template>
  <!-- Usa el componente EstructuraSistema para el plano de mesas y sus acciones. -->
  <EstructuraSistema v-if="session" v-model:search="search" view="mesas" search-placeholder="Buscar mesa…" search-label="Buscar mesa por número o estado">
    <main class="tables-main">
      <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
      <header class="tables-page-heading">
        <div>
          <h1>Mesas</h1>
          <p v-if="preview">Selecciona una mesa para ver su pedido o crear uno nuevo.</p>
        </div>
        <div class="tables-heading-actions">
          <button type="button" class="icon-button tables-location-settings" aria-label="Administrar ubicaciones de mesas" title="Administrar ubicaciones de mesas" aria-haspopup="dialog" @click="openLocations">
            <IconoAplicacion name="settings" />
          </button>
          <NuxtLink to="/pedidos/nuevo?tipo=local" class="tables-new-order"><IconoAplicacion name="plus" />Nuevo pedido</NuxtLink>
        </div>
      </header>
      <section v-if="locations.length || catalog?.canManageLocations" class="tables-location-bar" aria-labelledby="tables-location-heading">
        <h2 id="tables-location-heading">Ubicaciones de Mesas</h2>
        <SelectorUbicacionesMesas v-if="locations.length" :locations="locations"
          :counts="locationTableCounts" :selected="activeLocation?.id" @select="selectLocation" />
      </section>
      <div class="tables-workspace">
      <section class="tables-floor-panel" aria-label="Distribución de mesas">
        <header class="tables-floor-heading">
          <div v-if="activeLocation" class="tables-location-overview">
            <h3>{{ activeLocation.name }}</h3>
            <p class="tables-location-summary">{{ locationTables.length }} {{ locationTables.length===1 ? 'mesa' : 'mesas' }} · Capacidad total: {{ locationCapacity }} {{ locationCapacity===1 ? 'persona' : 'personas' }}</p>
          </div>
          <div class="table-filters" role="group" aria-label="Filtrar mesas por estado">
            <button v-for="filter in filters" :key="filter.id" type="button"
              :class="[filter.id, { active: status === filter.id }]" :aria-pressed="status === filter.id" @click="status = filter.id">
              <span v-if="filter.id !== 'all'" class="table-state-dot" :class="filter.id" />
              {{ filter.label }}<span class="table-filter-count">{{ counts[filter.id] }}</span>
            </button>
          </div>
        </header>
        <Transition name="tables-filter">
          <div v-if="catalog && catalogStatus !== 'error' && tables.length" :key="`${activeLocation?.id ?? 'floor'}:${status}`" class="tables-location-groups">
           <section>
            <div class="tables-floor-grid">
            <button
              v-for="table in tables"
              :key="table.id"
              type="button"
              :id="`floor-table-${table.id}`"
              :class="['floor-table-card', table.status]"
              :aria-pressed="selectedTable?.id === table.id"
              :aria-label="`${table.name}, ${statusLabel(table)}${table.status === 'occupied' && table.hasOrder ? ', pedido activo' : ''}, ${table.people ?? '—'} de ${table.capacity} personas${table.elapsed || table.reservation ? `, ${table.elapsed || table.reservation}` : ''}`"
              @click="selectTable(table)"
            >
              <span class="floor-table-status" :data-tone="table.status">
                  <span class="floor-table-state">
                    <IconoAplicacion v-if="table.status === 'reserved'" name="calendar" />
                    <i v-else class="table-state-dot" :class="table.status" />
                    {{ statusLabel(table) }}
                  </span>
                <span v-if="table.elapsed || table.reservation" class="floor-table-time">
                  <IconoAplicacion :name="table.elapsed ? 'clock' : 'calendar'" />
                  {{ table.elapsed || table.reservation }}
                </span>
              </span>
              <IconoMesaPlano :number="table.number ?? table.id" />
              <span class="floor-table-capacity">
                <span class="floor-table-people" :data-tone="table.status">
                  <IconoAplicacion name="users" />
                  {{ table.people ?? '—' }} / {{ table.capacity }} personas
                </span>
              </span>
            </button>
            </div>
           </section>
          </div>
          <p v-else-if="catalogStatus === 'error'" role="alert">No se pudo consultar la disponibilidad. <button class="text-button" @click="refresh()">Reintentar</button></p>
          <p v-else-if="!catalog" role="status">Consultando mesas…</p>
          <div v-else class="tables-filter-empty">
            <p role="status">No hay mesas para este filtro.</p>
            <button v-if="catalog?.canManageLocations" type="button" class="primary-button" aria-haspopup="dialog"
              :disabled="!locations.length"
              @click="openCreateTable">
              <IconoAplicacion name="plus" />Crear mesa
            </button>
          </div>
        </Transition>
        <p v-if="preview" class="tables-preview-caption"><span class="preview-badge">Vista previa</span>Distribución, estados, tiempos y reservas de ejemplo. No se modifican mesas reales.</p>
      </section>
      <aside class="tables-detail-panel" aria-labelledby="selected-table-title">
        <header class="tables-detail-heading">
          <h2 id="selected-table-title" ref="tableDetailHeading" tabindex="-1">{{ selectedTable?.name ?? 'Detalle de mesa' }}</h2>
          <span v-if="selectedTable" class="tables-detail-status" :class="selectedTable.status">
            <i class="table-state-dot" :class="selectedTable.status" aria-hidden="true" />{{ statusLabel(selectedTable) }}
          </span>
          <button v-if="selectedTable && (selectedTable.status !== 'reserved' || reservationTableId)"
            type="button" class="icon-button tables-detail-settings" aria-label="Gestionar mesa" title="Gestionar mesa"
            aria-haspopup="dialog" @click="actionsDialog.open(selectedTable)">
            <IconoAplicacion name="settings" />
          </button>
          <button type="button" class="icon-button" v-if="selectedTable" aria-label="Quitar selección de mesa" @click="cerrarDetalleMesa">
            <IconoAplicacion name="close" />
          </button>
        </header>
        <p v-if="!selectedTable" class="tables-detail-placeholder">Seleccione una mesa para ver su detalle.</p>
        <template v-else>
          <p v-if="selectedTable.elapsed" class="tables-detail-timer">
            <IconoAplicacion name="clock" aria-hidden="true" />
            <span class="sr-only">Tiempo de ocupación</span>
            <strong>{{ selectedTable.elapsed }}</strong>
          </p>
          <dl class="tables-detail-facts">
            <div v-if="selectedTable.accountId">
              <dt><IconoAplicacion name="user" />Nombre del cliente</dt>
              <dd>{{ tableAccount ? tableAccount.cliente_nombre?.trim() || 'Consumidor final' : '—' }}</dd>
            </div>
            <div><dt><IconoAplicacion name="users" />Personas</dt><dd>{{ selectedTable.people ?? '—' }} / {{ selectedTable.capacity }}</dd></div>
            <div v-if="selectedTable.accountId">
              <dt><IconoAplicacion name="receipt" />Pedido activo</dt>
              <dd><NuxtLink :to="rutaCuentaDeMesa(selectedTable)">{{ tableAccount?.folio || tableAccount?.codigo || 'Ver pedido' }}</NuxtLink></dd>
            </div>
          </dl>
          <div class="tables-detail-actions" :class="{ 'has-account-actions': selectedTable.accountId && tableAccount?.canAdd }">
            <button v-if="selectedTable.status === 'available' && !selectedTable.accountId" type="button" class="primary-button" @click="crearPedidoParaMesa(selectedTable)">
              <IconoAplicacion name="plus" />Crear pedido
            </button>
            <button v-if="selectedTable.accountId" type="button" class="secondary-button tables-detail-compact tables-order-options"
              @click="mostrarOpcionesDelPedido(selectedTable)">
              <IconoAplicacion name="edit" />Opciones del pedido
            </button>
            <NuxtLink v-if="selectedTable.accountId && tableAccount?.canAdd" class="primary-button tables-account-new-order"
              :to="rutaPedidoParaCuenta(selectedTable.accountId)">
              <IconoAplicacion name="plus" />Hacer nuevo pedido
            </NuxtLink>
          </div>
          <p v-if="tableAccountError" role="status">{{ tableAccountError }}</p>
          <section v-if="reservationTableId || selectedTable.reservation" class="tables-detail-reservations" aria-labelledby="table-reservations-title">
            <header class="tables-reservations-heading">
              <h3 id="table-reservations-title">Reservaciones</h3>
              <button v-if="reservationTableId" type="button" class="secondary-button"
                @click="actionsDialog.open(selectedTable, 'reserve')">
                <IconoAplicacion name="plus" />Crear reservación
              </button>
            </header>
            <ul v-if="tableReservations.length">
              <li v-for="reservation in tableReservations" :key="reservation.id">
                <IconoAplicacion name="calendar" aria-hidden="true" />
                <span>{{ reservationDateTime.formatRange(new Date(reservation.inicio), new Date(reservation.fin)) }}</span>
              </li>
            </ul>
            <p v-else-if="selectedTable.reservation"><IconoAplicacion name="calendar" aria-hidden="true" />{{ selectedTable.reservation }}</p>
            <p v-else-if="tableReservationsStatus === 'ready'">Sin reservaciones próximas.</p>
            <p v-if="tableReservationsStatus === 'loading'" role="status">Consultando reservaciones…</p>
            <p v-if="tableReservationsStatus === 'error'" role="status">
              No se pudieron consultar las próximas reservaciones.
              <button type="button" class="text-button" @click="reservationVersion++">Reintentar</button>
            </p>
          </section>
        </template>
      </aside>
      </div>
    </main>
    <!-- Usa el componente DialogoAccionesMesa para el plano de mesas y sus acciones. -->
    <DialogoAccionesMesa ref="actionsDialog" :tables="floorTables" :can-reserve="Boolean(catalog?.canManageLocations && !preview)" @prepare="prepareOrder" @reserved="refreshAfterReservation" @reservation-cancelled="refreshAfterReservation" />
    <dialog ref="activeTableDialog" class="table-actions-dialog active-table-dialog" aria-labelledby="active-table-title">
      <template v-if="activeTable">
        <header class="table-actions-heading">
          <span class="active-table-emblem" aria-hidden="true"><IconoAplicacion name="table" /></span>
          <div class="active-table-heading-copy">
            <h2 id="active-table-title">{{ activeTable?.name }} · Pedido activo</h2>
            <p v-if="activeTable?.locationName"><IconoAplicacion name="pin" />{{ activeTable.locationName }}</p>
          </div>
          <button type="button" class="icon-button" aria-label="Cerrar opciones de la mesa" @click="activeTableDialog.close()">
            <IconoAplicacion name="close" />
          </button>
        </header>
        <p v-if="tableAccountError" role="alert">{{ tableAccountError }}</p>
        <p v-else-if="!tableAccount || activeTable.accountId !== selectedAccountId" role="status">Consultando pedido…</p>
        <div v-else class="active-table-actions">
          <NuxtLink class="active-table-action active-table-action-featured" :to="rutaCuentaDeMesa(activeTable)" @click="activeTableDialog.close()">
            <span class="active-table-action-icon"><IconoAplicacion name="eye" /></span>
            <span class="active-table-action-copy"><strong>Ver pedido</strong><small>Revisa los productos, las cantidades y el total.</small></span>
            <IconoAplicacion class="active-table-arrow" name="chevron" />
          </NuxtLink>
          <NuxtLink v-if="tableAccount.canAdd" class="active-table-action"
            :to="rutaPedidoParaCuenta(tableAccount.id)" @click="activeTableDialog.close()">
            <span class="active-table-action-icon"><IconoAplicacion name="plus" /></span>
            <span class="active-table-action-copy"><strong>Agregar consumo</strong><small>Añade más productos a este pedido.</small></span>
            <IconoAplicacion class="active-table-arrow" name="chevron" />
          </NuxtLink>
          <NuxtLink v-if="tableAccount.canFinish && tableAccount.items.length" class="active-table-action"
            :to="rutaCuentaDeMesa(activeTable, 'solicitar-cuenta')" @click="activeTableDialog.close()">
            <span class="active-table-action-icon"><IconoAplicacion name="receipt" /></span>
            <span class="active-table-action-copy"><strong>Solicitar cuenta</strong><small>Prepara la precuenta para el cliente.</small></span>
            <IconoAplicacion class="active-table-arrow" name="chevron" />
          </NuxtLink>
        </div>
      </template>
    </dialog>
    <dialog v-if="catalog?.canManageLocations" ref="createTableDialog" class="table-actions-dialog" aria-labelledby="create-table-title" @cancel="tableSaving && $event.preventDefault()">
      <header class="table-actions-heading">
        <h2 id="create-table-title">Crear mesa</h2>
        <button type="button" class="dialog-close" aria-label="Cerrar" :disabled="tableSaving" @click="createTableDialog.close()"><IconoAplicacion name="close" /></button>
      </header>
      <form class="table-location-form" @submit.prevent="saveNewTable">
        <label class="flow-field">Ubicación
          <select v-model="tableDraft.locationId" required :disabled="tableSaving">
            <option value="" disabled>Selecciona la ubicación</option>
            <option v-for="location in locations" :key="location.id" :value="location.id">{{ location.name }}</option>
          </select>
        </label>
        <label class="flow-field">Número de mesa
          <input v-model.number="tableDraft.number" type="number" min="1" max="99999" required autofocus :disabled="tableSaving">
        </label>
        <label class="flow-field">Capacidad
          <input v-model.number="tableDraft.capacity" type="number" min="1" max="20" required :disabled="tableSaving">
        </label>
        <p v-if="tableCreateError" class="field-error" role="alert">{{ tableCreateError }}</p>
        <button type="submit" class="primary-button" :disabled="tableSaving">{{ tableSaving ? 'Guardando…' : 'Crear mesa' }}</button>
      </form>
    </dialog>
    <dialog ref="locationsDialog" class="table-actions-dialog table-locations-dialog"
      aria-labelledby="table-locations-title" aria-describedby="table-locations-description"
      @cancel="locationBusy && $event.preventDefault()">
      <header class="table-actions-heading table-locations-heading">
        <span class="table-locations-emblem" aria-hidden="true"><IconoAplicacion name="table" /></span>
        <div>
          <h2 id="table-locations-title">Ubicaciones de mesas</h2>
          <p id="table-locations-description">Administra las ubicaciones y la asignación de mesas.</p>
        </div>
        <button type="button" class="icon-button" aria-label="Cerrar ubicaciones" autofocus :disabled="locationBusy"
          @click="locationsDialog.close()"><IconoAplicacion name="close" /></button>
      </header>
      <nav v-if="catalog?.canManageLocations" class="table-locations-tabs" aria-label="Administración de mesas">
        <div :class="{ 'is-assignment': locationTab === 'assign' }">
          <button type="button" :aria-pressed="locationTab === 'locations'" :disabled="locationBusy"
            @click="selectLocationTab('locations')">Ubicaciones</button>
          <button type="button" :aria-pressed="locationTab === 'assign'" :disabled="locationBusy"
            @click="selectLocationTab('assign')">Asignar mesa</button>
        </div>
      </nav>
      <Transition name="tables-filter" mode="out-in">
        <section v-if="locationTab === 'locations' || !catalog?.canManageLocations" key="locations" aria-label="Ubicaciones">
          <ul v-if="locations.length" class="table-location-list">
            <li v-for="location in locations" :key="location.id">
              <span class="table-location-name">
                <span class="table-location-pin" aria-hidden="true"><IconoAplicacion name="pin" /></span>
                <strong>{{ location.name }}</strong>
              </span>
              <span class="table-location-count">{{ locationTableCounts.get(location.id) ?? 0 }} {{ locationTableCounts.get(location.id) === 1 ? 'mesa' : 'mesas' }}</span>
              <span v-if="catalog?.canManageLocations" class="table-location-actions">
                <button type="button" class="icon-button" :aria-label="`Editar ${location.name}`" :disabled="locationBusy"
                  @click="editLocation(location)"><IconoAplicacion name="edit" /></button>
                <button type="button" class="icon-button" :aria-label="`Eliminar ${location.name} (acción no disponible)`"
                  title="Eliminar ubicación no está disponible" disabled><IconoAplicacion name="trash" /></button>
              </span>
            </li>
          </ul>
          <p v-else-if="catalogStatus === 'error'" role="alert">No se pudieron consultar las ubicaciones.</p>
          <p v-else-if="!catalog" role="status">Consultando ubicaciones…</p>
          <p v-else>Todavía no hay ubicaciones registradas.</p>
          <form v-if="catalog?.canManageLocations" class="table-location-form dialog-location-form"
            @submit.prevent="editingLocation && saveLocation({id:locationDraft.id||undefined,name:locationDraft.name})">
            <button type="button" class="secondary-button table-location-add" :disabled="locationBusy"
              @click="editLocation()"><IconoAplicacion name="plus" />Nueva ubicación</button>
            <label v-if="editingLocation" class="flow-field">Nombre de la ubicación
              <input ref="locationNameInput" v-model="locationDraft.name" required maxlength="100" :disabled="locationBusy">
            </label>
            <footer class="table-location-footer">
              <button type="submit" class="primary-button" :disabled="locationBusy || !editingLocation || !locationDraft.name.trim()">Guardar cambios</button>
            </footer>
          </form>
          <p v-else-if="catalog && !preview">Tu acceso a las ubicaciones es de consulta.</p>
        </section>
        <section v-else key="assign" aria-label="Asignar mesa">
          <form v-if="locations.length && floorTables.length" class="table-location-form"
            @submit.prevent="saveLocation({id:locationDraft.destination,tableId:Number(locationDraft.tableId)})">
            <label class="flow-field">Mesa
              <select v-model="locationDraft.tableId" required :disabled="locationBusy">
                <option value="" disabled>Selecciona una mesa</option>
                <option v-for="table in floorTables" :key="table.id" :value="table.id">{{ table.name }} · {{ table.locationName }}</option>
              </select>
            </label>
            <label class="flow-field">Destino
              <select v-model="locationDraft.destination" required :disabled="locationBusy">
                <option value="" disabled>Selecciona la ubicación</option>
                <option v-for="location in locations" :key="location.id" :value="location.id">{{ location.name }}</option>
              </select>
            </label>
            <footer class="table-location-footer">
              <button type="submit" class="primary-button" :disabled="locationBusy || !locationDraft.tableId || !locationDraft.destination">Asignar mesa</button>
            </footer>
          </form>
          <p v-else>Se necesita una mesa y una ubicación para hacer una asignación.</p>
        </section>
      </Transition>
      <p v-if="locationError" class="field-error" role="alert">{{ locationError }}</p>
      <p v-if="locationMessage" role="status">{{ locationMessage }}</p>
    </dialog>
  </EstructuraSistema>
</template>

<style scoped>
.active-table-dialog {
  --active-surface: #fff;
  --active-ink: #172238;
  --active-muted: #50617c;
  --active-border: #dfe5ef;
  --active-soft: #eef2f8;
  --active-accent: #c91830;
  --active-tint: #fff1f3;
  width: min(32rem, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  padding: clamp(14px, 4vw, 22px);
  border-radius: 16px;
  background: var(--active-surface);
  color: var(--active-ink);
}
html[data-theme="dark"] .active-table-dialog {
  --active-surface: #22222d;
  --active-ink: #f3f5fb;
  --active-muted: #b5c0d4;
  --active-border: #414b60;
  --active-soft: #303a4c;
  --active-accent: #ff9eaa;
  --active-tint: #432730;
}
.active-table-dialog:focus {
  outline: none;
}
.active-table-dialog .table-actions-heading {
  align-items: start;
  margin-bottom: 18px;
}
.active-table-heading-copy {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.active-table-dialog .table-actions-heading h2 {
  color: var(--active-ink);
  font-size: clamp(1.1rem, 4vw, 1.38rem);
}
.active-table-heading-copy p {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  padding: 3px 8px;
  border-radius: 20px;
  color: var(--active-muted);
  background: var(--active-soft);
  font-size: .8rem;
}
.active-table-heading-copy p svg {
  width: 14px;
  height: 14px;
}
.active-table-emblem, .active-table-action-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--active-soft);
  color: var(--active-muted);
}
.active-table-emblem {
  flex: none;
  width: 46px;
  height: 46px;
}
.active-table-emblem, .active-table-action-featured .active-table-action-icon {
  background: var(--active-tint);
  color: var(--active-accent);
}
.active-table-dialog .icon-button {
  flex: none;
  width: 44px;
  height: 44px;
}
.active-table-actions {
  display: grid;
  gap: 8px;
}
.active-table-action {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding: 8px 10px;
  border: 1px solid var(--active-border);
  border-radius: 10px;
  text-decoration: none;
  color: var(--active-ink);
  transition: background-color 150ms ease, border-color 150ms ease;
}
.active-table-action-featured, .active-table-action:hover {
  background: var(--active-tint);
  border-color: color-mix(in srgb, var(--active-accent) 42%, var(--active-border));
}
.active-table-action:focus-visible {
  outline: 2px solid var(--active-accent);
  outline-offset: 2px;
}
.active-table-action-copy {
  display: grid;
  gap: 3px;
  overflow-wrap: anywhere;
}
.active-table-action-copy small {
  color: var(--active-muted);
  font-size: .8rem;
  line-height: 1.3;
}
.active-table-actions svg {
  width: 18px;
  height: 18px;
}
.active-table-arrow {
  transform: rotate(-90deg);
  color: var(--active-accent);
}
@media (prefers-reduced-motion: reduce) {
  .active-table-action {
    transition: none;
  }
}

.tables-heading-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.tables-filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
}
.tables-location-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  padding-block: 10px;
  margin-bottom: 8px;
}
.tables-location-bar h2 {
  margin: 0;
  font-size: clamp(1.375rem, 2.2vw, 1.595rem);
  line-height: 1.2;
}
.tables-location-overview {
  margin: 12px 0 4px;
}
.tables-location-overview h3 {
  margin: 0 0 4px;
  font-size: clamp(1.2075rem, 1.9425vw, 1.4175rem);
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.tables-location-summary {
  margin: 0;
  font-size: .875rem;
  color: var(--muted, #586478);
}
.tables-filter-empty {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 12px;
  min-height: clamp(160px, 32vh, 280px);
  margin: 0;
  padding: 16px;
  text-align: center;
  font-size: clamp(18px, 2vw, 24px);
  font-weight: 600;
}
.tables-filter-empty p {
  margin: 0;
}
.tables-filter-empty button svg {
  width: 16px;
  height: 16px;
}
.tables-location-settings {
  min-width: 44px;
  min-height: 44px;
}
.tables-location-settings svg {
  width: 19px;
  height: 19px;
}
.table-locations-dialog {
  --location-line: var(--border, #dfe5ef);
  --location-accent: #bf1428;
  --location-soft: #f2f5f9;
  box-sizing: border-box;
  width: min(36rem, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  padding: clamp(14px, 3vw, 24px);
  border-radius: 16px;
}
html[data-theme="dark"] .table-locations-dialog {
  --location-accent: #ff9eaa;
  --location-soft: #293344;
}
.table-locations-heading {
  align-items: start;
  gap: 12px;
}
.table-locations-heading > div {
  flex: 1;
  min-width: 0;
}
.table-locations-heading h2 {
  font-size: clamp(1.15rem, 4vw, 1.55rem);
  line-height: 1.2;
}
.table-locations-heading p {
  margin: 5px 0 0;
  color: var(--muted, #586478);
  font-size: .875rem;
}
.table-locations-emblem, .table-location-pin {
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 10px;
  width: 44px;
  height: 44px;
}
.table-locations-emblem {
  color: var(--location-accent);
  background: color-mix(in srgb, var(--location-accent) 9%, transparent);
}
.table-locations-emblem svg {
  width: 25px;
  height: 25px;
}
.table-locations-dialog .icon-button {
  min-width: 44px;
  min-height: 44px;
  flex: none;
}
.table-locations-tabs {
  border-bottom: 1px solid var(--location-line);
  margin-block: 16px;
}
.table-locations-tabs > div {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  max-width: 18rem;
}
.table-locations-tabs > div::after {
  content: '';
  position: absolute;
  inset: auto auto 0 0;
  width: 50%;
  height: 3px;
  background: var(--location-accent);
  border-radius: 4px;
}
.table-locations-tabs .is-assignment::after {
  transform: translateX(100%);
}
@media (prefers-reduced-motion: no-preference) {
  .table-locations-tabs > div::after {
    transition: transform 200ms ease;
  }
}
.table-locations-tabs button {
  min-height: 44px;
  padding: 8px 4px;
  border: 0;
  color: inherit;
  background: transparent;
}
.table-locations-tabs button[aria-pressed="true"] {
  color: var(--location-accent);
  font-weight: 700;
}
.table-location-list {
  list-style: none;
  margin: 0;
  padding: 4px 12px;
  border: 1px solid var(--location-line);
  border-radius: 10px;
}
.table-location-list li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, .6fr) auto;
  align-items: center;
  gap: 6px 10px;
  padding-block: 8px;
  overflow-wrap: anywhere;
}
.table-location-list li + li {
  border-top: 1px solid var(--location-line);
}
.table-location-name, .table-location-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.table-location-name strong {
  min-width: 0;
}
.table-location-count {
  color: var(--muted, #586478);
  font-size: .875rem;
}
.table-location-pin {
  width: 34px;
  height: 34px;
  background: var(--location-soft);
}
.table-location-pin svg, .table-location-add svg {
  width: 17px;
  height: 17px;
}
.table-location-actions button:disabled {
  opacity: .45;
  cursor: default;
}
.dialog-location-form {
  border-top: 1px solid var(--location-line);
  padding-top: 14px;
}
.table-location-add {
  display: inline-flex;
  justify-self: start;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: var(--location-accent);
}
.table-location-footer {
  display: flex;
  justify-content: end;
  margin-top: 8px;
}
.table-location-footer button {
  min-height: 44px;
}
@media (max-width: 450px) {
  .table-location-list li {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .table-location-count {
    grid-column: 1;
    padding-inline-start: 42px;
  }
  .table-location-actions {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
.table-location-form {
  display: grid;
  gap: 8px;
  margin-top: 16px;
}
.table-location-form h3 {
  margin: 0;
  font-size: 15px;
}
.tables-location-groups {
  display: grid;
  gap: 22px;
}
.tables-location-groups h2 {
  margin: 0 0 10px;
  font-size: 18px;
  overflow-wrap: anywhere;
}
.tables-main {
  container: tables-plan / inline-size;
}
.tables-workspace {
  --plan-surface: #fff;
  --plan-card: var(--plan-surface);
  --plan-soft: #f5f7fb;
  --plan-border: #dfe5ef;
  --plan-occupied: #a7192d;
  --plan-available: #207149;
  --plan-reserved: #855315;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
html[data-theme="dark"] .tables-workspace {
  --plan-surface: #22222d;
  --plan-card: #282c39;
  --plan-soft: #293344;
  --plan-border: #414b60;
  --plan-occupied: #ffadb5;
  --plan-available: #baf8d8;
  --plan-reserved: #f7c77e;
}
.tables-workspace :is(.tables-floor-panel, .tables-detail-panel) {
  min-width: 0;
  padding: clamp(12px, 2vw, 18px);
  border: 1px solid var(--plan-border);
  border-radius: 14px;
  background: var(--plan-surface);
}
.tables-floor-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 18px;
}
.tables-floor-heading .tables-location-overview {
  margin: 0;
}
.tables-floor-heading .table-filters {
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.tables-floor-heading .table-filters button {
  min-width: 0;
  min-height: 44px;
  padding: 5px 8px;
  gap: 5px;
  border-color: var(--plan-border);
}
.tables-floor-heading .table-filter-count {
  display: inline-grid;
  place-items: center;
  margin-left: 2px;
  padding: 0 5px;
  min-width: 20px;
  height: 20px;
  border-radius: 20px;
  background: color-mix(in srgb, currentColor 8%, transparent);
  font-weight: 650;
}
.tables-workspace .table-state-dot {
  width: 9px;
  height: 9px;
}
.tables-workspace .table-state-dot.reserved {
  background: #d5953d;
}
.tables-workspace .tables-floor-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.tables-workspace .floor-table-card {
  padding: 10px;
  aspect-ratio: auto;
  min-height: 150px;
  gap: 9px;
  border: 1px solid var(--plan-border);
  border-radius: 12px;
  background: var(--plan-card);
  color: inherit;
}
.tables-workspace .floor-table-card.occupied {
  border-color: #e88390;
  background: color-mix(in srgb, var(--plan-occupied) 8%, var(--plan-card));
}
.tables-workspace .floor-table-card:is(:hover, [aria-pressed="true"]) {
  border-color: currentColor;
}
.tables-workspace .floor-table-card[aria-pressed="true"] {
  box-shadow: 0 0 0 1px currentColor;
}
.floor-table-status {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  width: 100%;
  font-size: .8rem;
  font-weight: 650;
}
.floor-table-state, .floor-table-people, .tables-detail-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.floor-table-state, .tables-detail-status {
  padding: 3px 8px;
  border-radius: 20px;
  color: var(--state-ink);
  background: color-mix(in srgb, var(--state-ink) 9%, var(--plan-surface));
}
[data-tone="available"], .tables-detail-status.available {
  --state-ink: var(--plan-available);
}
[data-tone="occupied"], .tables-detail-status.occupied {
  --state-ink: var(--plan-occupied);
}
[data-tone="reserved"], .tables-detail-status.reserved {
  --state-ink: var(--plan-reserved);
}
.floor-table-status svg, .floor-table-people svg, .tables-detail-panel svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.tables-workspace .floor-table-time {
  padding: 3px 6px;
  gap: 4px;
  color: var(--state-ink);
  background: var(--plan-surface);
  font-size: inherit;
  font-variant-numeric: tabular-nums;
}
.floor-table-card :deep(.floor-table-icon) {
  width: min(70%, 128px);
  height: auto;
  flex: none;
  margin-block: auto;
}
.floor-table-people {
  justify-content: center;
  flex-wrap: wrap;
  font-size: .875rem;
}
.floor-table-people[data-tone="occupied"] {
  color: var(--state-ink);
  font-weight: 650;
}
.floor-table-card :deep(.floor-table-chairs) {
  fill: #e9edf5;
  stroke: #7888a3;
}
.floor-table-card :deep(.floor-table-top) {
  stroke: #7888a3;
}
html[data-theme="dark"] .floor-table-card :deep(.floor-table-chairs) {
  fill: #3b4d68;
  stroke: #91a6c9;
}
html[data-theme="dark"] .floor-table-card :deep(.floor-table-top) {
  stroke: #91a6c9;
}
.tables-detail-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.tables-detail-heading h2 {
  margin: 0;
  overflow-wrap: anywhere;
}
.tables-detail-heading .icon-button {
  min-width: 44px;
  min-height: 44px;
}
.tables-detail-heading .icon-button:first-of-type {
  margin-inline-start: auto;
}
.tables-detail-status {
  font-size: .8rem;
  font-weight: 700;
}
.tables-detail-timer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 0;
  color: var(--plan-occupied);
  font-size: clamp(1.1rem, 2.5vw, 1.5rem);
  font-variant-numeric: tabular-nums;
}
.tables-detail-timer + .tables-detail-facts {
  margin-top: 10px;
}
.tables-detail-facts {
  margin: 18px 0;
  border: 1px solid var(--plan-border);
  border-radius: 10px;
  background: var(--plan-soft);
}
.tables-detail-facts > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 12px;
}
.tables-detail-facts > div + div {
  border-top: 1px solid var(--plan-border);
}
.tables-detail-facts dt {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tables-detail-facts dd {
  margin: 0 0 0 auto;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: end;
  overflow-wrap: anywhere;
}
.tables-detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.tables-detail-actions button.primary-button {
  width: min(100%, max(52%, 8rem));
  margin-inline: auto;
}
.tables-detail-actions button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
}
.tables-detail-actions .tables-detail-compact, .tables-reservations-heading button {
  justify-self: start;
  width: fit-content;
  max-width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--plan-border);
  background: var(--plan-soft);
  color: inherit;
  font-weight: 650;
}
.tables-detail-actions .tables-detail-compact:hover, .tables-reservations-heading button:hover {
  border-color: currentColor;
}
.tables-detail-actions .tables-order-options {
  background: #e5eefb;
  color: #164478;
  border-color: #adc6e8;
}
html[data-theme="dark"] .tables-detail-actions .tables-order-options {
  background: #293f60;
  color: #d5e7ff;
  border-color: #5676a0;
}
.tables-detail-actions .tables-account-new-order {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  text-decoration: none;
}
.tables-detail-actions.has-account-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.tables-detail-actions.has-account-actions :is(.tables-order-options, .tables-account-new-order) {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding-inline: clamp(4px, 1vw, 10px);
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
}
.tables-reservations-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tables-reservations-heading button {
  display: inline-flex;
  align-items: center;
  gap: 5.4px;
  font-size: 10.8px;
  min-height: 44px;
  background: #245ba5;
  border-color: #245ba5;
  color: #fff;
}
.tables-reservations-heading button svg {
  width: 14.4px;
  height: 14.4px;
}
.tables-reservations-heading button:hover {
  background: #1d4b89;
  border-color: #1d4b89;
}
.tables-detail-placeholder {
  margin: 16px 0 0;
  color: var(--muted, #586478);
}
.tables-detail-reservations {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--plan-border);
}
.tables-detail-reservations h3 {
  margin: 0;
  font-size: 1rem;
}
.tables-detail-reservations ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.tables-detail-reservations li, .tables-detail-reservations p {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 8px 0;
}
.tables-detail-reservations li + li {
  border-top: 1px solid var(--plan-border);
}
@container tables-plan (min-width: 900px) {
  .tables-workspace {
    grid-template-columns: minmax(0, 2.1fr) minmax(0, 1fr);
  }
}
@container tables-plan (width < 900px) {
  .tables-detail-panel {
    grid-row: 1;
  }
}
@container tables-plan (max-width: 540px) {
  .tables-workspace .tables-floor-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container tables-plan (max-width: 280px) {
  .tables-workspace .tables-floor-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .tables-filter-enter-active {
    transition: opacity 200ms ease, transform 200ms ease;
  }
  .tables-filter-enter-from {
    opacity: 0;
    transform: translateY(5px);
  }
}
</style>
