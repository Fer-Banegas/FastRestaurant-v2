<script setup>
/* Este archivo reúne el funcionamiento de datos canal pedido. */
import { sanitizeCustomerName } from '../../../../shared/customer-name.mjs'
import { hondurasPhonePattern, sanitizeHondurasPhone } from '../../../../shared/honduras-phone.mjs'
import { branchLocalMinute, tableHasCapacity } from '~/data/orderFlowPreview'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({canDeclarePaid:Boolean,accountLinked:Boolean,channel:{type:String,required:true},details:{type:Object,required:true},errors:{type:Object,default:()=>({})},timezone:{type:String,required:true},tables:{type:Array,required:true},locations:{type:Array,default:()=>[]},preview:Boolean,tableStatus:{type:String,required:true}})
defineEmits(['retry-tables'])
const data=computed(()=>props.details[props.channel])
const locationChoice=ref('')
const locationScrollRoom=ref(0)
const selectedTable=computed(()=>props.tables.find(table=>table.id===data.value.tableId))
const selectedLocation=computed(()=>{
  const id=selectedTable.value?.locationId ?? locationChoice.value
  return props.locations.some(location=>location.id===id) ? id : ''
})
const visibleTables=computed(()=>props.locations.length
  ? props.tables.filter(table=>table.locationId===selectedLocation.value)
  : props.tables)
const fits=table=>tableHasCapacity(table,data.value.people)
function tableStatusText(table){
  if(table.occupied)return 'Ocupada'
  if(!fits(table))return 'Capacidad insuficiente'
  return data.value.tableId===table.id ? 'Seleccionada' : 'Disponible'
}
watch(
  ()=>props.channel==='local'&&!props.accountLinked&&selectedTable.value&&!fits(selectedTable.value),
  blocked=>{
    if(!blocked)return
    locationChoice.value=selectedLocation.value
    data.value.tableId=null
  },
  {immediate:true},
)
async function changeLocation(event){
  const select=event.currentTarget
  const next=select.value
  if(next===selectedLocation.value)return

  const workspace=select.closest('.dashboard-workspace')
  const page=document.scrollingElement
  const workspaceTop=workspace?.scrollTop??0
  const pageTop=window.scrollY
  locationScrollRoom.value=0
  data.value.tableId=null
  locationChoice.value=next
  await nextTick()

  if(!select.isConnected)return
  // Si la nueva cuadrícula es más corta, conserva el espacio mínimo para restaurar el desplazamiento.
  const missingSpace=(element,top)=>element&&top>0
    ? top-(element.scrollHeight-element.clientHeight)
    : 0
  const extraSpace=Math.max(0,missingSpace(workspace,workspaceTop),missingSpace(page,pageTop))
  if(extraSpace>0){
    locationScrollRoom.value=Math.ceil(extraSpace)
    await nextTick()
  }
  if(workspace && workspace.scrollTop!==workspaceTop)workspace.scrollTo({top:workspaceTop,behavior:'instant'})
  if(window.scrollY!==pageTop)window.scrollTo({top:pageTop,behavior:'instant'})
}
const minimumDate=computed(()=>branchLocalMinute(props.timezone))
/* Prepara los datos de campo, error que usa esta operación. */
const fieldError=key=>props.errors[key]

function updateContact(key, event, sanitize) {
  const input = event.currentTarget
  if (event.isComposing) return
  const value = sanitize(input.value)
  if (input.value !== value) input.value = value
  data.value[key] = value
}
function updatePeople(event) {
  const input = event.currentTarget
  if (input.value === '') return
  const people = Math.min(20, Math.max(1, Math.trunc(Number(input.value))))
  input.value = String(people)
  data.value.people = people
}
</script>
<template>
  <div class="order-details-form" :class="{'local-details-form':channel==='local'}">
    <!-- Usa el componente VistaPreviaPagoPedido para el funcionamiento de datos canal pedido. -->
    <VistaPreviaPagoPedido v-model="data.paymentStatus" :can-declare-paid="canDeclarePaid" v-if="channel!=='local'" />
    <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
    <template v-if="channel==='local'">
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card local-order-data"><header class="flow-card-heading"><h2>Datos del pedido</h2></header><div class="local-customer-row"><label class="flow-field" for="local-customer"><span>Nombre del cliente <small>(opcional)</small></span><input id="local-customer" :value="data.customer" @input="updateContact('customer', $event, sanitizeCustomerName)" @compositionend="updateContact('customer', $event, sanitizeCustomerName)" :readonly="accountLinked" maxlength="70" placeholder="Consumidor final" :aria-invalid="Boolean(fieldError('customer'))" :aria-describedby="fieldError('customer') ? 'error-customer' : 'local-customer-help'"><small v-if="fieldError('customer')" id="error-customer" class="field-error">{{ fieldError('customer') }}</small><small v-else id="local-customer-help">Puedes escribir el nombre o la razón social, hasta 70 caracteres.</small></label><div class="people-field"><IconoAplicacion name="users" /><div><label for="local-people">Cantidad de personas</label><p>Indica cuántas personas estarán en la mesa (máximo 20).</p></div><div class="quantity-control"><button type="button" aria-label="Disminuir personas" :disabled="data.people<=1" @click="data.people=Math.max(1,Number(data.people)-1)"><IconoAplicacion name="minus" /></button><input id="local-people" :value="data.people" @input="updatePeople" @blur="$event.currentTarget.value = String(data.people)" type="number" min="1" max="20" step="1" inputmode="numeric" :aria-invalid="Boolean(fieldError('people'))" :aria-describedby="fieldError('people')?'error-people':undefined"><button type="button" aria-label="Aumentar personas" :disabled="data.people>=20" @click="data.people=Math.min(20,Number(data.people)+1)"><IconoAplicacion name="plus" /></button></div></div></div><p v-if="fieldError('people')" id="error-people" class="field-error">{{ fieldError('people') }}</p></section>
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card local-table-selection"><header class="table-selection-heading"><div><h2>Selecciona una mesa</h2><p>Elige la mesa de este pedido.</p></div><div v-if="preview" class="table-legend"><span><i />Disponible</span><span><i />Ocupada</span><span><i />Seleccionada</span></div></header><p v-if="tableStatus==='pending'||tableStatus==='idle'" role="status">Consultando mesas…</p><p v-else-if="tableStatus==='error'" role="alert">No se pudieron consultar las mesas. <button type="button" class="text-button" @click="$emit('retry-tables')">Reintentar</button></p><template v-else>
        <label v-if="locations.length" class="flow-field table-location-field" for="order-table-location">
          <span>Ubicación de la mesa</span>
          <span class="table-location-control">
            <select id="order-table-location" :value="selectedLocation" :disabled="accountLinked"
              :aria-invalid="Boolean(!selectedLocation && fieldError('tableId'))"
              :aria-describedby="!selectedLocation && fieldError('tableId') ? 'error-tableId' : undefined"
              @change="changeLocation">
              <option value="" disabled>Selecciona una ubicación</option>
              <option v-for="location in locations" :key="location.id" :value="location.id">{{ location.name }}</option>
            </select>
            <IconoAplicacion name="chevron" class="table-location-chevron" />
          </span>
        </label>
        <p v-if="locations.length && !selectedLocation" role="status">Elige una ubicación para ver sus mesas.</p>
        <p v-else-if="!visibleTables.length" role="status">{{ selectedLocation ? 'No hay mesas habilitadas en esta ubicación.' : 'No hay mesas habilitadas.' }}</p>
        <div v-else class="preview-tables" role="group" aria-label="Mesas del pedido"
          :aria-describedby="fieldError('tableId') ? 'error-tableId' : undefined">
          <button v-for="table in visibleTables" :key="table.id" type="button"
            :disabled="table.occupied || accountLinked || !fits(table)"
            :class="{occupied:table.occupied,chosen:data.tableId===table.id, 'insufficient-capacity':!fits(table)}"
            :aria-pressed="data.tableId===table.id"
            :aria-label="`${table.name}${table.locationName ? `, ${table.locationName}` : ''}, ${tableStatusText(table)}${table.capacity != null ? `, capacidad para ${table.capacity} personas` : ''}`"
            @click="data.tableId=table.id">
            <span class="order-table-status">
              <IconoAplicacion v-if="data.tableId===table.id" name="check" />
              <i v-else />
              {{ tableStatusText(table) }}
            </span>
            <IconoMesaPlano :number="table.number ?? table.id" />
            <strong class="sr-only">{{ table.name }}</strong>
            <span v-if="table.capacity != null" class="order-table-capacity">
              <IconoAplicacion name="users" />
              {{ table.people ?? (table.occupied ? '—' : 0) }}/{{ table.capacity }} personas
            </span>
          </button>
        </div>
      </template>
      <p v-if="fieldError('tableId')" id="error-tableId" tabindex="-1" class="field-error">{{ fieldError('tableId') }}</p>
      <p v-if="preview" class="flow-footnote">Mesas de ejemplo.</p>
      <div v-if="locationScrollRoom" :style="{height:`${locationScrollRoom}px`}" aria-hidden="true" />
      </section>
    </template>
    <template v-else-if="channel==='delivery'">
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card"><header class="flow-card-heading"><IconoAplicacion name="truck" /><div><h2>Datos del delivery</h2><p>Información del repartidor, si ya la conoces.</p></div></header><div class="flow-fields-grid three"><label class="flow-field" for="delivery-company"><span>Empresa del delivery <small>(opcional)</small></span><input id="delivery-company" v-model="data.company" maxlength="100" placeholder="Nombre de la empresa"></label><label class="flow-field" for="delivery-driver"><span>Nombre del driver <small>(opcional)</small></span><input id="delivery-driver" v-model="data.driver" maxlength="100" placeholder="Nombre del repartidor"></label><label class="flow-field" for="delivery-driverPhone"><span>Número de teléfono <small>(opcional)</small></span><input id="delivery-driverPhone" :value="data.driverPhone" @input="updateContact('driverPhone', $event, sanitizeHondurasPhone)" :pattern="hondurasPhonePattern" type="tel" inputmode="numeric" maxlength="8" placeholder="8 dígitos, sin +504" :aria-invalid="Boolean(fieldError('driverPhone'))" :aria-describedby="fieldError('driverPhone')?'error-driverPhone':undefined"><small v-if="fieldError('driverPhone')" id="error-driverPhone" class="field-error">{{ fieldError('driverPhone') }}</small></label></div></section>
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><div><h2>Persona que recibe</h2><p>Completa los datos para la entrega.</p></div></header><div class="flow-fields-grid"><label v-for="field in [{id:'receiver',label:'Nombre de quien recibe'},{id:'phone',label:'Número de teléfono'},{id:'city',label:'Ciudad'},{id:'address',label:'Dirección de entrega'}]" :key="field.id" class="flow-field" :for="`delivery-${field.id}`"><span>{{ field.label }} <span aria-hidden="true">*</span></span><input :id="`delivery-${field.id}`" :value="data[field.id]" @input="field.id === 'phone' ? updateContact(field.id, $event, sanitizeHondurasPhone) : field.id === 'receiver' ? updateContact(field.id, $event, sanitizeCustomerName) : data[field.id] = $event.currentTarget.value" @compositionend="field.id === 'receiver' && updateContact(field.id, $event, sanitizeCustomerName)" :type="field.id==='phone'?'tel':'text'" :inputmode="field.id==='phone'?'numeric':undefined" :pattern="field.id==='phone'?hondurasPhonePattern:undefined" :maxlength="field.id==='address'?300:field.id==='phone'?8:field.id==='receiver'?70:100" :placeholder="field.id==='address'?'Colonia, avenida, número de casa…':field.id==='phone'?'8 dígitos, sin +504':field.label" :aria-invalid="Boolean(fieldError(field.id))" :aria-describedby="fieldError(field.id)?`error-${field.id}`:undefined" required><small v-if="fieldError(field.id)" :id="`error-${field.id}`" class="field-error">{{ fieldError(field.id) }}</small></label><label class="flow-field wide" for="delivery-reference"><span>Referencia del lugar <small>(opcional)</small></span><input id="delivery-reference" v-model="data.reference" maxlength="300" placeholder="Una referencia para encontrar la dirección"></label></div></section>
    </template>
    <template v-else>
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><div><h2>Persona que realiza el pedido</h2><p>Ingresa los datos de la persona que está realizando el pedido.</p></div></header><div class="flow-fields-grid"><label class="flow-field" for="pickup-customer"><span>Nombre <span aria-hidden="true">*</span></span><input id="pickup-customer" :value="data.customer" @input="updateContact('customer', $event, sanitizeCustomerName)" @compositionend="updateContact('customer', $event, sanitizeCustomerName)" maxlength="70" placeholder="Nombre del solicitante" required :aria-invalid="Boolean(fieldError('customer'))" :aria-describedby="fieldError('customer')?'error-customer':undefined"><small v-if="fieldError('customer')" id="error-customer" class="field-error">{{ fieldError('customer') }}</small></label><label class="flow-field" for="pickup-phone"><span>Número de teléfono <span aria-hidden="true">*</span></span><input id="pickup-phone" :value="data.phone" @input="updateContact('phone', $event, sanitizeHondurasPhone)" :pattern="hondurasPhonePattern" type="tel" inputmode="numeric" maxlength="8" placeholder="8 dígitos, sin +504" required :aria-invalid="Boolean(fieldError('phone'))" :aria-describedby="fieldError('phone')?'error-phone':undefined"><small v-if="fieldError('phone')" id="error-phone" class="field-error">{{ fieldError('phone') }}</small></label></div></section>
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card"><header class="flow-card-heading"><IconoAplicacion name="bag" /><div><h2>Persona que recogerá el pedido</h2><p>Indica si quien recoge es la misma persona que realiza el pedido.</p></div></header><fieldset class="collector-options"><legend class="sr-only">Quién recoge el pedido</legend><label><input v-model="data.samePerson" type="radio" :value="true" name="collector">La misma persona que realiza el pedido</label><label><input v-model="data.samePerson" type="radio" :value="false" name="collector">Otra persona recogerá el pedido</label></fieldset><div v-if="!data.samePerson" class="flow-fields-grid collector-fields"><label class="flow-field" for="pickup-collector"><span>Nombre de quien recoge <span aria-hidden="true">*</span></span><input id="pickup-collector" :value="data.collector" @input="updateContact('collector', $event, sanitizeCustomerName)" @compositionend="updateContact('collector', $event, sanitizeCustomerName)" maxlength="70" placeholder="Ingresa el nombre" required :aria-invalid="Boolean(fieldError('collector'))" :aria-describedby="fieldError('collector')?'error-collector':undefined"><small v-if="fieldError('collector')" id="error-collector" class="field-error">{{ fieldError('collector') }}</small></label><label class="flow-field" for="pickup-collectorPhone"><span>Teléfono de quien recoge <span aria-hidden="true">*</span></span><input id="pickup-collectorPhone" :value="data.collectorPhone" @input="updateContact('collectorPhone', $event, sanitizeHondurasPhone)" :pattern="hondurasPhonePattern" type="tel" inputmode="numeric" maxlength="8" placeholder="8 dígitos, sin +504" required :aria-invalid="Boolean(fieldError('collectorPhone'))" :aria-describedby="fieldError('collectorPhone')?'error-collectorPhone':undefined"><small v-if="fieldError('collectorPhone')" id="error-collectorPhone" class="field-error">{{ fieldError('collectorPhone') }}</small></label></div></section>
    </template>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section v-if="channel!=='local'" class="flow-card"><header class="flow-card-heading"><IconoAplicacion name="clock" /><div><h2>{{ channel==='delivery'?'Detalles de la entrega':'Detalles del pickup' }}</h2><p>Indica cuándo deseas {{ channel==='delivery'?'recibir':'recoger' }} el pedido.</p></div></header><fieldset class="schedule-options"><legend>¿Cuándo deseas {{ channel==='delivery'?'recibir':'recoger' }} el pedido?</legend><label><input v-model="data.timing" type="radio" value="asap" name="timing">Lo antes posible</label><label><input v-model="data.timing" type="radio" value="scheduled" name="timing">Programar fecha y hora</label></fieldset><label v-if="data.timing==='scheduled'" class="flow-field scheduled-field" for="scheduled-at"><span>Fecha y hora de {{ channel==='delivery'?'entrega':'retiro' }} <span aria-hidden="true">*</span></span><input id="scheduled-at" v-model="data.scheduledAt" type="datetime-local" :min="minimumDate" required :aria-invalid="Boolean(fieldError('scheduledAt'))" :aria-describedby="fieldError('scheduledAt')?'error-scheduledAt':'schedule-zone'"><small id="schedule-zone">Hora de la sucursal · {{ timezone }}</small><small v-if="fieldError('scheduledAt')" id="error-scheduledAt" class="field-error">{{ fieldError('scheduledAt') }}</small></label><label class="flow-field" :for="`${channel}-instructions`"><span>Indicaciones adicionales <small>(opcional)</small></span><textarea :id="`${channel}-instructions`" v-model="data.instructions" maxlength="500" rows="3" :placeholder="channel==='delivery'?'Ej. Tocar la puerta y llamar al llegar.':'Ej. Llamar al llegar, entregar en mostrador.'" /></label></section>
  </div>
</template>

<style scoped>
.local-order-data { padding-block: 16px; }
.local-order-data .flow-card-heading { margin-bottom: 12px; }
.local-order-data .flow-card-heading h2,
.local-table-selection .table-selection-heading h2 { font-size: clamp(20px, 1.9vw, 23px); }
.local-order-data .flow-field,
.local-order-data .people-field label,
.local-table-selection .table-location-field { font-size: 16px; }
.local-order-data .flow-field > small,
.local-order-data .people-field p,
.local-table-selection .table-selection-heading p { font-size: 13px; }
.local-order-data,
.local-table-selection {
  --order-control-border: #899bb4;
  --order-control-surface: #f8faff;
  --order-control-text: #15233e;
  --order-control-muted: #536581;
  --order-control-focus: #315d98;
  --order-control-error: #be162e;
}
:global(html[data-theme="dark"]) :is(.local-order-data, .local-table-selection) {
  --order-control-border: #7588a6;
  --order-control-surface: #202b3d;
  --order-control-text: #e6edf8;
  --order-control-muted: #bdcbe0;
  --order-control-focus: #9ec4ff;
  --order-control-error: #ff8c9e;
  color-scheme: dark;
}
.local-order-data #local-customer,
.local-table-selection #order-table-location {
  height: auto;
  min-height: 44px;
  border-color: var(--order-control-border);
  border-radius: 9px;
  background: var(--order-control-surface);
  color: var(--order-control-text);
  font-size: 16px;
  line-height: 1.35;
}
.local-order-data #local-customer::placeholder {
  color: var(--order-control-muted);
  opacity: 1;
}
.local-order-data #local-customer:focus-visible,
.local-table-selection #order-table-location:focus-visible {
  outline: 2px solid var(--order-control-focus);
  outline-offset: 2px;
}
.local-order-data #local-customer[aria-invalid="true"],
.local-table-selection #order-table-location[aria-invalid="true"] { border-color: var(--order-control-error); }
.local-order-data .people-field input { font-size: 18px; }
.table-location-field { width: min(100%, 20rem); margin-bottom: 12px; }
.table-location-control { position: relative; display: block; }
.local-table-selection #order-table-location {
  appearance: none;
  display: block;
  padding-inline: 11px 34px;
}
.table-location-control select:enabled { cursor: pointer; }
.table-location-control select:disabled { opacity: .65; }
.table-location-control > svg {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 16px;
  color: var(--order-control-muted);
  pointer-events: none;
}
.table-location-chevron { inset-inline-end: 11px; }
.local-table-selection .preview-tables > button {
  height: auto;
  min-height: clamp(190px, 18vw, 220px);
  gap: 12px;
  padding: 14px 8px;
  border: 1px solid #e4e9f3;
  background: #fff;
  color: #293451;
  overflow-wrap: anywhere;
}
.local-table-selection .preview-tables > button.chosen {
  border-color: #dc1630;
  background: #fff5f6;
  box-shadow: inset 0 0 0 1px #dc1630;
}
.local-table-selection .preview-tables > button > :deep(.floor-table-icon) {
  width: min(82%, 150px);
  height: auto;
  flex: none;
}
.local-table-selection .preview-tables > button > .order-table-status {
  padding: 4px 8px;
  border-radius: 7px;
  background: #effcf4;
  color: #207149;
  font-size: clamp(12px, 1.2vw, 15px);
  font-weight: 650;
}
.local-table-selection .preview-tables > button.occupied > .order-table-status { background: #ffebee; color: #a7192d; }
.local-table-selection .preview-tables > button.insufficient-capacity { opacity: .72; }
.local-table-selection .preview-tables > button.insufficient-capacity:not(.occupied) > .order-table-status { visibility: hidden; }
.local-table-selection .preview-tables > button.occupied > .order-table-status i { background: currentColor; }
.local-table-selection .preview-tables > button.chosen > .order-table-status { background: #ffe4e8; color: #a7192d; }
.local-table-selection .preview-tables > button > .order-table-capacity { color: inherit; font-size: clamp(12px, 1.2vw, 15px); }
html[data-theme="dark"] .local-table-selection .preview-tables > button {
  background: #22222d;
  border-color: #35445a;
  color: #e6edf8;
}
html[data-theme="dark"] .local-table-selection .preview-tables > button.chosen { background: #382530; border-color: #fc8292; }
html[data-theme="dark"] .local-table-selection .preview-tables > button > .order-table-status { background: #294639; color: #baf8d8; }
html[data-theme="dark"] .local-table-selection .preview-tables > button:is(.occupied,.chosen) > .order-table-status { background: #482d37; color: #ffadb5; }

@media (hover: hover) {
  .local-table-selection .preview-tables > button:hover:not(:disabled) {
    position: relative;
    z-index: 1;
    border-color: currentColor;
    box-shadow: 0 6px 16px #19294524;
  }
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .local-table-selection .preview-tables > button {
    transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
  }
  .local-table-selection .preview-tables > button:hover:not(:disabled) { transform: translateY(-3px); }
}
</style>
