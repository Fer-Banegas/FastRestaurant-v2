<script setup>
/* Este archivo reúne el detalle de una ubicación de inventario seleccionada en la dirección. */
import {inventoryReceiptReturn} from '~/utils/inventoryReceiptReturn.js'
import SalidaMateriaPrima from '~/components/inventario/SalidaMateriaPrima.vue'
import ListadoEstadoInventario from '~/components/inventario/ListadoEstadoInventario.vue'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
import {inventoryProductPresentation} from '~/utils/inventoryProductPresentation'
import { statusReportHtml } from '~/utils/inventoryStatusReport'

/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read'],scrollToTop:(to,from)=>!(from.path==='/inventario/insumos' && from.query.editar)})
const route=useRoute()
const supplyReturn=useState('supply-edit-return',()=>null)
const {session}=useAuth()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const locationManager=ref(null)
const locationWorkspaceActive=ref(false)
const canManageLocation=computed(()=>session.value?.permisos.includes('inventario.ubicaciones.gestionar'))
const {data,pending,error,refresh,initialRead}=useInventoryRead(()=>`/api/inventario/ubicaciones/${encodeURIComponent(route.params.id)}`, { refreshInterval: 60_000 })
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const statusList=ref(null)
const canEdit=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
const productPanel=ref(null)
const nativeInventory=import.meta.client && Boolean(window.FastRestaurantAndroid)
async function filterState(state){clear();availability.value=state;await nextTick();productPanel.value?.scrollIntoView({behavior:'smooth',block:'start'})}
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const {data:expiry,pending:expiryPending,error:expiryError,refresh:refreshExpiry,initialRead:initialExpiry}=useInventoryRead('/api/inventario/insumos/vencimientos')
const expiringLots=computed(()=>(expiry.value?.lots||[]).filter(lot=>lot.ubicacion_id===route.params.id))
const expiryDialog=ref(null)
function openExpiry(){
 expiryDialog.value.showModal()
 refreshExpiry({preserveData:true})
}
/* Actualiza los datos que corresponden a ubicación. */
async function updateLocation(){
 if(pending.value)return
 await Promise.all([refresh({preserveData:true}),refreshExpiry({preserveData:true})])
}
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const metrics=computed(()=>[
 {name:'Stock normal',value:location.value?.normal,icon:'stock-check',tone:'green',state:'normal'},
 {name:'Stock bajo',value:location.value?.bajo,icon:'stock-low',tone:'amber',state:'bajo'},
 {name:'Sin stock',value:location.value?.sin_stock,icon:'stock-empty',tone:'red',state:'sin_stock'}
])
const location=computed(()=>data.value?inventoryLocationPresentation(data.value.location):null)
const inventoryReturn=computed(()=>inventoryReceiptReturn({modalidad:route.query.modalidad},location.value?.modalidad_stock))
/* Define el título que muestra el navegador. */
useHead({title:()=>`${location.value?.name||'Detalle de ubicación'} | Inventario`})
const search=ref(typeof route.query.insumo==='string'?route.query.insumo:''),availability=ref(['bajo','sin_stock'].includes(route.query.estado)?route.query.estado:'')
const sortKey=ref(null),sortDirection=ref('asc')
const restore=supplyReturn.value?.returning&&supplyReturn.value.path===route.fullPath?supplyReturn.value:null
if(restore?.snapshot)data.value=restore.snapshot
if(restore){search.value=restore.search;availability.value=restore.availability;sortKey.value=restore.sortKey;sortDirection.value=restore.sortDirection}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const productPage=ref(restore?.productPage??1)
/* Prepara los datos de insumo que usa esta operación. */
function recordarOrigenDelInsumo() {
  supplyReturn.value = {
    path: route.fullPath,
    locationId: route.params.id,
    search: search.value,
    availability: availability.value,
    sortKey: sortKey.value,
    sortDirection: sortDirection.value,
    productPage: productPage.value,
    scrollY: window.scrollY,
    returning: false
  };
}

const columns=[['codigo','Código'],['nombreVisible','Nombre'],['unidadVisible','Peso / presentación'],['categoria','Categoría'],['fisico','Saldo físico'],['costo_unitario','Costo unitario'],['valor_inventario','Valor en inventario'],['minimo','Stock mínimo'],['ultima_edicion','Última edición'],['estado','Estado']].map(([key,label])=>({key,label}))
const productColumnWidths=[8,12,11,9,10,13,11,8,9,9]
const numericFields=new Set(['fisico','costo_unitario','valor_inventario','minimo'])
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
/* Compara los datos que corresponden a decimal. */
function compararCantidadesDecimales(a, b) {
  const parts = v => {
    const [whole, fraction = ''] = String(v).split('.');
    return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0').slice(0, 6));
  };
  const x = parts(a),
    y = parts(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
function toggleSort(key) {
 if (sortKey.value !== key) {
  sortKey.value = key
  sortDirection.value = 'asc'
 } else if (sortDirection.value === 'asc') {
  sortDirection.value = 'desc'
 } else {
  sortKey.value = null
  sortDirection.value = 'asc'
 }
}

/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const sorted = computed(() => {
 const key = sortKey.value ?? 'nombreVisible'
 const direction = sortDirection.value === 'asc' ? 1 : -1
 return [...filtered.value].sort((a, b) => {
  const x = a[key], y = b[key]
  if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
  const order = numericFields.has(key) ? compararCantidadesDecimales(x, y)
   : collator.compare(key === 'estado' ? stateLabel[x] : x, key === 'estado' ? stateLabel[y] : y)
  return order * direction || collator.compare(a.codigo, b.codigo)
 })
})
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const products=computed(()=>(data.value?.products??[]).map(inventoryProductPresentation))
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(async()=>{
 if(restore){
  await nextTick()
  window.scrollTo({top:restore.scrollY,behavior:'instant'})
  supplyReturn.value=null
 }
})
const money=value=>value==null?'Sin costo definido':new Intl.NumberFormat('es-HN',{style:'currency',currency:'HNL',minimumFractionDigits:2,maximumFractionDigits:2}).format(value)
const inventoryValueFormat = new Intl.NumberFormat('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/* Prepara los datos de inventario, valor que usa esta operación. */
const inventoryValueMoney = value => value == null ? 'Sin costo definido' : `L\u00a0${inventoryValueFormat.format(value)}`
/* Prepara los datos de cantidad, unidad que usa esta operación. */
const quantityUnit=p=>p.etiquetaCantidad||(p.esConteo?'porciones':p.unidadVisible)
/* Prepara los datos de cantidad que usa esta operación. */
const quantity=(p,value)=>`${value} ${quantityUnit(p)}`
/* Prepara los datos de cantidad que usa esta operación. */
const stackQuantity=p=>/^(porciones?|porción|unidades|unidad)$/i.test(quantityUnit(p))
/* Prepara los datos de costo, unidad que usa esta operación. */
const costUnit=p=>({CAJA:'caja',BOTE:'bote',SACO:'saco',ARROBA:'arroba',PORCION:'porción',KG:'kg',G:'g',OZ:'oz',LB:'lb',UNIDAD:'unidad',L:'litro'}[p.unidad.toUpperCase()]||p.unidad)
const edited=value=>value?new Intl.DateTimeFormat('es-HN',{dateStyle:'short',timeStyle:'short',timeZone:'America/Tegucigalpa'}).format(new Date(value)):'Sin fecha registrada'
/* Define las opciones de etiqueta que se usan en esta sección. */
const stateLabel={normal:'Normal',bajo:'Stock bajo',sin_stock:'Sin stock',sin_minimo:'Sin Stock Minimo'}
const searchableProducts = computed(() => products.value.map(product => ({
 product,
 content: normalize([
  product.codigo,
  product.nombreVisible,
  product.unidadVisible,
  product.categoria,
  quantity(product, product.fisicoVisible),
  product.costo_unitario == null ? money(null) : `${money(product.costo_unitario)} por ${costUnit(product)}`,
  inventoryValueMoney(product.valor_inventario),
  product.sin_costo ? 'Costo incompleto' : '',
  product.minimo == null ? 'Sin definir Sin mínimo' : quantity(product, product.minimoVisible),
  edited(product.ultima_edicion),
  stateLabel[product.estado],
  product.costo_unitario,
  product.valor_inventario
 ].join(' '))
})))
const filtered = computed(() => {
 const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean)
 return searchableProducts.value
  .filter(({ product, content }) =>
   (!availability.value || product.estado === availability.value) &&
   terms.every(term => content.includes(term)))
  .map(({ product }) => product)
})
const productPageSize=10
/* Mantiene al día los datos de producto, páginas cuando cambia la información de la que dependen. */
const productPages=computed(()=>Math.max(1,Math.ceil(sorted.value.length/productPageSize)))
const productOffset=computed(()=>(productPage.value-1)*productPageSize)
const visibleProducts=computed(()=>sorted.value.slice(productOffset.value,productOffset.value+productPageSize))
const desktopProductTable = ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const compactProductTable = ref(null)

const tableHeight = reactive({ desktop: 0, compact: 0 })

/* Cambia los datos que corresponden a producto, página. */
async function cambiarPaginaDeProductos(page) {
  const scrollTop = window.scrollY;
  // Reserve the current height in the same render that replaces the rows.
  tableHeight.desktop = Math.ceil(desktopProductTable.value?.getBoundingClientRect().height ?? 0);
  tableHeight.compact = Math.ceil(compactProductTable.value?.getBoundingClientRect().height ?? 0);
  productPage.value = page;
  await nextTick();
  if (window.scrollY !== scrollTop) window.scrollTo({
    top: scrollTop,
    behavior: 'instant'
  });
}

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([search, availability, sortKey, sortDirection, () => route.params.id], () => {
 tableHeight.desktop = 0
 tableHeight.compact = 0
 productPage.value = 1
})
watch(productPages, pages => {
 if (productPage.value > pages) productPage.value = pages
})

const exportPending=ref(false)
const exportError=ref('')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const outgoingForm=ref(null)
const canTransfer=computed(()=>location.value?.modalidad_stock==='bruto' && session.value?.permisos?.includes('inventario.salidas.registrar'))
const dismissedAlerts=ref([])
const stockAlerts=computed(()=>[
 {state:'sin_minimo',count:Number(location.value?.sin_minimo||0),label:'sin stock mínimo'},
 {state:'bajo',count:Number(location.value?.bajo||0),label:'con stock bajo'}
].filter(alert=>alert.count&&!dismissedAlerts.value.includes(alert.state)))
const editMinimumRoute=id=>({path:'/inventario/insumos',query:{editar:id,campo:'minimo'}})
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const totals=computed(()=>{
 const cents=sorted.value.reduce((sum,p)=>{
  if(p.valor_inventario==null)return sum
  const [whole,fraction='']=String(p.valor_inventario).split('.')
  return sum+BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0').slice(0,2))
 },0n)
 const amount=inventoryValueMoney(Number(cents)/100)
 return {
  count:sorted.value.length,
  amount,
  incomplete:sorted.value.some(p=>Number(p.sin_costo)>0)
 }
})
/* Exporta los datos que corresponden a ubicación. */
async function exportLocation(action){
 const print=action==='print'
 if(exportPending.value||!sorted.value.length)return
 exportPending.value=true
 exportError.value=''
 try{
  const title=`Inventario en ${location.value.name}`
  const rows=sorted.value
  const cols=['#',...columns.map(column=>column.label)]
  const records=rows.map((p,i)=>[
   i+1,p.codigo,p.nombreVisible,p.unidadVisible,p.categoria,quantity(p,p.fisicoVisible),
   p.costo_unitario==null?'Sin costo definido':inventoryValueMoney(p.costo_unitario)+' / '+costUnit(p),
   inventoryValueMoney(p.valor_inventario),p.minimo===null?'Sin definir':quantity(p,p.minimoVisible),
   edited(p.ultima_edicion),stateLabel[p.estado]
  ])
  const summary=[`Insumos: ${totals.value.count}`,`Valor en inventario: ${totals.value.amount}`]
  const footer=totals.value.incomplete
   ?'Valor parcial: no incluye insumos con costo incompleto.'
   :'Incluye todos los resultados del listado filtrado.'
  const branch=session.value.sucursal.nombre
  const author=session.value.usuario?.nombre||'—'
  const generated=edited(Date.now())
  const filter=[search.value.trim(),stateLabel[availability.value]].filter(Boolean).join(' · ')||'Todos'
  const name=`FastRestaurant-inventario-${String(location.value.id).replace(/[^a-z0-9_-]/gi,'-')}.pdf`
  const {inventoryTablePdf,printInventoryHtml,downloadStatus}=await import('~/utils/inventoryStatusExport.client')
  const android=window.FastRestaurantAndroid
  if(print){
   const html=statusReportHtml({title,description:'Listado de productos de la ubicación',company:session.value.empresa||'FastRestaurant',branch,author,generated,consulted:generated,filter,rows},{columns:cols,records,summary,footer})
   if(typeof android?.imprimir==='function')android.imprimir(html)
   else printInventoryHtml(html)
  }else{
   const pdf=await inventoryTablePdf({title,archiveSection:'inventario-existencias',details:[`Sucursal: ${branch}`,`Fecha y hora de generación: ${generated}`,`Filtro: ${filter}`],columns:cols,records,widths:[28,75,132,89,78,104,104,106,86,110,88],compactReceipt:true,wrapAllCells:true,summary,footer,signatures:[['Generado por',author]]})
   if(action==='share'){
    if(typeof android?.compartirPdf==='function'){
     const reader=new FileReader()
     const data=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(String(reader.result).split(',')[1])
      reader.onerror=reject
      reader.readAsDataURL(pdf)
     })
     android.compartirPdf(name,data)
    }else{
     if(window.isSecureContext&&typeof navigator.share==='function'&&typeof File==='function'){
      const file=new File([pdf],name,{type:'application/pdf'})
      try{
       if(navigator.canShare?.({files:[file]})){
        await navigator.share({title,files:[file]})
        return
       }
      }catch(error){
       if(error.name==='AbortError')return
      }
     }
     downloadStatus(pdf,name)
     exportError.value='Se inició la descarga del PDF. Ábrelo desde Descargas y usa Compartir para enviarlo.'
    }
   }else downloadStatus(pdf,name)
  }
 }catch(error){
  if(error.name==='AbortError')return
  exportError.value=action==='share'?'No se pudo compartir el PDF.':print?'No se pudo abrir la impresión.':'No se pudo generar el PDF.'
 }finally{exportPending.value=false}
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>route.params.id,()=>{clear();dismissedAlerts.value=[]})
function clear(){search.value='';availability.value='';sortKey.value=null;sortDirection.value='asc'}
await Promise.all([initialRead, initialExpiry])
const {page:expiryPage,pages:expiryPages,visible:visibleExpiryRows}=usePagedList(expiringLots)
</script>
<template>
 <!-- Usa el componente EstructuraSistema para el detalle de una ubicación de inventario seleccionada en la dirección. -->
 <EstructuraSistema v-if="session" :show-search="!locationWorkspaceActive" v-model:search="search" view="inventario" search-label="Buscar insumos en esta ubicación" search-placeholder="Buscar en el listado…">
  <main v-show="!locationWorkspaceActive" class="inventory-main inventory-zone-main" :class="{'zone-native-inventory':nativeInventory}" :aria-busy="pending"><header class="inventory-page-heading zone-heading">
   <div class="zone-title-row"><h1>{{ location?.name||'Detalle de ubicación' }}</h1>
    <!-- Botón «Actualizar inventario de la ubicación». Actualiza los datos que corresponden a ubicación. -->
    <button type="button" class="inventory-secondary-button zone-refresh" :disabled="pending" :aria-busy="pending" aria-label="Actualizar inventario de la ubicación" @click="updateLocation"><IconoAplicacion name="refresh" :class="{'is-refreshing':pending}" /></button>
   <!-- Botón «Editar datos de la ubicación». Prepara los datos de ubicación que usa esta operación. -->
   <button v-if="canManageLocation&&location" type="button" class="inventory-secondary-button zone-refresh" aria-label="Editar datos de la ubicación" title="Editar ubicación" @click="locationManager.open(location.id)"><IconoAplicacion name="settings" /></button></div>
   <!-- Usa el componente BotonRegresarInventario para el detalle de una ubicación de inventario seleccionada en la dirección. -->
   <BotonRegresarInventario class="zone-back" :to="inventoryReturn" />
  </header>
   <div v-if="pending&&!data" class="inventory-white-grid"><div role="status" class="inventory-table-loading"><span class="inventory-loading-spinner" aria-hidden="true" />Cargando tabla de productos…</div></div><div v-else-if="error" role="alert" class="inventory-validation-banner">{{ error }} <button class="inventory-secondary-button" @click="refresh">Reintentar</button></div>
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <template v-if="location">
    <ul v-if="stockAlerts.length" class="zone-stock-alerts" aria-label="Avisos de stock">
     <li v-for="alert in stockAlerts" :key="alert.state">
      <IconoAplicacion name="warning" aria-hidden="true" />
      <span>{{ alert.count }} {{ alert.count===1?'insumo':'insumos' }} {{ alert.label }}</span>
      <!-- Botón «×». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" :aria-label="'Cerrar aviso '+alert.label" @click="dismissedAlerts.push(alert.state)">×</button>
     </li>
    </ul>
    <!-- Agrupa la parte de la pantalla llamada «Resumen de stock de esta zona». -->
    <section class="inventory-stat-grid zone-summary" aria-label="Resumen de stock de esta zona">
    <!-- Botón de esta sección. Prepara los datos de estado, lista que usa esta operación. -->
    <button v-for="metric in metrics" :key="metric.state" type="button" class="inventory-stat-card" :class="{'zone-no-stock':metric.state==='sin_stock'}" @click="statusList.open(metric.state,location.id)">
     <span :class="['inventory-stat-icon',metric.tone]"><IconoAplicacion :name="metric.icon" /></span>
     <div><h2>{{ metric.name }}</h2><strong>{{ metric.value }} <span class="inventory-items-label">ítems</span></strong></div>
    </button>
    <button type="button" class="inventory-stat-card zone-expiry" @click="openExpiry">
     <span class="inventory-stat-icon amber"><IconoAplicacion name="clock" /></span>
     <div><h2>Productos a vencer</h2><strong>{{ expiry ? expiringLots.length : '—' }} <span class="inventory-items-label">ítems</span></strong></div>
    </button>
   </section>
     <div class="inventory-heading-actions zone-product-actions zone-compact-actions">
      <NuxtLink v-if="canReceive" class="inventory-primary-button" :to="{path:'/inventario/cargar-zona',query:{ubicacion:route.params.id,desde:'detalle',modalidad:route.query.modalidad||location?.modalidad_stock}}"><IconoAplicacion name="inventory-in" />Ingresar inventario</NuxtLink>
      <!-- Botón «Transferir inventario». Prepara los datos de salida, formulario que usa esta operación. -->
      <button v-if="canTransfer" type="button" class="inventory-blue-button inventory-location-blue-action" :disabled="location.activa===false || outgoingForm?.loading" :aria-busy="outgoingForm?.loading" @click="outgoingForm.open(location.id)"><IconoAplicacion name="arrow" />Transferir inventario</button>
      <NuxtLink external class="inventory-secondary-button zone-loss-action" :to="{path:'/inventario/descontar',query:{ubicacion:route.params.id,desde:'detalle',modalidad:route.query.modalidad||location?.modalidad_stock}}"><IconoAplicacion name="inventory-out" />Rebajar inventario</NuxtLink>
     </div>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section id="zone-products" ref="productPanel" class="inventory-storage-panel"><header class="inventory-storage-heading"><div><h2 class="zone-section-title">Productos en {{ location.name }}</h2><p>Cantidades por producto, valoración estimada y disponibilidad de esta ubicación.</p></div>
    </header>
    <div class="zone-product-toolbar">
     <div class="inventory-zone-filters zone-product-filters">
      <label>Buscar<input :value="search" type="search" @input="search = $event.target.value" @compositionend="search = $event.target.value" placeholder="Buscar en el listado…" /></label>
      <label>Estado<select v-model="availability">
       <option value="">Todos</option>
       <option value="normal">Normal</option>
       <option value="bajo">Stock bajo</option>
       <option value="sin_stock">Sin stock</option>
       <option value="sin_minimo">Sin mínimo</option>
      </select></label>
     </div>
     <div class="inventory-heading-actions zone-product-actions zone-desktop-actions">
      <NuxtLink v-if="canReceive" class="inventory-primary-button" :to="{path:'/inventario/cargar-zona',query:{ubicacion:route.params.id,desde:'detalle',modalidad:route.query.modalidad||location?.modalidad_stock}}"><IconoAplicacion name="inventory-in" />Ingresar inventario</NuxtLink>
      <!-- Botón «Transferir inventario». Prepara los datos de salida, formulario que usa esta operación. -->
      <button v-if="canTransfer" type="button" class="inventory-blue-button inventory-location-blue-action" :disabled="location.activa===false || outgoingForm?.loading" :aria-busy="outgoingForm?.loading" @click="outgoingForm.open(location.id)"><IconoAplicacion name="arrow" />Transferir inventario</button>
      <NuxtLink external class="inventory-secondary-button zone-loss-action" :to="{path:'/inventario/descontar',query:{ubicacion:route.params.id,desde:'detalle',modalidad:route.query.modalidad||location?.modalidad_stock}}"><IconoAplicacion name="inventory-out" />Rebajar inventario</NuxtLink>
     </div>
    </div>
     <div class="management-table inventory-zone-table inventory-white-grid receipt-grid zone-desktop-list inventory-list-panel inventory-detail-list" :aria-busy="pending"><h2 id="zone-desktop-list-title" class="inventory-list-title zone-desktop-list-title">Listado de productos</h2>
      <div ref="desktopProductTable" class="zone-product-table-scroll"
       :style="productPages > 1 && tableHeight.desktop ? { minBlockSize: tableHeight.desktop + 'px' } : undefined"
       role="region" aria-label="Tabla de productos" tabindex="0">
       <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
       <table class="inventory-list-table inventory-list-red-header" aria-label="Listado de productos"><colgroup><col v-for="(column,index) in columns" :key="column.key" :style="{width:productColumnWidths[index]+'%'}" /></colgroup><thead><tr>
      <th v-for="column in columns" :key="column.key" scope="col" :aria-sort="sortKey===column.key?(sortDirection==='asc'?'ascending':'descending'):undefined">
       <button type="button" class="inventory-sort-button" @click="toggleSort(column.key)">
        <span class="zone-sort-label">{{ column.label }}</span>
        <span class="zone-sort-arrow" aria-hidden="true">{{ sortKey===column.key?(sortDirection==='asc'?'↑':'↓'):'↕' }}</span>
       </button>
      </th>
     </tr></thead><tbody v-preserve-table-scroll="productPage"><tr v-for="p in visibleProducts" :key="p.id">
<td data-label="Código">{{ p.codigo }}</td><td data-label="Nombre"><span class="zone-product-name">{{ p.nombreVisible }}</span></td><td data-label="Peso / presentación">{{ p.unidadVisible }}</td><td data-label="Categoría">{{ p.categoria }}</td>
<td class="zone-amount" data-label="Saldo físico"><strong>{{ quantity(p,p.fisicoVisible) }}</strong>
  <small>Disponible: {{ quantity(p,p.disponibleVisible) }}</small>
  <small v-if="Number(p.vencido)>0" class="zone-expired-stock">Vencido: {{ quantity(p,p.vencidoVisible) }}</small>
</td><td class="zone-cost" data-label="Costo unitario"><span>{{ money(p.costo_unitario) }}<span v-if="p.costo_unitario!=null"> por {{ costUnit(p) }}</span></span></td><td class="zone-amount" data-label="Valor en inventario"><strong>{{ inventoryValueMoney(p.valor_inventario) }}</strong><small v-if="p.sin_costo">Costo incompleto</small></td>
<td class="zone-amount" data-label="Stock mínimo"><NuxtLink v-if="p.minimo===null && canEdit" class="zone-minimum-link" @click="recordarOrigenDelInsumo" :to="editMinimumRoute(p.id)">Sin definir</NuxtLink><span v-else>{{ p.minimo===null?'Sin definir':quantity(p,p.minimoVisible) }}</span></td>
<td data-label="Última edición"><time v-if="p.ultima_edicion" :datetime="p.ultima_edicion">{{ edited(p.ultima_edicion) }}</time><span v-else>Sin fecha registrada</span></td><td data-label="Estado"><NuxtLink v-if="p.estado==='sin_minimo' && canEdit" class="zone-minimum-link" :to="editMinimumRoute(p.id)" @click="recordarOrigenDelInsumo">{{ stateLabel[p.estado] }}</NuxtLink><a v-else-if="p.estado==='bajo'" href="#zone-products" class="zone-minimum-link" :title="'Filtrar por '+stateLabel[p.estado]" @click.prevent="filterState(p.estado)">{{ stateLabel[p.estado] }}</a><span v-else>{{ stateLabel[p.estado] }}</span></td></tr></tbody></table></div><div v-if="!filtered.length" class="inventory-empty"><IconoAplicacion name="search" /><h3>{{ products.length?'Sin coincidencias para estos filtros':'Sin insumos en esta ubicación' }}</h3></div></div>
     <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
     <section class="zone-compact-list inventory-list-panel" aria-labelledby="zone-compact-list-title" :aria-busy="pending">
      <h2 id="zone-compact-list-title" class="inventory-list-title">Listado de productos</h2>
      <div ref="compactProductTable" class="zone-product-table-scroll"
       :style="productPages > 1 && tableHeight.compact ? { minBlockSize: tableHeight.compact + 'px' } : undefined"
       role="region" aria-labelledby="zone-compact-list-title" tabindex="0">
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="zone-compact-table inventory-list-table inventory-list-red-header" aria-labelledby="zone-compact-list-title">
       <colgroup><col class="zone-compact-index"><col class="zone-compact-name"><col><col class="zone-compact-value"><col></colgroup>
       <thead><tr><th scope="col">#</th><th scope="col">Nombre</th><th scope="col">Saldo físico</th><th scope="col">Valor en inventario</th><th scope="col">Estado</th></tr></thead>
       <tbody v-preserve-table-scroll="productPage">
        <!-- Repite esta fila una vez por cada registro disponible. -->
        <tr v-for="(p,index) in visibleProducts" :key="p.id">
         <td>{{ productOffset+index+1 }}</td>
         <th scope="row">{{ p.nombreVisible }}</th>
         <td class="zone-compact-stock">
          <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
          <template v-if="stackQuantity(p)"><span>{{ p.fisicoVisible }}</span> <span>{{ quantityUnit(p) }}</span></template>
          <template v-else>{{ quantity(p,p.fisicoVisible) }}</template>
          <small>Disponible: {{ quantity(p,p.disponibleVisible) }}</small>
          <small v-if="Number(p.vencido)>0" class="zone-expired-stock">Vencido: {{ quantity(p,p.vencidoVisible) }}</small>
         </td>
         <td>{{ inventoryValueMoney(p.valor_inventario) }}</td>
         <td><NuxtLink v-if="p.estado==='sin_minimo' && canEdit" class="zone-minimum-link" :to="editMinimumRoute(p.id)" @click="recordarOrigenDelInsumo">{{ stateLabel[p.estado] }}</NuxtLink><a v-else-if="p.estado==='bajo'" href="#zone-products" class="zone-minimum-link" :title="'Filtrar por '+stateLabel[p.estado]" @click.prevent="filterState(p.estado)">{{ stateLabel[p.estado] }}</a><span v-else>{{ stateLabel[p.estado] }}</span></td>
        </tr>
        <tr v-if="!sorted.length">
         <td colspan="5">{{ products.length ? 'Sin coincidencias para estos filtros' : 'Sin insumos en esta ubicación' }}</td>
        </tr>
       </tbody>
      </table>
      </div>
     </section>
     <!-- Usa el componente PaginacionSistema para el detalle de una ubicación de inventario seleccionada en la dirección. -->
     <PaginacionSistema v-if="productPages > 1" :model-value="productPage" :pages="productPages" @update:model-value="cambiarPaginaDeProductos" label="Paginación del listado de productos">
      {{ productOffset + 1 }}–{{ productOffset + visibleProducts.length }} de {{ filtered.length }} insumos
     </PaginacionSistema>
     <div class="inventory-list-summary" aria-label="Totales del listado">
      <strong>Insumos: {{ totals.count }}</strong>
      <strong>Valor en inventario: {{ totals.amount }}</strong>
     </div>
     <p v-if="totals.incomplete" class="zone-report-note">Valor parcial: no incluye insumos con costo incompleto.</p>
     <div class="zone-report-actions">
      <!-- Botón «Generar PDF». Exporta los datos que corresponden a ubicación. -->
      <button type="button" class="inventory-primary-button" :disabled="exportPending || !totals.count" @click="exportLocation('pdf')">Generar PDF</button>
      <!-- Botón «Compartir». Exporta los datos que corresponden a ubicación. -->
      <button type="button" class="inventory-secondary-button inventory-location-blue-action" :disabled="exportPending || !totals.count" @click="exportLocation('share')">Compartir</button>
      <!-- Botón «Imprimir». Exporta los datos que corresponden a ubicación. -->
      <button type="button" class="inventory-secondary-button" :disabled="exportPending || !totals.count" @click="exportLocation('print')">Imprimir</button>
     </div>
     <p v-if="exportError" role="alert">{{ exportError }}</p>
     <p class="inventory-preview-note">Mostrando {{ visibleProducts.length }} de {{ filtered.length }} productos del listado. Valor estimado del saldo físico según los costos registrados en sus lotes; incluye cantidades reservadas, bloqueadas o vencidas. El costo se expresa por la unidad base indicada, que puede diferir de la unidad de peso mostrada. Si falta el costo de un lote con saldo, no se presenta una valoración incompleta. Última edición corresponde a los datos del producto (hora de Honduras), no al último movimiento de inventario. Stock bajo: disponible positivo menor o igual al mínimo.</p>
    </section>
   </template>
  </main>
  <!-- Usa el componente SalidaMateriaPrima para el detalle de una ubicación de inventario seleccionada en la dirección. -->
  <SalidaMateriaPrima v-if="canTransfer" ref="outgoingForm" @workspace-active="locationWorkspaceActive=$event" @registered="updateLocation" />
  <!-- Usa el componente GestionUbicacionesInventario para el detalle de una ubicación de inventario seleccionada en la dirección. -->
  <GestionUbicacionesInventario v-if="canManageLocation" ref="locationManager" @workspace-active="locationWorkspaceActive=$event" @changed="updateLocation" />
  <!-- Usa el componente ListadoEstadoInventario para el detalle de una ubicación de inventario seleccionada en la dirección. -->
  <ListadoEstadoInventario ref="statusList" :locations="location ? [location] : []" />
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="expiryDialog" class="inventory-status-dialog inventory-status-report zone-expiry-dialog" aria-labelledby="zone-expiry-title">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-dialog-heading"><div><h2 id="zone-expiry-title">Productos a vencer en {{ location?.name }}</h2><p>Lotes con existencias que vencen en los próximos 14 días.</p></div><button type="button" class="inventory-status-close" aria-label="Cerrar vencimientos" @click="expiryDialog.close()">×</button></header>
   <p v-if="expiryPending&&!expiry" role="status">Consultando vencimientos…</p>
   <p v-else-if="expiryError" role="alert">{{ expiryError }} <button type="button" class="inventory-secondary-button" @click="refreshExpiry">Reintentar</button></p>
   <div v-else class="management-table"><table><thead><tr><th>Producto</th><th>Lote</th><th>Existencia</th><th>Vencimiento</th></tr></thead><tbody v-preserve-table-scroll="expiryPage"><tr v-for="lot in visibleExpiryRows" :key="lot.id"><td>{{ lot.nombre }}</td><td>{{ lot.lote }}</td><td>{{ lot.cantidad }} {{ lot.unidad }}</td><td>{{ lot.fecha_vencimiento }}</td></tr><tr v-if="!expiringLots.length"><td colspan="4">No hay lotes próximos a vencer en esta ubicación.</td></tr></tbody></table>
<PaginacionSistema v-if="expiryPages>1" v-model="expiryPage" :pages="expiryPages" label="Paginación de vencimientos"></PaginacionSistema></div>
  </dialog>
 </EstructuraSistema>
</template>


<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «producto». */
.zone-product-toolbar {
 display: flex;
 flex-wrap: wrap;
 align-items: flex-end;
 justify-content: space-between;
 gap: 12px 16px;
 margin-block: 18px 20px;
}
.inventory-zone-main .zone-product-filters {
 flex: 1 1 100%;
 display: grid;
 grid-template-columns: minmax(0, 7fr) minmax(0, 3fr);
 gap: 8px;
 margin: 0;
}


.inventory-zone-main {
  container: zone-detail / inline-size;
  min-width: 0;
  box-sizing: border-box;
}
.inventory-zone-main .inventory-storage-panel {
  min-width: 0;
}
.inventory-zone-main .inventory-zone-table {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow: auto;
}
.inventory-zone-main .inventory-zone-table table {
  width: 100%;
  min-width: 0;
  table-layout: fixed;
}
.inventory-zone-main .inventory-zone-table th:nth-child(n) {
  width: auto;
  min-width: 0;
}
.inventory-zone-main .inventory-zone-table :is(th,td) {
  white-space: normal;
  overflow-wrap: anywhere;
  padding: clamp(6px,.7cqi,12px);
}
/* Ajusta el tamaño y el espacio de «inventario». */
.inventory-zone-main .inventory-zone-table .inventory-sort-button {
  width: 100%;
  min-width: 0;
  white-space: normal;
  gap: 4px;
}
.inventory-zone-main .inventory-zone-table .management-tag {
  display: inline-block;
  box-sizing: border-box;
  max-width: 100%;
  height: auto;
  white-space: normal;
  overflow-wrap: normal;
  line-height: 1.4;
  padding: 5px 7px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container zone-detail (max-width:700px){/* Ajusta el tamaño y el espacio de «inventario». */ .inventory-zone-main .inventory-zone-table table {
    min-width: 760px;
  }}

.inventory-zone-main .zone-heading {
  display: grid;
  grid-template-columns: minmax(0,1fr) auto;
  gap: 4px 8px;
  align-items: center;
}
.zone-stock-alerts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  margin: 0 0 12px;
  padding: 0;
}
.zone-stock-alerts li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 4px 0 10px;
  border: 1px solid #b7784055;
  border-radius: 9px;
  background: #d995251a;
  color: inherit;
  font-size: .875rem;
  font-weight: 600;
}
.zone-stock-alerts svg {
  width: 16px;
  height: 16px;
  flex: none;
  color: #b67520;
}
.zone-stock-alerts button {
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-size: 20px;
  cursor: pointer;
}
/* Ajusta el tamaño y el espacio de los elementos que coinciden con zone-heading. */
.zone-heading :is(.zone-back,.zone-refresh) {
  box-sizing: border-box;
  min-height: 32px;
  height: 32px;
  border-radius: 8px;
  line-height: 1.15;
}
.zone-heading .zone-back {
  grid-column: 2;
  grid-row: 1;
  padding: 3px 8px;
  white-space: nowrap;
}
.zone-title-row {
  display: flex;
  align-items: center;
  gap: clamp(4px,1cqi,12px);
  min-width: 0;
}
.zone-title-row h1 {
  margin: 0;
  font-size: clamp(26px,4cqi,42px);
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con zone-heading. */
.zone-heading .zone-refresh {
  width: 32px;
  min-width: 32px;
  padding: 0;
  justify-content: center;
  flex: none;
}
.zone-report-note {
  margin: 6px 0;
  font-size: .875rem;
}
.zone-report-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}
.zone-report-actions button {
  min-height: 44px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container zone-detail (max-width:480px){
 /* Ajusta el tamaño y el espacio de «fila». */
 .zone-title-row h1 {
    font-size: clamp(24px,7.5cqi,34px);
  }
 .zone-heading .zone-back {
    font-size: 12px;
  }
}
.zone-refresh :deep(svg) {
  width: 17px;
  height: 17px;
}
.zone-summary .inventory-stat-card {
  min-height: 76px;
  padding: 12px 14px;
  text-align: center;
  cursor: pointer;
  flex-direction: row;
  gap: 12px;
}
.zone-summary .inventory-stat-card > div {
  display: grid;
  gap: 5px;
  min-width: 0;
  flex: 1;
}
.zone-summary .inventory-stat-card h2 {
  margin: 0;
  min-height: 0;
  font-size: clamp(13px,1.2vw,16px);
  font-weight: 700;
}
.zone-summary .inventory-stat-card strong {
  font-size: clamp(20px,1.6vw,24px);
}
.zone-summary .inventory-items-label {
  font-size: 12px;
  font-weight: 400;
}
.zone-summary .inventory-stat-icon {
  background: transparent;
  flex: none;
  width: 44px;
  height: 44px;
}
/* Ajusta el tamaño y el espacio de los elementos que coinciden con zone-summary. */
.zone-summary .inventory-stat-icon :deep(svg) {
  width: 100%;
  height: 100%;
}
.zone-summary :is(.zone-no-stock,.zone-expiry) {
  min-height: 68px;
  padding-block: 8px;
}
.zone-summary .zone-expiry > div {
  container-type: inline-size;
}
.zone-summary .zone-expiry h2 {
  white-space: nowrap;
  font-size: clamp(11px,10cqi,15px);
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container zone-detail (max-width:480px){
 /* Ajusta el tamaño y el espacio de los elementos que coinciden con zone-summary. */
 .zone-summary .inventory-stat-card {
    padding-inline: 7px;
    gap: 5px;
  }
 .zone-summary .inventory-stat-icon {
    width: clamp(32px,10cqi,44px);
    height: clamp(36px,11cqi,44px);
  }
}
.zone-product-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.inventory-zone-main .inventory-storage-heading {
  flex-wrap: wrap;
}
.inventory-zone-main .inventory-storage-heading > div:first-child {
  flex: 1 1 260px;
  min-width: 0;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «escritorio». */
.zone-desktop-actions {
  max-width: 100%;
  margin-inline-start: auto;
  justify-content: flex-end;
}
.inventory-zone-main .zone-desktop-actions > :is(a,button) {
  white-space: nowrap;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container zone-detail (max-width:700px){
 /* Ajusta el tamaño y el espacio de «escritorio». */
 .zone-desktop-actions {
    gap: 6px;
  }
 .inventory-zone-main .zone-desktop-actions > :is(a,button) {
    padding-inline: 8px;
    font-size: 12px;
  }
 .zone-desktop-actions svg {
    width: 16px;
    height: 16px;
  }
}
.zone-compact-actions {
  display: none;
  margin: 0 0 16px;
}
.zone-compact-actions > :is(a,button) {
  flex: 1 1 0;
  min-width: 0;
  min-height: 44px;
  padding-inline: 4px;
  justify-content: center;
  text-align: center;
  white-space: normal;
  line-height: 1.2;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:560px){/* Ajusta el tamaño y el espacio de los elementos que coinciden con zone-compact-actions. */ .zone-compact-actions > :is(a,button) {
    font-size: 12px;
  }.zone-compact-actions > :is(a,button) svg {
    display: none;
  }}
.zone-expiry-dialog .inventory-dialog-heading {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.zone-refresh .is-refreshing {
  animation: zone-refresh-spin .85s linear infinite;
}
/* Define las etapas de la animación para que el cambio se vea continuo. */
@keyframes zone-refresh-spin{to {
    transform: rotate(360deg);
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(prefers-reduced-motion:reduce){/* Ajusta el aspecto de los elementos que coinciden con zone-refresh. */ .zone-refresh .is-refreshing {
    animation: none;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:560px){
 /* Ajusta el tamaño y el espacio de «producto». */
 .zone-product-actions {
    width: 100%;
  }
 .inventory-zone-main .zone-compact-actions {
    gap: clamp(4px,1.5vw,8px);
    flex-wrap: nowrap;
  }
 .inventory-zone-main .zone-compact-actions > :is(a,button) {
    padding-inline: 2px;
    font-size: clamp(9px,3vw,12px);
    white-space: nowrap;
  }
}
.inventory-zone-main .inventory-zone-table .zone-amount {
  text-align: center;
}
.inventory-zone-main .inventory-zone-table .zone-cost {
  text-align: left;
  font-size: clamp(11px,.95cqi,14px);
}
/* Ajusta el aspecto de «costo». */
.zone-cost > span {
  white-space: nowrap;
  overflow-wrap: normal;
}
.zone-minimum-link {
  color: #68aaff;
  text-decoration: underline;
  text-underline-offset: 3px;
}
#zone-products {
  scroll-margin-top: 20px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container zone-detail (max-width:1000px){/* Ajusta el tamaño y el espacio de «inventario». */ .inventory-zone-main .inventory-zone-table table {
    min-width: 1000px;
  }}

.zone-desktop-list-title {
  display: none;
}

/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (min-width: 781px) and (hover: hover) and (pointer: fine) {
 /* Ajusta la posición y la distribución, el tamaño y el espacio de «inventario». */
 .inventory-zone-main:not(.zone-native-inventory) .zone-product-filters {
  flex-basis: 380px;
  max-width: 568px;
  grid-template-columns: minmax(0, 5fr) minmax(0, 2fr);
 }
 .inventory-zone-main .zone-desktop-list.inventory-white-grid.receipt-grid {
  background: transparent;
 }
 .zone-desktop-list-title {
  display: block;
  margin: 0 0 10px;
 }
 /* Ajusta los colores y bordes de «inventario». */
 .inventory-zone-main .zone-desktop-list.receipt-grid table {
  border: 0;
  background: transparent;
 }
 .inventory-zone-main .zone-desktop-list.receipt-grid table tr,
 .inventory-zone-main .zone-desktop-list.receipt-grid table tbody tr td,
 .inventory-zone-main .zone-desktop-list.receipt-grid table tbody tr:is(:nth-child(even), :hover) td {
  background: transparent;
  color: inherit;
 }
 .inventory-zone-main .zone-desktop-list.receipt-grid table :is(th, td) {
  border: 0;
  border-bottom: 1px solid var(--border-color, var(--border, #d9e3f1));
  padding-block: 9px;
  line-height: 1.35;
 }
 .inventory-zone-main .zone-desktop-list.receipt-grid tbody tr:last-child td {
  border-bottom: 0;
 }
 .inventory-zone-main .zone-desktop-list.receipt-grid td strong {
  color: inherit;
 }
 .inventory-zone-main .zone-desktop-list .zone-minimum-link {
  color: var(--inventory-detail-link);
 }
 /* Ajusta el tamaño y el espacio de «escritorio · lista». */
 .zone-desktop-list .zone-product-name {
  font-weight: 700;
 }
}

.inventory-zone-main .zone-desktop-list.receipt-grid table thead th {
 padding-inline: clamp(6px, .6cqi, 8px);
 font-size: clamp(12px, 1.15cqi, 14px);
}
.inventory-zone-main .zone-compact-table thead th {
 font-size: clamp(13px, 1.95cqi, 17px);
}
.inventory-zone-main .zone-desktop-list.receipt-grid thead .inventory-sort-button {
 display: grid;
 grid-template-columns: minmax(0, 1fr) .8em;
 gap: clamp(4px, .4cqi, 6px);
 align-items: center;
 padding-inline-end: 3px;
 font-size: inherit;
 font-weight: inherit;
}
/* Ajusta el aspecto de «etiqueta». */
.zone-sort-label {
  overflow-wrap: normal;
}
.zone-sort-arrow {
  text-align: center;
  font-weight: 600;
}
.inventory-zone-main .zone-desktop-list.receipt-grid thead .inventory-sort-button,
.inventory-zone-main .zone-desktop-list.receipt-grid thead .inventory-sort-button > span {
 color: inherit;
}
.inventory-zone-main .zone-desktop-list.receipt-grid thead .inventory-sort-button:focus-visible {
 outline-color: currentColor;
}

/* Ajusta el tamaño y el espacio de «producto · mesa». */
.zone-product-table-scroll {
 min-width: 0;
 overflow-x: auto;
 overflow-anchor: none;
 overscroll-behavior-inline: contain;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */


/* The compact list is independent of the desktop grid and its striped rows. */
.inventory-zone-main .zone-section-title {
  font-size: clamp(21.186px,2.9425cqi,28.248px);
  font-weight: 750;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.zone-compact-list {
  display: none;
}
.zone-compact-index {
  width: 8%;
}
.zone-compact-name,.zone-compact-value {
  width: 25%;
}
.zone-compact-table :is(th:nth-child(3), .zone-compact-stock) {
  text-align: center;
}
.zone-compact-stock > span {
  display: block;
}
.zone-compact-table td:nth-child(4) {
  font-variant-numeric: tabular-nums;
}
/* Ajusta la posición y la distribución de «inventario». */
.zone-native-inventory .zone-compact-list {
  display: block;
}
.zone-native-inventory :is(.zone-desktop-list,.zone-desktop-actions) {
  display: none;
}
.zone-native-inventory .zone-compact-actions {
  display: flex;
}
/* Ajusta la posición y la distribución de «inventario». */
.inventory-zone-main.zone-native-inventory .inventory-storage-heading > div:first-child {
  flex: 0 1 auto;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width:800px), (max-width:900px) and (max-height:500px), (any-pointer:coarse) and (max-width:1366px) {
 /* Ajusta la posición y la distribución de «inventario». */
 .inventory-zone-main .inventory-storage-heading > div:first-child {
    flex: 0 1 auto;
  }
 .zone-compact-list {
    display: block;
  }
 :is(.zone-desktop-list,.zone-desktop-actions) {
    display: none;
  }
 /* Ajusta la posición y la distribución de los elementos que coinciden con zone-compact-actions. */
 .zone-compact-actions {
    display: flex;
  }
}
.inventory-zone-main .zone-product-actions .zone-loss-action {
 background:#8a4b10;
 border-color:#a26122;
 color:#fff;
}
.inventory-zone-main .zone-product-actions .zone-loss-action:hover {
 background:#743e0d;
 border-color:#92531a;
}
/* Ajusta el tamaño y el espacio de «escritorio». */
.zone-desktop-actions > .inventory-primary-button {
  margin-inline-end: 10px;
}

.zone-heading .zone-back {
  background: #2864b8;
  border-color: #2864b8;
  color: #fff;
}
.zone-heading .zone-back:hover {
  background: #20549e;
  border-color: #20549e;
}
.zone-heading .zone-back:focus-visible {
  outline: 2px solid #79aaf0;
  outline-offset: 3px;
}

.zone-heading .zone-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
/* Ajusta el tamaño y el espacio de los elementos que coinciden con zone-back-arrow. */
.zone-back-arrow {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.zone-compact-stock small, .zone-amount small {
  display: block;
}
.zone-expired-stock {
  color: #a31b34;
  font-weight: 600;
}
html[data-theme="dark"] .zone-expired-stock {
  color: #ff9aab;
}
</style>
