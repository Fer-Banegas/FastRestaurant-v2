<script setup>
import {downloadInventoryBlob} from '~/utils/inventoryReport'

const props=defineProps({kind:{type:String,required:true}})
const {session}=useAuth()
const {canViewCashier,canReadInventory}=usePermissions()
const supplies=computed(()=>props.kind==='supplies')
const allowed=computed(()=>supplies.value ? canReadInventory.value : canViewCashier.value)
const title=computed(()=>supplies.value ? 'Reporte de insumos' : 'Reporte financiero')
const zone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const today=new Intl.DateTimeFormat('en-CA',{timeZone:zone.value,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const previousMonthEnd=new Date(Date.parse(today.slice(0,8)+'01')-86400000).toISOString().slice(0,10)
const previousMonthStart=previousMonthEnd.slice(0,8)+'01'
const search=ref(''),category=ref(''),from=ref(previousMonthStart),to=ref(previousMonthEnd)
function showPreviousMonth(){
 from.value=previousMonthStart
 to.value=previousMonthEnd
}
const group=ref('Diario'),movement=ref('Ambos'),unit=ref(''),all=ref(false)
const valid=computed(()=>Boolean(from.value && to.value && from.value<=to.value && Date.parse(to.value)-Date.parse(from.value)<=365*86400000))
const reportPath=computed(()=>supplies.value ? '/api/reportes/insumos' : '/api/reportes/financiero')
const {data,pending,error,refresh,clear}=useFetch(reportPath,{
 server:false,immediate:false,watch:false,
 query:computed(()=>({desde:from.value,hasta:to.value})),
})
watch([from,to,allowed,()=>session.value?.sucursal.nombre,()=>session.value?.empresa,()=>session.value?.usuario.identificador],()=>{
 clear()
 if(import.meta.client && valid.value && allowed.value) void refresh()
},{immediate:true})
onBeforeUnmount(clear)
const report=computed(()=>valid.value && allowed.value && !pending.value && !error.value ? data.value : null)
const number=value=>Number(value).toLocaleString('en-US',{maximumFractionDigits:6})
const money=value=>value==null ? '—' : 'L '+Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const time=value=>new Intl.DateTimeFormat('es-HN',{timeZone:zone.value,timeStyle:'short'}).format(new Date(value))
const paymentDate=new Intl.DateTimeFormat('es-HN',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'})
const channels={local:'En restaurante',delivery:'Delivery',pickup:'Para llevar'}
const palette=['#4e88ff','#35c598','#ffc438','#b181f4']
const matches=text=>text.toLowerCase().includes(search.value.trim().toLowerCase())
const sales=computed(()=>(report.value?.cobros ?? []).filter(r=>matches(r.codigo+' '+channels[r.tipo])))
const supplyData=computed(()=>report.value?.rows ?? [])
const rows=computed(()=>supplyData.value.filter(r=>(!category.value || r.category===category.value)&&matches(r.codigo+' '+r.name+' '+r.category)))
const stocked=computed(()=>supplyData.value.filter(r=>Number(r.stock)>0))
const value=computed(()=>stocked.value.some(r=>r.value===null) ? null : stocked.value.reduce((sum,r)=>sum+Number(r.value),0))
const metrics=computed(()=>supplies.value?[
 ['Insumos con saldo',number(stocked.value.length),'Existencias actuales','box','green'],
 ['Valor de inventario',money(value.value),value.value===null?'Hay lotes sin costo registrado':'Valor de las existencias actuales','box','blue'],
 ['Insumos con stock bajo',number(stocked.value.filter(r=>r.low).length),'Con stock bajo en alguna ubicación','warning','amber'],
 ['Consumo del período','Por unidad','Según los movimientos registrados','trend','red'],
]:[
 ['Ventas cobradas',money(report.value?.total),'Principal cobrado, sin propinas','money','green'],
 ['Cobros registrados',number(report.value?.pagos ?? 0),'En el período seleccionado','chart','blue'],
 ['Ticket promedio',money(report.value?.promedio),'Principal promedio por pago','trend','amber'],
 ['Pedidos con cobros',number(report.value?.pedidos ?? 0),'Pedidos distintos con pagos registrados','receipt','red'],
])
const financialBuckets=computed(()=>{
 const buckets=new Map()
 for(const r of report.value?.diario ?? []){
  const day=group.value==='Diario'?r.dia:r.semana
  buckets.set(day,(buckets.get(day) ?? 0)+Number(r.total))
 }
 return buckets
})
const labels=computed(()=>[...financialBuckets.value.keys()])
const financialSeries=computed(()=>[{name:'Ventas cobradas',color:palette[0],values:[...financialBuckets.value.values()]}])
const chartMaximum=series=>Math.max(1,...series.flatMap(r=>r.values))*1.15
const channelRows=computed(()=>(report.value?.canales ?? []).map((row,i)=>({...row,color:palette[i],percent:100*Number(row.total)/Number(report.value.total)})))
const channelGradient=computed(()=>{
 let start=0
 const stops=channelRows.value.map(row=>{
  const next=start+row.percent
  const stop=row.color+' '+start+'% '+next+'%'
  start=next
  return stop
 })
 return 'conic-gradient('+stops.join(',')+')'
})
const units=computed(()=>[...new Set(supplyData.value.map(r=>r.unit))].sort())
const consumptionUnits=computed(()=>[...new Set(rows.value.filter(row=>Number(row.consumption)>0).map(row=>row.unit))].sort())
watch(units, options=>{
 if(options.length && !options.includes(unit.value))unit.value=consumptionUnits.value[0] ?? options[0]
},{immediate:true})
const unitRows=computed(()=>rows.value.filter(r=>r.unit===unit.value))
const categories=computed(()=>[...new Set(unitRows.value.filter(r=>Number(r.consumption)>0).map(r=>r.category))])
const consumption=computed(()=>categories.value.map(c=>unitRows.value.filter(r=>r.category===c).reduce((n,r)=>n+Number(r.consumption),0)))
const movementRows=computed(()=>unitRows.value.filter(r=>Number(r.entries)+Number(r.exits)>0)
 .sort((a,b)=>(Number(b.entries)+Number(b.exits))-(Number(a.entries)+Number(a.exits))).slice(0,10))
const top=computed(()=>unitRows.value.filter(r=>Number(r.consumption)>0).sort((a,b)=>b.consumption-a.consumption).slice(0,5))
function stockStatus(r){
 if(Number(r.stock)===0 || Number(r.available)===0)return 'Sin stock disponible'
 return r.low?'Stock bajo':'Con stock'
}
const exportError=ref('')
function exportCsv(){
 if(!report.value)return
 exportError.value=''
 const data=supplies.value
  ? [['Código','Insumo','Categoría','Unidad','Stock actual','Consumo','Entradas','Salidas','Costo unitario','Valor en inventario'],...rows.value.map(r=>[r.codigo,r.name,r.category,r.unit,r.stock,r.consumption,r.entries,r.exits,r.cost,r.value])]
  : [['Fecha','Hora','Pedido','Canal','Principal (L)'],...sales.value.map(r=>[r.fecha,time(r.pagadoEn),r.codigo,channels[r.tipo],r.total])]
 const escape=v=>'"'+String(v ?? '').replace(/^([=+@-]|\s+[=+@-])/,match=>"'"+match).replaceAll('"','""')+'"'
 try{downloadInventoryBlob(new Blob(['\uFEFF'+data.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`reporte-${props.kind}-${from.value}-${to.value}.csv`)}
 catch{exportError.value='No se pudo descargar el archivo.'}
}
const {page:salesPage,pages:salesPages,visible:salesRows}=usePagedList(()=>all.value?sales.value:sales.value.slice(0,3),10,[all,search,from,to])
const {page:supplyPage,pages:supplyPages,visible:supplyRows}=usePagedList(rows,10,[category,search,from,to])
</script>
<template><EstructuraSistema v-if="session" v-model:search="search" view="reportes" search-label="Buscar en el reporte" search-placeholder="Buscar pedido, canal o insumo…"><main class="management-main"><header class="management-heading"><div><h1>{{ title }}</h1><p>{{ supplies?'Analiza el consumo, stock y movimientos de tus insumos.':'Consulta los cobros registrados de tu sucursal.' }}</p></div><div class="management-controls"><label>Desde<input v-model="from" type="date" aria-label="Fecha inicial"></label><label>Hasta<input v-model="to" type="date" aria-label="Fecha final"></label><button class="inventory-outline-button" :disabled="!report" @click="exportCsv"><IconoAplicacion name="download" />Exportar CSV</button></div></header><p v-if="!valid" role="alert" class="inventory-validation-banner">Selecciona un intervalo válido de hasta 366 días.</p><p v-else-if="pending" role="status">Consultando el reporte…</p><p v-else-if="error" role="alert">No se pudo consultar el reporte. <button type="button" class="inventory-secondary-button" @click="refresh()">Reintentar</button></p><p v-if="exportError" role="alert">{{ exportError }}</p>
<p v-if="!supplies && report && !report.pagos && (from!==previousMonthStart || to!==previousMonthEnd)" class="management-notice">
 No hay cobros en las fechas seleccionadas.
 <button type="button" class="inventory-secondary-button" @click="showPreviousMonth">Ver mes anterior</button>
</p>
<!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
<section class="report-metrics"><article v-for="m in metrics" :key="m[0]" class="management-panel"><span :class="['report-metric-icon',m[4]]"><IconoAplicacion :name="m[3]" /></span><div><h2>{{ m[0] }}</h2><strong>{{ report?m[1]:'—' }}</strong><p>{{ m[2] }}</p></div></article></section>
<!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
<template v-if="!supplies">
 <div class="report-charts financial-charts">
  <section class="management-panel">
   <header><h2>Ventas cobradas</h2><select v-model="group" aria-label="Agrupar ventas"><option>Diario</option><option>Semanal</option></select></header>
   <GraficoBarras v-if="labels.length" :series="financialSeries" :labels="labels" :maximum="chartMaximum(financialSeries)" />
   <p v-else class="management-empty">Sin cobros para este intervalo.</p>
  </section>
  <section class="management-panel">
   <header><h2>Distribución de ingresos</h2><span class="muted">Por canal</span></header>
   <div v-if="channelRows.length" class="report-distribution">
    <div class="report-donut" :style="{background:channelGradient}"><span><strong>{{ money(report.total) }}</strong><small>Ventas cobradas</small></span></div>
    <ul><li v-for="item in channelRows" :key="item.tipo"><i :style="{background:item.color}" /><span>{{ channels[item.tipo] }}</span><strong>{{ money(item.total) }}</strong><small>{{ number(item.percent) }}%</small></li></ul>
   </div>
   <p v-else class="management-empty">Sin cobros para este intervalo.</p>
  </section>
 </div>
 <section class="management-panel inventory-list-panel report-table-panel" aria-labelledby="report-payments-title">
  <header>
   <h2 id="report-payments-title" class="inventory-list-title">{{ all?'Cobros del período':'Últimos cobros' }}</h2>
   <button v-if="sales.length > 3" type="button" class="inventory-secondary-button" @click="all=!all">{{ all?'Mostrar recientes':'Ver todos' }}</button>
  </header>
  <div class="report-table-scroll report-payments-scroll" role="region" aria-labelledby="report-payments-title" tabindex="0">
   <table class="inventory-list-table inventory-list-red-header">
    <thead><tr>
     <th scope="col">Fecha</th><th scope="col">Hora</th><th scope="col">Pedido</th><th scope="col">Canal</th>
     <th scope="col" class="report-amount">Principal</th>
    </tr></thead>
    <tbody v-preserve-table-scroll="salesPage">
     <tr v-for="r in salesRows" :key="r.id">
      <td><time :datetime="r.fecha">{{ paymentDate.format(new Date(r.fecha)) }}</time></td>
      <td><time :datetime="r.pagadoEn">{{ time(r.pagadoEn) }}</time></td>
      <td><strong>{{ r.codigo }}</strong></td>
      <td>{{ channels[r.tipo] }}</td>
      <td class="report-amount"><strong>{{ money(r.total) }}</strong></td>
     </tr>
    </tbody>
   </table>
  </div>
  <p v-if="report && !sales.length" class="management-empty">Sin cobros para estos filtros.</p>
  <PaginacionSistema v-if="salesPages>1" v-model="salesPage" :pages="salesPages" label="Paginación de cobros" />
 </section>
</template>
<template v-else><div class="report-unit-control"><label>Unidad de los gráficos <select v-model="unit"><option v-for="code in units" :key="code" :value="code">{{ code }}</option></select></label><small v-if="report && consumptionUnits.length && !consumptionUnits.includes(unit)">Consumo registrado en {{ consumptionUnits.join(', ') }}.</small><small v-else>No se suman unidades incompatibles.</small></div><div class="report-charts supply-charts"><section class="management-panel"><header><h2>Consumo por categoría</h2><span>{{ unit }}</span></header><GraficoBarras v-if="consumption.some(Boolean)" :labels="categories" :series="[{name:'Consumo',color:'#ff5269',values:consumption}]" :maximum="Math.max(50,...consumption)*1.2" :unit="unit" /><p v-else class="management-empty">Sin consumo registrado para esta unidad y período.</p></section><section class="management-panel"><header><h2>Movimientos de inventario</h2><select v-model="movement" aria-label="Tipo de movimiento"><option>Ambos</option><option>Entradas</option><option>Salidas</option></select></header><GraficoBarras v-if="movementRows.length" :labels="movementRows.map(r=>r.name)" :series="[{name:'Entradas',color:'#35c598',values:movementRows.map(r=>movement==='Salidas'?0:r.entries)},{name:'Salidas',color:'#ff5269',values:movementRows.map(r=>movement==='Entradas'?0:r.exits)}]" :maximum="Math.max(1,...movementRows.flatMap(r=>[Number(r.entries),Number(r.exits)]))*1.15" :unit="unit" /><p v-else class="management-empty">Sin movimientos para estos filtros.</p><p v-if="movementRows.length" class="muted">Hasta 10 insumos con más movimiento.</p></section><section class="management-panel"><header><h2>Insumos más consumidos</h2><span>Top 5 · {{ unit }}</span></header><div v-for="(r,i) in top" :key="r.id" class="report-ranking"><span>{{ r.name }}</span><div><i :style="{width:`${r.consumption/top[0].consumption*100}%`,background:['#ff5269','#4e88ff','#ffc438','#35c598','#b181f4'][i]}" /></div><strong>{{ number(r.consumption) }} {{ r.unit }}</strong></div><p v-if="!top.length" class="management-empty">Sin consumo registrado para esta unidad y período.</p></section></div><section class="management-panel inventory-list-panel report-table-panel" aria-labelledby="report-supply-title">
 <header>
  <h2 id="report-supply-title" class="inventory-list-title">Detalle de consumo de insumos</h2>
  <label class="management-filter">Categoría
   <select v-model="category">
    <option value="">Todas las categorías</option>
    <option v-for="c in [...new Set(supplyData.map(r=>r.category))]" :key="c">{{ c }}</option>
   </select>
  </label>
 </header>
 <div class="report-table-scroll report-supply-scroll" role="region" aria-labelledby="report-supply-title" tabindex="0">
  <table class="inventory-list-table inventory-list-red-header">
   <thead><tr>
    <th scope="col">Insumo</th><th scope="col">Categoría</th><th scope="col">Unidad</th>
    <th scope="col">Stock actual</th><th scope="col">Consumo del período</th>
    <th scope="col">Entradas</th><th scope="col">Salidas</th>
    <th scope="col">Costo unitario</th><th scope="col">Valor estimado</th><th scope="col">Estado</th>
   </tr></thead>
   <tbody v-preserve-table-scroll="supplyPage">
    <tr v-for="r in supplyRows" :key="r.id">
     <td><strong>{{ r.name }}</strong></td><td>{{ r.category }}</td><td>{{ r.unit }}</td>
     <td><strong>{{ number(r.stock) }}</strong></td><td>{{ number(r.consumption) }}</td>
     <td>{{ number(r.entries) }}</td><td>{{ number(r.exits) }}</td>
     <td>{{ money(r.cost) }}</td><td><strong>{{ money(r.value) }}</strong></td>
     <td><span :class="['management-tag',{low:r.low || Number(r.available)<=0}]">{{ stockStatus(r) }}</span></td>
    </tr>
   </tbody>
  </table>
 </div>
 <p v-if="report && !rows.length" class="management-empty">Sin insumos para estos filtros.</p>
 <PaginacionSistema v-if="supplyPages>1" v-model="supplyPage" :pages="supplyPages" label="Paginación de consumo de insumos" />
</section>
</template></main></EstructuraSistema></template>

<style scoped>
.report-table-panel { min-width:0; color:var(--text-primary, inherit); }
.report-table-panel > header { flex-wrap:wrap; gap:12px; }
.report-table-panel .inventory-list-title { margin:0; }
.report-table-scroll {
 max-width:100%;
 overflow-x:auto;
 overscroll-behavior-inline:contain;
}
.report-table-scroll .inventory-list-table { table-layout:auto; }
.report-supply-scroll .inventory-list-table { min-width:960px; }
.report-table-scroll :is(th,td) {
 padding:10px clamp(8px, 0.8vw, 14px);
 vertical-align:middle;
}
.report-table-scroll th,
.report-payments-scroll td,
.report-supply-scroll td:nth-child(n+3) {
 white-space:nowrap;
 overflow-wrap:normal;
}
.report-payments-scroll .report-amount,
.report-supply-scroll :is(th,td):nth-child(n+4):nth-child(-n+9) {
 text-align:end;
 font-variant-numeric:tabular-nums;
}
</style>
