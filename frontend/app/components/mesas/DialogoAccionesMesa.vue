<script setup>
import { hondurasPhoneError, hondurasPhonePattern, isHondurasPhone, sanitizeHondurasPhone } from "../../../../shared/honduras-phone.mjs"
/* Este archivo reúne el funcionamiento de dialogo acciones mesa. */
import {operationUuid} from '~/utils/operationUuid'
import {tableStatusLabels} from '~/data/tablesPreview'
import {branchLocalMinute} from '~/data/orderFlowPreview'
import {formatPreviewMoney as money} from '~/data/menuPreview'
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const props=defineProps({tables:{type:Array,required:true},canReserve:Boolean})
const emit=defineEmits(['prepare','reserved','reservation-cancelled'])
const {session}=useAuth()
const cart=useOrderPreview()
const dialog=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const selected=ref(null)
const view=ref('menu')
let initialView='menu'
const people=computed(()=>{
 const local=cart.details.value.local
 if(cart.channel.value==='local'&&local.tableId===selected.value?.id)return local.people
 return selected.value?.people || 1
})
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const validation=ref({})
const message=ref('')
const savingReservation=ref(false)
const reservationReviewDialog=ref(null)
const reservationSuccessDialog=ref(null)
const reservationReceipt=ref(null)
const reservationError=ref('')
let reservationAttempt
const reservationCapacity=computed(()=>Math.min(99,selected.value?.capacity || 99))
const defaultReservationMinutes=60
const reservation=ref({name:'',phone:'',date:'',time:'',minutes:defaultReservationMinutes,people:2,notes:''})
const edition=ref({number:1,status:'available',capacity:4,location:'',description:''})
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const upcomingReservations=ref([])
const reservationsStatus=ref('idle')
const cancelReservationDialog=ref(null)
const reservationToCancel=ref(null)
const cancellingReservation=ref(false)
const cancellationError=ref('')
const cancellationStatus=ref('')
let reservationsRequest
const orderNotes=ref('')
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const localLines=computed(()=>cart.channel.value==='local'&&cart.details.value.local.tableId===selected.value?.id?cart.lines.value:[])
const localCount=computed(()=>localLines.value.reduce((sum,line)=>sum+line.quantity,0))
const localTotal=computed(()=>localLines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
const {productFor}=cart
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const title=computed(()=>({menu:selected.value?.name,reserve:'Reservar mesa',current:'Pedido actual',edit:'Editar mesa',reservations:'Reservaciones realizadas',release:'Liberar mesa'}[view.value]))
const subtitle=computed(()=>({menu:'',reserve:'Completa la información para reservar la mesa.',current:selected.value?.name,edit:'Modifica la información y el estado de la mesa.',reservations:'Reservas confirmadas para el próximo mes.',release:'Revisa los requisitos para marcar la mesa como disponible.'}[view.value]))
const reservationDateTime=computed(()=>new Intl.DateTimeFormat('es-HN',{
 dateStyle:'medium',timeStyle:'short',timeZone:timezone.value,
}))
async function loadUpcomingReservations({keepList=false}={}){
 reservationsRequest?.abort()
 if(!keepList)upcomingReservations.value=[]
 reservationsStatus.value='idle'
 if(!props.canReserve)return
 const controller=new AbortController()
 reservationsRequest=controller
 reservationsStatus.value='loading'
 try{
  const {reservations}=await $fetch(`/api/pedidos/mesas/${selected.value.id}/reservas`,{signal:controller.signal})
  if(controller.signal.aborted)return
  upcomingReservations.value=reservations
  reservationsStatus.value='ready'
 }catch{
  if(!controller.signal.aborted)reservationsStatus.value='error'
 }
}
onBeforeUnmount(()=>reservationsRequest?.abort())
watch(()=>props.tables.find(table=>table.id===selected.value?.id)?.status,status=>{
 if(status && selected.value?.status!==status)selected.value={...selected.value,status}
})
function reviewCancellation(item){
 reservationToCancel.value=item
 cancellationError.value=''
 cancellationStatus.value=''
 cancelReservationDialog.value.showModal()
}
async function confirmCancellation(){
 if(!props.canReserve || !reservationToCancel.value || cancellingReservation.value)return
 const id=reservationToCancel.value.id
 const tableId=selected.value.id
 cancellingReservation.value=true
 cancellationError.value=''
 try{
  await $fetch(`/api/pedidos/mesas/${tableId}/reservas/${encodeURIComponent(id)}/cancelar`,{
   method:'POST',headers:{'X-FastRestaurant-Request':'1'},
  })
  upcomingReservations.value=upcomingReservations.value.filter(item=>item.id!==id)
  cancellationStatus.value='Reserva cancelada.'
  cancelReservationDialog.value?.close()
  emit('reservation-cancelled')
  await loadUpcomingReservations({keepList:true})
 }catch(error){
  cancellationError.value=error.data?.message || 'No se pudo cancelar la reserva. Puedes reintentar.'
 }finally{
  cancellingReservation.value=false
 }
}
function open(table, entry='menu'){
 if((entry==='reserve' || table.status==='reserved') && !props.canReserve)return
 initialView=entry
 cancellationStatus.value=''
 reservationReceipt.value=null;reservationError.value='';reservationAttempt=undefined
 selected.value=table;view.value=initialView;message.value='';validation.value={};orderNotes.value=''
 reservation.value={name:'',phone:'',date:'',time:'',minutes:defaultReservationMinutes,people:Math.min(2,reservationCapacity.value),notes:''}
 edition.value={number:table.number??table.id,status:table.status,capacity:table.capacity,location:table.locationName??'',description:''}
 dialog.value.showModal()
 void loadUpcomingReservations()
}
/* Cambia los datos que corresponden a vista. */
function changeView(next){
 view.value=next;message.value='';validation.value={};dialog.value.scrollTop=0
 nextTick(()=>dialog.value.querySelector('h2')?.focus())
}
function closeView(){
 if(savingReservation.value)return
 if(initialView==='menu' && ['reserve','reservations'].includes(view.value))changeView('menu')
 else dialog.value?.close()
}
function updateReservationText(field,event){
 if(event.isComposing)return
 const input=event.target
 const sanitize=field==='name'
  ? value=>value.replace(/[^\p{L}\p{M} ]/gu,'').slice(0,70)
  : sanitizeHondurasPhone
 const value=sanitize(input.value)
 if(value!==input.value){
  const caret=sanitize(input.value.slice(0,input.selectionStart)).length
  input.value=value
  input.setSelectionRange(caret,caret)
 }
 reservation.value[field]=value
 validation.value[field]=''
 message.value=''
}
function reservationScheduleErrors(){
 const {date,time}=reservation.value
 const [currentDate,currentTime]=branchLocalMinute(timezone.value).split('T')
 return {
  date:date && date<currentDate ? 'Selecciona hoy o una fecha futura.' : '',
  time:date===currentDate && time && time<currentTime ? 'Selecciona una hora que aún no haya pasado.' : '',
 }
}
function checkReservationSchedule(){
 Object.assign(validation.value,reservationScheduleErrors())
 message.value=''
}
const clockDialog=ref(null)
const clockHour=ref(0)
const clockMinute=ref(0)
const clockError=ref('')
const clockPeriod=ref(0)
const clockStep=ref('hour')
const clockNow=ref('')
let clockPointer
const clockHours=[12,1,2,3,4,5,6,7,8,9,10,11]
const twoDigits=value=>String(value).padStart(2,'0')
const clockValue=(hour,minute)=>twoDigits(hour)+':'+twoDigits(minute)
const clockHour24=computed(()=>clockHour.value+clockPeriod.value)
function formatReservationTime(time){
 const [hour,minute]=time.split(':').map(Number)
 return `${hour%12 || 12}:${twoDigits(minute)} ${hour<12?'a. m.':'p. m.'}`
}
const visibleReservationTime=computed(()=>reservation.value.time ? formatReservationTime(reservation.value.time) : 'Seleccionar hora')
const clockPreview=computed(()=>formatReservationTime(clockValue(clockHour24.value,clockMinute.value)))
const clockAngle=computed(()=>clockStep.value==='hour' ? clockHour.value*30 : clockMinute.value*6)
function openClock(){
 clockNow.value=branchLocalMinute(timezone.value)
 const currentTime=clockNow.value.slice(11)
 const selectedTime=reservation.value.time
 const time=selectedTime && !clockTimePassed(...selectedTime.split(':').map(Number)) ? selectedTime : currentTime
 const [hour,minute]=time.split(':').map(Number)
 clockPeriod.value=hour<12?0:12
 clockHour.value=hour%12
 clockMinute.value=minute
 clockError.value=''
 clockStep.value='hour'
 clockDialog.value.showModal()
}
function clockTimePassed(hour,minute){
 return reservation.value.date && `${reservation.value.date}T${clockValue(hour,minute)}`<clockNow.value
}
function clockPosition(index){
 const angle=index*Math.PI/6
 return {left:`${50+40*Math.sin(angle)}%`,top:`${50-40*Math.cos(angle)}%`}
}
function setClockHour(hour){
 clockHour.value=hour%12
 clockMinute.value=clockTimePassed(clockHour24.value,0) ? Number(clockNow.value.slice(-2)) : 0
 clockError.value=''
}
function selectClockHour(hour){
 setClockHour(hour)
 clockStep.value='minute'
 nextTick(()=>{
  const face=clockDialog.value?.querySelector('.reserve-clock-face')
  const minute=face?.querySelector('button[aria-pressed="true"]:enabled') ?? face?.querySelector('button:enabled')
  minute?.focus({preventScroll:true})
 })
}
function minuteFromClockPointer(event){
 const {left,top,width,height}=event.currentTarget.getBoundingClientRect()
 const x=event.clientX-left-width/2
 const y=event.clientY-top-height/2
 if(Math.hypot(x,y)<width/10)return
 const minute=(Math.round(Math.atan2(x,-y)*30/Math.PI)+60)%60
 if(!clockTimePassed(clockHour24.value,minute))clockMinute.value=minute
}
function startClockPointer(event){
 if(clockStep.value!=='minute'||!event.isPrimary||event.button!==0)return
 clockPointer={id:event.pointerId,x:event.clientX,y:event.clientY,dragging:false}
}
function moveClockPointer(event){
 if(clockPointer?.id!==event.pointerId)return
 if(!clockPointer.dragging){
  if(Math.hypot(event.clientX-clockPointer.x,event.clientY-clockPointer.y)<4)return
  clockPointer.dragging=true
  event.currentTarget.setPointerCapture(event.pointerId)
 }
 minuteFromClockPointer(event)
}
function finishClockPointer(event){
 if(clockPointer?.id!==event.pointerId)return
 if(event.type==='pointerup' && (clockPointer.dragging || event.target===event.currentTarget))minuteFromClockPointer(event)
 clockPointer=undefined
}
function adjustClockMinute(event,step){
 if(clockStep.value!=='minute')return
 event.preventDefault()
 const minute=(clockMinute.value+step+60)%60
 if(!clockTimePassed(clockHour24.value,minute))clockMinute.value=minute
}
function changeClockPeriod(period){
 clockPeriod.value=period
 clockStep.value='hour'
 if(clockTimePassed(clockHour24.value,clockMinute.value)){
  const hour=Number(clockNow.value.slice(11,13))
  if(hour>=period && hour<period+12)setClockHour(hour)
 }
 clockError.value=''
}
function confirmClock(){
 clockNow.value=branchLocalMinute(timezone.value)
 if(clockTimePassed(clockHour24.value,clockMinute.value)){
  clockError.value='Selecciona una hora que aún no haya pasado.'
  return
 }
 reservation.value.time=clockValue(clockHour24.value,clockMinute.value)
 checkReservationSchedule()
 clockDialog.value.close()
}
async function validate(kind){
 if(kind==='reserve' && (!props.canReserve || savingReservation.value))return
 const errors={}
 if(kind==='reserve'){
  const r=reservation.value
  if(r.name.length>70||!/^(?=.*\p{L})[\p{L}\p{M} ]+$/u.test(r.name.trim()))errors.name='Ingresa un nombre válido, usando solo letras y espacios.'
  if(r.phone&&!isHondurasPhone(r.phone))errors.phone=hondurasPhoneError
  const schedule=reservationScheduleErrors()
  if(!r.date || schedule.date)errors.date=schedule.date || 'Selecciona una fecha.'
  if(!r.time || schedule.time)errors.time=schedule.time || 'Selecciona una hora.'
  if(!Number.isInteger(r.minutes)||r.minutes<1||r.minutes>2147483647)errors.minutes='Ingresa una duración válida en minutos enteros.'
  if(!Number.isInteger(r.people)||r.people<1||r.people>reservationCapacity.value)errors.people=`Indica entre 1 y ${reservationCapacity.value} personas.`
 }else if(kind==='edit'){
  const e=edition.value
  if(!Number.isInteger(e.number)||e.number<1||e.number>9999)errors.number='Ingresa un número entre 1 y 9999 para esta vista previa.'
  else if(props.tables.some(t=>(t.number??t.id)===e.number&&t.id!==selected.value.id&&t.locationId===selected.value.locationId))errors.number='Ese número ya corresponde a otra mesa de ejemplo.'
  if(!Number.isInteger(e.capacity)||e.capacity<1||e.capacity>99)errors.capacity='Indica una capacidad entre 1 y 99 para esta vista previa.'
 }
 validation.value=errors;message.value=''
 if(Object.keys(errors).length){nextTick(()=>dialog.value.querySelector('[aria-invalid="true"]')?.focus());return}
 if(kind==='reserve'){
  reservationError.value=''
  reservationReviewDialog.value.showModal()
  return
 }
 message.value={edit:'Vista previa validada. No se ha cambiado el número, estado o capacidad de la mesa.'}[kind]
}
async function confirmReservation(){
 if(!props.canReserve || savingReservation.value || !reservationReviewDialog.value?.open)return
 const table=selected.value
 const body={...reservation.value,name:reservation.value.name.trim(),tableId:table.id}
 const fingerprint=JSON.stringify(body)
 if(reservationAttempt?.fingerprint!==fingerprint)reservationAttempt={fingerprint,key:operationUuid()}
 savingReservation.value=true
 reservationError.value=''
 try{
  const result=await $fetch('/api/pedidos/mesas/reservas',{
   method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...body,key:reservationAttempt.key},
  })
  reservationReceipt.value={
   id:result.id,name:body.name,table:table.name,location:table.locationName,
   date:body.date.split('-').reverse().join('/'),time:formatReservationTime(body.time),minutes:body.minutes,
  }
  reservationReviewDialog.value.close()
  dialog.value.close()
  await nextTick()
  reservationSuccessDialog.value?.showModal()
  emit('reserved')
 }catch(error){
  reservationError.value=error.data?.message || 'No se pudo confirmar la reserva. Puedes reintentar.'
 }finally{
  savingReservation.value=false
 }
}
function prepare(){
 if(selected.value.status!=='available')return
 const table=selected.value;dialog.value.close();emit('prepare',{table,people:people.value})
}
/* Edita los datos que corresponden a carrito. */
function editCart(){dialog.value.close();emit('prepare',{table:selected.value,people:people.value})}
defineExpose({open})
const { page: orderLinePage, pages: orderLinePages, visible: orderLineRows } = usePagedList(localLines, 10, [selected])
</script>
<template>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="dialog" :class="['table-actions-dialog',`table-actions-${view}`]" aria-labelledby="table-actions-title" @click.self="closeView" @close="reservationsRequest?.abort()" @cancel.self.prevent="closeView">
  <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
  <template v-if="selected">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="table-actions-heading">
    <span v-if="view==='reserve' || view==='reservations'" class="reserve-heading-icon" aria-hidden="true"><IconoAplicacion name="calendar" /></span>
    <div class="table-menu-heading-copy">
     <h2 id="table-actions-title" tabindex="-1">{{ title }}</h2>
     <p v-if="subtitle">{{ subtitle }}</p>
     <div v-if="view==='menu'" class="table-action-badges menu-badges">
      <span><i class="table-state-dot" :class="selected.status" />{{ tableStatusLabels[selected.status] }}</span>
      <span v-if="selected.elapsed"><IconoAplicacion name="clock" />{{ selected.elapsed }}</span>
     </div>
    </div>
    <button type="button" class="dialog-close" :aria-label="view==='reserve' ? 'Cerrar formulario de reserva' : 'Cerrar acciones de mesa'" @click="closeView"><IconoAplicacion name="close" /></button>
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
      <button v-if="canReserve && selected.status==='available'" type="button" @click="changeView('reserve')">
       <IconoAplicacion name="calendar" /><strong>Reservar mesa</strong><small>Registrar una reserva</small>
      </button>
      <button type="button" @click="changeView('edit')">
       <IconoAplicacion name="edit" /><strong>Editar mesa</strong><small>Cambiar número o estado</small>
      </button>
      <button v-if="canReserve" type="button" :disabled="!upcomingReservations.length && reservationsStatus!=='error'"
       :aria-busy="reservationsStatus==='loading'" @click="reservationsStatus==='error' ? loadUpcomingReservations() : changeView('reservations')">
       <IconoAplicacion name="calendar" />
       <strong>Ver reservaciones realizadas <span v-if="upcomingReservations.length" class="reservation-card-count">{{ upcomingReservations.length }}</span></strong>
       <small v-if="reservationsStatus==='loading'">Consultando reservas…</small>
       <small v-else-if="reservationsStatus==='error'">Reintentar consulta</small>
       <small v-else>{{ upcomingReservations.length ? 'Próximo mes' : 'Sin reservas para el próximo mes' }}</small>
      </button>
      <button type="button" :disabled="selected.status==='available'" @click="changeView('release')">
       <IconoAplicacion name="logout" /><strong>Liberar mesa</strong><small>Revisar requisitos de liberación</small>
      </button>
     </div>
    </section>
   </template>
   <template v-else-if="view==='reserve'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <div class="reserve-table-summary">
     <IconoMesaPlano :number="selected.number ?? selected.id" />
     <div class="reserve-summary-copy">
      <strong>{{ selected.name }}</strong>
      <span class="reserve-table-state"><i class="table-state-dot" :class="selected.status" />{{ tableStatusLabels[selected.status] }}</span>
      <span class="reserve-capacity"><IconoAplicacion name="users" />Capacidad: {{ selected.capacity }} personas</span>
     </div>
    </div>
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form novalidate class="table-action-form" @submit.prevent="validate('reserve')">
     <fieldset class="reserve-fields" :disabled="savingReservation">
     <h3>Datos del cliente</h3>
     <div class="table-form-pair reserve-pair">
      <label class="flow-field" for="reserve-name"><span>Nombre del cliente *</span><span class="reserve-field-icon"><IconoAplicacion name="user" /><input id="reserve-name" placeholder="Nombre del Cliente" :value="reservation.name" @input="updateReservationText('name', $event)" @compositionend="updateReservationText('name', $event)" maxlength="70" :aria-invalid="Boolean(validation.name)" :aria-describedby="validation.name ? 'reserve-name-error' : undefined"></span><small v-if="validation.name" id="reserve-name-error" class="field-error">{{ validation.name }}</small></label>
     <label class="flow-field" for="reserve-phone"><span>Teléfono (opcional)</span><span class="reserve-field-icon"><IconoAplicacion name="phone" /><input id="reserve-phone" placeholder="Teléfono del cliente" :value="reservation.phone" @input="updateReservationText('phone', $event)" @compositionend="updateReservationText('phone', $event)" maxlength="8" type="tel" inputmode="numeric" :pattern="hondurasPhonePattern" autocomplete="tel" :aria-invalid="Boolean(validation.phone)" :aria-describedby="validation.phone ? 'reserve-phone-error' : undefined"></span><small v-if="validation.phone" id="reserve-phone-error" class="field-error">{{ validation.phone }}</small></label>
     </div>
     <h3><IconoAplicacion name="calendar" />Detalles de la reserva</h3>
     <div class="table-form-pair reserve-pair"><CalendarioVencimiento class="reserve-date-picker" :model-value="reservation.date" label="Fecha" required
       :zona-horaria="timezone" :invalid="Boolean(validation.date)" :described-by="validation.date ? 'reserve-date-error' : undefined"
       @update:model-value="reservation.date=$event; checkReservationSchedule()">
       <small v-if="validation.date" id="reserve-date-error" class="field-error">{{ validation.date }}</small>
      </CalendarioVencimiento><div class="flow-field reserve-date-picker">
       <label for="reserve-time">Hora *</label>
       <button id="reserve-time" type="button" class="reserve-time-button" aria-haspopup="dialog"
        :aria-invalid="Boolean(validation.time)" :aria-describedby="validation.time ? 'reserve-time-error' : undefined" @click="openClock">
        <IconoAplicacion name="clock" />{{ visibleReservationTime }}
       </button>
       <small v-if="validation.time" id="reserve-time-error" class="field-error">{{ validation.time }}</small>
       <dialog ref="clockDialog" class="table-actions-dialog reserve-clock" aria-labelledby="reserve-clock-title" @close="clockPointer=undefined">
        <header class="table-actions-heading">
         <span class="reserve-heading-icon" aria-hidden="true"><IconoAplicacion name="clock" /></span>
         <div class="table-menu-heading-copy">
          <h2 id="reserve-clock-title">{{ clockStep==='hour' ? 'Selecciona la hora' : 'Selecciona los minutos' }}</h2>
          <p>Elige la hora para la reserva.</p>
         </div>
         <button type="button" class="icon-button" aria-label="Cerrar reloj" @click="clockDialog.close()"><IconoAplicacion name="close" /></button>
        </header>
        <div class="reserve-clock-period" role="group" aria-label="Periodo del día">
         <button v-for="period in [0,12]" :key="period" type="button"
          :aria-pressed="clockPeriod===period" :disabled="clockTimePassed(period+11,59)" @click="changeClockPeriod(period)">{{ period===0 ? 'AM' : 'PM' }}</button>
        </div>
        <div class="reserve-clock-face" :class="{ 'reserve-clock-minute-face': clockStep==='minute' }" role="group"
         :aria-label="clockStep==='hour' ? 'Horas' : 'Minutos. Arrastra la manecilla para ajustar minuto a minuto'"
         @pointerdown="startClockPointer" @pointermove="moveClockPointer" @pointerup="finishClockPointer"
         @pointercancel="finishClockPointer" @lostpointercapture="finishClockPointer"
         @keydown.left="adjustClockMinute($event,-1)" @keydown.right="adjustClockMinute($event,1)"
         @keydown.down="adjustClockMinute($event,-1)" @keydown.up="adjustClockMinute($event,1)">
         <span class="reserve-clock-hand" :style="{rotate: clockAngle+'deg'}" aria-hidden="true" />
         <button v-for="(hour,index) in clockHours" :key="hour" type="button" :style="clockPosition(index)"
          :aria-pressed="clockStep==='hour' ? clockHour===hour%12 : clockMinute===index*5"
          :disabled="clockStep==='hour' ? clockTimePassed(hour%12+clockPeriod,59) : clockTimePassed(clockHour24,index*5)"
          @click="clockStep==='hour' ? selectClockHour(hour) : (clockMinute=index*5)">{{ clockStep==='hour' ? hour : twoDigits(index*5) }}</button>
        </div>
        <button type="button" class="reserve-clock-preview" :aria-label="clockPreview + '. ' + (clockStep==='hour' ? 'Ajustar minutos' : 'Volver a horas')"
         @click="clockStep=clockStep==='hour' ? 'minute' : 'hour'">
         <IconoAplicacion name="clock" /><span>{{ clockPreview }}<small>{{ clockStep==='hour' ? 'Ajustar minutos' : 'Volver a horas' }}</small></span>
        </button>
        <p v-if="clockError" class="field-error" role="alert">{{ clockError }}</p>
        <footer class="table-action-footer reserve-clock-footer">
         <button type="button" class="secondary-button" @click="clockDialog.close()">Cancelar</button>
         <button type="button" class="primary-button" :disabled="clockTimePassed(clockHour24,clockMinute)" @click="confirmClock">
          <IconoAplicacion name="check" />Confirmar hora
         </button>
        </footer>
       </dialog>
      </div></div>
     <div class="table-form-pair reserve-pair">
      <label class="flow-field" for="reserve-minutes">
       Duración en minutos *
       <input id="reserve-minutes" v-model.number="reservation.minutes" type="number" min="1" max="2147483647" step="1" inputmode="numeric"
        :aria-invalid="Boolean(validation.minutes)" :aria-describedby="validation.minutes ? 'reserve-minutes-error reserve-minutes-hint' : 'reserve-minutes-hint'"
        @input="validation.minutes=''">
       <small id="reserve-minutes-hint" class="reserve-minutes-hint">{{ defaultReservationMinutes }} minutos por defecto</small>
       <small v-if="validation.minutes" id="reserve-minutes-error" class="field-error">{{ validation.minutes }}</small>
      </label>
     </div>
     <div class="reserve-people-row">
      <div class="flow-field"><label for="reserve-people">Cantidad de personas *</label><SelectorCantidadPersonas v-model="reservation.people" input-id="reserve-people" :max="reservationCapacity" label="personas de la reserva" :invalid="Boolean(validation.people)" @update:model-value="validation.people=''; message=''" /><small v-if="validation.people" class="field-error">{{ validation.people }}</small></div>
      <aside class="reserve-capacity-box">
       <IconoAplicacion name="users" />
       <span><strong>Capacidad de la mesa</strong><small>Máximo {{ reservationCapacity }} personas</small></span>
      </aside>
     </div>
     <p v-if="reservation.people===reservationCapacity" class="reserve-capacity-notice" role="status">
      Alcanzaste la ocupación máxima de la mesa.
     </p>
     <label class="flow-field" for="reserve-notes"><span>Notas (opcional)</span><textarea id="reserve-notes" v-model="reservation.notes" maxlength="200" rows="3" placeholder="Agregar una nota especial (ej. celebración, solicitud, etc.)" /><small class="reserve-notes-count">{{ reservation.notes.length }} / 200</small></label>
     </fieldset>
     <footer class="table-action-footer">
      <button type="button" class="secondary-button" :disabled="savingReservation" @click="closeView">Cancelar</button>
      <button type="submit" class="primary-button" :disabled="savingReservation"><IconoAplicacion name="calendar" />Guardar reserva</button>
     </footer>
    </form>
   </template>
   <template v-else-if="view==='edit'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" />
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form novalidate class="table-action-form" @submit.prevent="validate('edit')"><label class="flow-field" for="edit-table-number"><span>Número de mesa *</span><input id="edit-table-number" v-model.number="edition.number" type="number" min="1" max="9999" :aria-invalid="Boolean(validation.number)"><small v-if="validation.number" class="field-error">{{ validation.number }}</small></label><label class="flow-field" for="edit-table-state"><span>Estado de la mesa *</span><select id="edit-table-state" v-model="edition.status"><option value="available">Disponible</option><option value="occupied">Ocupada</option><option value="reserved">Reservada</option></select></label><div class="flow-field"><label for="edit-table-capacity">Capacidad (personas) *</label><SelectorCantidadPersonas v-model="edition.capacity" input-id="edit-table-capacity" label="capacidad de la mesa" :invalid="Boolean(validation.capacity)" /><small v-if="validation.capacity" class="field-error">{{ validation.capacity }}</small></div><label class="flow-field" for="edit-table-location"><span>Ubicación (opcional)</span><input id="edit-table-location" v-model="edition.location" maxlength="150" placeholder="Ej. Terraza, Salón principal, Área VIP, etc."></label><label class="flow-field" for="edit-table-description"><span>Descripción (opcional)</span><textarea id="edit-table-description" v-model="edition.description" maxlength="500" rows="2" placeholder="Agregar una descripción de la mesa…" /></label><p v-if="message" class="table-action-feedback" role="status">{{ message }}</p><footer class="table-action-footer"><button type="button" class="secondary-button" @click="changeView('menu')">Cancelar</button><button type="submit" class="primary-button"><IconoAplicacion name="edit" />Validar cambios</button></footer></form>
   </template>
   <template v-else-if="view==='reservations'">
    <div class="reservation-list-heading">
     <h3>{{ selected.name }}<template v-if="selected.locationName"> · {{ selected.locationName }}</template></h3>
     <span>{{ upcomingReservations.length }} {{ upcomingReservations.length===1 ? 'reservación' : 'reservaciones' }}</span>
    </div>
    <p v-if="cancellationStatus" class="table-action-feedback" role="status">{{ cancellationStatus }}</p>
    <ul v-if="upcomingReservations.length" class="upcoming-table-reservations">
     <li v-for="item in upcomingReservations" :key="item.id">
      <div class="reservation-card-heading">
       <div>
        <strong>{{ item.cliente }}</strong>
        <time :datetime="item.inicio">{{ reservationDateTime.format(new Date(item.inicio)) }}</time>
       </div>
       <span class="reservation-confirmed-badge"><IconoAplicacion name="check" />Confirmada</span>
      </div>
      <p class="reservation-card-meta">{{ item.personas }} {{ item.personas===1 ? 'persona' : 'personas' }} · {{ (Date.parse(item.fin)-Date.parse(item.inicio))/60000 }} min</p>
      <div class="reservation-card-actions">
       <button type="button" class="reservation-outline-button reservation-cancel-button" @click="reviewCancellation(item)">
        <IconoAplicacion name="trash" />Cancelar reserva
       </button>
      </div>
     </li>
    </ul>
    <p v-else-if="reservationsStatus==='ready'">Sin reservas para el próximo mes.</p>
    <p v-if="reservationsStatus==='loading'" role="status">Actualizando reservas…</p>
    <p v-if="reservationsStatus==='error'" role="alert">No se pudo actualizar la lista. <button type="button" class="reservation-outline-button" @click="loadUpcomingReservations({keepList:true})">Reintentar</button></p>
    <footer class="reservation-list-footer">
     <button type="button" class="reservation-outline-button" @click="changeView('menu')">Volver a opciones</button>
    </footer>
   </template>
   <template v-else-if="view==='release'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" :people="people" /><h3 class="table-section-title">Resumen del pedido actual</h3><div class="release-order-summary"><div><span>Unidades en carrito local</span><strong>{{ localLines.length?localCount:'—' }}</strong></div><div><span>Total del carrito</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Saldo real de la mesa</span><strong>No disponible</strong></div></div><div class="release-warning"><IconoAplicacion name="warning" /><div><strong>Antes de liberar una mesa:</strong><ul><li>Debe verificarse saldo cero y autorización.</li><li>Un pago no libera la mesa automáticamente.</li><li>No se cierra ni se elimina un pedido por esta vista previa.</li></ul></div></div><p class="table-section-help">No hay una operación real para esta mesa de ejemplo. La liberación todavía no está habilitada.</p><footer class="table-action-footer"><button class="secondary-button" @click="changeView('menu')">Cancelar</button><button class="primary-button" disabled title="Se requiere verificar saldo y permisos mediante backend">Liberar mesa</button></footer>
   </template>
   <template v-else-if="view==='current'">
    <!-- Usa el componente ResumenAccionMesa para el funcionamiento de dialogo acciones mesa. -->
    <ResumenAccionMesa :table="selected" :people="people" /><div class="table-current-order-layout"><div><section class="table-current-box"><header><h3>Productos del pedido</h3><button class="review-edit" :disabled="!localLines.length" @click="editCart"><IconoAplicacion name="edit" />Editar carrito</button></header><table class="table-current-products"><thead><tr><th>Cant.</th><th>Platillo</th><th>Precio unit.</th><th>Subtotal</th></tr></thead><tbody v-preserve-table-scroll="orderLinePage"><tr v-for="line in orderLineRows" :key="line.id"><td>{{ line.quantity }}</td><td><strong>{{ productFor(line.productId).name }}</strong><small>{{ line.notes }}</small></td><td>{{ money(line.unitPrice) }}</td><td><strong>{{ money(line.unitPrice*line.quantity) }}</strong></td></tr></tbody></table>
<PaginacionSistema v-if="orderLinePages > 1" v-model="orderLinePage" :pages="orderLinePages" label="Paginación del pedido de la mesa" /><div v-if="!localLines.length" class="table-current-empty"><IconoAplicacion name="receipt" /><strong>No hay un pedido real asociado</strong><p>La ocupación y el tiempo pertenecen al ejemplo visual.</p></div><p v-else class="table-section-help">Carrito local sin confirmar; no es un pedido enviado a cocina.</p><div class="table-current-unit-count">Total de unidades <strong>{{ localLines.length?localCount:'—' }}</strong></div></section><section class="table-current-box"><h3>Estado del pedido</h3><div class="table-order-timeline"><div v-for="label in ['Pedido realizado','En preparación','Listo en cocina','Servido','Finalizado']" :key="label"><i /><strong>{{ label }}</strong><small>Sin registro</small></div></div></section></div><div class="table-current-sidebar"><section class="table-current-box"><label class="flow-field" for="current-order-notes"><span>Notas del pedido</span><textarea id="current-order-notes" v-model="orderNotes" maxlength="500" rows="3" placeholder="Agregar nota a la vista previa…" /></label></section><section class="table-current-box"><h3>Totales</h3><div class="release-order-summary"><div><span>Subtotal</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div><div><span>Impuestos y descuentos</span><strong>Sin aplicar</strong></div><div class="table-current-total"><span>Total</span><strong>{{ localLines.length?money(localTotal):'—' }}</strong></div></div></section><div class="table-current-operation-buttons"><button class="primary-button" disabled title="Impresión real pendiente"><IconoAplicacion name="receipt" />Imprimir cuenta</button><button class="secondary-button" disabled title="No existe comprobante confirmado"><IconoAplicacion name="receipt" />Ver comprobante</button><button class="secondary-button" disabled title="Transferencia real pendiente"><IconoAplicacion name="users" />Transferir mesa</button><button class="table-danger-button" disabled title="Cancelación real pendiente"><IconoAplicacion name="trash" />Cancelar pedido</button></div></div></div>
   </template>
   <template v-if="view!=='menu' && view!=='reserve' && view!=='reservations'">
    <p class="table-action-preview-note"><span class="preview-badge">Vista previa</span>Sin guardar, reservar, liberar, cobrar ni imprimir.</p>
    <button class="table-back-to-menu" @click="changeView('menu')">Volver a opciones de {{ selected.name }}</button>
   </template>
  </template>
 </dialog>
 <dialog ref="reservationReviewDialog" class="table-actions-dialog reservation-result-dialog"
  aria-labelledby="reservation-review-title" @cancel="savingReservation && $event.preventDefault()">
  <header class="table-actions-heading"><h2 id="reservation-review-title">¿Estás seguro de que deseas confirmar la reserva?</h2></header>
  <p v-if="reservationError" class="field-error" role="alert">{{ reservationError }}</p>
  <footer class="table-action-footer">
   <button type="button" class="secondary-button" :disabled="savingReservation" autofocus @click="reservationReviewDialog.close()">Volver al formulario</button>
   <button type="button" class="primary-button" :disabled="savingReservation" @click="confirmReservation">{{ savingReservation ? 'Confirmando…' : 'Confirmar reserva' }}</button>
  </footer>
 </dialog>
 <dialog ref="cancelReservationDialog" class="table-actions-dialog reservation-result-dialog"
  aria-labelledby="reservation-cancel-title" @cancel="cancellingReservation && $event.preventDefault()">
  <header class="table-actions-heading"><h2 id="reservation-cancel-title">¿Cancelar esta reserva?</h2></header>
  <p v-if="reservationToCancel">{{ reservationToCancel.cliente }} · {{ reservationDateTime.format(new Date(reservationToCancel.inicio)) }}</p>
  <p v-if="cancellationError" class="field-error" role="alert">{{ cancellationError }}</p>
  <footer class="table-action-footer">
   <button type="button" class="secondary-button" :disabled="cancellingReservation" autofocus @click="cancelReservationDialog.close()">Volver</button>
   <button type="button" class="primary-button" :disabled="cancellingReservation" @click="confirmCancellation">{{ cancellingReservation ? 'Cancelando…' : 'Confirmar cancelación' }}</button>
  </footer>
 </dialog>
 <dialog ref="reservationSuccessDialog" class="table-actions-dialog reservation-result-dialog" aria-labelledby="reservation-success-title">
  <header class="table-actions-heading reservation-success-heading">
   <span class="reservation-success-icon" aria-hidden="true"><IconoAplicacion name="check" /></span>
   <h2 id="reservation-success-title">Reservación confirmada</h2>
  </header>
  <dl v-if="reservationReceipt" class="reservation-receipt">
   <div><dt>A nombre de</dt><dd>{{ reservationReceipt.name }}</dd></div>
   <div><dt>Mesa</dt><dd>{{ reservationReceipt.table }}<span v-if="reservationReceipt.location"> · {{ reservationReceipt.location }}</span></dd></div>
   <div><dt>Fecha y hora</dt><dd>{{ reservationReceipt.date }} · {{ reservationReceipt.time }}</dd></div>
   <div><dt>Duración</dt><dd>{{ reservationReceipt.minutes }} {{ reservationReceipt.minutes===1 ? 'minuto' : 'minutos' }}</dd></div>
   <div class="reservation-receipt-id"><dt>Número de reserva</dt><dd>{{ reservationReceipt.id }}</dd></div>
  </dl>
  <footer class="table-action-footer reservation-success-actions">
   <button type="button" class="secondary-button" @click="reservationSuccessDialog.close()">Salir</button>
   <button type="button" class="primary-button" autofocus @click="reservationSuccessDialog.close()">Aceptar</button>
  </footer>
 </dialog>
</template>

<style scoped>
.table-actions-dialog:focus {
  outline: none;
}
.reservation-result-dialog {
  width: 440px;
  margin: auto;
}
.reservation-result-dialog:has(.reservation-success-heading) {
  width: 490px;
}
.reservation-success-heading {
  justify-content: flex-start;
  align-items: center;
  gap: 11px;
}
.reservation-success-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: #e1f5ec;
  color: #0f694e;
}
html[data-theme="dark"] .reservation-success-icon {
  background: #294639;
  color: #baf8d8;
}
.reservation-receipt {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 16px 24px;
  margin-block: 20px;
}
.reservation-receipt dt {
  font-size: .8rem;
  opacity: .8;
}
.reservation-receipt dd {
  margin: 3px 0 0;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.reservation-receipt-id {
  grid-column: 1 / -1;
}
.reservation-success-actions {
  border-top: 1px solid var(--border, #dce4f0);
  padding-top: 14px;
}
@media (max-width: 360px) {
 .reservation-receipt {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
}

.table-actions-reserve {
 width: 560px;
 padding: clamp(14px, 3vw, 22px);
 --reserve-soft: #eff3fa;
 --reserve-muted: #526789;
 --reserve-accent: #c91830;
 --reserve-tint: #ffeaed;
}
html[data-theme="dark"] .table-actions-reserve {
 --reserve-soft: #253247;
 --reserve-muted: #b9c7da;
 --reserve-accent: #ff9eaa;
 --reserve-tint: #412832;
}
.reserve-heading-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--reserve-tint);
  color: var(--reserve-accent);
}
.table-actions-reserve .table-actions-heading h2 {
  font-size: clamp(20px, 4vw, 24px);
}
.table-actions-reserve .dialog-close {
  flex: none;
  min-width: 44px;
  min-height: 44px;
}
.reserve-table-summary {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 16px;
  margin-bottom: 16px;
  border-radius: 10px;
  background: linear-gradient(115deg, var(--reserve-soft), var(--reserve-tint));
}
.reserve-table-summary :deep(.floor-table-icon) {
  width: min(96px, 30%);
  height: auto;
  flex: none;
}
.reserve-summary-copy {
  display: grid;
  justify-items: start;
  gap: 5px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.reserve-summary-copy > strong {
  font-size: 1.15rem;
}
.reserve-table-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 650;
}
.reserve-capacity {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--reserve-muted);
}
.reserve-capacity svg, .reserve-field-icon svg {
  width: 16px;
  height: 16px;
}
.reserve-fields {
  display: grid;
  gap: 12px;
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.table-actions-reserve .table-action-form h3 {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: .95rem;
}
.table-actions-reserve .table-action-form h3 svg {
  width: 18px;
  height: 18px;
}
.table-actions-reserve .flow-field {
  font-size: .875rem;
}
.table-actions-reserve .flow-field :is(input, textarea) {
  min-height: 44px;
  font-size: 1rem;
}
.reserve-field-icon {
  display: block;
  position: relative;
}
.reserve-field-icon svg {
  position: absolute;
  inset-inline-start: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--reserve-muted);
  pointer-events: none;
}
.table-actions-reserve .reserve-field-icon input {
  padding-inline-start: 34px;
}
.reserve-people-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: end;
  gap: 12px;
}
.reserve-capacity-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--reserve-soft);
}
.reserve-capacity-box svg {
  width: 19px;
  height: 19px;
}
.reserve-capacity-box strong, .reserve-capacity-box small {
  display: block;
  font-size: .78rem;
}
.reserve-capacity-box small {
  margin-top: 2px;
  color: var(--reserve-muted);
}
.reserve-date-picker {
  min-width: 0;
}
.reserve-date-picker :deep(.calendario-entrada) {
  min-height: 44px;
}
.reserve-minutes-hint {
  color: var(--reserve-muted);
}
.reserve-date-picker :deep(.calendario-entrada[aria-invalid="true"]) {
  border-color: #e72039;
}
.reserve-time-button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 7px 10px;
  border: 1px solid var(--reserve-soft);
  border-radius: 7px;
  background: var(--reserve-soft);
  color: inherit;
  text-align: start;
}
.reserve-time-button[aria-invalid="true"] {
  border-color: #e72039;
}
.reserve-time-button svg {
  width: 18px;
  height: 18px;
}
.reserve-clock {
  width: 370px;
  margin: auto;
}
.reserve-clock .table-actions-heading {
  gap: 8px;
}
.reserve-clock .icon-button {
  flex: none;
}
.reserve-clock-period {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  width: min(100%, 140px);
  margin: 0 auto;
  border: 1px solid var(--reserve-soft);
  border-radius: 9px;
  background: var(--reserve-soft);
}
.reserve-clock-period button {
  border: 0;
  border-radius: 8px;
  min-height: 44px;
  background: transparent;
  color: inherit;
  font-weight: 650;
}
.reserve-clock-period [aria-pressed="true"] {
  background: #d91026;
  color: #fff;
}
.reserve-clock-face {
  position: relative;
  width: min(100%, 220px);
  aspect-ratio: 1;
  margin: 10px auto;
  border-radius: 50%;
  background: var(--reserve-soft);
}
.reserve-clock-minute-face {
  touch-action: none;
  user-select: none;
  cursor: crosshair;
}
.reserve-clock-face::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  translate: -50% -50%;
  width: 10px;
  height: 10px;
  border: 2px solid var(--reserve-accent);
  border-radius: 50%;
  background: var(--reserve-soft);
  pointer-events: none;
}
.reserve-clock-hand {
  position: absolute;
  left: calc(50% - 1px);
  bottom: 50%;
  width: 2px;
  height: 40%;
  background: var(--reserve-accent);
  transform-origin: bottom;
  pointer-events: none;
}
.reserve-clock-face button {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font-weight: 700;
}
.reserve-clock-face button[aria-pressed="true"] {
  background: #d91026;
  color: #fff;
}
.reserve-clock-face button:not([aria-pressed="true"]):hover:not(:disabled) {
  background: var(--reserve-tint);
  color: var(--reserve-accent);
}
.reserve-clock-period button:disabled, .reserve-clock-face button:disabled {
  opacity: .42;
}
.reserve-clock-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  margin: 0 auto;
  padding: 6px 16px;
  border: 1px solid var(--reserve-accent);
  border-radius: 10px;
  background: var(--reserve-tint);
  color: inherit;
  font-weight: 700;
}
.reserve-clock-preview svg {
  width: 17px;
  height: 17px;
  color: var(--reserve-accent);
}
.reserve-clock-preview small {
  display: block;
  font-weight: 500;
  color: var(--reserve-muted);
}
.reserve-clock-footer {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--reserve-soft);
}
.reserve-notes-count {
  text-align: end;
  color: var(--reserve-muted);
}
.reserve-capacity-notice {
 margin: -5px 0 0;
 color: var(--reserve-muted);
 font-size: .85rem;
}
@media (max-width: 440px) {
 .table-actions-reserve .reserve-pair, .reserve-people-row {
    grid-template-columns: minmax(0, 1fr);
  }
}

.reservation-card-count {
  display: inline-grid;
  place-items: center;
  min-width: 1.5rem;
  padding: 2px 5px;
  border-radius: 20px;
  color: var(--table-action-accent);
  background: var(--table-action-accent-surface);
}
.table-actions-reservations {
 width: 560px;
 --reservation-surface: #eef2f8;
 --reservation-border: #dce4f0;
 --reservation-accent: #bb1228;
 --reservation-confirmed: #146347;
 --reservation-confirmed-bg: #e1f5ec;
}
html[data-theme="dark"] .table-actions-reservations {
 --reservation-surface: #263246;
 --reservation-border: #42516a;
 --reservation-accent: #ff9eaa;
 --reservation-confirmed: #baf8d8;
 --reservation-confirmed-bg: #294639;
}
.table-actions-reservations .reserve-heading-icon {
  background: #ffeaed;
  color: #bb1228;
}
html[data-theme="dark"] .table-actions-reservations .reserve-heading-icon {
  background: #412832;
  color: #ff9eaa;
}
.reservation-list-heading, .reservation-card-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.reservation-list-heading {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--reservation-surface);
}
.reservation-list-heading h3 {
  margin: 0;
  font-size: 1rem;
}
.reservation-list-heading > span {
  color: var(--reservation-accent);
  font-size: .82rem;
  font-weight: 650;
}
.upcoming-table-reservations {
  display: grid;
  gap: 9px;
  margin: 12px 0;
  padding: 0;
  list-style: none;
}
.upcoming-table-reservations li {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--reservation-border);
  border-radius: 9px;
  overflow-wrap: anywhere;
}
.reservation-card-heading time {
  display: block;
  margin-top: 3px;
  font-size: .875rem;
}
.reservation-card-meta {
  margin: 0;
  font-size: .85rem;
  opacity: .85;
}
.reservation-confirmed-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 20px;
  color: var(--reservation-confirmed);
  background: var(--reservation-confirmed-bg);
  font-size: .8rem;
  font-weight: 650;
}
.reservation-confirmed-badge svg, .reservation-outline-button svg {
  width: 16px;
  height: 16px;
}
.reservation-card-actions {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 8px;
}
.reservation-outline-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 12px;
  border: 1px solid var(--reservation-border);
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-size: .82rem;
  font-weight: 650;
  cursor: pointer;
}
.reservation-outline-button:hover:not(:disabled) {
  background: var(--reservation-surface);
}
.reservation-cancel-button {
  color: var(--reservation-accent);
  border-color: currentColor;
  min-height: 37.4px;
  padding: 5px 10px;
  gap: 5px;
  font-size: .697rem;
}
.reservation-cancel-button svg {
  width: 14px;
  height: 14px;
}
.reservation-list-footer {
  display: flex;
  justify-content: center;
  margin-top: 14px;
}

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
.table-menu-heading-copy {
  flex: 1;
  min-width: 0;
}
.table-actions-menu .table-actions-heading h2 {
  font-size: clamp(22px, 4vw, 29px);
}
.table-actions-menu .table-menu-heading-copy {
 display: flex;
 align-items: center;
 flex-wrap: wrap;
 gap: 8px 12px;
}
.table-actions-menu .dialog-close {
  min-width: 44px;
  min-height: 44px;
}
.table-actions-menu .menu-badges {
  margin: 0;
  padding-bottom: 0;
  border-bottom: 0;
}
.table-actions-menu .menu-badges > span {
  font-size: 14px;
  padding: 7px 11px;
}
.table-actions-menu .menu-badges > span:has(.available) {
 font-size: 11.2px;
 padding: 5.6px 8.8px;
 gap: 4.8px;
}
.table-actions-menu .menu-badges .available {
  width: 7.2px;
  height: 7.2px;
  background: #00bd91;
}
.table-actions-menu .table-menu-art {
 height: auto;
 padding: 12px 0;
 margin-bottom: 12px;
}
.table-menu-art :deep(.floor-table-icon) {
  width: min(162.4px, 49.28%);
  height: auto;
}
.table-menu-section {
  margin-block: 14px;
}
.table-menu-section h3 {
  margin: 0 0 8px;
  font-size: 17px;
  color: var(--table-action-ink);
}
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
.table-menu-grid button:disabled {
  opacity: .55;
}
.table-menu-grid svg {
  width: 28px;
  height: 28px;
  flex: none;
}
.table-menu-grid strong {
  font-size: 14px;
}
.table-menu-grid small {
  font-size: 12px;
  line-height: 1.35;
  color: var(--table-action-muted);
}
@media (max-width: 480px) {
 .table-menu-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
