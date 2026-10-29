<script setup>
import {tablesPreview,tableStatusLabels} from '~/data/tablesPreview'
import {branchLocalMinute} from '~/data/orderFlowPreview'
import {previewProducts,formatPreviewMoney as money} from '~/data/menuPreview'
const emit=defineEmits(['prepare'])
const {session}=useAuth()
const cart=useOrderPreview()
const dialog=ref(null)
const selected=ref(null)
const view=ref('menu')
const more=ref(false)
const people=ref(2)
const validation=ref({})
const message=ref('')
const reservation=ref({name:'',phone:'',date:'',time:'',people:2,notes:''})
const edition=ref({number:1,status:'available',capacity:4,location:'',description:''})
const mergeIds=ref([])
const orderNotes=ref('')
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
const today=computed(()=>branchLocalMinute(timezone.value).slice(0,10))
const otherTables=computed(()=>tablesPreview.filter(t=>t.id!==selected.value?.id))
const localLines=computed(()=>cart.channel.value==='local'&&cart.details.value.local.tableId===selected.value?.id?cart.lines.value:[])
const localCount=computed(()=>localLines.value.reduce((sum,line)=>sum+line.quantity,0))
const localTotal=computed(()=>localLines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
const productFor=id=>previewProducts.find(p=>p.id===id)
const title=computed(()=>({menu:selected.value?.name,reserve:'Reservar mesa',current:'Pedido actual',edit:'Editar mesa',merge:'Unir mesas',release:'Liberar mesa'}[view.value]))
const subtitle=computed(()=>({menu:'',reserve:'Completa la información para reservar la mesa.',current:selected.value?.name,edit:'Modifica la información y el estado de la mesa.',merge:'Selecciona la mesa actual y una o más mesas que deseas unir.',release:'Revisa los requisitos para marcar la mesa como disponible.'}[view.value]))
function open(table){
 selected.value=table;view.value='menu';more.value=false;people.value=2;message.value='';validation.value={};mergeIds.value=[];orderNotes.value=''
 reservation.value={name:'',phone:'',date:'',time:'',people:2,notes:''}
 edition.value={number:table.id,status:table.status,capacity:4,location:'',description:''}
 dialog.value.showModal()
}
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
  else if(tablesPreview.some(t=>t.id===e.number&&t.id!==selected.value.id))errors.number='Ese número ya corresponde a otra mesa de ejemplo.'
  if(!Number.isInteger(e.capacity)||e.capacity<1||e.capacity>99)errors.capacity='Indica una capacidad entre 1 y 99 para esta vista previa.'
 }else if(kind==='merge'&&!mergeIds.value.length)errors.merge='Selecciona al menos una mesa adicional.'
 validation.value=errors;message.value=''
 if(Object.keys(errors).length){nextTick(()=>dialog.value.querySelector('[aria-invalid="true"]')?.focus());return}
 message.value={reserve:'Datos validados. La reserva no se ha guardado ni confirma disponibilidad.',edit:'Vista previa validada. No se ha cambiado el número, estado o capacidad de la mesa.',merge:'Selección revisada. No se han unido mesas, pedidos, personas o cuentas.'}[kind]
}
function prepare(){
 if(selected.value.status!=='available')return
 if(!Number.isInteger(people.value)||people.value<1||people.value>99){validation.value={people:'Indica entre 1 y 99 personas.'};return}
 const table=selected.value;dialog.value.close();emit('prepare',{table,people:people.value})
}
function editCart(){dialog.value.close();emit('prepare',{table:selected.value,people:people.value})}
defineExpose({open})
</script>
<template>
 <dialog ref="dialog" :class="['table-actions-dialog',`table-actions-${view}`]" aria-labelledby="table-actions-title" @click="event=>{if(event.target===dialog)dialog.close()}">
  <template v-if="selected">
   <header class="table-actions-heading"><div><h2 id="table-actions-title" tabindex="-1">{{ title }}</h2><p v-if="subtitle">{{ subtitle }}</p></div><button class="dialog-close" aria-label="Cerrar acciones de mesa" @click="dialog.close()"><IconoAplicacion name="close" /></button></header>
   <template v-if="view==='menu'">
    <div class="table-action-badges menu-badges"><span><i class="table-state-dot" :class="selected.status" />{{ tableStatusLabels[selected.status] }}</span><span v-if="selected.elapsed"><IconoAplicacion name="clock" />{{ selected.elapsed }}</span></div>
    <div :class="['table-menu-art',selected.status]"><IconoMesaPlano :number="selected.id" /></div>
    <div class="table-menu-people"><IconoAplicacion name="users" /><div><label for="table-menu-people">Cantidad de personas</label><p>Indica cuántas personas hay en la mesa.</p></div><div class="quantity-control"><button aria-label="Disminuir personas de la mesa" :disabled="people<=1" @click="people=Math.max(1,Number(people)-1)"><IconoAplicacion name="minus" /></button><input id="table-menu-people" v-model.number="people" type="number" min="1" max="99" inputmode="numeric" :aria-invalid="Boolean(validation.people)"><button aria-label="Aumentar personas de la mesa" :disabled="people>=99" @click="people=Math.min(99,Number(people)+1)"><IconoAplicacion name="plus" /></button></div></div><p v-if="validation.people" class="field-error" role="alert">{{ validation.people }}</p>
    <div class="table-action-list"><button :disabled="selected.status!=='available'" :title="selected.status!=='available'?'Nuevos consumos de una mesa ocupada o reservada requieren el flujo operativo real':undefined" @click="prepare"><IconoAplicacion name="orders" /><span><strong>Nuevo pedido</strong><small>Tomar pedido en esta mesa</small></span><IconoAplicacion name="chevron" /></button><button @click="changeView('current')"><IconoAplicacion name="receipt" /><span><strong>Ver pedido actual</strong><small>Ver el detalle disponible</small></span><IconoAplicacion name="chevron" /></button><button @click="changeView('reserve')"><IconoAplicacion name="calendar" /><span><strong>Reservar mesa</strong><small>Preparar datos de una reserva</small></span><IconoAplicacion name="chevron" /></button></div>
    <button class="table-more-toggle" :aria-expanded="more" @click="more=!more"><IconoAplicacion name="more" />{{ more?'Ver menos opciones':'Ver más opciones' }}<IconoAplicacion name="chevron" :class="{expanded:more}" /></button>
    <div v-if="more" class="table-action-list more-actions"><button @click="changeView('edit')"><IconoAplicacion name="edit" /><span><strong>Editar mesa</strong><small>Cambiar número o estado</small></span><IconoAplicacion name="chevron" /></button><button @click="changeView('merge')"><IconoAplicacion name="users" /><span><strong>Unir mesas</strong><small>Seleccionar mesas para revisar</small></span><IconoAplicacion name="chevron" /></button><button @click="changeView('release')"><IconoAplicacion name="logout" /><span><strong>Liberar mesa</strong><small>Revisar requisitos de liberación</small></span><IconoAplicacion name="chevron" /></button></div>
   </template>
   <template v-else-if="view==='reserve'">
    <ResumenAccionMesa :table="selected" />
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
    <ResumenAccionMesa :table="selected" />
    <form novalidate class="table-action-form" @submit.prevent="validate('edit')"><label class="flow-field" for="edit-table-number"><span>Número de mesa *</span><input id="edit-table-number" v-model.number="edition.number" type="number" min="1" max="9999" :aria-invalid="Boolean(validation.number)"><small v-if="validation.number" class="field-error">{{ validation.number }}</small></label><label class="flow-field" for="edit-table-state"><span>Estado de la mesa *</span><select id="edit-table-state" v-model="edition.status"><option value="available">Disponible</option><option value="occupied">Ocupada</option><option value="reserved">Reservada</option></select></label><div class="flow-field"><label for="edit-table-capacity">Capacidad (personas) *</label><SelectorCantidadPersonas v-model="edition.capacity" input-id="edit-table-capacity" label="capacidad de la mesa" :invalid="Boolean(validation.capacity)" /><small v-if="validation.capacity" class="field-error">{{ validation.capacity }}</small></div><label class="flow-field" for="edit-table-location"><span>Ubicación (opcional)</span><input id="edit-table-location" v-model="edition.location" maxlength="150" placeholder="Ej. Terraza, Salón principal, Área VIP, etc."></label><label class="flow-field" for="edit-table-description"><span>Descripción (opcional)</span><textarea id="edit-table-description" v-model="edition.description" maxlength="500" rows="2" placeholder="Agregar una descripción de la mesa…" /></label><p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button type="button" class="secondary-button" @click="changeView('menu')">Cancelar</button><button type="submit" class="primary-button"><IconoAplicacion name="edit" />Validar cambios</button></footer></form>
   </template>
   <template v-else-if="view==='merge'">
    <ResumenAccionMesa :table="selected" :people="people" /><h3 class="table-section-title">Selecciona la(s) mesa(s) a unir *</h3><p class="table-section-help">Selección de ejemplo; no combina pedidos ni cuentas.</p>
    <div class="merge-table-grid"><label v-for="table in otherTables" :key="table.id" :class="[table.status,{checked:mergeIds.includes(table.id)}]"><input v-model="mergeIds" type="checkbox" :value="table.id" :aria-label="`Seleccionar ${table.name}`"><span v-if="table.reservation" class="merge-mini-time"><IconoAplicacion name="calendar" />{{ table.reservation }}</span><IconoMesaPlano :number="table.id" /><span><i class="table-state-dot" :class="table.status" />{{ tableStatusLabels[table.status] }}</span></label></div><p v-if="validation.merge" class="field-error" role="alert">{{ validation.merge }}</p><div class="merge-selection-summary"><strong>Mesas seleccionadas ({{ mergeIds.length }})</strong><div><button v-for="id in mergeIds" :key="id" :aria-label="`Quitar Mesa ${id} de selección`" @click="mergeIds=mergeIds.filter(value=>value!==id)">Mesa {{ id }} <IconoAplicacion name="close" /></button><span v-if="!mergeIds.length">Ninguna mesa seleccionada.</span></div></div><p class="table-operation-note"><IconoAplicacion name="info" />La unión real deberá conservar pedidos, personas, cuentas e historia y comprobar permisos. Aquí solo se revisa la selección.</p><p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button class="secondary-button" @click="changeView('menu')">Cancelar</button><button class="primary-button" @click="validate('merge')">Revisar unión ({{ mergeIds.length }})</button></footer>
   </template>
   <template v-else-if="view==='release'">
    <ResumenAccionMesa :table="selected" :people="people" /><h3 class="table-section-title">Resumen del pedido actual</h3><div class="release-order-summary"><div><span>Unidades en carrito local</span><strong>{{ localLines.length?localCount:'—' }}</strong></div><div><span>Total del carrito</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Saldo real de la mesa</span><strong>No disponible</strong></div></div><div class="release-warning"><IconoAplicacion name="warning" /><div><strong>Antes de liberar una mesa:</strong><ul><li>Debe verificarse saldo cero y autorización.</li><li>Un pago no libera la mesa automáticamente.</li><li>No se cierra ni se elimina un pedido por esta vista previa.</li></ul></div></div><p class="table-section-help">No hay una operación real para esta mesa de ejemplo. La liberación todavía no está habilitada.</p><footer class="table-action-footer"><button class="secondary-button" @click="changeView('menu')">Cancelar</button><button class="primary-button" disabled title="Se requiere verificar saldo y permisos mediante backend">Liberar mesa</button></footer>
   </template>
   <template v-else-if="view==='current'">
    <ResumenAccionMesa :table="selected" :people="people" /><div class="table-current-order-layout"><div><section class="table-current-box"><header><h3>Productos del pedido</h3><button class="review-edit" :disabled="!localLines.length" @click="editCart"><IconoAplicacion name="edit" />Editar carrito</button></header><table class="table-current-products"><thead><tr><th>Cant.</th><th>Platillo</th><th>Precio unit.</th><th>Subtotal</th></tr></thead><tbody><tr v-for="line in localLines" :key="line.id"><td>{{ line.quantity }}</td><td><strong>{{ productFor(line.productId).name }}</strong><small>{{ line.notes }}</small></td><td>{{ money(line.unitPrice) }}</td><td><strong>{{ money(line.unitPrice*line.quantity) }}</strong></td></tr></tbody></table><div v-if="!localLines.length" class="table-current-empty"><IconoAplicacion name="receipt" /><strong>No hay un pedido real asociado</strong><p>La ocupación y el tiempo pertenecen al ejemplo visual.</p></div><p v-else class="table-section-help">Carrito local sin confirmar; no es un pedido enviado a cocina.</p><div class="table-current-unit-count">Total de unidades <strong>{{ localLines.length?localCount:'—' }}</strong></div></section><section class="table-current-box"><h3>Estado del pedido</h3><div class="table-order-timeline"><div v-for="label in ['Pedido realizado','En preparación','Listo en cocina','Servido','Finalizado']" :key="label"><i /><strong>{{ label }}</strong><small>Sin registro</small></div></div></section></div><div class="table-current-sidebar"><section class="table-current-box"><label class="flow-field" for="current-order-notes"><span>Notas del pedido</span><textarea id="current-order-notes" v-model="orderNotes" maxlength="500" rows="3" placeholder="Agregar nota a la vista previa…" /></label></section><section class="table-current-box"><h3>Totales</h3><div class="release-order-summary"><div><span>Subtotal</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Impuestos y descuentos</span><strong>Sin aplicar</strong></div><div class="table-current-total"><span>Total</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div></div></section><div class="table-current-operation-buttons"><button class="primary-button" disabled title="Impresión real pendiente"><IconoAplicacion name="receipt" />Imprimir cuenta</button><button class="secondary-button" disabled title="No existe comprobante confirmado"><IconoAplicacion name="receipt" />Ver comprobante</button><button class="secondary-button" disabled title="Transferencia real pendiente"><IconoAplicacion name="users" />Transferir mesa</button><button class="table-danger-button" disabled title="Cancelación real pendiente"><IconoAplicacion name="trash" />Cancelar pedido</button></div></div></div>
   </template>
   <p class="table-action-preview-note"><span class="preview-badge">Vista previa</span>Sin guardar, reservar, unir, liberar, cobrar ni imprimir.</p><button v-if="view!=='menu'" class="table-back-to-menu" @click="changeView('menu')">Volver a opciones de {{ selected.name }}</button>
  </template>
 </dialog>
</template>
