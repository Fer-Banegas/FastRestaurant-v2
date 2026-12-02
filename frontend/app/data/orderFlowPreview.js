import { customerNameError, isCustomerName } from '../../../shared/customer-name.mjs'
import { hondurasPhoneError, isHondurasPhone } from '../../../shared/honduras-phone.mjs'
/* Este archivo reúne el funcionamiento de pedido flow vista previa. */
export const previewTables = Array.from({length:8},(_,index)=>({id:index+1,name:`Mesa ${index+1}`,occupied:[2,4,7].includes(index+1)}))
/* Define las opciones de pedido que se usan en esta sección. */
export const orderChannels = [
  {id:'local',label:'Comer en Restaurante',icon:'table',details:'Cliente / Mesa'},
  {id:'delivery',label:'Delivery',icon:'truck',details:'Datos del delivery'},
  {id:'pickup',label:'Pickup',icon:'bag',details:'Datos del pickup'},
]
/* Prepara los datos de pedido que usa esta operación. */
export function emptyOrderDetails(){return {
  local:{customer:'',people:1,tableId:null,customerNotes:'',instructions:''},
  delivery:{paymentStatus:'pending',company:'',driver:'',driverPhone:'',receiver:'',phone:'',city:'',address:'',reference:'',timing:'asap',scheduledAt:'',instructions:''},
  pickup:{paymentStatus:'pending',customer:'',phone:'',samePerson:true,collector:'',collectorPhone:'',timing:'asap',scheduledAt:'',instructions:''},
}}
/* Prepara los datos de sucursal que usa esta operación. */
export function branchLocalMinute(timezone,now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now)
  const part=type=>parts.find(p=>p.type===type).value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}
/* Valida los datos que corresponden a pedido. */
export function tableHasCapacity(table,people){
  return table.capacity==null || people<=table.capacity
}

export function validateOrderDetails(channel,details,timezone,tables=previewTables){
  const errors={}
  const data=details[channel]
  const required=(key,label)=>{if(!data[key]?.trim())errors[key]=`${label} es obligatorio.`}
  const phone=(key,label)=>{
    required(key,label)
    if(data[key] && !isHondurasPhone(data[key]))errors[key]=hondurasPhoneError
  }
  if(channel==='local'){
    if(!isCustomerName(data.customer))errors.customer=customerNameError
    if(!Number.isInteger(data.people)||data.people<1||data.people>20)errors.people='Indica entre 1 y 20 personas.'
    const table=tables.find(t=>t.id===data.tableId && !t.occupied)
    if(!table)errors.tableId='Selecciona una mesa habilitada.'
    else if(!tableHasCapacity(table,data.people)){
      errors.tableId=`${table.name} admite hasta ${table.capacity} personas. Elige otra mesa o corrige la cantidad.`
    }
  }
  if(channel==='delivery'){
    if(!isCustomerName(data.receiver))errors.receiver=customerNameError
    required('receiver','El nombre de quien recibe');required('phone','El teléfono de quien recibe');required('city','La ciudad');required('address','La dirección de entrega')
    if(data.phone && !isHondurasPhone(data.phone))errors.phone=hondurasPhoneError
    if(data.driverPhone && !isHondurasPhone(data.driverPhone))errors.driverPhone=hondurasPhoneError
  }
  if(channel==='pickup'){
    if(!isCustomerName(data.customer))errors.customer=customerNameError
    if(!data.samePerson && !isCustomerName(data.collector))errors.collector=customerNameError
    required('customer','El nombre del solicitante');phone('phone','El teléfono del solicitante')
    if(!data.samePerson){required('collector','El nombre de quien recoge');phone('collectorPhone','El teléfono de quien recoge')}
  }
  if(channel!=='local' && data.timing==='scheduled'){
    if(!data.scheduledAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.scheduledAt))errors.scheduledAt='Selecciona fecha y hora.'
    else if(data.scheduledAt<=branchLocalMinute(timezone))errors.scheduledAt='Selecciona una fecha y hora futuras en la zona de la sucursal.'
  }
  return errors
}
