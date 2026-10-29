<script setup>
import {tablesPreview,tableStatusLabels} from '~/data/tablesPreview'
definePageMeta({middleware:['auth','order-preview']})
useHead({title:'Mesas | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {channel,step,details}=useOrderPreview()
const search=ref('')
const status=ref('all')
const actionsDialog=ref(null)
const openingOrder=ref(false)
const filters=[{id:'all',label:'Todas'},{id:'available',label:'Disponibles'},{id:'occupied',label:'Ocupadas'},{id:'reserved',label:'Reservadas'}]
const counts=computed(()=>Object.fromEntries(filters.map(f=>[f.id,f.id==='all'?tablesPreview.length:tablesPreview.filter(t=>t.status===f.id).length])))
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const tables=computed(()=>tablesPreview.filter(table=>(status.value==='all'||table.status===status.value)&&normalize(`${table.name} ${tableStatusLabels[table.status]}`).includes(normalize(search.value.trim()))))
function showTable(table){actionsDialog.value.open(table)}
function reset(){status.value='all';search.value=''}
async function prepareOrder({table,people}){
  if(table.status!=='available'||openingOrder.value)return
  openingOrder.value=true
  try{
    channel.value='local';details.value.local.tableId=table.id;details.value.local.people=people;step.value=1
    await navigateTo('/pedidos/nuevo?tipo=local')
  }finally{openingOrder.value=false}
}
</script>
<template>
  <EstructuraSistema v-if="session" v-model:search="search" view="mesas" search-placeholder="Buscar mesa…" search-label="Buscar mesa por número o estado">
    <main class="tables-main">
      <header class="tables-page-heading"><div><h1>Mesas</h1><p>Selecciona una mesa para ver su pedido o crear uno nuevo.</p></div><NuxtLink to="/pedidos/nuevo?tipo=local" class="tables-new-order"><IconoAplicacion name="plus" />Nuevo pedido</NuxtLink></header>
      <section class="table-filter-panel" aria-label="Filtrar mesas por estado"><div class="table-filters" role="group" aria-label="Estado de las mesas"><button v-for="filter in filters" :key="filter.id" :class="[filter.id,{active:status===filter.id}]" :aria-pressed="status===filter.id" @click="status=filter.id"><span v-if="filter.id!=='all'" class="table-state-dot" :class="filter.id" />{{ filter.label }}<span class="table-filter-count">{{ counts[filter.id] }}</span></button></div></section>
      <section class="tables-floor-panel" aria-label="Distribución de mesas de ejemplo">
        <div v-if="tables.length" class="tables-floor-grid"><button v-for="table in tables" :key="table.id" :class="['floor-table-card',table.status]" :aria-label="`${table.name}, ${tableStatusLabels[table.status]}`" @click="showTable(table)"><span class="floor-table-badge-space"><span v-if="table.status==='occupied'" class="floor-table-time" title="Tiempo ilustrativo del prototipo"><IconoAplicacion name="clock" />{{ table.elapsed }}</span><span v-else-if="table.status==='reserved'" class="floor-table-time" title="Hora ilustrativa de reserva"><IconoAplicacion name="calendar" />{{ table.reservation }}</span></span><IconoMesaPlano :number="table.id" /><span class="floor-table-status"><i class="table-state-dot" :class="table.status" />{{ tableStatusLabels[table.status] }}</span></button></div>
        <div v-else class="tables-empty"><IconoAplicacion name="search" /><h2>No encontramos mesas</h2><p>Prueba otro número o estado.</p><button class="text-button" @click="reset">Mostrar todas</button></div>
        <p class="tables-preview-caption"><span class="preview-badge">Vista previa</span>Distribución, estados, tiempos y reservas de ejemplo. No se modifican mesas reales.</p>
      </section>
    </main>
    <DialogoAccionesMesa ref="actionsDialog" @prepare="prepareOrder" />
  </EstructuraSistema>
</template>
