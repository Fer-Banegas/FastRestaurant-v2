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
const locationBusy=ref(false)
const locationError=ref('')
const locationMessage=ref('')
function openLocations(){
  locationDraft.value={id:'',name:'',tableId:'',destination:''}
  locationError.value=''
  locationMessage.value=''
  locationsDialog.value.showModal()
}
function fillLocationName(){
  locationDraft.value.name=locations.value.find(location=>location.id===locationDraft.value.id)?.name??''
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
      locationDraft.value.id=result.id
      locationDraft.value.name=result.name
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

function tableAccountRoute(table, action) {
  return { path: '/pedidos/activos', query: { cuenta: table.accountId, origen: 'mesas', accion: action } }
}

async function openActiveTable(table) {
  tableAccountRequest?.abort()
  const request = new AbortController()
  tableAccountRequest = request
  activeTable.value = table
  tableAccount.value = null
  tableAccountError.value = ''
  if (!activeTableDialog.value.open) activeTableDialog.value.showModal()
  try {
    const account = await $fetch(`/api/pedidos/cuentas/${encodeURIComponent(table.accountId)}`, { signal: request.signal })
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
/* Muestra los datos que corresponden a mesa. */
function showTable(table) {
  if (table.status === 'occupied' && table.accountId) {
    return openActiveTable(table)
  }
  actionsDialog.value.open(table)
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
            <p>{{ preview ? 'Selecciona una mesa para ver su pedido o crear uno nuevo.' : 'Selecciona una mesa disponible para preparar un pedido.' }}</p>
        </div>
        <div class="tables-heading-actions">
          <button type="button" class="icon-button tables-location-settings" aria-label="Administrar ubicaciones de mesas" title="Administrar ubicaciones de mesas" aria-haspopup="dialog" @click="openLocations">
            <IconoAplicacion name="settings" />
          </button>
          <NuxtLink to="/pedidos/nuevo?tipo=local" class="tables-new-order"><IconoAplicacion name="plus" />Nuevo pedido</NuxtLink>
        </div>
      </header>
      <section v-if="locations.length || catalog?.canManageLocations" class="tables-location-bar" aria-labelledby="tables-location-heading">
        <h2 id="tables-location-heading">Ubicaciones de mesas</h2>
        <div class="tables-heading-actions">
          <button type="button" class="secondary-button tables-new-location" aria-haspopup="dialog"
            :disabled="!catalog?.canManageLocations"
            :title="catalog?.canManageLocations ? undefined : 'Requiere permiso de gestión de ubicaciones'"
            @click="openLocations">
            <IconoAplicacion name="plus" />Nueva ubicación
          </button>
        </div>
        <div v-if="locations.length" class="tables-location-tabs" role="group" aria-label="Seleccionar ubicación">
          <button v-for="location in locations" :key="location.id" type="button"
            :aria-pressed="location.id===activeLocation?.id" @click="selectLocation(location.id)">
            <span class="tables-location-name">{{ location.name }}</span>
            <span class="tables-location-count">{{ locationTableCounts.get(location.id)??0 }}</span>
          </button>
        </div>
      </section>
      <header v-if="activeLocation" class="tables-location-overview">
        <h3>{{ activeLocation.name }}</h3>
        <p class="tables-location-summary">{{ locationTables.length }} {{ locationTables.length===1 ? 'mesa' : 'mesas' }} · Capacidad total: {{ locationCapacity }} {{ locationCapacity===1 ? 'persona' : 'personas' }}</p>
      </header>
      <!-- Agrupa la parte de la pantalla llamada «Filtrar mesas por estado». -->
      <section class="table-filter-panel tables-filter-row" aria-label="Filtrar mesas por estado">
        <div class="table-filters" role="group" aria-label="Estado de las mesas"><button v-for="filter in filters" :key="filter.id" :class="[filter.id,{active:status===filter.id}]" :aria-pressed="status===filter.id" @click="status=filter.id"><span v-if="filter.id!=='all'" class="table-state-dot" :class="filter.id" />{{ filter.label }}<span class="table-filter-count">{{ counts[filter.id] }}</span></button></div>
      </section>
      <!-- Agrupa la parte de la pantalla llamada «Distribución de mesas de ejemplo». -->
      <section class="tables-floor-panel" aria-label="Distribución de mesas">
        <Transition name="tables-filter">
          <div v-if="catalog && catalogStatus !== 'error' && tables.length" :key="`${activeLocation?.id ?? 'floor'}:${status}`" class="tables-location-groups">
           <section>
            <div class="tables-floor-grid">
            <button
              v-for="table in tables"
              :key="table.id"
              type="button"
              :class="['floor-table-card', table.status]"
              :aria-label="`${table.name}, ${statusLabel(table)}${table.status === 'occupied' && table.hasOrder ? ', pedido activo' : ''}, ${table.people ?? '—'} de ${table.capacity} personas${table.elapsed || table.reservation ? `, ${table.elapsed || table.reservation}` : ''}`"
              :disabled="table.status === 'reserved' ? !catalog?.canManageLocations : (!preview && ((table.status !== 'available' && !table.accountId) || catalogStatus === 'error'))"
              @click="showTable(table)"
            >
              <span class="floor-table-status" :data-tone="table.status">
                <span class="floor-table-state-row">
                  <span class="floor-table-state">
                    <IconoAplicacion v-if="table.status === 'reserved'" name="calendar" />
                    <i v-else class="table-state-dot" :class="table.status" />
                    {{ statusLabel(table) }}
                  </span>
                  <span v-if="table.status === 'occupied' && table.hasOrder" class="floor-table-active-order">
                    <span aria-hidden="true">·</span> Pedido activo
                  </span>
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
                <span v-if="table.people != null && table.capacity > 0" class="floor-table-capacity-bar" aria-hidden="true">
                  <span v-for="segment in Math.min(table.capacity, 8)" :key="segment"
                    :style="{ '--seat-fill': `clamp(0%, ${(table.people / table.capacity * Math.min(table.capacity, 8) - segment + 1) * 100}%, 100%)` }" />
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
    </main>
    <!-- Usa el componente DialogoAccionesMesa para el plano de mesas y sus acciones. -->
    <DialogoAccionesMesa ref="actionsDialog" :tables="floorTables" :can-reserve="Boolean(catalog?.canManageLocations && !preview)" @prepare="prepareOrder" @reserved="refresh({dedupe:'cancel'})" @reservation-cancelled="refresh({dedupe:'cancel'})" />
    <dialog ref="activeTableDialog" class="table-actions-dialog active-table-dialog" aria-labelledby="active-table-title" @close="tableAccountRequest?.abort()">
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
      <p v-else-if="!tableAccount" role="status">Consultando pedido…</p>
      <div v-else class="active-table-actions">
        <NuxtLink class="active-table-action active-table-action-featured" :to="tableAccountRoute(activeTable)" @click="activeTableDialog.close()">
          <span class="active-table-action-icon"><IconoAplicacion name="eye" /></span>
          <span class="active-table-action-copy"><strong>Ver pedido</strong><small>Revisa los productos, las cantidades y el total.</small></span>
          <IconoAplicacion class="active-table-arrow" name="chevron" />
        </NuxtLink>
        <NuxtLink v-if="tableAccount.canAdd" class="active-table-action"
          :to="{ path: '/pedidos/nuevo', query: { cuenta: tableAccount.id } }" @click="activeTableDialog.close()">
          <span class="active-table-action-icon"><IconoAplicacion name="plus" /></span>
          <span class="active-table-action-copy"><strong>Agregar consumo</strong><small>Añade más productos a este pedido.</small></span>
          <IconoAplicacion class="active-table-arrow" name="chevron" />
        </NuxtLink>
        <NuxtLink v-if="tableAccount.canFinish && tableAccount.items.length" class="active-table-action"
          :to="tableAccountRoute(activeTable, 'solicitar-cuenta')" @click="activeTableDialog.close()">
          <span class="active-table-action-icon"><IconoAplicacion name="receipt" /></span>
          <span class="active-table-action-copy"><strong>Solicitar cuenta</strong><small>Prepara la precuenta para el cliente.</small></span>
          <IconoAplicacion class="active-table-arrow" name="chevron" />
        </NuxtLink>
      </div>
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
    <dialog ref="locationsDialog" class="table-actions-dialog table-locations-dialog" aria-labelledby="table-locations-title">
      <header class="table-actions-heading">
        <h2 id="table-locations-title">Ubicaciones de mesas</h2>
        <button type="button" class="dialog-close" aria-label="Cerrar ubicaciones" autofocus @click="locationsDialog.close()"><IconoAplicacion name="close" /></button>
      </header>
      <ul v-if="locations.length" class="table-location-list">
        <li v-for="location in locations" :key="location.id">
          <strong>{{ location.name }}</strong>
          <span>{{ floorTables.filter(table=>table.locationId===location.id).length }} mesas</span>
        </li>
      </ul>
      <p v-else-if="catalogStatus==='error'" role="alert">No se pudieron consultar las ubicaciones.</p>
      <p v-else-if="!catalog" role="status">Consultando ubicaciones…</p>
      <p v-else>Todavía no hay ubicaciones registradas.</p>
      <template v-if="catalog?.canManageLocations">
        <form class="table-location-form" @submit.prevent="saveLocation({id:locationDraft.id||undefined,name:locationDraft.name})">
          <label class="flow-field">Ubicación
            <select v-model="locationDraft.id" :disabled="locationBusy" @change="fillLocationName">
              <option value="">Nueva ubicación</option>
              <option v-for="location in locations" :key="location.id" :value="location.id">{{ location.name }}</option>
            </select>
          </label>
          <label class="flow-field">Nombre <input v-model="locationDraft.name" required maxlength="100" :disabled="locationBusy"></label>
          <button type="submit" class="primary-button" :disabled="locationBusy || !locationDraft.name.trim()">Guardar ubicación</button>
        </form>
        <form v-if="locations.length && floorTables.length" class="table-location-form" @submit.prevent="saveLocation({id:locationDraft.destination,tableId:Number(locationDraft.tableId)})">
          <h3>Asignar mesa a una ubicación</h3>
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
          <button type="submit" class="primary-button" :disabled="locationBusy || !locationDraft.tableId || !locationDraft.destination">Asignar mesa</button>
        </form>
      </template>
      <p v-else-if="catalog && !preview">Tu acceso a las ubicaciones es de consulta.</p>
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
:global(html[data-theme="dark"]) .active-table-dialog {
  --active-surface: #22222d;
  --active-ink: #f3f5fb;
  --active-muted: #b5c0d4;
  --active-border: #414b60;
  --active-soft: #303a4c;
  --active-accent: #ff9eaa;
  --active-tint: #432730;
}
.active-table-dialog:focus { outline: none; }
.active-table-dialog .table-actions-heading { align-items: start; margin-bottom: 18px; }
.active-table-heading-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.active-table-dialog .table-actions-heading h2 { color: var(--active-ink); font-size: clamp(1.1rem, 4vw, 1.38rem); }
.active-table-heading-copy p {
  display: inline-flex; align-items: center; gap: 5px; margin-top: 6px; padding: 3px 8px;
  border-radius: 20px; color: var(--active-muted); background: var(--active-soft); font-size: .8rem;
}
.active-table-heading-copy p svg { width: 14px; height: 14px; }
.active-table-emblem, .active-table-action-icon {
  display: grid; place-items: center; width: 40px; height: 40px; border-radius: 10px;
  background: var(--active-soft); color: var(--active-muted);
}
.active-table-emblem { flex: none; width: 46px; height: 46px; }
.active-table-emblem, .active-table-action-featured .active-table-action-icon {
  background: var(--active-tint); color: var(--active-accent);
}
.active-table-dialog .icon-button { flex: none; width: 44px; height: 44px; }
.active-table-actions { display: grid; gap: 8px; }
.active-table-action {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px;
  min-height: 58px; padding: 8px 10px; border: 1px solid var(--active-border); border-radius: 10px;
  text-decoration: none; color: var(--active-ink);
  transition: background-color 150ms ease, border-color 150ms ease;
}
.active-table-action-featured, .active-table-action:hover {
  background: var(--active-tint);
  border-color: color-mix(in srgb, var(--active-accent) 42%, var(--active-border));
}
.active-table-action:focus-visible { outline: 2px solid var(--active-accent); outline-offset: 2px; }
.active-table-action-copy { display: grid; gap: 3px; overflow-wrap: anywhere; }
.active-table-action-copy small { color: var(--active-muted); font-size: .8rem; line-height: 1.3; }
.active-table-actions svg { width: 18px; height: 18px; }
.active-table-arrow { transform: rotate(-90deg); color: var(--active-accent); }
@media (prefers-reduced-motion: reduce) {
  .active-table-action { transition: none; }
}

.tables-heading-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.tables-location-bar .tables-new-location {
  min-height: 44px;
  padding-inline: 14px;
  border: 1px solid #e6a7af;
  background: #fff1f3;
  color: #b91227;
  font-weight: 650;
}
.tables-location-bar .tables-new-location:hover:not(:disabled) {
  border-color: currentColor;
  background: #ffe4e9;
}
.tables-location-bar .tables-new-location:disabled { opacity: .55; cursor: default; }
:global(html[data-theme="dark"]) .tables-location-bar .tables-new-location {
  border-color: #96525e;
  background: #412832;
  color: #ffb1bc;
}
:global(html[data-theme="dark"]) .tables-location-bar .tables-new-location:hover:not(:disabled) {
  background: #54323f;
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
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding-block: 10px;
  margin-bottom: 8px;
}
.tables-location-bar h2 { margin: 0; font-size: clamp(1.25rem, 2vw, 1.45rem); line-height: 1.2; }
.tables-location-bar svg { width: 18px; height: 18px; }
.tables-location-tabs { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 7px; min-width: 0; }
.tables-location-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  max-width: 100%;
  padding: 7px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: #eef3fa;
  color: #293451;
  overflow-wrap: anywhere;
}
.tables-location-name { min-width: 0; text-align: start; }
.tables-location-count { flex: none; padding: 2px 7px; border-radius: 20px; background: #ffffff30; }
.tables-location-tabs button[aria-pressed="true"] { background: #d9162a; color: #fff; }
@container sistema (max-width: 430px) {
  .tables-location-bar { grid-template-columns: minmax(0, 1fr); }
}
html[data-theme="dark"] .tables-location-tabs button[aria-pressed="false"] { background: #1e2a3c; color: #e6edf8; }
.tables-location-overview { margin: 12px 0 4px; }
.tables-location-overview h3 {
  margin: 0 0 4px;
  font-size: clamp(1.15rem, 1.85vw, 1.35rem);
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.tables-location-summary { margin: 0; font-size: .875rem; color: var(--muted, #586478); }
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
.tables-filter-empty p { margin: 0; }
.tables-filter-empty button svg { width: 16px; height: 16px; }
@media (max-width: 650px) {
  .tables-filter-row .table-filters { width: 100%; }
}
.tables-location-settings { min-width: 44px; min-height: 44px; }
.tables-location-settings svg { width: 19px; height: 19px; }
.table-locations-dialog { width: 510px; }
.table-location-list { list-style: none; padding: 0; }
.table-location-list li { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; padding: 7px 0; overflow-wrap: anywhere; }
.table-location-form { display: grid; gap: 8px; margin-top: 16px; }
.table-location-form h3 { margin: 0; font-size: 15px; }
.tables-location-groups { display: grid; gap: 22px; }
.tables-location-groups h2 { margin: 0 0 10px; font-size: 18px; overflow-wrap: anywhere; }
.floor-table-card {
  --table-surface: #fff;
  --table-strip: #f1f5fa;
  --table-ink: #293451;
  --table-border: #e4e9f1;
  --table-tint: transparent;
  --table-accent: #207149;
  --table-seat: #dce3ee;
  background: radial-gradient(ellipse 85% 64% at 115% 112%, var(--table-tint) 98%, transparent 100%), var(--table-surface);
  border-color: var(--table-border);
  border-radius: 12px;
  box-shadow: 0 2px 5px #1935540a;
  color: var(--table-ink);
  gap: 8px;
  aspect-ratio: auto;
  padding: 8px 8px 14px;
}
.floor-table-card.available { --table-tint: #eaf8f1; }
.floor-table-card.occupied { --table-tint: #ffe9ed; --table-accent: #c91930; --table-border: #ee8794; }
.floor-table-card.reserved { --table-tint: #fff4e3; --table-accent: #986119; }
.floor-table-card:hover:not(:disabled) { border-color: var(--table-ink); }
.floor-table-card:disabled { cursor: default; }
.floor-table-status {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-content: center;
  gap: 4px 8px;
  align-self: center;
  max-width: 100%;
  min-height: 44px;
  padding: 5px 20px;
  border-radius: 10px;
  background: var(--table-strip);
  font-size: clamp(12px, 1vw, 15px);
  font-weight: 650;
}
.floor-table-state,
.floor-table-people { display: flex; align-items: center; gap: 6px; }
.floor-table-state svg,
.floor-table-time svg,
.floor-table-people svg { width: 16px; height: 16px; flex: none; }
.floor-table-time { font-variant-numeric: tabular-nums; padding: 3px 8px; gap: 4px; font-size: inherit; background: var(--table-strip); }
.floor-table-card .floor-table-status[data-tone="available"],
.floor-table-status:is([data-tone="occupied"], [data-tone="reserved"]) > .floor-table-state-row {
  width: fit-content;
  min-height: 0;
  padding: 2px 5px;
  border-radius: 7px;
}
.floor-table-card .floor-table-status:is([data-tone="occupied"], [data-tone="reserved"]) {
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-height: 0;
  padding: 0;
}
.floor-table-status:is([data-tone="occupied"], [data-tone="reserved"]) > :is(.floor-table-time, .floor-table-state-row) {
  background: var(--table-tint);
}
.floor-table-card .floor-table-state-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  white-space: nowrap;
}
.floor-table-status[data-tone="occupied"] .floor-table-state-row {
  flex-wrap: wrap;
  max-width: 100%;
  gap: 2px 4px;
  text-align: center;
  font-size: clamp(11px, 1.2vw, 14px);
}
.floor-table-active-order { min-width: 0; white-space: normal; }
.floor-table-card :deep(.floor-table-icon) {
  width: min(58%, 150px);
  aspect-ratio: 180 / 150;
  flex: none;
  margin-block: auto;
}
.floor-table-people {
  padding: 4px 8px;
  border-radius: 20px;
  background: var(--table-strip);
  font-size: clamp(12px, 1vw, 15px);
  font-weight: 600;
}
.floor-table-capacity { display: grid; justify-items: center; gap: 3px; max-width: 100%; }
.floor-table-capacity-bar {
  display: flex;
  gap: 2px;
  width: min(112px, 100%);
  padding: 4px 6px;
  border-radius: 20px;
  background: var(--table-surface);
}
.floor-table-capacity-bar > span {
  flex: 1 1 0;
  height: 6px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--table-accent) var(--seat-fill), var(--table-seat) var(--seat-fill));
}
.floor-table-card [data-tone="available"] { background: #effcf4; color: #207149; }
.floor-table-card [data-tone="occupied"] { background: #ffebee; color: #a7192d; }
html[data-theme="dark"] .floor-table-card [data-tone="available"] { background: #294639; color: #baf8d8; }
html[data-theme="dark"] .floor-table-card [data-tone="occupied"] { background: #482d37; color: #ffadb5; }
html[data-theme="dark"] .floor-table-card:is(.available, .occupied, .reserved) {
  color: var(--table-ink);
  --table-surface: #22222d;
  --table-strip: #1e2a3c;
  --table-ink: #e6edf8;
  --table-border: #35445a;
  --table-seat: #49566d;
}
html[data-theme="dark"] .floor-table-card.available { --table-tint: #263a35; --table-accent: #68d5a6; }
html[data-theme="dark"] .floor-table-card.occupied { --table-tint: #482d37; --table-accent: #ff8594; --table-border: #a75565; }
html[data-theme="dark"] .floor-table-card.reserved { --table-tint: #403528; --table-accent: #edb75c; }
.floor-table-card:is(.occupied, .reserved) .floor-table-status[data-tone],
:global(html[data-theme="dark"]) .floor-table-card:is(.occupied, .reserved) .floor-table-status[data-tone] {
  background: transparent;
}
.floor-table-card :deep(.floor-table-chairs) { fill: #e9edf5; stroke: #7888a3; }
.floor-table-card :deep(.floor-table-top) { stroke: #7888a3; }
html[data-theme="dark"] .floor-table-card :deep(.floor-table-chairs) { fill: #3b4d68; stroke: #91a6c9; }
html[data-theme="dark"] .floor-table-card :deep(.floor-table-top) { stroke: #91a6c9; }
.floor-table-state > i { width: 9px; height: 9px; }
.table-state-dot.reserved { background: #d5953d; }

@media (prefers-reduced-motion: no-preference) {
  .tables-filter-enter-active { transition: opacity 200ms ease, transform 200ms ease; }
  .tables-filter-enter-from { opacity: 0; transform: translateY(5px); }
}
</style>
