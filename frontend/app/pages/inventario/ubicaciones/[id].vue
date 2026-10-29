<script setup>
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
import {inventoryProductPresentation} from '~/utils/inventoryProductPresentation'
definePageMeta({middleware:['auth','inventory-read']})
const route=useRoute()
const {session}=useAuth()
const {data,pending,error,refresh}=useInventoryRead(()=>`/api/inventario/ubicaciones/${encodeURIComponent(route.params.id)}`)
const location=computed(()=>data.value?inventoryLocationPresentation(data.value.location):null)
useHead({title:()=>`${location.value?.name||'Detalle de ubicación'} | Inventario`})
const search=ref(''),category=ref(''),availability=ref(''),unitFilter=ref(''),costMin=ref(''),costMax=ref('')
const sortKey=ref('nombreVisible'),sortDirection=ref('asc')
const columns=[['codigo','Código'],['nombreVisible','Nombre'],['unidadVisible','Peso / presentación'],['categoria','Categoría'],['fisico','Inventario actual'],['costo_unitario','Costo unitario'],['valor_inventario','Valor en inventario'],['minimo','Stock mínimo'],['ultima_edicion','Última edición'],['estado','Estado']].map(([key,label])=>({key,label}))
const numericFields=new Set(['fisico','costo_unitario','valor_inventario','minimo'])
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
const validCost=value=>/^\d+(?:\.\d{1,6})?$/.test(String(value))
function compareDecimal(a,b){const parts=v=>{const [whole,fraction='']=String(v).split('.');return BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0').slice(0,6))};const x=parts(a),y=parts(b);return x<y?-1:x>y?1:0}
function toggleSort(key){sortDirection.value=sortKey.value===key&&sortDirection.value==='asc'?'desc':'asc';sortKey.value=key}
const sorted=computed(()=>[...filtered.value].sort((a,b)=>{const key=sortKey.value,x=a[key],y=b[key];if(x==null||y==null)return x==null?(y==null?0:1):-1;const order=numericFields.has(key)?compareDecimal(x,y):collator.compare(key==='estado'?stateLabel[x]:x,key==='estado'?stateLabel[y]:y);return order*(sortDirection.value==='asc'?1:-1)||collator.compare(a.codigo,b.codigo)}))
const units=computed(()=>[...new Set(products.value.map(p=>p.unidad))].sort())
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const products=computed(()=>(data.value?.products??[]).map(inventoryProductPresentation))
const categories=computed(()=>[...new Set(products.value.map(p=>p.categoria))])
const filtered=shallowRef([]),filtering=ref(false)
let filterVersion=0
watch([products,search,category,availability,unitFilter,costMin,costMax],async(_value,_old,onCleanup)=>{
 const version=++filterVersion;let cancelled=false;onCleanup(()=>{cancelled=true})
 filtering.value=true
 await nextTick()
 await new Promise(resolve=>setTimeout(resolve,0))
 const terms=normalize(search.value.trim()).split(/\s+/).filter(Boolean),result=[]
 for(let i=0;i<products.value.length;i++){
  const p=products.value[i]
  const text=normalize([p.codigo,p.nombreVisible,p.unidadVisible,p.categoria,quantity(p,p.fisicoVisible),money(p.costo_unitario),p.costo_unitario,money(p.valor_inventario),p.valor_inventario,p.minimoVisible,edited(p.ultima_edicion),stateLabel[p.estado]].join(' '))
  if((!category.value||p.categoria===category.value)&&(!availability.value||p.estado===availability.value)&&(!unitFilter.value||p.unidad===unitFilter.value)&&(!validCost(costMin.value)||(p.costo_unitario!=null&&compareDecimal(p.costo_unitario,costMin.value)>=0))&&(!validCost(costMax.value)||(p.costo_unitario!=null&&compareDecimal(p.costo_unitario,costMax.value)<=0))&&terms.every(term=>text.includes(term)))result.push(p)
  if(i%300===299){await new Promise(resolve=>setTimeout(resolve,0));if(cancelled)return}
 }
 if(!cancelled&&version===filterVersion){filtered.value=result;filtering.value=false}
},{immediate:false})
onMounted(()=>{filtered.value=products.value})
const money=value=>value==null?'Sin costo definido':new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL',minimumFractionDigits:2,maximumFractionDigits:6}).format(value)
const quantity=(p,value)=>`${value} ${p.etiquetaCantidad||(p.esConteo?'porciones':p.unidadVisible)}`
const costUnit=p=>({CAJA:'caja',BOTE:'bote',SACO:'saco',ARROBA:'arroba',PORCION:'porción',KG:'kg',G:'g',OZ:'oz',LB:'lb',UNIDAD:'unidad',L:'litro'}[p.unidad.toUpperCase()]||p.unidad)
const edited=value=>value?new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:'America/Tegucigalpa'}).format(new Date(value)):'Sin fecha registrada'
const stateLabel={normal:'Normal',bajo:'Stock bajo',sin_stock:'Sin stock',sin_minimo:'Sin mínimo definido'}
watch(()=>route.params.id,clear)
function clear(){search.value='';category.value='';availability.value='';unitFilter.value='';costMin.value='';costMax.value='';sortKey.value='nombreVisible';sortDirection.value='asc'}
</script>
<template>
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-label="Buscar insumos en esta ubicación" search-placeholder="Buscar insumo, código o categoría…">
  <main class="inventory-main inventory-zone-main" :aria-busy="pending"><header class="inventory-page-heading"><div><h1>{{ location?.name||'Detalle de ubicación' }}</h1><p>Inventario de {{ session.sucursal.nombre }} por zona de almacenamiento.</p></div><div class="inventory-heading-actions"><button class="inventory-secondary-button" :disabled="pending" @click="refresh">Actualizar</button><NuxtLink class="inventory-secondary-button" to="/inventario"><IconoAplicacion name="arrow" class="inventory-back-icon" />Volver al inventario</NuxtLink></div></header>
   <div v-if="pending" class="inventory-white-grid"><div role="status" class="inventory-table-loading"><span class="inventory-loading-spinner" aria-hidden="true" />Cargando tabla de productos…</div></div><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <template v-if="location"><p class="inventory-preview-note">Datos de PostgreSQL. Las cargas y descuentos en vista previa no modifican estos saldos.</p><section class="inventory-zone-summary" aria-label="Resumen de stock de esta zona"><span :class="['inventory-location-icon',location.tone]"><IconoAplicacion :name="location.icon" /></span><div><strong>{{ location.total }}</strong><p>Insumos en esta zona</p></div><div><strong>{{ location.normal }}</strong><p>Stock normal</p></div><div class="inventory-low-highlight"><strong>{{ location.bajo }}</strong><p>Stock bajo</p><small>Prioridad de reposición</small></div><div><strong>{{ location.sin_stock }}</strong><p>Sin stock</p></div><div class="inventory-heading-actions inventory-summary-actions"><NuxtLink class="inventory-secondary-button" :to="{path:'/inventario/presentaciones',query:{ubicacion:route.params.id}}">Presentaciones y cocina</NuxtLink><NuxtLink class="inventory-primary-button" :to="{path:'/inventario/cargar-zona',query:{ubicacion:route.params.id}}"><IconoAplicacion name="plus" />Ingresar inventario</NuxtLink><NuxtLink class="inventory-secondary-button" :to="{path:'/inventario/descontar',query:{ubicacion:route.params.id}}"><IconoAplicacion name="minus" />Rebajar inventario</NuxtLink></div></section>
    <section class="inventory-storage-panel"><header class="inventory-storage-heading"><div><h2>Productos en {{ location.name }}</h2><p>Cantidades por producto, valoración estimada y disponibilidad de esta ubicación.</p></div></header><div class="inventory-zone-filters inventory-zone-toolbar"><label class="inventory-zone-search">Buscar<input v-model="search" type="search" placeholder="Buscar por código/nombre/cualquier campo…" aria-label="Buscar por código, nombre o cualquier campo de la tabla" /></label><label>Categoría<select v-model="category" aria-label="Categoría de insumos"><option value="">Todas las categorías</option><option v-for="c in categories" :key="c">{{ c }}</option></select></label><label>Estado<select v-model="availability" aria-label="Disponibilidad"><option value="">Todos</option><option value="normal">Stock normal</option><option value="bajo">Stock bajo</option><option value="sin_stock">Sin stock</option><option value="sin_minimo">Sin mínimo definido</option></select></label><button class="inventory-secondary-button" @click="clear">Limpiar filtros</button></div>
     <details class="inventory-extra-filters"><summary>Más filtros y orden</summary><div class="inventory-zone-filters inventory-zone-toolbar"><label>Unidad de inventario<select v-model="unitFilter"><option value="">Todas las unidades</option><option v-for="u in units" :key="u" :value="u">{{ u }}</option></select></label><label>Costo mínimo (L)<input v-model="costMin" type="number" min="0" step="0.000001" /></label><label>Costo máximo (L)<input v-model="costMax" type="number" min="0" step="0.000001" /></label><label>Ordenar por<select v-model="sortKey"><option v-for="c in columns" :key="c.key" :value="c.key">{{ c.label }}</option></select></label><label>Orden<select v-model="sortDirection"><option value="asc">Ascendente</option><option value="desc">Descendente</option></select></label></div></details>
     <div class="management-table inventory-zone-table inventory-white-grid" :aria-busy="filtering||pending"><div v-if="filtering||pending" class="inventory-table-loading" role="status"><span class="inventory-loading-spinner" aria-hidden="true" />Filtrando productos…</div><table><thead><tr><th v-for="column in columns" :key="column.key" :aria-sort="sortKey===column.key?(sortDirection==='asc'?'ascending':'descending'):'none'"><button class="inventory-sort-button" :aria-label="`Ordenar por ${column.label}`" @click="toggleSort(column.key)">{{ column.label }}<span aria-hidden="true">{{ sortKey===column.key?(sortDirection==='asc'?'↑':'↓'):'↕' }}</span></button></th></tr></thead><tbody><tr v-for="p in sorted" :key="p.id">
<td data-label="Código">{{ p.codigo }}</td><td data-label="Nombre">{{ p.nombreVisible }}</td><td data-label="Peso / presentación">{{ p.unidadVisible }}</td><td data-label="Categoría">{{ p.categoria }}</td>
<td data-label="Inventario actual"><strong>{{ quantity(p,p.fisicoVisible) }}</strong></td><td data-label="Costo unitario">{{ money(p.costo_unitario) }}<small v-if="p.costo_unitario!=null">por {{ costUnit(p) }}</small></td><td data-label="Valor en inventario"><strong>{{ money(p.valor_inventario) }}</strong><small v-if="p.sin_costo">Costo incompleto</small></td>
<td data-label="Stock mínimo">{{ p.minimo===null?'Sin definir':quantity(p,p.minimoVisible) }}</td>
<td data-label="Última edición"><time v-if="p.ultima_edicion" :datetime="p.ultima_edicion">{{ edited(p.ultima_edicion) }}</time><span v-else>Sin fecha registrada</span></td><td data-label="Estado"><span :class="['management-tag',{low:['bajo','sin_stock'].includes(p.estado),inactive:p.estado==='sin_minimo'}]">{{ stateLabel[p.estado] }}</span></td></tr></tbody></table><div v-if="!filtered.length&&!filtering" class="inventory-empty"><IconoAplicacion name="search" /><h3>{{ products.length?'Sin coincidencias para estos filtros':'Sin insumos en esta zona' }}</h3><button v-if="products.length" class="text-button" @click="clear">Limpiar búsqueda y filtros</button></div></div>
     <p class="inventory-preview-note">Mostrando {{ filtered.length }} de {{ products.length }} productos. Valor estimado del saldo físico según los costos registrados en sus lotes; incluye cantidades reservadas, bloqueadas o vencidas. El costo se expresa por la unidad base indicada, que puede diferir de la unidad de peso mostrada. Si falta el costo de un lote con saldo, no se presenta una valoración incompleta. Última edición corresponde a los datos del producto (hora de Honduras), no al último movimiento de inventario. Stock bajo: disponible positivo menor o igual al mínimo.</p>
    </section>
   </template>
  </main>
 </EstructuraSistema>
</template>
