<script setup>
import ListadoEstadoInventario from '~/components/inventario/ListadoEstadoInventario.vue'
import GestionUbicacionesInventario from '~/components/inventario/GestionUbicacionesInventario.vue'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Inventario | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {data,pending,error,refresh}=useInventoryRead('/api/inventario')
const search=ref(''),locationsDialog=ref(null),entryDialog=ref(null),entryMounted=ref(false),entryKey=ref(0),entryBusy=ref(false),entryLocation=ref(''),entrySaved=ref(false),lowDialog=ref(null),lowLocation=ref('')
const {data:history,pending:historyPending,error:historyError,refresh:refreshHistory}=useInventoryRead('/api/inventario/recepciones')
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const statusList=ref(null),locationManager=ref(null)
const canManageLocations=computed(()=>session.value?.permisos.includes('inventario.ubicaciones.gestionar'))
const historySearch=ref('')
const historyPage=ref(1)
const historyPages=computed(()=>Math.max(1,Math.ceil(recentReceipts.value.length/10)))
const visibleReceipts=computed(()=>recentReceipts.value.slice((historyPage.value-1)*10,historyPage.value*10))
watch(historySearch,()=>{historyPage.value=1})
const recentReceipts=computed(()=>(history.value?.receipts||[]).filter(r=>normalize([r.codigo,r.responsable,r.ubicaciones,r.documento_proveedor,r.estado,r.total].join(' ')).includes(normalize(historySearch.value.trim()))))
watch(historyPages,n=>{historyPage.value=Math.min(historyPage.value,n)})
const money=value=>new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL'}).format(value)
const receiptDate=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
async function openEntry(id=''){if(entrySaved.value||entryLocation.value!==id){entryKey.value++;entrySaved.value=false}entryLocation.value=id;entryMounted.value=true;await nextTick();entryDialog.value.showModal()}
function closeEntry(){if(!entryBusy.value)entryDialog.value.close()}
function registered(){entrySaved.value=true;refresh();refreshHistory()}
async function updateAll(){await Promise.all([refresh(),refreshHistory()])}

const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const allLocations=computed(()=>(data.value?.locations??[]).map(inventoryLocationPresentation))
const locations=computed(()=>allLocations.value.filter(l=>normalize([l.name,...l.busqueda].join(' ')).includes(normalize(search.value.trim()))))
const locationPage=ref(1)
const locationPages=computed(()=>Math.max(1,Math.ceil(locations.value.length/6)))
const visibleLocations=computed(()=>locations.value.slice((locationPage.value-1)*6,locationPage.value*6))
watch(search,()=>{locationPage.value=1})
watch(locationPages,n=>{locationPage.value=Math.min(locationPage.value,n)})

const metrics=computed(()=>{const s=data.value?.summary;return [
 {name:'Total de insumos',value:s?.total,description:'Registros por ubicación',tone:'blue',state:''},
 {name:'Stock normal',value:s?.normal,description:'Disponible superior al mínimo',tone:'green',state:'normal'},
 {name:'Stock bajo',value:s?.bajo,description:'Disponible positivo hasta el mínimo',tone:'amber',state:'bajo'},
 {name:'Sin stock',value:s?.sin_stock,description:'Sin cantidad disponible',tone:'red',state:'sin_stock'}]})
</script>
<template>
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar ubicación o insumo…" search-label="Buscar ubicaciones o insumos">
  <main class="inventory-main inventory-home" :aria-busy="pending">
   <header class="inventory-page-heading"><div><h1>Inventario</h1><p>Resumen de existencias de {{ session.sucursal.nombre }}.</p></div><div class="inventory-heading-actions inventory-top-actions"><button class="inventory-secondary-button inventory-refresh-button" :disabled="pending" @click="updateAll"><IconoAplicacion name="refresh" />Actualizar</button><button v-if="canReceive" class="inventory-primary-button" @click="openEntry()"><IconoAplicacion name="plus" />Ingresar inventario</button><button class="inventory-secondary-button" @click="lowDialog.showModal()"><IconoAplicacion name="minus" />Dar de baja inventario</button></div></header>
   <p v-if="pending" role="status" class="management-feedback">Consultando inventario…</p><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <template v-if="data">
    <section class="inventory-stat-grid" aria-label="Indicadores de inventario de la sucursal"><article v-for="m in metrics" :key="m.name" class="inventory-stat-card" role="button" tabindex="0" @click="statusList.open(m.state)" @keydown.enter="statusList.open(m.state)" @keydown.space.prevent="statusList.open(m.state)"><span :class="['inventory-stat-icon',m.tone]"><IconoAplicacion name="box" /></span><div><h2>{{ m.name }}</h2><strong>{{ m.value }} <span class="inventory-items-label">ítems</span></strong></div></article></section>
    <p v-if="data.summary.sin_minimo" class="inventory-preview-note">{{ data.summary.sin_minimo }} insumos con saldo disponible no tienen mínimo definido; no se clasifican como normales ni bajos.</p><section class="inventory-storage-panel"><header class="inventory-storage-heading"><IconoAplicacion name="fridge" /><div><h2>Ubicaciones de almacenamiento</h2><p>Insumos y disponibilidad por zona.</p></div><button v-if="canManageLocations" class="inventory-secondary-button" @click="locationManager.open()"><IconoAplicacion name="settings" />Gestionar ubicaciones</button></header>
     <div v-if="locations.length" class="inventory-location-grid">
      <article v-for="location in visibleLocations" :key="location.id" class="inventory-location-card"><header><span :class="['inventory-location-icon',location.tone]"><IconoAplicacion :name="location.icon" /></span><div class="inventory-location-heading-copy"><h3>{{ location.name }}</h3><p>{{ location.total }} insumos en esta ubicación</p></div><span class="inventory-active-tag">Activo</span></header><h4>Insumos con stock normal</h4><div class="inventory-capacity-row"><div class="inventory-capacity-bar" role="progressbar" :aria-label="`Productos con stock normal en ${location.name}`" :aria-valuenow="location.percent" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`${location.normal} de ${location.total} productos con stock normal`"><span :class="location.tone" :style="{width:location.percent+'%'}" /></div><strong>{{ location.percent }}%</strong></div><p class="inventory-capacity-description">{{ location.normal }} de {{ location.total }} insumos. No representa capacidad física.<span v-if="location.sin_minimo"> {{ location.sin_minimo }} sin mínimo definido.</span></p><div class="inventory-location-totals"><button @click="statusList.open('normal',location.id)"><span>Stock normal</span><strong>{{ location.normal }}</strong></button><button @click="statusList.open('bajo',location.id)"><span>Stock bajo</span><strong class="inventory-amber-text">{{ location.bajo }}</strong></button><button @click="statusList.open('sin_stock',location.id)"><span>Sin stock</span><strong class="inventory-red-text">{{ location.sin_stock }}</strong></button></div><footer class="inventory-zone-actions"><NuxtLink class="inventory-secondary-button inventory-location-details" :to="`/inventario/ubicaciones/${location.id}`" :aria-label="`Ver detalles de ${location.name}`">Ver detalles</NuxtLink><button v-if="canReceive" class="inventory-outline-button" :aria-label="`Ingresar inventario en ${location.name}`" @click="openEntry(location.id)">Ingresar inventario</button><NuxtLink class="inventory-secondary-button" :to="{path:'/inventario/descontar',query:{ubicacion:location.id}}" :aria-label="`Descontar inventario de ${location.name}`">Descontar inventario</NuxtLink></footer></article>
     </div><div v-else class="inventory-empty"><IconoAplicacion name="search" /><h3>{{ allLocations.length?'No encontramos ubicaciones o insumos':'No hay ubicaciones de inventario en esta sucursal' }}</h3><button v-if="search" class="text-button" @click="search=''">Limpiar búsqueda</button></div>
     <nav v-if="locationPages>1" class="inventory-history-pagination inventory-location-pagination" aria-label="Paginación de ubicaciones"><span>{{ locations.length }} ubicaciones · Página {{ locationPage }} de {{ locationPages }}</span><button class="inventory-secondary-button" :disabled="locationPage===1" @click="locationPage--">Anterior</button><button class="inventory-secondary-button" :disabled="locationPage>=locationPages" @click="locationPage++">Siguiente</button></nav>
     <p class="inventory-preview-note">Disponible: saldo menos reservado, excluyendo lotes bloqueados o vencidos. No se suman cantidades de unidades diferentes.</p>
    </section>
   </template>
   <section class="inventory-storage-panel inventory-history-panel"><header class="inventory-storage-heading"><div><h2>Últimos inventarios ingresados</h2><p>Recepciones más recientes de esta sucursal · 10 por página.</p></div><label class="inventory-history-search"><input aria-label="Buscar folio, responsable, ubicación" v-model="historySearch" type="search" placeholder="Buscar folio, responsable, ubicación…" /></label></header>
    <p v-if="historyPending" role="status">Consultando historial…</p><p v-else-if="historyError" role="alert">{{ historyError }} <button class="inventory-secondary-button" @click="refreshHistory">Reintentar</button></p>
    <div v-else class="management-table inventory-history-table"><table><thead><tr><th>Recepción</th><th>Fecha y hora</th><th>Responsable</th><th>Ubicaciones</th><th>Productos</th><th>Total recibido</th><th>Estado</th></tr></thead><tbody><tr v-for="r in visibleReceipts" :key="r.id"><td data-label="Recepción">{{ r.codigo }}<small v-if="r.documento_proveedor">{{ r.documento_proveedor }}</small></td><td data-label="Fecha y hora">{{ receiptDate(r.recibido_en) }}</td><td data-label="Responsable">{{ r.responsable }}</td><td data-label="Ubicaciones">{{ r.ubicaciones||'Sin detalle' }}</td><td data-label="Productos">{{ r.productos }}</td><td data-label="Total recibido">{{ money(r.total) }}</td><td data-label="Estado"><span class="management-tag">{{ {confirmada:'Confirmada',borrador:'Borrador',cancelada:'Cancelada'}[r.estado]||r.estado }}</span></td></tr></tbody></table><p v-if="!recentReceipts.length" class="inventory-preview-note">{{ historySearch?'No hay coincidencias.':'Todavía no hay recepciones registradas en esta sucursal.' }}</p></div>
    <nav class="inventory-history-pagination" aria-label="Paginación del historial"><span>{{ recentReceipts.length }} recepciones · Página {{ historyPage }} de {{ historyPages }}</span><button class="inventory-secondary-button" :disabled="historyPage===1" @click="historyPage--">Anterior</button><button class="inventory-secondary-button" :disabled="historyPage>=historyPages" @click="historyPage++">Siguiente</button></nav>
   </section>
  </main>
  <GestionUbicacionesInventario v-if="canManageLocations" ref="locationManager" @changed="updateAll" />
  <ListadoEstadoInventario ref="statusList" :locations="allLocations" />
  <dialog ref="entryDialog" class="inventory-entry-modal" aria-label="Ingresar inventario" @cancel.prevent="closeEntry"><header class="inventory-modal-heading"><span>Ingreso de inventario</span><button type="button" class="inventory-secondary-button" :disabled="entryBusy" aria-label="Cerrar ingreso" @click="closeEntry"><IconoAplicacion name="close" />Cerrar</button></header><IngresoInventarioTabla v-if="entryMounted" :key="entryKey" embedded :location-id="entryLocation" @registered="registered" @draft="entrySaved=false" @busy="entryBusy=$event" /></dialog>
  <dialog ref="lowDialog" class="inventory-small-dialog" aria-labelledby="low-title"><header class="inventory-dialog-heading"><h2 id="low-title">Dar de baja inventario</h2><button class="dialog-close" aria-label="Cerrar baja" @click="lowDialog.close()"><IconoAplicacion name="close" /></button></header><p>Selecciona la ubicación para preparar la solicitud de baja.</p><label class="flow-field">Ubicación<select v-model="lowLocation"><option value="">Selecciona…</option><option v-for="l in allLocations" :key="l.id" :value="l.id">{{ l.name }}</option></select></label><p class="inventory-preview-note">Vista previa: no aplica bajas ni modifica saldos. Todo ajuste requiere aprobación de un supervisor distinto del solicitante.</p><NuxtLink v-if="lowLocation" class="inventory-primary-button" :to="{path:'/inventario/descontar',query:{ubicacion:lowLocation}}">Preparar solicitud</NuxtLink></dialog>
  <dialog ref="locationsDialog" class="inventory-small-dialog" aria-labelledby="locations-title"><header class="inventory-dialog-heading"><div><h2 id="locations-title">Ubicaciones de almacenamiento</h2><p>Ubicaciones activas de tu sucursal.</p></div><button class="dialog-close" aria-label="Cerrar ubicaciones" @click="locationsDialog.close()"><IconoAplicacion name="close" /></button></header><div class="inventory-location-list"><div v-for="l in allLocations" :key="l.id"><IconoAplicacion :name="l.icon" /><strong>{{ l.name }}</strong><span class="inventory-active-tag">Activo</span></div></div><p class="inventory-preview-note">Consulta de solo lectura. La edición de ubicaciones y la capacidad física siguen pendientes.</p><button class="inventory-secondary-button" @click="locationsDialog.close()">Cerrar</button></dialog>
 </EstructuraSistema>
</template>
