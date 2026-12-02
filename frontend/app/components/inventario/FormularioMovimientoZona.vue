<script setup>
/* Este archivo reúne el funcionamiento de formulario movimiento zona. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import {inventoryLocationPresentation} from '~/utils/inventoryLocationPresentation'
import {parseInventoryDecimal,displayInventoryDecimal,estimatedLineCents,inventoryMoney} from '~/utils/inventoryDecimal'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({operation:{type:String,required:true}})
const route=useRoute()
const {session}=useAuth()
const {suppliers}=useInventoryPreview()
const {data:zoneData,pending:zonePending,error:zoneError,refresh:refreshZone,initialRead}=useInventoryRead(()=>`/api/inventario/ubicaciones/${encodeURIComponent(route.query.ubicacion??'')}`)
/* Mantiene al día los datos de ubicación cuando cambia la información de la que dependen. */
const location=computed(()=>zoneData.value?inventoryLocationPresentation(zoneData.value.location):null)
const discount=computed(()=>props.operation==='descuento')
const title=computed(()=>discount.value?'Descontar inventario':'Cargar inventario')
const zoneProducts=computed(()=>(zoneData.value?.products??[]).map(p=>({id:p.id,name:p.nombre,code:p.codigo,category:p.categoria,unit:p.unidad,current:p.disponible,cost:''})))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const lines=ref([]),reason=ref(''),errors=ref({}),search=ref(''),reviewDialog=ref(null),snapshot=ref(null)
let nextId=1
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>route.query.ubicacion,()=>{lines.value=[];reason.value='';errors.value={};snapshot.value=null},{immediate:true})
function add(){const p=zoneProducts.value.find(p=>!lines.value.some(r=>r.productId===p.id)&&`${p.name} ${p.code}`.toLowerCase().includes(search.value.toLowerCase()));if(!p)return;lines.value.push({id:nextId++,productId:p.id,quantity:'',cost:p.cost,supplier:p.supplier||'',notes:''});errors.value={}}
/* Prepara los datos de producto que usa esta operación. */
const product=row=>zoneProducts.value.find(p=>p.id===row.productId)
function choose(row){row.cost=product(row)?.cost??'';errors.value={}}
/* Prepara los datos de saldo que usa esta operación. */
function balance(row){const a=parseInventoryDecimal(product(row)?.current),b=parseInventoryDecimal(row.quantity);if(a===null||b===null||discount.value&&b>a)return '—';return displayInventoryDecimal(discount.value?a-b:a+b)}
function review(){
 const e={}
 if(!location.value)e.form='Selecciona una ubicación válida desde el inventario.'
 if(!lines.value.length)e.form='Agrega al menos un insumo.'
 if(discount.value&&!reason.value.trim())e.reason='Describe el motivo del descuento solicitado.'
 const seen=new Set()
 for(const row of lines.value){const p=product(row),quantity=parseInventoryDecimal(row.quantity)
  if(!p||seen.has(row.productId))e[row.id]='Selecciona un insumo válido y diferente por fila.'
  else if(quantity===null||quantity<=0n)e[row.id]='Ingresa una cantidad positiva, hasta 6 decimales.'
  else if(discount.value&&quantity>(parseInventoryDecimal(p.current)??0n))e[row.id]='La cantidad supera el saldo disponible consultado de esta zona.'
  else if(!discount.value&&(parseInventoryDecimal(row.cost)===null||!suppliers.value.some(s=>s.name===row.supplier)))e[row.id]='Indica un costo válido no negativo y un proveedor.'
  seen.add(row.productId)
 }
 errors.value=e;if(Object.keys(e).length)return
 snapshot.value={location:location.value.name,reason:reason.value,rows:lines.value.map(r=>({...r,name:product(r).name,unit:product(r).unit,current:product(r).current,estimated:balance(r)}))}
 reviewDialog.value.showModal()
}
await initialRead
const reviewPageSize = 10
const { page: reviewPage, pages: reviewPages, visible: reviewRows } = usePagedList(() => snapshot.value?.rows ?? [], reviewPageSize, [snapshot])
</script>
<template>
  <!-- Usa el componente EstructuraSistema para el funcionamiento de formulario movimiento zona. -->
  <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-label="Buscar insumos en la carga local" search-placeholder="Vista previa por ubicación">
    <main class="inventory-main"><header class="inventory-page-heading"><div><h1>{{ title }}</h1><p>{{ location?.name||'Ubicación no encontrada' }} · {{ discount?'Preparar una solicitud de descuento de ejemplo.':'Preparar una carga nueva de ejemplo.' }}</p></div><BotonRegresarInventario  to="/inventario">Volver al inventario</BotonRegresarInventario></header>
      <p class="inventory-preview-note"><span class="preview-badge">Vista previa</span>Consulta los insumos disponibles, pero no registra movimientos ni modifica existencias. Costos y proveedores de este formulario siguen siendo de ejemplo. Cada pantalla inicia un formulario local independiente de las cargas anteriores.</p>
      <p v-if="discount" class="management-feedback">Todos los ajustes requieren aprobación de un supervisor autorizado distinto del solicitante. Esta maqueta no envía solicitudes, no aprueba ni aplica descuentos.</p>
      <p v-if="zonePending" role="status" class="management-feedback">Consultando ubicación…</p><div v-else-if="zoneError" role="alert" class="inventory-validation-banner">{{ zoneError }} <button class="inventory-secondary-button" @click="refreshZone">Reintentar</button></div><section v-if="location" class="management-panel zone-movement-panel"><header><div><h2>{{ location.name }}</h2><p>Usuario de la sesión: {{ session.usuario.nombre }} · {{ session.sucursal.nombre }}</p></div><button type="button" class="inventory-outline-button" :disabled="lines.length>=zoneProducts.length" @click="add"><IconoAplicacion name="plus" />Agregar insumo</button></header>
        <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
        <form novalidate @submit.prevent="review"><label v-if="discount" class="flow-field">Motivo del descuento solicitado *<textarea v-model="reason" aria-label="Motivo del descuento solicitado" maxlength="500" rows="3" :aria-invalid="!!errors.reason" placeholder="Describe el motivo para revisión del supervisor…" /><small v-if="errors.reason" class="field-error">{{ errors.reason }}</small></label>
          <p v-if="errors.form" class="inventory-validation-banner" role="alert">{{ errors.form }}</p>
          <div v-for="(row,index) in lines" :key="row.id" class="zone-movement-row"><div class="zone-movement-fields">
            <label>Insumo<select v-model="row.productId" :aria-label="`Insumo fila ${index+1}`" @change="choose(row)"><option v-for="p in zoneProducts.filter(p=>p.id===row.productId||`${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()))" :key="p.id" :value="p.id">{{ p.name }} · {{ p.code }}</option></select></label>
            <label>Saldo consultado<span class="inventory-stock-current">{{ product(row)?.current }} {{ product(row)?.unit }}</span></label>
            <label>{{ discount?'Cantidad a descontar':'Cantidad a cargar' }} *<input v-inventory-number v-model="row.quantity" :aria-label="`Cantidad fila ${index+1}`" inputmode="decimal" maxlength="16" placeholder="0" :aria-invalid="!!errors[row.id]"></label>
            <label>Saldo estimado<span class="inventory-stock-new">{{ balance(row) }} {{ product(row)?.unit }}</span></label>
            <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
            <template v-if="!discount"><label>Costo unitario (L) *<input v-inventory-number v-model="row.cost" :aria-label="`Costo fila ${index+1}`" inputmode="decimal" maxlength="16"></label><label>Proveedor *<select v-model="row.supplier" :aria-label="`Proveedor fila ${index+1}`"><option value="">Selecciona proveedor</option><option v-for="s in suppliers" :key="s.name">{{ s.name }}</option></select></label><label>Subtotal estimado<strong>{{ inventoryMoney(estimatedLineCents(row.quantity,row.cost)) }}</strong></label></template>
            <label>Observaciones<input v-model="row.notes" maxlength="200" :aria-label="`Observaciones fila ${index+1}`"></label>
          </div><button type="button" class="inventory-secondary-button" :aria-label="`Quitar insumo fila ${index+1}`" @click="lines=lines.filter(r=>r.id!==row.id)"><IconoAplicacion name="trash" />Quitar</button><p v-if="errors[row.id]" role="alert" class="field-error">{{ errors[row.id] }}</p></div>
          <div v-if="!lines.length" class="inventory-empty"><IconoAplicacion name="box" /><h3>{{ zoneProducts.length?'Comienza una nueva selección':'Esta zona no tiene insumos' }}</h3><p>Agrega insumos de {{ location.name }} para preparar {{ discount?'el descuento solicitado':'la carga' }}.</p></div>
          <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
          <footer class="management-form-footer"><NuxtLink class="inventory-secondary-button" to="/inventario">Cancelar</NuxtLink><button type="submit" class="inventory-primary-button">{{ discount?'Revisar descuento':'Revisar carga' }}<IconoAplicacion name="arrow" /></button></footer>
        </form>
      </section><section v-else-if="!zonePending && !zoneError" class="inventory-empty"><h2>No encontramos esta ubicación</h2><p>Regresa al inventario y elige una zona válida.</p></section>
      <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
      <dialog ref="reviewDialog" class="inventory-confirm-dialog" aria-labelledby="zone-review-title"><header class="inventory-dialog-heading"><div><h2 id="zone-review-title">{{ discount?'Revisión de descuento solicitado':'Revisión de carga por zona' }}</h2><p>Vista previa de {{ snapshot?.location }}. Sin registro real.</p></div><button class="dialog-close" aria-label="Cerrar revisión" @click="reviewDialog.close()"><IconoAplicacion name="close" /></button></header><template v-if="snapshot"><p v-if="discount" class="management-feedback">Motivo: {{ snapshot.reason }}. Requiere supervisor distinto del solicitante; no se ha enviado ni aprobado ninguna solicitud.</p><div class="management-table"><table><thead><tr><th>Insumo</th><th>Cantidad</th><th>Disponible consultado</th><th>Saldo estimado</th><th v-if="!discount">Proveedor</th><th v-if="!discount">Costo unitario</th><th v-if="!discount">Subtotal</th><th>Observaciones</th></tr></thead><tbody v-preserve-table-scroll="reviewPage"><tr v-for="r in reviewRows" :key="r.id"><td data-label="Insumo">{{ r.name }}</td><td data-label="Cantidad">{{ r.quantity }} {{ r.unit }}</td><td data-label="Anterior">{{ r.current }} {{ r.unit }}</td><td data-label="Estimado">{{ r.estimated }} {{ r.unit }}</td><td v-if="!discount" data-label="Proveedor">{{ r.supplier }}</td><td v-if="!discount" data-label="Costo unitario">L {{ r.cost }}</td><td v-if="!discount" data-label="Subtotal">{{ inventoryMoney(estimatedLineCents(r.quantity,r.cost)) }}</td><td data-label="Observaciones">{{ r.notes||'Sin observaciones' }}</td></tr></tbody></table></div>
<PaginacionSistema v-if="reviewPages > 1" v-model="reviewPage" :pages="reviewPages" label="Paginación de insumos en revisión" />
<p class="inventory-preview-note">Solo revisión visual. No se actualizaron saldos, indicadores ni historial.</p></template><footer class="management-form-footer"><BotonRegresarInventario  @click="reviewDialog.close()">Volver a editar</BotonRegresarInventario></footer></dialog>
    </main>
  </EstructuraSistema>
</template>
