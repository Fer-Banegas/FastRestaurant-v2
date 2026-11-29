<script setup>
/* Este archivo reúne el funcionamiento de descontar. */
import {inventoryDraftScope,readInventoryDraft,writeInventoryDraft,removeInventoryDraft,INVENTORY_DRAFT_TTL} from '~/utils/inventoryDraftStore.js'
import {inventoryReceiptReturn} from '~/utils/inventoryReceiptReturn.js'
import {parseInventoryDecimal, displayInventoryDecimal} from '~/utils/inventoryDecimal'
import {operationUuid} from '~/utils/operationUuid'

/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read'],key:route=>route.fullPath})
/* Define el título que muestra el navegador. */
useHead({title:'Descontar inventario | FastRestaurant'})

const route = useRoute()
const {session} = useAuth()
const locationId = String(route.query.ubicacion ?? '')
/* Mantiene al día los datos de inventario cuando cambia la información de la que dependen. */
const inventoryReturn=computed(()=>inventoryReceiptReturn(route.query))
const {data, pending, error, refresh, initialRead} = useInventoryRead(
 () => '/api/inventario/bajas/catalogo?ubicacion=' + encodeURIComponent(locationId)
)
const quantities = reactive({})
const search = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const reason = ref('')
const expanded = reactive(new Set())
const page = ref(1)
const pageSize = 12
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const reviewDialog = ref(null)
const action = ref(null)
const rejection = ref('')
const submitting = ref(false)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const message = ref('')
const actionError = ref('')
const selectedVersions = new Map()
let requestPayload
// Separate scope from receipts and from other locations; returning never renews expiry.
/* Mantiene al día los datos de borrador cuando cambia la información de la que dependen. */
const lossDraftScope=computed(()=>session.value?inventoryDraftScope(session.value)+':loss:'+locationId:'')
let lossDraftReady=false,lossDraftUpdatedAt=0,lossDraftTimer
/* Prepara los datos de borrador, almacenamiento que usa esta operación. */
function lossDraftStorage(){try{return window.localStorage}catch{return null}}
/* Limpia los datos que corresponden a borrador. */
function clearLossDraft(){removeInventoryDraft(lossDraftStorage(),lossDraftScope.value);clearTimeout(lossDraftTimer)}
/* Vence los datos que corresponden a borrador. */
function expireLossDraft(){
 if(submitting.value){lossDraftTimer=setTimeout(expireLossDraft,1000);return}
 lossDraftReady=false
 for(const key of Object.keys(quantities))delete quantities[key]
 selectedVersions.clear();reason.value='';requestPayload=null;action.value=null
 reviewDialog.value?.close();clearLossDraft()
 message.value='El borrador de descuento venció tras dos horas sin editar.'
 nextTick(()=>{lossDraftReady=true})
}
/* Prepara los datos de borrador que usa esta operación. */
function persistLossDraft(){
 if(!lossDraftReady||!lossDraftScope.value)return
 if(!Object.keys(quantities).length&&!reason.value.trim()){clearLossDraft();return}
 const ok=writeInventoryDraft(lossDraftStorage(),lossDraftScope.value,{
  header:{reason:reason.value,location:locationId},
  rows:Object.keys(quantities).length?Object.entries(quantities).map(([id,quantity])=>({id,quantity:String(quantity),version:selectedVersions.get(id)})):[{pending:true}],
  requestPayload
 },lossDraftUpdatedAt||Date.now())
 if(!ok){message.value='No se pudo guardar el borrador de descuento en este navegador.';return}
 clearTimeout(lossDraftTimer)
 lossDraftTimer=setTimeout(expireLossDraft,Math.max(0,lossDraftUpdatedAt+INVENTORY_DRAFT_TTL-Date.now()))
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([quantities,reason],()=>{if(lossDraftReady){lossDraftUpdatedAt=Date.now();persistLossDraft()}},{deep:true,flush:'post'})
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 const draft=readInventoryDraft(lossDraftStorage(),lossDraftScope.value)
 if(draft&&draft.data.header.location===locationId){
  reason.value=typeof draft.data.header.reason==='string'?draft.data.header.reason:''
  for(const row of draft.data.rows){
   if(typeof row.id!=='string'||typeof row.quantity!=='string'||typeof row.version!=='string')continue
   quantities[row.id]=row.quantity;selectedVersions.set(row.id,row.version)
  }
  requestPayload=draft.data.requestPayload||null
  lossDraftUpdatedAt=draft.updatedAt
  lossDraftTimer=setTimeout(expireLossDraft,Math.max(0,draft.expiresAt-Date.now()))
  message.value='Se recuperó tu descuento pendiente. Revisa los saldos antes de solicitarlo.'
 }
 nextTick(()=>{lossDraftReady=true})
 window.addEventListener('pagehide',persistLossDraft)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{persistLossDraft();clearTimeout(lossDraftTimer);window.removeEventListener('pagehide',persistLossDraft)})


/* Prepara los datos de decimal que usa esta operación. */
function decimal(value) {
 return parseInventoryDecimal(String(value ?? '').trim().replace(',', '.'))
}
/* Muestra los datos que corresponden a cantidad. */
function showQuantity(value) {
 const units = decimal(value)
 return units===null ? value : displayInventoryDecimal(units)
}
const groups = computed(()=>{
 const products = new Map()
 for (const lot of data.value?.lots ?? []) {
  if (!products.has(lot.insumo_id)) products.set(lot.insumo_id,{id:lot.insumo_id,nombre:lot.nombre,unidad:lot.unidad,lots:[]})
  products.get(lot.insumo_id).lots.push(lot)
 }
 const query = search.value.trim().toLocaleLowerCase()
 return [...products.values()].filter(product=>!query||product.nombre.toLocaleLowerCase().includes(query)||
  product.lots.some(lot=>lot.lote.toLocaleLowerCase().includes(query)))
})
/* Mantiene al día los datos de páginas cuando cambia la información de la que dependen. */
const pages = computed(()=>Math.max(1,Math.ceil(groups.value.length/pageSize)))
const visible = computed(()=>groups.value.slice((page.value-1)*pageSize,page.value*pageSize))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,()=>{page.value=1})
watch(pages,value=>{page.value=Math.min(page.value,value)})

/* Prepara los datos de total, existencias que usa esta operación. */
function totalStock(product) {
 return displayInventoryDecimal(product.lots.reduce((total,lot)=>total+(decimal(lot.fisico) ?? 0n),0n))
}
const selectable = lot => (decimal(lot.disponible) ?? 0n)>0n
/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selected = computed(()=>(data.value?.lots ?? []).filter(lot=>(lot.id in quantities)))
/* Prepara los datos de lote, cantidad, error que usa esta operación. */
function lotQuantityError(lot) {
 if (!(lot.id in quantities)) return ''
 if (selectedVersions.get(lot.id)!==lot.version) return 'El saldo cambió. Vuelve a seleccionar el lote.'
 const amount = decimal(quantities[lot.id])
 if (!amount || amount<=0n || amount>decimal(lot.disponible)) return 'Ingresa una cantidad positiva dentro del saldo disponible.'
 if ((lot.dimension==='conteo'||lot.unidad==='PORCION') && amount%1000000n) return 'Ingresa una cantidad entera.'
 return ''
}
const issue = computed(()=>{
 if (!selected.value.length) return 'Selecciona al menos un lote.'
 if (selected.value.length>100) return 'Selecciona un máximo de 100 lotes.'
 if (selected.value.some(lot=>lotQuantityError(lot))) return 'Revisa las cantidades seleccionadas.'
 if (!reason.value.trim()) return 'Escribe el motivo de la baja.'
 return ''
})
/* Alterna los datos que corresponden a lote. */
function toggleLot(lot, enabled) {
 if (enabled && selectable(lot)) {
  selectedVersions.set(lot.id,lot.version)
  quantities[lot.id]=showQuantity(lot.disponible)
 } else {
  selectedVersions.delete(lot.id)
  delete quantities[lot.id]
 }
}
/* Alterna los datos que corresponden a producto. */
function toggleProduct(product) {
 const lots = product.lots.filter(selectable)
 const enabled = !lots.every(lot=>(lot.id in quantities))
 if (enabled) expanded.add(product.id)
 for (const lot of lots) toggleLot(lot,enabled)
}
function toggleExpanded(product) {
 if (expanded.has(product.id)) expanded.delete(product.id)
 else expanded.add(product.id)
}

async function openReview(kind, request = null) {
 if (submitting.value || (kind==='request' && (issue.value || pending.value || error.value))) return
 actionError.value=''
 rejection.value=''
 action.value={kind,request}
 await nextTick()
 if (reviewDialog.value && !reviewDialog.value.open) reviewDialog.value.showModal()
}

async function confirm() {
 const current = action.value
 if (!current || submitting.value) return
 if (current.kind==='request' && (issue.value || pending.value || error.value)) return
 if (current.kind==='reject' && !rejection.value.trim()) return
 submitting.value=true
 actionError.value=''
 try {
  const options={method:'POST',headers:{'X-FastRestaurant-Request':'1'}}
  if (current.kind==='request') {
   const body={location:locationId,reason:reason.value.trim(),rows:selected.value.map(lot=>({
    id:lot.id,version:lot.version,quantity:displayInventoryDecimal(decimal(quantities[lot.id]))
   }))}
   const signature=JSON.stringify(body)
   if (requestPayload?.signature!==signature) requestPayload={signature,operation:operationUuid()}
   persistLossDraft()
   await $fetch('/api/inventario/bajas',{...options,body:{...body,operation:requestPayload.operation}})
   for (const id of Object.keys(quantities)) delete quantities[id]
   selectedVersions.clear()
   reason.value=''
   requestPayload=null
   clearLossDraft()
   message.value='Solicitud registrada. Queda pendiente de aprobación.'
  } else {
   await $fetch('/api/inventario/bajas/'+current.request.id+'/revision',{
    ...options,body:{decision:current.kind,reason:rejection.value.trim()}
   })
   message.value=current.kind==='approve'?'Solicitud aprobada y baja aplicada.':'Solicitud rechazada.'
  }
  reviewDialog.value.close()
  await refresh()
 } catch (err) {
  actionError.value=err.data?.message || 'No se pudo completar la operación. Intenta nuevamente.'
 } finally {
  submitting.value=false
 }
}
/* Define las opciones de estado que se usan en esta sección. */
const status = {solicitado:'Pendiente de aprobación',aplicado:'Aplicada',rechazado:'Rechazada'}
/* Prepara los datos de fecha que usa esta operación. */
const date = value=>new Intl.DateTimeFormat('es-HN',{
 dateStyle:'short',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'
}).format(new Date(value))

await initialRead
</script>

<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de descontar. -->
 <EstructuraSistema v-model:search="search" view="inventario" search-placeholder="Buscar insumo o lote…" search-label="Buscar insumo o lote">
  <main class="inventory-main loss-main">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="inventory-page-heading loss-heading">
    <div><h1>Descontar inventario</h1><p v-if="data">{{ data.location.nombre }}</p></div>
    <!-- Usa el componente BotonRegresarInventario para el funcionamiento de descontar. -->
    <BotonRegresarInventario  :to="inventoryReturn" />
   </header>
   <p v-if="error" class="inventory-validation-banner" role="alert">{{ error }} <button type="button" class="inventory-secondary-button" @click="refresh()">Reintentar</button></p>
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <template v-if="data">
    <p v-if="message" role="status" class="inventory-list-summary">{{ message }}</p>
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form class="inventory-list-panel loss-form" @submit.prevent="openReview('request')">
     <p>Selecciona lotes completos o ajusta la cantidad de cada lote. Un supervisor distinto de quien solicita debe aprobar la baja.</p>
     <label class="flow-field"><span>Motivo de la baja *</span><textarea v-model="reason" maxlength="500" rows="3" required placeholder="Describe por qué se da de baja el inventario." /></label>
     <label class="flow-field"><span>Buscar</span><input v-model="search" type="search" placeholder="Buscar insumo o lote…" /></label>
     <div class="inventory-list-panel loss-products">
      <h2 class="inventory-list-title">Listado de productos</h2>
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="inventory-list-table loss-table">
       <thead><tr><th scope="col">Insumo y lote</th><th scope="col">Saldo actual</th><th scope="col">Cantidad a retirar</th></tr></thead>
       <tbody>
        <template v-for="product in visible" :key="product.id">
         <tr class="loss-product">
          <th scope="row"><button type="button" class="loss-lots-toggle" :aria-expanded="expanded.has(product.id)" @click="toggleExpanded(product)"><strong>{{ product.nombre }}</strong><span>Lotes ({{ product.lots.length }})</span></button></th>
          <td>{{ totalStock(product) }} {{ product.unidad }}</td>
          <td><button type="button" class="inventory-secondary-button loss-select-all" :disabled="!product.lots.some(selectable)" :aria-label="'Seleccionar o quitar todos los lotes de '+product.nombre" :aria-pressed="product.lots.some(selectable)&&product.lots.filter(selectable).every(lot=>(lot.id in quantities))" @click="toggleProduct(product)">Todos</button></td>
         </tr>
         <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
         <template v-if="expanded.has(product.id)">
          <!-- Repite esta fila una vez por cada registro disponible. -->
          <tr v-for="lot in product.lots" :key="lot.id" class="loss-lot">
           <th scope="row">
            <label class="loss-lot-check"><input type="checkbox" :checked="(lot.id in quantities)" :disabled="!selectable(lot)" @change="toggleLot(lot,$event.target.checked)" /><span>{{ lot.lote }}</span></label>
            <small>{{ lot.vencimiento ? (lot.vencido?'Venció ':'Vence ')+lot.vencimiento.split('-').reverse().join('/') : 'Sin vencimiento' }}</small>
            <small v-if="lot.bloqueado">Bloqueado</small>
           </th>
           <td>{{ showQuantity(lot.fisico) }} {{ lot.unidad }}<small v-if="decimal(lot.reservado)>0n">{{ showQuantity(lot.reservado) }} reservadas</small></td>
           <td>
            <input v-if="(lot.id in quantities)" v-model.trim="quantities[lot.id]" type="text" :inputmode="lot.dimension==='conteo'?'numeric':'decimal'" :aria-label="'Cantidad del lote '+lot.lote" :aria-invalid="Boolean(lotQuantityError(lot))" />
            <small v-if="lotQuantityError(lot)" class="field-error">{{ lotQuantityError(lot) }}</small>
            <small v-else-if="selectable(lot)">{{ showQuantity(lot.disponible) }} {{ lot.unidad }} máx.</small>
           </td>
          </tr>
         </template>
        </template>
        <tr v-if="!visible.length"><td colspan="3">No hay lotes para mostrar.</td></tr>
       </tbody>
      </table>
      <!-- Usa el componente PaginacionSistema para el funcionamiento de descontar. -->
      <PaginacionSistema v-if="pages>1" v-model="page" :pages="pages" label="Páginas de insumos">{{ groups.length }} insumos</PaginacionSistema>
     </div>
     <div class="inventory-list-summary"><strong>Lotes seleccionados: {{ selected.length }}</strong><span v-if="issue" id="loss-issue">{{ issue }}</span></div>
     <div class="loss-actions"><button type="submit" class="inventory-primary-button" :disabled="Boolean(issue)||pending||Boolean(error)" :aria-describedby="issue?'loss-issue':undefined">Revisar solicitud</button></div>
    </form>

    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="inventory-list-panel loss-requests" aria-labelledby="loss-requests-title">
     <h2 id="loss-requests-title" class="inventory-list-title">{{ data.reviewer ? 'Solicitudes de baja' : 'Mis solicitudes de baja' }}</h2>
     <p v-if="!data.requests.length">{{ data.reviewer ? 'No hay solicitudes en esta sucursal.' : 'No tienes solicitudes en esta ubicación.' }}</p>
     <details v-for="request in data.requests" :key="request.id" class="loss-request">
      <summary><strong>{{ status[request.estado] }}</strong><span>{{ date(request.solicitado_en) }} · {{ request.solicitante }} · {{ request.ubicacion }}</span></summary>
      <p>{{ request.motivo }}</p>
      <ul class="loss-review-list"><li v-for="(lot,i) in request.lotes" :key="i"><span>{{ lot.nombre }} · {{ lot.lote }}</span><strong>{{ showQuantity(lot.cantidad) }} {{ lot.unidad }}</strong></li></ul>
      <p v-if="request.supervisor">Revisó {{ request.supervisor }}</p>
      <p v-if="request.motivo_rechazo">{{ request.motivo_rechazo }}</p>
      <div v-if="data.reviewer && !request.propia && request.estado==='solicitado'" class="loss-actions">
       <!-- Botón «Rechazar». Permite usar esta acción con el ratón o el teclado. -->
       <button type="button" class="inventory-secondary-button" @click="openReview('reject',request)">Rechazar</button>
       <!-- Botón «Revisar y aprobar». Permite usar esta acción con el ratón o el teclado. -->
       <button type="button" class="inventory-primary-button" @click="openReview('approve',request)">Revisar y aprobar</button>
      </div>
     </details>
    </section>
   </template>

   <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
   <dialog ref="reviewDialog" class="inventory-small-dialog loss-dialog" aria-labelledby="loss-dialog-title" @cancel="submitting && $event.preventDefault()">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form v-if="action" @submit.prevent="confirm">
     <h2 id="loss-dialog-title">{{ {request:'Revisar solicitud de baja',approve:'Aprobar baja de inventario',reject:'Rechazar solicitud'}[action.kind] }}</h2>
     <p>{{ action.request?.motivo ?? reason }}</p>
     <ul v-if="action.kind==='request'" class="loss-review-list"><li v-for="lot in selected" :key="lot.id"><span>{{ lot.nombre }} · {{ lot.lote }}</span><strong>{{ quantities[lot.id] }} {{ lot.unidad }}</strong></li></ul>
     <ul v-else class="loss-review-list"><li v-for="(lot,i) in action.request.lotes" :key="i"><span>{{ lot.nombre }} · {{ lot.lote }}</span><strong>{{ showQuantity(lot.cantidad) }} {{ lot.unidad }}</strong></li></ul>
     <label v-if="action.kind==='reject'" class="flow-field"><span>Motivo del rechazo *</span><textarea v-model="rejection" maxlength="500" rows="3" required /></label>
     <p v-else-if="action.kind==='approve'">Al confirmar, se descontarán estas cantidades de los lotes indicados.</p>
     <p v-if="actionError" class="inventory-validation-banner" role="alert">{{ actionError }}</p>
     <div class="loss-actions">
      <!-- Usa el componente BotonRegresarInventario para el funcionamiento de descontar. -->
      <BotonRegresarInventario  :disabled="submitting" @click="reviewDialog.close()">Volver</BotonRegresarInventario>
      <button class="inventory-primary-button" :disabled="submitting || (action.kind==='reject' && !rejection.trim())" type="submit">
       {{ submitting ? 'Guardando…' : {request:'Enviar a aprobación',approve:'Aprobar y descontar',reject:'Confirmar rechazo'}[action.kind] }}
      </button>
     </div>
    </form>
   </dialog>
  </main>
 </EstructuraSistema>
</template>

<style scoped>
/* Ajusta el tamaño y el espacio de los elementos que coinciden con loss-main. */
.loss-main { max-width: 1100px; }
.loss-heading, .loss-actions { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 12px; }
.loss-actions { justify-content: flex-end; margin-top: 16px; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «formulario». */
.loss-form, .loss-requests { display: grid; gap: 14px; margin-bottom: 16px; }
.loss-form p, .loss-requests p { margin: 0; }
.loss-form .flow-field { max-width: 520px; }
/* Ajusta el tamaño y el espacio de «productos». */
.loss-products { min-width: 0; }
.loss-table th:first-child { width: 45%; }
.loss-table :is(th,td) { vertical-align: top; overflow-wrap: anywhere; }
.loss-table small { display: block; margin-top: 4px; }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de los elementos que coinciden con loss-lots-toggle. */
.loss-lots-toggle { display: grid; gap: 5px; text-align: start; border: 0; padding: 0; background: transparent; color: inherit; min-height: 44px; }
.loss-lots-toggle span { text-decoration: underline; }
.loss-lot { background: color-mix(in srgb, var(--bg-input, #eceff4) 45%, transparent); }
.loss-lot-check { display: flex; gap: 8px; align-items: start; min-height: 30px; }
.loss-lot-check input { flex: none; width: 20px; height: 20px; accent-color: #ed142c; }
.loss-lot td input { width: 100%; max-width: 130px; min-height: 40px; padding: 5px; border-radius: 8px; border: 1px solid var(--border-color, #c4cee1); color: inherit; background: var(--bg-input, #f5f6fa); }
/* Ajusta el tamaño y el espacio de los elementos que coinciden con loss-select-all. */
.loss-select-all { min-height: 42px; padding-inline: 8px; }
.loss-request { border: 1px solid var(--border-color, #c4cee1); border-radius: 10px; padding: 12px; overflow-wrap: anywhere; }
.loss-request summary { cursor: pointer; min-height: 35px; }
.loss-request summary span { display: block; margin-top: 4px; }
/* Ajusta el tamaño y el espacio de «lista». */
.loss-review-list { list-style: none; padding: 0; margin: 14px 0; overflow-wrap: anywhere; }
.loss-review-list li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--border-color, #c4cee1); }
.loss-review-list strong { flex-shrink: 0; }
/* Ajusta el tamaño y el espacio de «ventana». */
.loss-dialog { width: min(100% - 24px, 620px); max-height: calc(100dvh - 24px); overflow: auto; }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 600px) {
 /* Ajusta el tamaño y el espacio de «mesa». */
 .loss-table :is(th,td) { padding-inline: 5px; }
 .loss-form, .loss-products, .loss-requests { padding: 10px; }
}
</style>
