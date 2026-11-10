<script setup>
import AvisoStockMinimo from '~/components/inventario/AvisoStockMinimo.vue'
import ListadoEstadoInventario from '~/components/inventario/ListadoEstadoInventario.vue'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
import {inventoryProductPresentation} from '~/utils/inventoryProductPresentation'
definePageMeta({middleware:['auth','inventory-read'],scrollToTop:(to,from)=>!(from.path==='/inventario/insumos' && from.query.editar)})
const route=useRoute()
const supplyReturn=useState('supply-edit-return',()=>null)
const {session}=useAuth()
const locationManager=ref(null)
const canManageLocation=computed(()=>session.value?.permisos.includes('inventario.ubicaciones.gestionar'))
const {data,pending,error,refresh}=useInventoryRead(()=>`/api/inventario/ubicaciones/${encodeURIComponent(route.params.id)}`)
const statusList=ref(null)
const canEdit=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
const productPanel=ref(null)
async function filterState(state){clear();availability.value=state;await nextTick();productPanel.value?.scrollIntoView({behavior:'smooth',block:'start'})}
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const {data:expiry,pending:expiryPending,error:expiryError,refresh:refreshExpiry}=useInventoryRead('/api/inventario/insumos/vencimientos')
const expiringLots=computed(()=>(expiry.value?.lots||[]).filter(lot=>lot.ubicacion_id===route.params.id))
const expiryDialog=ref(null)
function openExpiry(){
 expiryDialog.value.showModal()
 refreshExpiry({preserveData:true})
}
async function updateLocation(){
 if(pending.value)return
 await Promise.all([refresh({preserveData:true}),refreshExpiry({preserveData:true})])
}
const metrics=computed(()=>[
 {name:'Stock normal',value:location.value?.normal,icon:'stock-check',tone:'green',state:'normal'},
 {name:'Stock bajo',value:location.value?.bajo,icon:'stock-low',tone:'amber',state:'bajo'},
 {name:'Sin stock',value:location.value?.sin_stock,icon:'stock-empty',tone:'red',state:'sin_stock'}
])
const location=computed(()=>data.value?inventoryLocationPresentation(data.value.location):null)
useHead({title:()=>`${location.value?.name||'Detalle de ubicación'} | Inventario`})
const search=ref(''),category=ref(''),availability=ref('')
const sortKey=ref('nombreVisible'),sortDirection=ref('asc')
const restore=supplyReturn.value?.returning&&supplyReturn.value.path===route.fullPath?supplyReturn.value:null
if(restore?.snapshot)data.value=restore.snapshot
if(restore){search.value=restore.search;category.value=restore.category;availability.value=restore.availability;sortKey.value=restore.sortKey;sortDirection.value=restore.sortDirection}
function rememberSupplyOrigin(){supplyReturn.value={path:route.fullPath,locationId:route.params.id,rows:filtered.value.map(p=>p.id),search:search.value,category:category.value,availability:availability.value,sortKey:sortKey.value,sortDirection:sortDirection.value,scrollY:window.scrollY,returning:false}}

const columns=[['codigo','Código'],['nombreVisible','Nombre'],['unidadVisible','Peso / presentación'],['categoria','Categoría'],['fisico','Inventario actual'],['costo_unitario','Costo unitario'],['valor_inventario','Valor en inventario'],['minimo','Stock mínimo'],['ultima_edicion','Última edición'],['estado','Estado']].map(([key,label])=>({key,label}))
const productColumnWidths=[8,13,9,8,10,15,11,8,9,9]
const numericFields=new Set(['fisico','costo_unitario','valor_inventario','minimo'])
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
function compareDecimal(a,b){const parts=v=>{const [whole,fraction='']=String(v).split('.');return BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0').slice(0,6))};const x=parts(a),y=parts(b);return x<y?-1:x>y?1:0}
function toggleSort(key){sortDirection.value=sortKey.value===key&&sortDirection.value==='asc'?'desc':'asc';sortKey.value=key}
const sorted=computed(()=>[...filtered.value].sort((a,b)=>{const key=sortKey.value,x=a[key],y=b[key];if(x==null||y==null)return x==null?(y==null?0:1):-1;const order=numericFields.has(key)?compareDecimal(x,y):collator.compare(key==='estado'?stateLabel[x]:x,key==='estado'?stateLabel[y]:y);return order*(sortDirection.value==='asc'?1:-1)||collator.compare(a.codigo,b.codigo)}))
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const products=computed(()=>(data.value?.products??[]).map(inventoryProductPresentation))
const categories=computed(()=>[...new Set(products.value.map(p=>p.categoria))])
const filtered=shallowRef([]),filtering=ref(false)
let filterVersion=0
watch([products,search,category,availability],async(_value,_old,onCleanup)=>{
 const version=++filterVersion;let cancelled=false;onCleanup(()=>{cancelled=true})
 filtering.value=true
 await nextTick()
 await new Promise(resolve=>setTimeout(resolve,0))
 const terms=normalize(search.value.trim()).split(/\s+/).filter(Boolean),result=[]
 for(let i=0;i<products.value.length;i++){
  const p=products.value[i]
  const text=normalize([p.codigo,p.nombreVisible,p.unidadVisible,p.categoria,quantity(p,p.fisicoVisible),money(p.costo_unitario),p.costo_unitario,money(p.valor_inventario),p.valor_inventario,p.minimoVisible,edited(p.ultima_edicion),stateLabel[p.estado]].join(' '))
  if((!category.value||p.categoria===category.value)&&(!availability.value||p.estado===availability.value)&&terms.every(term=>text.includes(term)))result.push(p)
  if(i%300===299){await new Promise(resolve=>setTimeout(resolve,0));if(cancelled)return}
 }
 if(!cancelled&&version===filterVersion){filtered.value=result;filtering.value=false}
},{immediate:false})
onMounted(async()=>{
 filtered.value=restore?products.value.filter(p=>restore.rows.includes(p.id)):products.value
 if(restore){
  await nextTick()
  window.scrollTo({top:restore.scrollY,behavior:'instant'})
  supplyReturn.value=null
 }
})
const money=value=>value==null?'Sin costo definido':new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL',minimumFractionDigits:2,maximumFractionDigits:2}).format(value)
const quantity=(p,value)=>`${value} ${p.etiquetaCantidad||(p.esConteo?'porciones':p.unidadVisible)}`
const costUnit=p=>({CAJA:'caja',BOTE:'bote',SACO:'saco',ARROBA:'arroba',PORCION:'porción',KG:'kg',G:'g',OZ:'oz',LB:'lb',UNIDAD:'unidad',L:'litro'}[p.unidad.toUpperCase()]||p.unidad)
const edited=value=>value?new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:'America/Tegucigalpa'}).format(new Date(value)):'Sin fecha registrada'
const stateLabel={normal:'Normal',bajo:'Stock bajo',sin_stock:'Sin stock',sin_minimo:'Sin Stock Minimo'}
watch(()=>route.params.id,clear)
function clear(){search.value='';category.value='';availability.value='';sortKey.value='nombreVisible';sortDirection.value='asc'}
</script>
<template>
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-label="Buscar insumos en esta ubicación" search-placeholder="Buscar insumo, código o categoría…">
  <main class="inventory-main inventory-zone-main" :aria-busy="pending"><header class="inventory-page-heading">
   <div><div class="zone-title-row"><h1>{{ location?.name||'Detalle de ubicación' }}</h1>
    <button type="button" class="inventory-secondary-button zone-refresh" :disabled="pending" :aria-busy="pending" aria-label="Actualizar inventario de la ubicación" @click="updateLocation"><IconoAplicacion name="refresh" :class="{'is-refreshing':pending}" /></button>
   <button v-if="canManageLocation&&location" type="button" class="inventory-secondary-button zone-refresh" aria-label="Editar datos de la ubicación" title="Editar ubicación" @click="locationManager.open(location.id)"><IconoAplicacion name="edit" /></button></div><p v-if="location">Modalidad de almacenamiento: {{ {bruto:'En bruto',porcionado:'Porcionado',mixto:'Híbrida'}[location.modalidad_stock]||'Sin modalidad definida' }} · {{ location.total }} insumos en esta ubicación.</p><p v-else>Inventario de {{ session.sucursal.nombre }} por zona de almacenamiento.</p></div>
   <NuxtLink class="inventory-secondary-button" to="/inventario"><IconoAplicacion name="arrow" class="inventory-back-icon" />Volver al inventario</NuxtLink>
  </header>
   <div v-if="pending&&!data" class="inventory-white-grid"><div role="status" class="inventory-table-loading"><span class="inventory-loading-spinner" aria-hidden="true" />Cargando tabla de productos…</div></div><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <template v-if="location"><AvisoStockMinimo :key="location.id" :count="Number(location.sin_minimo||0)" interactive @filter="filterState('sin_minimo')" /><AvisoStockMinimo :count="Number(location.bajo||0)" state="bajo" interactive @filter="filterState('bajo')" /><section class="inventory-stat-grid zone-summary" aria-label="Resumen de stock de esta zona">
    <button v-for="metric in metrics" :key="metric.state" type="button" class="inventory-stat-card" @click="statusList.open(metric.state,location.id)">
     <span :class="['inventory-stat-icon',metric.tone]"><IconoAplicacion :name="metric.icon" /></span>
     <div><h2>{{ metric.name }}</h2><strong>{{ metric.value }} <span class="inventory-items-label">ítems</span></strong></div>
    </button>
    <button type="button" class="inventory-stat-card zone-expiry" @click="openExpiry">
     <span class="inventory-stat-icon amber"><IconoAplicacion name="clock" /></span>
     <div><h2>Productos a vencer</h2><strong>{{ expiry ? expiringLots.length : '—' }} <span class="inventory-items-label">ítems</span></strong></div>
    </button>
   </section>
    <section id="zone-products" ref="productPanel" class="inventory-storage-panel"><header class="inventory-storage-heading"><div><h2>Productos en {{ location.name }}</h2><p>Cantidades por producto, valoración estimada y disponibilidad de esta ubicación.</p></div>
     <div class="inventory-heading-actions zone-product-actions">
      <NuxtLink v-if="canReceive" class="inventory-primary-button" :to="{path:'/inventario/cargar-zona',query:{ubicacion:route.params.id}}"><IconoAplicacion name="inventory-in" />Ingresar inventario</NuxtLink>
      <NuxtLink class="inventory-secondary-button" :to="{path:'/inventario/descontar',query:{ubicacion:route.params.id}}"><IconoAplicacion name="inventory-out" />Rebajar inventario</NuxtLink>
     </div>
    </header><div class="inventory-zone-filters inventory-zone-toolbar"><label class="inventory-zone-search">Buscar<input v-model="search" type="search" placeholder="Buscar por código/nombre/cualquier campo…" aria-label="Buscar por código, nombre o cualquier campo de la tabla" /></label><label>Categoría<select v-model="category" aria-label="Categoría de insumos"><option value="">Todas las categorías</option><option v-for="c in categories" :key="c">{{ c }}</option></select></label><label>Estado<select v-model="availability" aria-label="Disponibilidad"><option value="">Todos</option><option value="normal">Stock normal</option><option value="bajo">Stock bajo</option><option value="sin_stock">Sin stock</option><option value="sin_minimo">Sin Stock Minimo</option></select></label><button class="inventory-secondary-button" @click="clear">Limpiar filtros</button></div>
     <div class="management-table inventory-zone-table inventory-white-grid receipt-grid" :aria-busy="filtering||pending"><div v-if="filtering" class="inventory-table-loading" role="status"><span class="inventory-loading-spinner" aria-hidden="true" />Filtrando productos…</div><table><colgroup><col v-for="(width,index) in productColumnWidths" :key="index" :style="{width:width+'%'}" /></colgroup><thead><tr><th v-for="column in columns" :key="column.key" :aria-sort="sortKey===column.key?(sortDirection==='asc'?'ascending':'descending'):'none'"><button class="inventory-sort-button" :aria-label="`Ordenar por ${column.label}`" @click="toggleSort(column.key)">{{ column.label }}<span aria-hidden="true">{{ sortKey===column.key?(sortDirection==='asc'?'↑':'↓'):'↕' }}</span></button></th></tr></thead><tbody><tr v-for="p in sorted" :key="p.id">
<td data-label="Código">{{ p.codigo }}</td><td data-label="Nombre">{{ p.nombreVisible }}</td><td data-label="Peso / presentación">{{ p.unidadVisible }}</td><td data-label="Categoría">{{ p.categoria }}</td>
<td class="zone-amount" data-label="Inventario actual"><strong>{{ quantity(p,p.fisicoVisible) }}</strong></td><td class="zone-cost" data-label="Costo unitario"><span>{{ money(p.costo_unitario) }}<span v-if="p.costo_unitario!=null"> por {{ costUnit(p) }}</span></span></td><td class="zone-amount" data-label="Valor en inventario"><strong>{{ money(p.valor_inventario) }}</strong><small v-if="p.sin_costo">Costo incompleto</small></td>
<td class="zone-amount" data-label="Stock mínimo"><NuxtLink v-if="p.minimo===null && canEdit" class="zone-minimum-link" @click="rememberSupplyOrigin" :to="{path:'/inventario/insumos',query:{editar:p.id,campo:'minimo'}}">Sin definir</NuxtLink><span v-else>{{ p.minimo===null?'Sin definir':quantity(p,p.minimoVisible) }}</span></td>
<td data-label="Última edición"><time v-if="p.ultima_edicion" :datetime="p.ultima_edicion">{{ edited(p.ultima_edicion) }}</time><span v-else>Sin fecha registrada</span></td><td data-label="Estado">{{ stateLabel[p.estado] }}</td></tr></tbody></table><div v-if="!filtered.length&&!filtering" class="inventory-empty"><IconoAplicacion name="search" /><h3>{{ products.length?'Sin coincidencias para estos filtros':'Sin insumos en esta zona' }}</h3><button v-if="products.length" class="text-button" @click="clear">Limpiar búsqueda y filtros</button></div></div>
     <p class="inventory-preview-note">Mostrando {{ filtered.length }} de {{ products.length }} productos. Valor estimado del saldo físico según los costos registrados en sus lotes; incluye cantidades reservadas, bloqueadas o vencidas. El costo se expresa por la unidad base indicada, que puede diferir de la unidad de peso mostrada. Si falta el costo de un lote con saldo, no se presenta una valoración incompleta. Última edición corresponde a los datos del producto (hora de Honduras), no al último movimiento de inventario. Stock bajo: disponible positivo menor o igual al mínimo.</p>
    </section>
   </template>
  </main>
  <GestionUbicacionesInventario v-if="canManageLocation" ref="locationManager" @changed="updateLocation" />
  <ListadoEstadoInventario ref="statusList" :locations="location ? [location] : []" />
  <dialog ref="expiryDialog" class="inventory-status-dialog inventory-status-report zone-expiry-dialog" aria-labelledby="zone-expiry-title">
   <header class="inventory-dialog-heading"><div><h2 id="zone-expiry-title">Productos a vencer en {{ location?.name }}</h2><p>Lotes con existencias que vencen en los próximos 14 días.</p></div><button type="button" class="inventory-status-close" aria-label="Cerrar vencimientos" @click="expiryDialog.close()">×</button></header>
   <p v-if="expiryPending&&!expiry" role="status">Consultando vencimientos…</p>
   <p v-else-if="expiryError" role="alert">{{ expiryError }} <button type="button" class="inventory-secondary-button" @click="refreshExpiry">Reintentar</button></p>
   <div v-else class="management-table"><table><thead><tr><th>Producto</th><th>Lote</th><th>Existencia</th><th>Vencimiento</th></tr></thead><tbody><tr v-for="lot in expiringLots" :key="lot.id"><td>{{ lot.nombre }}</td><td>{{ lot.lote }}</td><td>{{ lot.cantidad }} {{ lot.unidad }}</td><td>{{ lot.fecha_vencimiento }}</td></tr><tr v-if="!expiringLots.length"><td colspan="4">No hay lotes próximos a vencer en esta ubicación.</td></tr></tbody></table></div>
  </dialog>
 </EstructuraSistema>
</template>


<style scoped>
.inventory-zone-main{container:zone-detail / inline-size;min-width:0;box-sizing:border-box}
.inventory-zone-main .inventory-storage-panel{min-width:0}
.inventory-zone-main .inventory-zone-table{width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:auto}
.inventory-zone-main .inventory-zone-table table{width:100%;min-width:0;table-layout:fixed}
.inventory-zone-main .inventory-zone-table th:nth-child(n){width:auto;min-width:0}
.inventory-zone-main .inventory-zone-table :is(th,td){white-space:normal;overflow-wrap:anywhere;padding:clamp(6px,.7cqi,12px)}
.inventory-zone-main .inventory-zone-table .inventory-sort-button{width:100%;min-width:0;white-space:normal;gap:4px}
.inventory-zone-main .inventory-sort-button > span{flex:none}
.inventory-zone-main .inventory-zone-table .management-tag{display:inline-block;box-sizing:border-box;max-width:100%;height:auto;white-space:normal;overflow-wrap:normal;line-height:1.4;padding:5px 7px}
@container zone-detail (max-width:700px){.inventory-zone-main .inventory-zone-table table{min-width:760px}}

.zone-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
.zone-title-row h1{margin:0}
.zone-refresh{width:36px;min-height:36px;padding:0;justify-content:center;flex:none}
.zone-refresh :deep(svg){width:17px;height:17px}
.zone-summary .inventory-stat-card{min-height:76px;padding:12px 14px;text-align:center;cursor:pointer;flex-direction:row;gap:12px}
.zone-summary .inventory-stat-card > div{display:grid;gap:5px;min-width:0;flex:1}
.zone-summary .inventory-stat-card h2{margin:0;min-height:0;font-size:clamp(13px,1.2vw,16px);font-weight:700}
.zone-summary .inventory-stat-card strong{font-size:clamp(20px,1.6vw,24px)}
.zone-summary .inventory-items-label{font-size:12px;font-weight:400}
.zone-summary .inventory-stat-icon{background:transparent;flex:none;width:34px;height:34px}
.zone-summary .inventory-stat-icon :deep(svg){width:30px;height:30px}
.zone-summary .zone-expiry h2{font-size:clamp(12px,1.1vw,15px)}
.zone-product-actions{display:flex;flex-wrap:wrap;gap:10px}
.zone-expiry-dialog .inventory-dialog-heading{display:flex;justify-content:space-between;gap:12px}
.zone-refresh .is-refreshing{animation:zone-refresh-spin .85s linear infinite}
@keyframes zone-refresh-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.zone-refresh .is-refreshing{animation:none}}
@media(max-width:560px){.zone-product-actions{width:100%}.zone-product-actions > a{flex:1 1 160px}}
.inventory-zone-main .inventory-zone-table .zone-amount{text-align:center}
.inventory-zone-main .inventory-zone-table .zone-cost{text-align:left;font-size:clamp(11px,.95cqi,14px)}
.zone-cost > span{white-space:nowrap;overflow-wrap:normal}
.zone-minimum-link{color:#68aaff;text-decoration:underline;text-underline-offset:3px}
#zone-products{scroll-margin-top:20px}
@container zone-detail (max-width:1000px){.inventory-zone-main .inventory-zone-table table{min-width:1000px}}
</style>
