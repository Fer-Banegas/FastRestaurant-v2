<script setup>
/* Este archivo reúne el funcionamiento de dialogo acciones mesa. */
import {tableStatusLabels} from '~/data/tablesPreview'
import {branchLocalMinute} from '~/data/orderFlowPreview'
import {formatPreviewMoney as money} from '~/data/menuPreview'
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const props=defineProps({tables:{type:Array,required:true}})
const emit=defineEmits(['prepare'])
const {session}=useAuth()
const cart=useOrderPreview()
const dialog=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const selected=ref(null)
const view=ref('menu')
const people=computed(()=>{
 const local=cart.details.value.local
 if(cart.channel.value==='local'&&local.tableId===selected.value?.id)return local.people
 return selected.value?.people || 1
})
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const validation=ref({})
const message=ref('')
const reservation=ref({name:'',phone:'',date:'',time:'',people:2,notes:''})
const edition=ref({number:1,status:'available',capacity:4,location:'',description:''})
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const mergeIds=ref([])
const orderNotes=ref('')
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const today=computed(()=>branchLocalMinute(timezone.value).slice(0,10))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const otherTables=computed(()=>props.tables.filter(t=>t.id!==selected.value?.id && t.status!=='reserved'))
const localLines=computed(()=>cart.channel.value==='local'&&cart.details.value.local.tableId===selected.value?.id?cart.lines.value:[])
const localCount=computed(()=>localLines.value.reduce((sum,line)=>sum+line.quantity,0))
const localTotal=computed(()=>localLines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
const {productFor}=cart
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const title=computed(()=>({menu:selected.value?.name,reserve:'Reservar mesa',current:'Pedido actual',edit:'Editar mesa',merge:'Unir mesas',release:'Liberar mesa'}[view.value]))
const subtitle=computed(()=>({menu:'',reserve:'Completa la información para reservar la mesa.',current:selected.value?.name,edit:'Modifica la información y el estado de la mesa.',merge:'Selecciona la mesa actual y una o más mesas que deseas unir.',release:'Revisa los requisitos para marcar la mesa como disponible.'}[view.value]))
watch(
 ()=>props.tables.some(table=>table.id===selected.value?.id && table.status==='reserved'),
 blocked=>{if(blocked)dialog.value?.close()},
)
watch(otherTables,tables=>{
 if(mergeIds.value.some(id=>!tables.some(table=>table.id===id))){
  mergeIds.value=mergeIds.value.filter(id=>tables.some(table=>table.id===id))
 }
})
function open(table){
 if(table.status==='reserved')return
 selected.value=table;view.value='menu';message.value='';validation.value={};mergeIds.value=[];orderNotes.value=''
 reservation.value={name:'',phone:'',date:'',time:'',people:2,notes:''}
 edition.value={number:table.number??table.id,status:table.status,capacity:4,location:'',description:''}
 dialog.value.showModal()
}
/* Cambia los datos que corresponden a vista. */
function changeView(next){
 view.value=next;message.value='';validation.value={};dialog.value.scrollTop=0
 nextTick(()=>dialog.value.querySelector('h2')?.focus())
}
function validate(kind){
 const errors={}
 if(kind==='reserve'){
  const r=reservation.value
  if(!r.name.trim())errors.name='Ingresa el nombre del cliente.'
  if(r.phone.trim()&&(!/^[+\d\s()-]+$/.test(r.phone)||r.phone.replace(/\D/g,'').length<7||r.phone.replace(/\D/g,'').length>15))errors.phone='Ingresa un teléfono válido.'
  if(!r.date)errors.date='Selecciona una fecha.'
  if(!r.time)errors.time='Selecciona una hora.'
  if(r.date&&r.time&&`${r.date}T${r.time}`<=branchLocalMinute(timezone.value))errors.time='Selecciona fecha y hora futuras de la sucursal.'
  if(!Number.isInteger(r.people)||r.people<1||r.people>99)errors.people='Indica entre 1 y 99 personas para esta vista previa.'
 }else if(kind==='edit'){
  const e=edition.value
  if(!Number.isInteger(e.number)||e.number<1||e.number>9999)errors.number='Ingresa un número entre 1 y 9999 para esta vista previa.'
  else if(props.tables.some(t=>(t.number??t.id)===e.number&&t.id!==selected.value.id&&t.locationId===selected.value.locationId))errors.number='Ese número ya corresponde a otra mesa de ejemplo.'
  if(!Number.isInteger(e.capacity)||e.capacity<1||e.capacity>99)errors.capacity='Indica una capacidad entre 1 y 99 para esta vista previa.'
 }else if(kind==='merge'&&!mergeIds.value.length)errors.merge='Selecciona al menos una mesa adicional.'
 validation.value=errors;message.value=''
 if(Object.keys(errors).length){nextTick(()=>dialog.value.querySelector('[aria-invalid="true"]')?.focus());return}
 message.value={reserve:'Datos validados. La reserva no se ha guardado ni confirma disponibilidad.',edit:'Vista previa validada. No se ha cambiado el número, estado o capacidad de la mesa.',merge:'Selección revisada. No se han unido mesas, pedidos, personas o cuentas.'}[kind]
}
function prepare(){
 if(selected.value.status!=='available')return
 const table=selected.value;dialog.value.close();emit('prepare',{table,people:people.value})
}
/* Edita los datos que corresponden a carrito. */
function editCart(){dialog.value.close();emit('prepare',{table:selected.value,people:people.value})}
defineExpose({open})
</script>
<template>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="dialog" :class="['table-actions-dialog',`table-actions-${view}`]" aria-labelledby="table-actions-title" @click="event=>{if(event.target===dialog)dialog.close()}">
  <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
  <template v-if="selected">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="table-actions-heading">
    <div class="table-menu-heading-copy">
     <h2 id="table-actions-title" tabindex="-1">{{ title }}</h2>
     <p v-if="subtitle">{{ subtitle }}</p>
     <div v-if="view==='menu'" class="table-action-badges menu-badges">
      <span><i class="table-state-dot" :class="selected.status" />{{ tableStatusLabels[selected.status] }}</span>
      <span v-if="selected.elapsed"><IconoAplicacion name="clock" />{{ selected.elapsed }}</span>
     </div>
    </div>
    <button type="button" class="dialog-close" aria-label="Cerrar acciones de mesa" @click="dialog.close()"><IconoAplicacion name="close" /></button>
   </header>
   <template v-if="view==='menu'">
    <div :class="['table-menu-art',selected.status]"><IconoMesaPlano :number="selected.number ?? selected.id" /></div>
    <section class="table-menu-section" aria-labelledby="table-main-actions">
     <h3 id="table-main-actions">Acciones principales</h3>
     <div class="table-menu-grid">
      <button type="button" class="featured" :disabled="selected.status!=='available'" @click="prepare">
       <IconoAplicacion name="cloche" /><strong>Nuevo pedido</strong><small>Tomar pedido en esta mesa</small>
      </button>
      <button type="button" :disabled="selected.status==='available'" @click="changeView('current')">
       <IconoAplicacion name="receipt" /><strong>Ver pedido actual</strong><small>Ver el detalle disponible</small>
      </button>
      <button type="button" @click="changeView('reserve')">
       <IconoAplicacion name="calendar" /><strong>Reservar mesa</strong><small>Preparar datos de una reserva</small>
      </button>
      <button type="button" @click="changeView('edit')">
       <IconoAplicacion name="edit" /><strong>Editar mesa</strong><small>Cambiar número o estado</small>
      </button>
      <button type="button" @click="changeView('merge')">
       <IconoAplicacion name="users" /><strong>Unir mesas</strong><small>Seleccionar mesas para revisar</small>
      </button>
      <button type="button" :disabled="selected.status==='available'" @click="changeView('release')">
       <IconoAplicacion name="logout" /><strong>Liberar mesa</strong><small>Revisar requisitos de liberación</small>
      </button>
     </div>
    </section>
   </template>
   <template v-else-if="view==='reserve'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" />
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form novalidate class="table-action-form" @submit.prevent="validate('reserve')">
     <label class="flow-field" for="reserve-name"><span>Nombre del cliente *</span><input id="reserve-name" v-model="reservation.name" maxlength="100" placeholder="Ingresa el nombre del cliente" :aria-invalid="Boolean(validation.name)"><small v-if="validation.name" class="field-error">{{ validation.name }}</small></label>
     <label class="flow-field" for="reserve-phone"><span>Teléfono (opcional)</span><input id="reserve-phone" v-model="reservation.phone" maxlength="30" type="tel" placeholder="Ingresa el número de teléfono" :aria-invalid="Boolean(validation.phone)"><small v-if="validation.phone" class="field-error">{{ validation.phone }}</small></label>
     <div class="table-form-pair"><label class="flow-field" for="reserve-date"><span>Fecha *</span><input id="reserve-date" v-model="reservation.date" type="date" :min="today" :aria-invalid="Boolean(validation.date)"><small v-if="validation.date" class="field-error">{{ validation.date }}</small></label><label class="flow-field" for="reserve-time"><span>Hora *</span><input id="reserve-time" v-model="reservation.time" type="time" :aria-invalid="Boolean(validation.time)"><small v-if="validation.time" class="field-error">{{ validation.time }}</small></label></div><p class="table-form-zone">Hora de la sucursal · {{ timezone }}</p>
     <div class="flow-field"><label for="reserve-people">Cantidad de personas *</label><SelectorCantidadPersonas v-model="reservation.people" input-id="reserve-people" label="personas de la reserva" :invalid="Boolean(validation.people)" /><small v-if="validation.people" class="field-error">{{ validation.people }}</small></div>
     <label class="flow-field" for="reserve-notes"><span>Notas (opcional)</span><textarea id="reserve-notes" v-model="reservation.notes" maxlength="500" rows="2" placeholder="Agregar una nota especial (ej. celebración, solicitud, etc.)" /></label>
     <p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button type="button" class="secondary-button" @click="changeView('menu')">Cancelar</button><button type="submit" class="primary-button"><IconoAplicacion name="calendar" />Validar reserva</button></footer>
    </form>
   </template>
   <template v-else-if="view==='edit'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" />
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form novalidate class="table-action-form" @submit.prevent="validate('edit')"><label class="flow-field" for="edit-table-number"><span>Número de mesa *</span><input id="edit-table-number" v-model.number="edition.number" type="number" min="1" max="9999" :aria-invalid="Boolean(validation.number)"><small v-if="validation.number" class="field-error">{{ validation.number }}</small></label><label class="flow-field" for="edit-table-state"><span>Estado de la mesa *</span><select id="edit-table-state" v-model="edition.status"><option value="available">Disponible</option><option value="occupied">Ocupada</option><option value="reserved">Reservada</option></select></label><div class="flow-field"><label for="edit-table-capacity">Capacidad (personas) *</label><SelectorCantidadPersonas v-model="edition.capacity" input-id="edit-table-capacity" label="capacidad de la mesa" :invalid="Boolean(validation.capacity)" /><small v-if="validation.capacity" class="field-error">{{ validation.capacity }}</small></div><label class="flow-field" for="edit-table-location"><span>Ubicación (opcional)</span><input id="edit-table-location" v-model="edition.location" maxlength="150" placeholder="Ej. Terraza, Salón principal, Área VIP, etc."></label><label class="flow-field" for="edit-table-description"><span>Descripción (opcional)</span><textarea id="edit-table-description" v-model="edition.description" maxlength="500" rows="2" placeholder="Agregar una descripción de la mesa…" /></label><p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button type="button" class="secondary-button" @click="changeView('menu')">Cancelar</button><button type="submit" class="primary-button"><IconoAplicacion name="edit" />Validar cambios</button></footer></form>
   </template>
   <template v-else-if="view==='merge'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" :people="people" /><h3 class="table-section-title">Selecciona la(s) mesa(s) a unir *</h3><p class="table-section-help">Selección de ejemplo; no combina pedidos ni cuentas.</p>
    <div class="merge-table-grid"><label v-for="table in otherTables" :key="table.id" :class="[table.status,{checked:mergeIds.includes(table.id)}]"><input v-model="mergeIds" type="checkbox" :value="table.id" :aria-label="`Seleccionar ${table.name}`"><span v-if="table.reservation" class="merge-mini-time"><IconoAplicacion name="calendar" />{{ table.reservation }}</span><IconoMesaPlano :number="table.number ?? table.id" /><span><i class="table-state-dot" :class="table.status" />{{ tableStatusLabels[table.status] }}</span></label></div><p v-if="validation.merge" class="field-error" role="alert">{{ validation.merge }}</p><div class="merge-selection-summary"><strong>Mesas seleccionadas ({{ mergeIds.length }})</strong><div><button v-for="id in mergeIds" :key="id" :aria-label="`Quitar Mesa ${id} de selección`" @click="mergeIds=mergeIds.filter(value=>value!==id)">Mesa {{ id }} <IconoAplicacion name="close" /></button><span v-if="!mergeIds.length">Ninguna mesa seleccionada.</span></div></div><p class="table-operation-note"><IconoAplicacion name="info" />La unión real deberá conservar pedidos, personas, cuentas e historia y comprobar permisos. Aquí solo se revisa la selección.</p><p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button class="secondary-button" @click="changeView('menu')">Cancelar</button><button class="primary-button" @click="validate('merge')">Revisar unión ({{ mergeIds.length }})</button></footer>
   </template>
   <template v-else-if="view==='release'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" :people="people" /><h3 class="table-section-title">Resumen del pedido actual</h3><div class="release-order-summary"><div><span>Unidades en carrito local</span><strong>{{ localLines.length?localCount:'—' }}</strong></div><div><span>Total del carrito</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Saldo real de la mesa</span><strong>No disponible</strong></div></div><div class="release-warning"><IconoAplicacion name="warning" /><div><strong>Antes de liberar una mesa:</strong><ul><li>Debe verificarse saldo cero y autorización.</li><li>Un pago no libera la mesa automáticamente.</li><li>No se cierra ni se elimina un pedido por esta vista previa.</li></ul></div></div><p class="table-section-help">No hay una operación real para esta mesa de ejemplo. La liberación todavía no está habilitada.</p><footer class="table-action-footer"><button class="secondary-button" @click="changeView('menu')">Cancelar</button><button class="primary-button" disabled title="Se requiere verificar saldo y permisos mediante backend">Liberar mesa</button></footer>
   </template>
   <template v-else-if="view==='current'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" :people="people" /><div class="table-current-order-layout"><div><section class="table-current-box"><header><h3>Productos del pedido</h3><button class="review-edit" :disabled="!localLines.length" @click="editCart"><IconoAplicacion name="edit" />Editar carrito</button></header><table class="table-current-products"><thead><tr><th>Cant.</th><th>Platillo</th><th>Precio unit.</th><th>Subtotal</th></tr></thead><tbody><tr v-for="line in localLines" :key="line.id"><td>{{ line.quantity }}</td><td><strong>{{ productFor(line.productId).name }}</strong><small>{{ line.notes }}</small></td><td>{{ money(line.unitPrice) }}</td><td><strong>{{ money(line.unitPrice*line.quantity) }}</strong></td></tr></tbody></table><div v-if="!localLines.length" class="table-current-empty"><IconoAplicacion name="receipt" /><strong>No hay un pedido real asociado</strong><p>La ocupación y el tiempo pertenecen al ejemplo visual.</p></div><p v-else class="table-section-help">Carrito local sin confirmar; no es un pedido enviado a cocina.</p><div class="table-current-unit-count">Total de unidades <strong>{{ localLines.length?localCount:'—' }}</strong></div></section><section class="table-current-box"><h3>Estado del pedido</h3><div class="table-order-timeline"><div v-for="label in ['Pedido realizado','En preparación','Listo en cocina','Servido','Finalizado']" :key="label"><i /><strong>{{ label }}</strong><small>Sin registro</small></div></div></section></div><div class="table-current-sidebar"><section class="table-current-box"><label class="flow-field" for="current-order-notes"><span>Notas del pedido</span><textarea id="current-order-notes" v-model="orderNotes" maxlength="500" rows="3" placeholder="Agregar nota a la vista previa…" /></label></section><section class="table-current-box"><h3>Totales</h3><div class="release-order-summary"><div><span>Subtotal</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Impuestos y descuentos</span><strong>Sin aplicar</strong></div><div class="table-current-total"><span>Total</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div></div></section><div class="table-current-operation-buttons"><button class="primary-button" disabled title="Impresión real pendiente"><IconoAplicacion name="receipt" />Imprimir cuenta</button><button class="secondary-button" disabled title="No existe comprobante confirmado"><IconoAplicacion name="receipt" />Ver comprobante</button><button class="secondary-button" disabled title="Transferencia real pendiente"><IconoAplicacion name="users" />Transferir mesa</button><button class="table-danger-button" disabled title="Cancelación real pendiente"><IconoAplicacion name="trash" />Cancelar pedido</button></div></div></div>
   </template>
   <template v-if="view!=='menu'">
    <p class="table-action-preview-note"><span class="preview-badge">Vista previa</span>Sin guardar, reservar, unir, liberar, cobrar ni imprimir.</p>
    <button class="table-back-to-menu" @click="changeView('menu')">Volver a opciones de {{ selected.name }}</button>
   </template>
  </template>
 </dialog>
</template>

<style scoped>
.table-actions-dialog:focus { outline: none; }

.table-actions-menu {
 width: 680px;
 padding: clamp(16px, 3vw, 26px);
 --table-action-ink: #132047;
 --table-action-muted: #526789;
 --table-action-line: #dce4f0;
 --table-action-surface: #fff;
 --table-action-accent: #bf1228;
 --table-action-accent-surface: #ffeaed;
 --table-action-accent-line: #f6aab5;
}
html[data-theme="dark"] .table-actions-menu {
 --table-action-ink: #e6edf8;
 --table-action-muted: #b9c7da;
 --table-action-line: #42516a;
 --table-action-surface: #252b38;
 --table-action-accent: #ff9eaa;
 --table-action-accent-surface: #412832;
 --table-action-accent-line: #89515c;
}
.table-menu-heading-copy { flex: 1; min-width: 0; }
.table-actions-menu .table-actions-heading h2 { font-size: clamp(22px, 4vw, 29px); }
.table-actions-menu .table-menu-heading-copy {
 display: flex;
 align-items: center;
 flex-wrap: wrap;
 gap: 8px 12px;
}
.table-actions-menu .dialog-close { min-width: 44px; min-height: 44px; }
.table-actions-menu .menu-badges { margin: 0; padding-bottom: 0; border-bottom: 0; }
.table-actions-menu .menu-badges > span { font-size: 14px; padding: 7px 11px; }
.table-actions-menu .menu-badges > span:has(.available) {
 font-size: 11.2px;
 padding: 5.6px 8.8px;
 gap: 4.8px;
}
.table-actions-menu .menu-badges .available { width: 7.2px; height: 7.2px; background: #00bd91; }
.table-actions-menu .table-menu-art {
 height: auto;
 padding: 12px 0;
 margin-bottom: 12px;
}
.table-menu-art :deep(.floor-table-icon) { width: min(162.4px, 49.28%); height: auto; }
.table-menu-section { margin-block: 14px; }
.table-menu-section h3 { margin: 0 0 8px; font-size: 17px; color: var(--table-action-ink); }
.table-menu-grid {
 display: grid;
 grid-template-columns: repeat(3, minmax(0, 1fr));
 gap: 8px;
}
.table-menu-grid button {
 display: flex;
 flex-direction: column;
 align-items: center;
 gap: 5px;
 min-width: 0;
 min-height: 104px;
 padding: 10px 7px;
 border: 1px solid var(--table-action-line);
 border-radius: 10px;
 background: var(--table-action-surface);
 color: var(--table-action-ink);
 text-align: center;
 overflow-wrap: anywhere;
}
.table-menu-grid button:hover:not(:disabled),
.table-menu-grid .featured {
 border-color: var(--table-action-accent-line);
 background: var(--table-action-accent-surface);
 color: var(--table-action-accent);
}
.table-menu-grid button:disabled { opacity: .55; }
.table-menu-grid svg { width: 28px; height: 28px; flex: none; }
.table-menu-grid strong { font-size: 14px; }
.table-menu-grid small { font-size: 12px; line-height: 1.35; color: var(--table-action-muted); }
@media (max-width: 480px) {
 .table-menu-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
