export const previewTables = Array.from({length:8},(_,index)=>({id:index+1,name:`Mesa ${index+1}`,occupied:[2,4,7].includes(index+1)}))
export const orderChannels = [
  {id:'local',label:'Comer aquí',icon:'table',details:'Cliente y mesa'},
  {id:'delivery',label:'Delivery',icon:'truck',details:'Datos del delivery'},
  {id:'pickup',label:'Pickup',icon:'bag',details:'Datos del pickup'},
]
export function emptyOrderDetails(){return {
  local:{customer:'',people:1,tableId:null,customerNotes:'',instructions:''},
  delivery:{company:'',driver:'',driverPhone:'',receiver:'',phone:'',city:'',address:'',reference:'',timing:'asap',scheduledAt:'',instructions:''},
  pickup:{customer:'',phone:'',samePerson:true,collector:'',collectorPhone:'',timing:'asap',scheduledAt:'',instructions:''},
}}
export function branchLocalMinute(timezone,now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now)
  const part=type=>parts.find(p=>p.type===type).value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}
export function validateOrderDetails(channel,details,timezone,tables=previewTables){
  const errors={}
  const data=details[channel]
  const required=(key,label)=>{if(!data[key]?.trim())errors[key]=`${label} es obligatorio.`}
  const phone=(key,label)=>{
    required(key,label)
    if(data[key]?.trim() && (!/^[+\d\s()-]+$/.test(data[key]) || data[key].replace(/\D/g,'').length<7 || data[key].replace(/\D/g,'').length>15))errors[key]='Ingresa un teléfono válido, de 7 a 15 dígitos.'
  }
  if(channel==='local'){
    if(!Number.isInteger(data.people)||data.people<1||data.people>99)errors.people='Indica entre 1 y 99 personas para esta vista previa.'
    if(!tables.some(t=>t.id===data.tableId && !t.occupied))errors.tableId='Selecciona una mesa habilitada.'
  }
  if(channel==='delivery'){
    required('receiver','El nombre de quien recibe');phone('phone','El teléfono de quien recibe');required('city','La ciudad');required('address','La dirección de entrega')
    if(data.driverPhone?.trim() && (!/^[+\d\s()-]+$/.test(data.driverPhone)||data.driverPhone.replace(/\D/g,'').length<7||data.driverPhone.replace(/\D/g,'').length>15))errors.driverPhone='Ingresa un teléfono válido, de 7 a 15 dígitos.'
  }
  if(channel==='pickup'){
    required('customer','El nombre del solicitante');phone('phone','El teléfono del solicitante')
    if(!data.samePerson){required('collector','El nombre de quien recoge');phone('collectorPhone','El teléfono de quien recoge')}
  }
  if(channel!=='local' && data.timing==='scheduled'){
    if(!data.scheduledAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.scheduledAt))errors.scheduledAt='Selecciona fecha y hora.'
    else if(data.scheduledAt<=branchLocalMinute(timezone))errors.scheduledAt='Selecciona una fecha y hora futuras en la zona de la sucursal.'
  }
  return errors
}
