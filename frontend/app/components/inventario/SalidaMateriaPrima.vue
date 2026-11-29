<script setup>
/* Este archivo reúne el funcionamiento de salida materia prima. */
import { compatibleConservation } from '~/utils/inventoryConservation'
import SubtotalLote from './SubtotalLote.vue'
import PaginacionSistema from '~/components/comunes/PaginacionSistema.vue'
import {operationUuid} from '~/utils/operationUuid'
import {outgoingReport,outgoingPrintHtml,outgoingColumns,outgoingResultRowCount,outgoingMoney,outgoingQuantityTotals,outgoingReviewLines} from '~/utils/inventoryOutgoingReport'
import {printInventoryHtml,inventoryTablePdf,downloadStatus} from '~/utils/inventoryStatusExport.client'
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['registered','workspace-active'])
const {session}=useAuth()
const workspaceActive=ref(false)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(workspaceActive,active=>emit('workspace-active',active),{flush:'sync'})
const dialog=ref(null),sourceId=ref(''),catalog=ref(null),detail=ref(null),loading=ref(false),saving=ref(false),exporting=ref(false),error=ref(''),search=ref(''),destination=ref(''),reasonCode=ref(''),comments=ref(''),confirmed=ref(false),operation=ref('')
const review=ref(null),successDialog=ref(null),successActive=ref(false)
const displayDetail=computed(()=>detail.value||review.value)
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const shareFeedback=ref('')
const confirmationDialog=ref(null),productPage=ref(1),detailPage=ref(1)
const pageSize=10
const expandedProduct = ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const lotPage = ref(1)
const productPageBody = ref(null), detailPageBody = ref(null), lotPageBody = ref(null)
useTabPanelMotion(productPage, productPageBody)
useTabPanelMotion(detailPage, detailPageBody)
useTabPanelMotion(lotPage, lotPageBody)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(detailPage, () => { expandedProduct.value = null })

function toggleLots(productKey) {
 expandedProduct.value = expandedProduct.value === productKey ? null : productKey
 lotPage.value = 1
}
/* Fija los datos que corresponden a lote, página. */
function setLotPageBody(productKey, element) {
 if (expandedProduct.value === productKey) lotPageBody.value = element
}
const productPageSize=15
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const quantities=reactive({}),selected=reactive({})
const canRegister=computed(()=>session.value?.permisos?.includes('inventario.salidas.registrar'))
const transferOrigin=computed(()=>detail.value?.document.origen_nombre||catalog.value?.source.nombre||'Ubicación de origen')
const transferDestination=computed(()=>detail.value?.document.destino_nombre||catalog.value?.destinations.find(place=>place.id===destination.value)?.nombre||'Seleccionar destino')
let request=0
const number=v=>new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(v))
/* Mantiene al día los datos de productos cuando cambia la información de la que dependen. */
const products=computed(()=>{
 const groups=new Map()
 const minimums=new Map((catalog.value?.minimums||[]).map(item=>[item.insumo_id,item.minimo]))
 const destinationType=catalog.value?.destinations.find(place=>place.id===destination.value)?.tipo_conservacion
 for(const lot of catalog.value?.lots||[]){
  if(!compatibleConservation(catalog.value?.conservationEnforced,destinationType,lot.tipos_conservacion))continue
  let row=groups.get(lot.insumo_id);if(!row){row={id:lot.insumo_id,name:lot.nombre,code:lot.codigo,unit:lot.unidad,available:0n,minimum:minimums.get(lot.insumo_id)??null,unknownCost:false};groups.set(row.id,row)}row.available+=units(lot.disponible);row.unknownCost||=lot.costo_unitario===null}
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}))
})
const visibleProducts=computed(()=>products.value.filter(p=>(p.name+' '+p.code).toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const productPages=computed(()=>Math.max(1,Math.ceil(visibleProducts.value.length/productPageSize)))
const detailPages=computed(()=>Math.max(1,Math.ceil(detailProducts.value.length/pageSize)))
/* Mantiene al día los datos de producto cuando cambia la información de la que dependen. */
const productOffset=computed(()=>(productPage.value-1)*productPageSize)
const pageProducts=computed(()=>visibleProducts.value.slice(productOffset.value,productOffset.value+productPageSize))
let productSwipe=null

/* Inicia los datos que corresponden a producto. */
function startProductSwipe(event) {
 productSwipe=productPages.value>1 && event.touches.length===1 ? event.touches[0] : null
}

/* Cancela los datos que corresponden a producto. */
function cancelProductSwipe() {
 productSwipe=null
}

/* Completa los datos que corresponden a producto. */
function finishProductSwipe(event) {
 const start=productSwipe
 cancelProductSwipe()
 const end=event.changedTouches[0]
 if (!start || event.touches.length || end?.identifier!==start.identifier || loading.value || saving.value) return

 const dx=end.clientX-start.clientX
 const dy=end.clientY-start.clientY
 if (Math.abs(dx)<48 || Math.abs(dx)<1.5*Math.abs(dy)) return

 const nextPage=productPage.value+(dx<0 ? 1 : -1)
 if (nextPage>=1 && nextPage<=productPages.value) productPage.value=nextPage
}
/* Mantiene al día los datos de página cuando cambia la información de la que dependen. */
const pageDetails=computed(()=>detailProducts.value.slice((detailPage.value-1)*pageSize,detailPage.value*pageSize))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,()=>productPage.value=1)
watch(destination,()=>{
 productPage.value=1
 const compatibleIds=new Set(products.value.map(product=>product.id))
 for(const id of Object.keys(selected)){
  if(!compatibleIds.has(id)){delete selected[id];delete quantities[id]}
 }
})
watch(productPages,pages=>productPage.value=Math.min(productPage.value,pages))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(displayDetail, () => {
 detailPage.value = 1
 expandedProduct.value = null
})
/* Prepara los datos de unidades que usa esta operación. */
function units(value){if(!/^\d+(?:\.\d{1,6})?$/.test(String(value)))return 0n;const [a,b='']=String(value).split('.');return BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'))}
const rows=computed(()=>products.value.filter(p=>selected[p.id]).map(p=>({productId:p.id,quantity:quantities[p.id]||''})))
const wholeQuantityFormat = new Intl.NumberFormat('en-US')
const wholeQuantityPattern = /^\d{1,9}$/

/* Prepara el texto de los datos que corresponden a cantidad. */
function displayQuantity(value) {
 return value ? wholeQuantityFormat.format(Number(value)) : ''
}

/* Actualiza los datos que corresponden a cantidad. */
function updateQuantity(productId, event) {
 const input = event.target
 const digits = input.value.replaceAll(',', '')
 if (digits && !wholeQuantityPattern.test(digits)) {
  input.value = displayQuantity(quantities[productId])
  return
 }

 const digitsAfterCaret = input.value.slice(input.selectionStart).replaceAll(',', '').length
 const value = digits.replace(/^0+(?=\d)/, '')
 quantities[productId] = value
 selected[productId] = value !== ''
 input.value = displayQuantity(value)

 let caret = input.value.length
 let remaining = digitsAfterCaret
 while (caret > 0 && remaining > 0) {
  caret--
  if (input.value[caret] !== ',') remaining--
 }
 input.setSelectionRange(caret, caret)
}

/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selectedReason = computed(() => catalog.value?.reasons?.find(option => option.code === reasonCode.value))
const reasonSummary = computed(() => {
 const label = selectedReason.value?.label ?? ''
 return comments.value.trim() ? `${label} · ${comments.value.trim()}` : label
})

const transferIssue = computed(() => {
 if (!destination.value) return 'Selecciona el destino de la transferencia.'
 if (!selectedReason.value) return 'Selecciona el motivo de la salida.'
 if (selectedReason.value.requiresComments && !comments.value.trim()) return 'Escribe un comentario para el motivo Otros.'
 if (comments.value.trim().length > selectedReason.value.maxComments) return `Los comentarios admiten hasta ${selectedReason.value.maxComments} caracteres.`
 if (!rows.value.length) return 'Selecciona al menos un insumo e ingresa la cantidad a retirar.'
 if (rows.value.length > 30) return 'Selecciona un máximo de 30 insumos.'
 for (const product of products.value) {
  if (!selected[product.id]) continue
  if (!quantities[product.id]) return `Ingresa la cantidad a retirar de ${product.name}.`
  if (product.unknownCost) return `Revisa el costo de ${product.name}.`
  const issue = quantityError(product)
  if (issue) return `${product.name}: ${issue}`
 }
 return ''
})
const invalid = computed(() => Boolean(transferIssue.value))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const continueIssue = computed(() => transferIssue.value ||
 (!confirmed.value ? 'Marca la casilla de confirmación de la salida.' : ''))
/* Prepara los datos de cantidad, error que usa esta operación. */
function quantityError(product){
 if(!selected[product.id]||!quantities[product.id])return ''
 const value=quantities[product.id]
 if(!wholeQuantityPattern.test(value))return 'Ingresa un número entero de hasta nueve dígitos.'
 const quantity=units(value)
 if(quantity>product.available)return 'La cantidad supera el disponible.'
 if(quantity<=0n)return 'La cantidad debe ser mayor que cero.'
 return ''
}
const quantityNotices = computed(() => {
 const notices = {}
 for (const product of pageProducts.value) {
  const value = quantities[product.id]
  if (!selected[product.id] || !value) continue

  const error = quantityError(product)
  if (error) {
   notices[product.id] = { message: error, error: true }
   continue
  }
  const remaining = product.available - units(value)
  if (remaining === 0n) {
   notices[product.id] = { message: 'Vas a dejar sin stock este insumo.' }
   continue
  }
  if (product.minimum === null) continue

  const minimum = units(product.minimum)
  if (remaining <= minimum) {
   notices[product.id] = {
    message: remaining === minimum
     ? 'Dejarás el producto con stock mínimo.'
     : 'El retiro actual dejará el stock menor al mínimo.'
   }
  }
 }
 return notices
})
const detailProducts = computed(() => {
 const productsByCode = new Map()
 for (const row of displayDetail.value?.rows || []) {
  const key = JSON.stringify([row.codigo_insumo, row.unidad])
  if (!productsByCode.has(key)) {
   productsByCode.set(key, { key, name: row.nombre_insumo, lots: [], cost: 0n })
  }
  const product = productsByCode.get(key)
  product.lots.push(row)
  product.cost += units(row.cantidad) * units(row.costo_unitario)
 }
 return [...productsByCode.values()].map(product => {
  const cents = (product.cost + 5000000000n) / 10000000000n
  return {
   ...product,
   quantity: outgoingQuantityTotals(product.lots).join(' · '),
   amount: outgoingMoney(`${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`)
  }
 })
})
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const estimated=computed(()=>{
 let total=0n
 for(const r of rows.value){let remaining=units(r.quantity);for(const lot of catalog.value?.lots.filter(l=>l.insumo_id===r.productId)||[]){const q=remaining<units(lot.disponible)?remaining:units(lot.disponible);if(q)total+=q*units(lot.costo_unitario||'0');remaining-=q;if(!remaining)break}}
 return (Number((total+5000000000n)/10000000000n)/100).toFixed(2)
})
/* Restablece los datos que corresponden a selección. */
function resetSelection(){destination.value='';reasonCode.value='';comments.value='';confirmed.value=false;operation.value=operationUuid();for(const key of Object.keys(quantities))delete quantities[key];for(const key of Object.keys(selected))delete selected[key]}
async function open(source) {
 const current = ++request
 workspaceActive.value = true
 review.value = null
 successActive.value = false
 shareFeedback.value = ''
 productPage.value = 1
 detailPage.value = 1
 sourceId.value = source
 catalog.value = null
 detail.value = null
 search.value = ''
 error.value = ''
 resetSelection()
 loading.value = true

 try {
  const data = await $fetch('/api/inventario/salidas/catalogo', { query: { origen: source } })
  if (current === request) catalog.value = data
 } catch (e) {
  if (current === request) error.value = e.data?.message || 'No se pudo consultar el inventario.'
 } finally {
  if (current === request) loading.value = false
 }

 await nextTick()
 if (current !== request || !dialog.value) return
 dialog.value.scrollIntoView({block:'start'})
}
function close(){if(saving.value)return;confirmationDialog.value?.close();successDialog.value?.close();successActive.value=false;request++;workspaceActive.value=false}
function continueReview(){if(saving.value||invalid.value||!confirmed.value||!canRegister.value)return;error.value='';try{review.value={...outgoingReviewLines(rows.value,catalog.value.lots),document:{origen_nombre:transferOrigin.value,destino_nombre:transferDestination.value,responsable_nombre:session.value.usuario.nombre,motivo:reasonSummary.value}};detailPage.value=1;dialog.value?.scrollIntoView({block:'start'})}catch(e){error.value=e.message}}
/* Completa los datos que corresponden a salida. */
function finishOutgoing() { close() }
function requestConfirmation(){if(!review.value||saving.value||invalid.value||!confirmed.value||!canRegister.value)return;confirmationDialog.value.showModal()}
/* Prepara los datos de salida que usa esta operación. */
async function approveOutgoing(){confirmationDialog.value.close();await save()}
async function save(){if(!review.value||saving.value||invalid.value||!confirmed.value||!canRegister.value)return;saving.value=true;error.value='';try{
 detail.value=await $fetch('/api/inventario/salidas',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{operation:operation.value,source:sourceId.value,destination:destination.value,reasonCode:reasonCode.value,comments:comments.value,snapshot:catalog.value.snapshot,rows:rows.value,confirm:true}})
 review.value = null
 emit('registered')
 resetSelection()
 successActive.value = true
 await nextTick()
 successDialog.value.showModal()
 const registeredReport = report.value
 requestAnimationFrame(() => setTimeout(() => {
  if (successDialog.value?.open && report.value === registeredReport) {
   void outgoingPdf(registeredReport).catch(() => {})
  }
 }, 0))
 }catch(e){error.value=e.data?.message||'No se pudo confirmar la salida. Conserva la selección y reintenta con esta misma operación.'}finally{saving.value=false}}
/* Mantiene al día los datos de reporte cuando cambia la información de la que dependen. */
const report=computed(()=>detail.value?outgoingReport(detail.value,session.value?.sucursal?.nombre||'',session.value?.sucursal?.zonaHoraria):null)
let preparedReport
let preparedPdf

/* Prepara los datos de salida, PDF que usa esta operación. */
function outgoingPdf(receipt) {
 if (preparedReport !== receipt) {
  preparedReport = receipt
  const r = receipt
  preparedPdf = inventoryTablePdf({title:r.title,detailFontSize:24,details:[...r.details,'Solo rebaja el origen. Destino previsto; sin ingreso automático.'],columns:outgoingColumns,records:r.records,sections:[{title:'Registro manual de resultados · completar por el comercio',columns:['Insumo / cantidad','Producto obtenido','Cantidad / unidad obtenida','Ubicación / fecha de ingreso','Folio / sobrante'],widths:[170,180,140,170,140],records:Array.from({length:outgoingResultRowCount},()=>Array(5).fill(''))}],widths:[85,180,95,65,65,90,100],footer:'Resultados e ingresos posteriores se registran manualmente por el comercio.',signatures:[['Entregado por',r.signer],['Recibido por','Nombre y firma: __________________']]})
  const pending = preparedPdf
  void pending.catch(() => {
   if (preparedPdf === pending) {
    preparedReport = undefined
    preparedPdf = undefined
   }
  })
 }
 return preparedPdf
}

/* Prepara los datos de PDF que usa esta operación. */
async function pdf(action = 'download') {
 const receipt = report.value
 if (!receipt || exporting.value) return
 const fromSuccess = successActive.value
 exporting.value = true
 error.value = ''
 shareFeedback.value = ''
 try {
  const blob = await outgoingPdf(receipt)
  const isCurrent = () => workspaceActive.value && report.value === receipt &&
   (!fromSuccess || successDialog.value?.open)
  if (!isCurrent()) return
  const name = `FastRestaurant-${receipt.code}.pdf`
  if (action === 'share') {
   const file = new File([blob], name, { type: 'application/pdf' })
   const android = window.FastRestaurantAndroid
   if (typeof android?.compartirPdf === 'function') {
    const data = await new Promise((resolve, reject) => {
     const reader = new FileReader()
     reader.onload = () => resolve(reader.result.split(',')[1])
     reader.onerror = reject
     reader.readAsDataURL(file)
    })
    if (isCurrent()) android.compartirPdf(name, data)
    return
   }
   if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: receipt.title, files: [file] })
    return
   }
   shareFeedback.value = 'PDF descargado. Puedes adjuntarlo en WhatsApp u otra aplicación.'
  }
  downloadStatus(blob, name)
 } catch (e) {
  if (e.name !== 'AbortError') error.value = 'No se pudo exportar o compartir el PDF. Puedes intentar nuevamente o imprimir.'
 } finally {
  exporting.value = false
 }
}
defineExpose({open, loading})
</script>
<template>
 <main v-show="workspaceActive" ref="dialog" class="inventory-main outgoing-dialog outgoing-workspace" aria-labelledby="outgoing-title">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header class="outgoing-heading" :class="{ 'outgoing-heading--compact': !detail || successActive }"><div><h2 id="outgoing-title">Transferir inventario</h2><p>Salida de materia prima: <span class="outgoing-source-name">{{ catalog?.source.nombre || 'Ubicación de origen' }}</span></p></div><div class="outgoing-heading-actions"><template v-if="detail&&!successActive"><button type="button" class="inventory-secondary-button" @click="printInventoryHtml(outgoingPrintHtml(report))">Imprimir comprobante</button><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf()">Exportar PDF</button><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf('share')">Compartir</button></template><BotonRegresarInventario :disabled="saving" @click="close" /></div></header>
  <p v-if="shareFeedback" role="status" class="outgoing-share-feedback">{{ shareFeedback }}</p>
  <dl class="outgoing-user"><div><dt>Usuario:</dt><dd>{{ session?.usuario.nombre }}</dd></div><div><dt>Cuenta:</dt><dd>{{ session?.usuario.identificador }}</dd></div><div><dt>Sucursal:</dt><dd>{{ session?.sucursal.nombre }}</dd></div></dl>
  <figure v-if="displayDetail" class="outgoing-flow" aria-label="Origen y destino previsto de la salida">
   <div class="outgoing-flow-route">
    <div class="outgoing-flow-place"><strong>Origen</strong><span>{{ transferOrigin }}</span></div>
    <svg class="outgoing-flow-arrow" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h54M48 3l10 9-10 9" /></svg>
    <div class="outgoing-flow-place"><strong>Destino</strong><span>{{ transferDestination }}</span></div>
   </div>
   <figcaption>Salida desde <strong>{{ transferOrigin }}</strong><template v-if="destination||detail"> con destino previsto a <strong>{{ transferDestination }}</strong></template><template v-else>; selecciona la unidad de destino</template>.</figcaption>
  </figure>
  <p v-if="error" role="alert" class="inventory-validation-banner">{{ error }}</p>
  <p v-if="loading" role="status">Consultando inventario…</p>
  <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
  <template v-if="displayDetail">
   <h3 class="outgoing-review-title">{{ detail ? 'Salida registrada · '+displayDetail.document.codigo : 'Revisar salida de inventario' }}</h3>
   <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
   <section class="inventory-list-panel" aria-labelledby="outgoing-detail-title">
    <h4 id="outgoing-detail-title" class="inventory-list-title">Listado de productos</h4>
    <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
    <table class="inventory-list-table outgoing-detail-table">
     <thead>
      <tr>
       <th scope="col">#</th>
       <th scope="col">Nombre</th>
       <th scope="col">Cantidad</th>
       <th scope="col">Costo de salida</th>
      </tr>
     </thead>
     <tbody ref="detailPageBody">
      <template v-for="(product, index) in pageDetails" :key="product.key">
       <tr :class="{ 'outgoing-product-expanded': expandedProduct === product.key }">
        <td>{{ (detailPage - 1) * pageSize + index + 1 }}</td>
        <th scope="row">
         {{ product.name }}
         <!-- Botón «Lotes (». Permite usar esta acción con el ratón o el teclado. -->
         <button type="button" class="outgoing-lot-toggle"
          :aria-expanded="expandedProduct === product.key"
          :aria-controls="expandedProduct === product.key ? `outgoing-lot-panel-${index}` : undefined"
          :aria-label="`Lotes de ${product.name} (${product.lots.length})`"
          @click="toggleLots(product.key)">Lotes ({{ product.lots.length }})</button>
        </th>
        <td>{{ product.quantity }}</td>
        <td>{{ product.amount }}</td>
       </tr>
       <!-- Usa el componente Transition para el funcionamiento de salida materia prima. -->
       <Transition name="outgoing-lots">
       <tr v-if="expandedProduct === product.key" class="outgoing-lot-row">
        <td colspan="4">
         <div class="outgoing-lot-reveal">
         <div :id="`outgoing-lot-panel-${index}`" class="outgoing-lot-panel">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table class="inventory-list-table outgoing-lot-table" :aria-label="`Lotes de ${product.name}`">
           <thead>
            <tr>
             <th scope="col">Código del lote</th>
             <th scope="col">Cantidad</th>
             <th scope="col">Precio unitario</th>
             <th scope="col">Subtotal</th>
            </tr>
           </thead>
           <tbody :ref="element => setLotPageBody(product.key, element)">
            <!-- Repite esta fila una vez por cada registro disponible. -->
            <tr v-for="(lot, lotIndex) in product.lots.slice((lotPage - 1) * pageSize, lotPage * pageSize)"
             :key="(lotPage - 1) * pageSize + lotIndex">
             <th scope="row">{{ lot.lote }}</th>
             <td>{{ number(lot.cantidad) }} {{ lot.unidad }}</td>
             <td>{{ outgoingMoney(lot.costo_unitario) }}</td>
             <td><SubtotalLote :amount="outgoingMoney(lot.subtotal)" /></td>
            </tr>
           </tbody>
          </table>
          <!-- Usa el componente PaginacionSistema para el funcionamiento de salida materia prima. -->
          <PaginacionSistema v-if="product.lots.length > pageSize" v-model="lotPage"
           :pages="Math.ceil(product.lots.length / pageSize)" label="Páginas de lotes">
           {{ product.lots.length }} lotes
          </PaginacionSistema>
         </div>
         </div>
        </td>
       </tr>
       </Transition>
      </template>
     </tbody>
    </table>
   </section>
   <!-- Usa el componente PaginacionSistema para el funcionamiento de salida materia prima. -->
   <PaginacionSistema v-if="detailPages>1" v-model="detailPage" :pages="detailPages" label="Páginas del listado">{{ detailProducts.length }} insumos · {{ pageSize }} por página</PaginacionSistema>
   <div class="inventory-list-summary" aria-label="Totales de la salida">
    <strong>Insumos: {{ detailProducts.length }}</strong>
    <strong>Costo total: {{ outgoingMoney(displayDetail.total) }}</strong>
   </div>
   <div v-if="review" class="outgoing-buttons outgoing-review-actions"><BotonRegresarInventario  :disabled="saving" @click="review=null">Volver a editar</BotonRegresarInventario><button type="button" class="inventory-primary-button" :disabled="saving||invalid" @click="requestConfirmation">{{ saving?'Registrando…':'Confirmar salida de inventario' }}</button></div>
  </template>
  <template v-else-if="catalog">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form @submit.prevent="continueReview">
     <fieldset :disabled="saving||loading||!canRegister" class="outgoing-fields">
      <div class="outgoing-destination">
       <label v-if="catalog.destinations.length" class="outgoing-select">
        <strong>Destino</strong>
        <select v-model="destination" required>
         <option disabled value="">Seleccionar destino</option>
         <option v-for="place in catalog.destinations" :key="place.id" :value="place.id">
          {{ place.nombre }} · {{ place.modalidad_stock === 'mixto' ? 'Mixto' : 'Porcionado' }}
         </option>
        </select>
       </label>
       <template v-else>
        <strong>Destino</strong>
        <p>No hay ubicaciones de destino disponibles.</p>
       </template>
      </div>
      <!-- Usa el componente Transition para el funcionamiento de salida materia prima. -->
      <Transition name="outgoing-reveal">
       <div v-if="destination" class="outgoing-flow-reveal">
        <div class="outgoing-flow-clip">
         <div class="inventory-list-panel">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table class="inventory-list-table outgoing-route-table" aria-label="Ruta de la transferencia">
           <thead>
            <tr><th scope="col">Origen</th><td class="outgoing-route-arrow"></td><th scope="col">Destino</th></tr>
           </thead>
           <tbody>
            <tr>
             <td>{{ transferOrigin }}</td>
             <td class="outgoing-route-arrow"><svg class="outgoing-flow-arrow" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h54M48 3l10 9-10 9" /></svg></td>
             <td>{{ transferDestination }}</td>
            </tr>
           </tbody>
          </table>
         </div>
        </div>
       </div>
      </Transition>
      <div v-if="destination" class="outgoing-destination outgoing-reason-select">
       <label class="outgoing-select">
        <strong>Motivo de la salida</strong>
        <select v-model="reasonCode" required>
         <option disabled value="">Selecciona un motivo</option>
         <option v-for="option in catalog.reasons" :key="option.code" :value="option.code">{{ option.label }}</option>
        </select>
       </label>
      </div>
      <!-- Usa el componente Transition para el funcionamiento de salida materia prima. -->
      <Transition name="outgoing-reveal">
       <div v-if="destination && selectedReason" class="outgoing-flow-reveal">
        <div class="outgoing-flow-clip outgoing-comments-clip">
         <label class="outgoing-reason">
          <span>Comentarios<span v-if="selectedReason.requiresComments" aria-hidden="true"> *</span></span>
          <textarea v-model="comments" :required="selectedReason.requiresComments" :maxlength="selectedReason.maxComments" rows="3" />
         </label>
        </div>
       </div>
      </Transition>
      <label class="outgoing-search-field"><strong>Buscar</strong><input v-model="search" type="search" placeholder="Buscar en el listado…" /></label>
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="inventory-list-panel outgoing-products" aria-labelledby="outgoing-products-title">
       <h3 id="outgoing-products-title" class="inventory-list-title">Listado de productos</h3>
       <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
       <table class="inventory-list-table outgoing-product-table"
        @touchstart.passive="startProductSwipe" @touchend.passive="finishProductSwipe"
        @touchcancel.passive="cancelProductSwipe">
        <thead><tr>
         <th scope="col" class="outgoing-select-column" aria-label="Seleccionar"></th>
         <th scope="col" class="outgoing-code-column">Código</th>
         <th scope="col" class="outgoing-name-column">Nombre</th>
         <th scope="col" class="outgoing-available-column">Stock<br> disponible</th>
         <th scope="col" class="outgoing-quantity-column">Cantidad<br> a retirar</th>
        </tr></thead>
        <tbody ref="productPageBody">
         <!-- Repite esta fila una vez por cada registro disponible. -->
         <tr v-for="p in pageProducts" :key="p.id">
          <td><label class="outgoing-checkbox"><input v-model="selected[p.id]" type="checkbox" :disabled="p.unknownCost" :aria-label="`Seleccionar ${p.name}`" /></label></td>
          <td class="outgoing-product-code">{{ p.code }}</td>
          <th scope="row">{{ p.name }}<small v-if="p.unknownCost">Requiere revisión de costo</small></th>
          <td>{{ number(Number(p.available)/1000000) }} {{ p.unit }}</td>
          <td><div class="outgoing-quantity"><input :value="displayQuantity(quantities[p.id])" @input="updateQuantity(p.id, $event)" :aria-invalid="quantityNotices[p.id]?.error || undefined" :aria-describedby="quantityNotices[p.id] ? 'outgoing-quantity-notice-'+p.id : undefined" :disabled="p.unknownCost" type="text" inputmode="numeric" enterkeyhint="done" @keydown.enter.prevent="$event.currentTarget.blur()" :aria-label="`Cantidad de ${p.name}`" placeholder="0" /><span>{{ p.unit }}</span>
           <small v-if="quantityNotices[p.id]" :id="'outgoing-quantity-notice-'+p.id"
            class="outgoing-quantity-notice" :class="{ 'is-error': quantityNotices[p.id].error }" role="status">
            {{ quantityNotices[p.id].message }}
           </small>
          </div></td>
         </tr>
         <tr v-if="!visibleProducts.length"><td colspan="5">No hay insumos disponibles para esta salida.</td></tr>
        </tbody>
       </table>
      </section>
      <!-- Usa el componente PaginacionSistema para el funcionamiento de salida materia prima. -->
      <PaginacionSistema v-if="productPages>1" v-model="productPage" :pages="productPages" :busy="saving||loading" label="Páginas de insumos" class="outgoing-pagination">
       {{ productOffset + 1 }}–{{ productOffset + pageProducts.length }} de {{ visibleProducts.length }} insumos
      </PaginacionSistema>
      <div class="inventory-list-summary outgoing-summary" aria-label="Totales de la transferencia">
       <strong>Insumos seleccionados: {{ rows.length }}</strong>
       <strong>Costo estimado: {{ outgoingMoney(estimated) }}</strong>
      </div>
      <div class="outgoing-confirmation">
       <p>Se seleccionan lotes por vencimiento más próximo sin usar cantidades reservadas, bloqueadas ni vencidas.</p>
       <label class="outgoing-confirm"><input v-model="confirmed" type="checkbox" />Confirmo la salida física y la rebaja del inventario de origen.</label>
       <p v-if="confirmed" role="status">
        Se rebaja únicamente el origen. El destino queda como referencia y las porciones y sus ingresos se registran después, manualmente.
       </p>
      </div>
      <div class="outgoing-continue-actions">
       <p v-if="continueIssue" id="outgoing-continue-issue" role="status">{{ continueIssue }}</p>
       <!-- Botón «Continuar». Envía los datos del formulario después de revisar los campos. -->
       <button class="inventory-primary-button" type="submit" :disabled="Boolean(continueIssue) || saving"
        :aria-describedby="continueIssue ? 'outgoing-continue-issue' : undefined">Continuar</button>
      </div>
     </fieldset>
    </form>
  </template>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="successDialog" class="outgoing-success-dialog" aria-labelledby="outgoing-success-title" @cancel.prevent="finishOutgoing">
   <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
   <template v-if="detail&&successActive">
    <!-- Botón «Cerrar y volver al inventario». Completa los datos que corresponden a salida. -->
    <button type="button" class="inventory-secondary-button outgoing-success-close" aria-label="Cerrar y volver al inventario" @click="finishOutgoing"><IconoAplicacion name="close" /></button>
    <span class="outgoing-success-mark" aria-hidden="true"><IconoAplicacion name="check" /></span>
    <h2 id="outgoing-success-title">Salida registrada</h2>
    <p>Se descontó el inventario de origen.</p>
    <strong class="outgoing-success-code inventory-folio-badge">{{ detail.document.codigo }}</strong>
    <dl class="outgoing-success-metadata">
     <div><dt>Registrado por:</dt> <dd>{{ detail.document.responsable_nombre }}</dd></div>
     <div><dt>Fecha y hora del registro:</dt> <dd>{{ new Date(detail.document.registrado_en).toLocaleString('es-HN',{timeZone:session?.sucursal?.zonaHoraria||'America/Tegucigalpa'}) }}</dd></div>
     <div><dt>Origen:</dt> <dd>{{ detail.document.origen_nombre }}</dd></div>
     <div><dt>Destino previsto:</dt> <dd>{{ detail.document.destino_nombre }}</dd></div>
    </dl>
    <p class="outgoing-success-note">Completa la hoja de resultados del comprobante cuando corresponda.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="shareFeedback" role="status">{{ shareFeedback }}</p>
    <div class="outgoing-success-actions">
     <!-- Botón «Imprimir». Prepara para imprimir los datos que corresponden a inventario. -->
     <button type="button" class="inventory-secondary-button" @click="printInventoryHtml(outgoingPrintHtml(report))">Imprimir</button>
     <!-- Botón «Generar PDF». Prepara los datos de PDF que usa esta operación. -->
     <button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf()">Generar PDF</button>
     <!-- Usa el componente BotonRegresarInventario para el funcionamiento de salida materia prima. -->
     <BotonRegresarInventario  @click="finishOutgoing">Volver al inventario</BotonRegresarInventario>
     <!-- Botón «Compartir». Prepara los datos de PDF que usa esta operación. -->
     <button type="button" class="inventory-primary-button" :disabled="exporting" @click="pdf('share')">Compartir</button>
    </div>
    <p v-if="exporting" role="status">Preparando comprobante…</p>
   </template>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="confirmationDialog" class="outgoing-confirm-dialog" aria-labelledby="outgoing-confirm-title" @cancel.prevent="confirmationDialog.close()">
   <h2 id="outgoing-confirm-title">¿Deseas dar de baja este inventario?</h2>
   <p>Se descontarán <strong>{{ rows.length }} insumos</strong> de <strong>{{ transferOrigin }}</strong>, por un costo estimado de <strong>{{ outgoingMoney(estimated) }}</strong>.</p>
   <p>Destino previsto: <strong>{{ transferDestination }}</strong>. No se ingresará inventario automáticamente en el destino.</p>
   <div class="outgoing-buttons"><button type="button" class="inventory-secondary-button" autofocus @click="confirmationDialog.close()">Cancelar</button><button type="button" class="inventory-primary-button" :disabled="saving||invalid" @click="approveOutgoing">Sí, dar de baja</button></div>
  </dialog>
 </main>
</template>
<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «salida · ventana». */
.outgoing-dialog{--bg-card:#fff;--bg-input:#f5f6fa;--text-primary:#172238;--border-color:#d8e1ef;box-sizing:border-box;width:min(1080px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:24px;border:1px solid var(--border-color,#d8e1ef);border-radius:18px;background:var(--bg-card,#fff);color:var(--text-primary,#172238)}
.outgoing-dialog::backdrop{background:#10182799}.outgoing-heading{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.outgoing-heading h2{margin:0;font-size:clamp(28px,4vw,36px)}.outgoing-heading p{margin:8px 0 0}/* Ajusta los colores y bordes, el tamaño y el espacio de «salida». */ .outgoing-notice{grid-column:1/-1;margin:0;padding:12px;border:1px solid var(--border-color,#d8e1ef);border-radius:10px}.outgoing-buttons{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}.outgoing-fields{border:0;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:16px;min-width:0}.outgoing-fields label:not(.outgoing-confirm){display:flex;flex-direction:column;gap:7px;min-width:0}.outgoing-fields input:not([type=checkbox]),.outgoing-fields select,.outgoing-fields textarea{box-sizing:border-box;width:100%;min-width:0;min-height:42px;padding:9px 12px;border:1px solid var(--border-color,#d8e1ef);border-radius:9px;background:var(--bg-input,#f5f6fa);color:inherit;font:inherit}.outgoing-fields :disabled{opacity:.55}/* Ajusta el aspecto de «salida · búsqueda». */ .outgoing-search,.outgoing-table,.outgoing-confirm{grid-column:1/-1}.outgoing-table{min-width:0;max-width:100%;overflow:auto;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-input)}.outgoing-table table{border-collapse:collapse;width:100%;text-align:left}.outgoing-table th,.outgoing-table td{padding:10px;border-bottom:1px solid var(--border-color,#d8e1ef);vertical-align:middle}.outgoing-table th{white-space:nowrap;border:1px solid var(--border-color,#d8e1ef);background:#ed142c;color:#fff;font-weight:600}.outgoing-table tbody td{border:1px solid var(--border-color);background:var(--outgoing-cell,#f6f7f9)}.outgoing-table tfoot th{color:inherit}/* Ajusta la posición y la distribución de «salida». */ .outgoing-continue-actions{grid-column:1/-1;display:flex;justify-content:flex-end}.outgoing-continue-actions button{width:auto;min-width:130px;min-height:42px;padding:10px 24px}.outgoing-table small{display:block;margin-top:4px}.outgoing-table input[type=checkbox],.outgoing-confirm input{width:22px;height:22px;accent-color:#ed142c;flex:none}/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida». */ .outgoing-confirm{display:flex;align-items:center;gap:12px}.outgoing-dialog :deep(svg){width:22px;height:22px}.outgoing-buttons button,.outgoing-heading button{display:inline-flex;align-items:center;gap:6px}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida». */
.outgoing-review-actions{justify-content:flex-end;gap:24px;margin-top:24px}
.outgoing-success-dialog {
 position:relative;
 box-sizing:border-box;
 width:min(520px,calc(100% - 32px));
 max-height:calc(100dvh - 32px);
 overflow:auto;
 padding:clamp(14px,4vw,28px);
 border:1px solid var(--border-color);
 border-radius:20px;
 background:var(--bg-card);
 color:var(--text-primary);
 text-align:center;
}
.outgoing-success-dialog::backdrop { background:#080e1bb3; backdrop-filter:blur(5px); }
.outgoing-success-close {
 position:absolute;
 inset-block-start:10px;
 inset-inline-end:10px;
 display:grid;
 place-items:center;
 width:44px;
 min-height:44px;
 padding:0;
}
.outgoing-success-mark {
 display:inline-grid;
 place-items:center;
 width:56px;
 height:56px;
 border-radius:50%;
 background:#14b88120;
 color:#12ad77;
}
.outgoing-success-mark :deep(svg) { width:32px; height:32px; }
.outgoing-success-dialog h2 { font-size:clamp(22px,5vw,26px); margin:8px 0 4px; }
.outgoing-success-dialog p { line-height:1.45; margin:0; }
/* Ajusta el tamaño y el espacio de «salida · código». */
.outgoing-success-code { margin:12px 0; }
.outgoing-success-metadata {
 display:grid;
 gap:5px;
 text-align:start;
 margin:0;
 padding:10px 0;
 border-block:1px solid var(--border-color);
 font-size:.875rem;
}
.outgoing-success-metadata :is(dt,dd) { display:inline; margin:0; overflow-wrap:anywhere; }
.outgoing-success-metadata dd { font-weight:700; }
.outgoing-success-dialog .outgoing-success-note { font-size:.875rem; margin:10px 0; }
.outgoing-success-actions {
 display:grid;
 grid-template-columns:repeat(2,minmax(0,1fr));
 align-items:start;
 gap:8px;
 margin-top:12px;
}
.outgoing-success-actions button {
 box-sizing:border-box;
 width:100%;
 min-height:44px;
 padding:6px;
 font-size:.875rem;
 line-height:1.25;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «salida». */
.outgoing-share-feedback{padding:10px;border:1px solid var(--border-color);border-radius:8px}
.outgoing-heading-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.outgoing-heading>div:first-child{min-width:0;flex:1}.outgoing-heading-actions button{white-space:nowrap}/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida · usuario». */ .outgoing-user{display:flex;flex-wrap:wrap;gap:10px 28px;margin:16px 0;font-size:13px}.outgoing-user>div{display:flex;gap:6px}.outgoing-user dt{opacity:.8}.outgoing-user dd{margin:0;font-weight:600}/* Ajusta el aspecto de «salida · campos». */ .outgoing-fields input[aria-invalid=true]{border-color:#ed142c;outline:2px solid #ed142c44;outline-offset:1px}.outgoing-table tfoot td,.outgoing-table tfoot th{border-top:2px solid var(--border-color);background:var(--bg-input);font-weight:600}.outgoing-heading h2{overflow-wrap:anywhere}
/* Ajusta la posición y la distribución de «salida». */
.outgoing-flow-reveal{grid-column:1/-1;display:grid;grid-template-rows:1fr;opacity:1;transform:translateY(0)}.outgoing-flow-clip{min-height:0;overflow:hidden}.outgoing-flow-clip>.outgoing-flow{margin:0}/* Ajusta el aspecto de «salida · activo». */ .outgoing-reveal-enter-active{transition:grid-template-rows 280ms cubic-bezier(.2,.7,.2,1),opacity 240ms ease,transform 280ms cubic-bezier(.2,.7,.2,1)}.outgoing-reveal-leave-active{transition:grid-template-rows 180ms ease,opacity 150ms ease,transform 180ms ease}.outgoing-reveal-enter-from,.outgoing-reveal-leave-to{grid-template-rows:0fr;opacity:0;transform:translateY(-8px)}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(prefers-reduced-motion:reduce){/* Ajusta el aspecto de «salida · activo». */ .outgoing-reveal-enter-active,.outgoing-reveal-leave-active{transition:none}.outgoing-reveal-enter-from,.outgoing-reveal-leave-to{transform:none}}.outgoing-pagination,.outgoing-summary{grid-column:1/-1}
.outgoing-confirm-dialog {
 box-sizing:border-box;
 width:min(442px,calc(85% - 20.4px));
 max-height:calc(100dvh - 24px);
 overflow:auto;
 padding:clamp(12px,3vw,16px);
 border:1px solid var(--border-color);
 border-radius:14px;
 background:var(--bg-card);
 color:var(--text-primary);
}
.outgoing-confirm-dialog::backdrop { background:#101827aa; }
.outgoing-confirm-dialog h2 { font-size:22px; margin:0 0 10px; }
.outgoing-confirm-dialog p { line-height:1.6; margin:0; }
.outgoing-confirm-dialog p + p { margin-block-start:8px; }
.outgoing-confirm-dialog button { min-height:42px; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida · ventana». */
.outgoing-confirm-dialog .outgoing-buttons { justify-content:center; gap:12px; margin:14px 0 0; }
.outgoing-destination{width:min(100%,260px)}.outgoing-reason{grid-column:1/-1;width:min(100%,326px)}/* Ajusta el tamaño y el espacio de «salida · campos». */ .outgoing-fields .outgoing-reason textarea{box-sizing:border-box;height:104px;min-height:88px;resize:vertical}.outgoing-search-field{grid-column:1;width:100%}
.outgoing-flow{margin:18px 0;padding:16px 18px;border:1px solid var(--border-color,#d8e1ef);border-radius:12px}
/* Ajusta el aspecto de «salida · mesa». */
.outgoing-route-table :is(th,td) { text-align:center; vertical-align:middle; }
.outgoing-route-table .outgoing-route-arrow { width:48px; }
.outgoing-route-arrow svg { display:block; max-width:100%; margin-inline:auto; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida». */
.outgoing-flow-route {
 display:grid;
 grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);
 align-items:center;
 gap:24px;
}
.outgoing-flow-place {
 display:grid;
 gap:5px;
 text-align:center;
 overflow-wrap:anywhere;
}
.outgoing-flow-place strong { font-size:1.125rem; font-weight:700; }
.outgoing-flow-arrow { width:60px!important; height:24px!important; color:#ed142c; }
.outgoing-flow figcaption{font-size:13px;margin-top:14px;line-height:1.5}
/* Ajusta el aspecto de «salida · ventana». */
:global(html[data-theme="dark"] .outgoing-dialog){--outgoing-cell:#303646;--bg-card:#22222d;--bg-input:#252936;--text-primary:#e6edf8;--border-color:#35445a}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:650px){/* Ajusta el tamaño y el espacio de «salida · ventana». */ .outgoing-dialog{padding:16px}.outgoing-fields{grid-template-columns:1fr}.outgoing-heading{flex-wrap:wrap}.outgoing-heading-actions{width:100%;justify-content:flex-start}/* Ajusta el tamaño y el espacio de «salida · usuario». */ .outgoing-user{gap:8px 16px}.outgoing-user>div{flex-wrap:wrap}.outgoing-table table{min-width:500px}/* Ajusta el tamaño y el espacio de «salida». */ .outgoing-destination,.outgoing-reason{width:100%}.outgoing-flow{padding:14px}.outgoing-flow-route{gap:10px}.outgoing-flow-arrow{width:30px!important}}

.outgoing-destination { display:grid; gap:7px; align-content:start; }
.outgoing-destination p { margin:0; }
/* Ajusta el aspecto de «salida». */
.outgoing-reason-select { grid-column:1/-1; }
.outgoing-comments-clip { overflow:visible; }
:is(.outgoing-reveal-enter-active,.outgoing-reveal-leave-active) > .outgoing-comments-clip { overflow:hidden; }
/* Ajusta el tamaño y el espacio de «salida · campos». */
.outgoing-fields :is(.outgoing-select select, .outgoing-search-field input) {
 height:44px;
 min-height:44px;
}
.outgoing-fields .outgoing-select select {
 appearance:none;
 padding-inline-end:32px;
 background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%238191a8' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
 background-repeat:no-repeat;
 background-position:right 10px center;
 background-size:16px;
 cursor:pointer;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (forced-colors:active) {
 /* Ajusta el aspecto de «salida · campos». */
 .outgoing-fields .outgoing-select select { appearance:auto; background-image:none; }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (pointer:coarse), (max-width:650px) {
 /* Ajusta el tamaño y el espacio de «salida · campos». */
 .outgoing-fields .outgoing-select select { font-size:16px; }
}
.outgoing-heading { padding-block-start:0.5cm; }
.outgoing-confirmation {
 grid-column:1/-1;
 display:grid;
 gap:10px;
}
.outgoing-confirmation p { margin:0; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida». */
.outgoing-continue-actions { flex-wrap:wrap; align-items:center; gap:8px 16px; }
.outgoing-continue-actions p { flex:1 1 14rem; margin:0; font-size:0.875rem; }
.outgoing-source-name { display:inline-block; white-space:nowrap; max-width:100%; overflow:hidden; text-overflow:ellipsis; vertical-align:bottom; }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «salida». */
.outgoing-heading-actions .outgoing-close {
  position:relative;
  inset-block-start:-0.5cm;
  align-self:flex-start;
  justify-content:center;
  flex:none;
  width:48.4px;
  min-height:48.4px;
  padding:0;
  isolation:isolate;
  background:transparent;
  border-color:transparent;
}
.outgoing-heading-actions .outgoing-close::before {
  content:'';
  position:absolute;
  inset:8.8px;
  z-index:-1;
  border:1px solid var(--border-color);
  border-radius:7.7px;
  background:var(--bg-input);
}
.outgoing-close :deep(svg) {
  width:16.94px;
  height:16.94px;
}
/* Ajusta el tamaño y el espacio de «salida». */
.outgoing-review-title { font-size:clamp(22px, 4vw, 28px); margin-block:16px 12px; }
.outgoing-detail-table > :is(thead, tbody) > tr > :is(th, td) { vertical-align:middle; }
.outgoing-detail-table > thead th:first-child { width:1.5rem; }
.outgoing-detail-table > thead th:nth-child(2) { width:34%; }
.outgoing-detail-table > thead th:nth-child(4) {
 width:max(30%, 7.5em);
 white-space:nowrap;
}
.outgoing-detail-table > :is(thead, tbody) > tr > :is(th, td):nth-child(3) {
 text-align:center;
 padding-inline:6px;
}
.outgoing-detail-table > :is(thead, tbody) > tr > :is(th, td):nth-child(4) {
 text-align:end;
 padding-inline-start:6px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «salida · lote». */
.outgoing-lot-toggle {
 display:block;
 min-height:32px;
 padding:0;
 border:0;
 background:transparent;
 color:inherit;
 font:inherit;
 font-weight:normal;
 text-decoration:underline;
 cursor:pointer;
}
.outgoing-lot-table th:first-child { width:30%; }
.outgoing-lot-table th:last-child { width:27%; }
.outgoing-lot-table :is(th, td):nth-child(2) { text-align:center; }
/* Ajusta el aspecto de «salida · detalle · mesa». */
.outgoing-detail-table > tbody > .outgoing-product-expanded { border-bottom:0; }
.outgoing-detail-table > tbody > .outgoing-lot-row > td { padding-block-start:0; }
.outgoing-lot-reveal { display:grid; grid-template-rows:1fr; }
.outgoing-lot-panel { margin-inline-start:1.5rem; min-height:0; min-width:0; overflow:hidden; }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: no-preference) {
 /* Ajusta el aspecto de «salida · activo». */
 .outgoing-lots-enter-active { transition:opacity 240ms ease-out; }
 .outgoing-lots-leave-active { transition:opacity 170ms ease-in; pointer-events:none; }
 .outgoing-lots-enter-active .outgoing-lot-reveal {
  transition:grid-template-rows 240ms cubic-bezier(.2,.7,.2,1);
 }
 .outgoing-lots-leave-active .outgoing-lot-reveal {
  transition:grid-template-rows 170ms ease-in;
 }
 .outgoing-lots-enter-from, .outgoing-lots-leave-to { opacity:0; }
 .outgoing-lots-enter-from .outgoing-lot-reveal,
 .outgoing-lots-leave-to .outgoing-lot-reveal { grid-template-rows:0fr; }
}
.outgoing-products { grid-column:1/-1; min-width:0; }
.outgoing-products > .inventory-list-title {
 font-size:clamp(19.8px, 2.75cqi, 26.4px);
}
/* Ajusta el aspecto de «salida · producto · mesa». */
.outgoing-product-table { touch-action:pan-y pinch-zoom; }
.outgoing-products :is(th,td) { vertical-align:middle; }
.outgoing-products tbody th { font-weight:700; }
.outgoing-products small { display:block; }
/* Ajusta el tamaño y el espacio de «salida». */
.outgoing-select-column { width:36px; }
.outgoing-code-column { width:15%; }
.outgoing-product-code { font-variant-numeric:tabular-nums; }
/* Ajusta el tamaño y el espacio de «salida · disponible». */
.outgoing-available-column { width:24%; }
.outgoing-quantity-column { width:27%; }
.outgoing-fields label.outgoing-checkbox {
 display:grid;
 place-items:center;
 min-height:44px;
}
/* Ajusta el tamaño y el espacio de «salida». */
.outgoing-checkbox input { width:18px; height:18px; margin:0; accent-color:#ed142c; }
.outgoing-product-table thead { clip-path:inset(0 round 8px); }
.outgoing-product-table thead th {
 padding-block:9px;
 background:#d61129;
 color:#fff;
 font-size:clamp(12px, 1.15cqi, 14px);
 font-weight:800;
 overflow-wrap:normal;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida · cantidad». */
.outgoing-quantity {
 --quantity-input-width:min(50%, 65px);
 position:relative;
 display:flex;
 align-items:center;
 gap:4px;
}
.outgoing-quantity-notice {
 --notice-border:#c88721;
 position:absolute;
 inset-inline-end:0;
 bottom:calc(100% + 7px);
 z-index:1;
 box-sizing:border-box;
 width:min(210px, 64vw);
 padding:7px 9px;
 border:1px solid var(--notice-border);
 border-radius:8px;
 background:var(--bg-card);
 color:var(--text-primary);
 font-size:12px;
 line-height:1.35;
 box-shadow:0 3px 12px #0003;
 pointer-events:none;
}
.outgoing-quantity-notice.is-error { --notice-border:#ed142c; }
.outgoing-quantity:has(.outgoing-quantity-notice)::after {
 content:'';
 position:absolute;
 inset-inline-start:calc(var(--quantity-input-width) / 2 - 5px);
 bottom:calc(100% - 2px);
 z-index:2;
 border:5px solid transparent;
 border-top-color:#c88721;
 pointer-events:none;
}
.outgoing-quantity:has(.outgoing-quantity-notice.is-error)::after { border-top-color:#ed142c; }
.outgoing-quantity:focus-within .outgoing-quantity-notice { z-index:2; }
.outgoing-quantity span { white-space:nowrap; font-size:clamp(9px, 2.6vw, 12px); }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «salida · campos». */
.outgoing-fields .outgoing-quantity input {
 flex:none;
 width:var(--quantity-input-width);
 min-height:32px;
 padding:3px;
 font-size:13px;
 font-variant-numeric:tabular-nums;
 text-align:center;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width:650px) {
 /* Ajusta el tamaño y el espacio de «salida · ventana». */
 .outgoing-dialog { padding:12px; }
 .outgoing-heading--compact { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; }
 .outgoing-heading--compact > div:first-child { display:contents; }
 .outgoing-heading--compact h2 { grid-area:1 / 1; }
 .outgoing-heading--compact p { grid-column:1/-1; margin:0; }
 .outgoing-heading--compact .outgoing-heading-actions { grid-area:1 / 2; width:auto; }
 /* Ajusta el tamaño y el espacio de «salida · productos». */
 .outgoing-products { padding:8px; }
 .outgoing-products :is(th,td) { padding-inline:2px; }
 .outgoing-select-column { width:28px; }
 /* Ajusta el tamaño y el espacio de «salida · código». */
 .outgoing-code-column { width:19%; }
 .outgoing-available-column { width:22%; }
 .outgoing-quantity-column { width:26%; }
 /* Ajusta el tamaño y el espacio de «salida · productos». */
 .outgoing-products :is(.outgoing-name-column, tbody th) { padding-inline-start:4px; }
 .outgoing-dialog .outgoing-table table { min-width:0; table-layout:fixed; }
 .outgoing-dialog .outgoing-table :is(th,td) { white-space:normal; overflow-wrap:anywhere; padding-inline:4px; }
}
</style>

<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «salida». */
.outgoing-workspace { width:100%; max-width:100%; max-height:none; margin:0; overflow:visible; border:0; border-radius:0; min-width:0; }
.outgoing-workspace .outgoing-heading { padding-block-start:0; }
</style>
