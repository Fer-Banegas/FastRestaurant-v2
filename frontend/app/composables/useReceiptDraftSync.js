// Borradores privados serializados por versión; no confirman operaciones de negocio.
/* Este archivo reúne el funcionamiento de use recepción borrador sync. */
export function useReceiptDraftSync({location,owner,getData,restore,hasLocal,clearLocal,onEnded=()=>{},endpoint='/api/inventario/borradores-recepcion',subject='carga'}){
 const article=subject==='pedido'?'El pedido':'La carga'
 const closedMessage=subject==='pedido'?'Este pedido ya terminó. Se cerrará el formulario.':'Esta carga ya terminó en otro dispositivo. Se cerrará el formulario.'
 const loading=ref(true),ready=ref(false),conflict=ref(false),message=ref('Consultando el borrador de esta cuenta…')
 const saveFailed=ref(false)
 const revision=ref(null),operation=ref(null),ended=ref(false)
 function markEnded(){clearTimeout(expiryTimer);clearTimeout(timer);dirty=false;ended.value=true;ready.value=false;message.value=closedMessage;onEnded()}
 let expiryTimer
 let timer,inFlight=null,dirty=false,lastData='',stopped=false,scope=''
 const path=()=>`${endpoint}/${encodeURIComponent(toValue(location))}`
 function planExpiry(result){
  clearTimeout(expiryTimer)
  const expires=result.draft?.expiresAt
  if(!Number.isFinite(expires)||expires<=0)return
  expiryTimer=setTimeout(()=>{if(!stopped&&scope===toValue(owner)&&ready.value&&!ended.value)void load()},Math.max(250,expires-Date.now()))
  expiryTimer?.unref?.()
 }
 const blocked=computed(()=>loading.value||!ready.value||conflict.value||ended.value)
 function change(){
  if(stopped||!ready.value||loading.value||conflict.value||scope!==toValue(owner))return
  dirty=true
  message.value='Guardando borrador en el servidor…'
  clearTimeout(timer);timer=setTimeout(()=>flush().catch(()=>{}),450)
 }
 async function flush(){
  clearTimeout(timer)
  if(inFlight){await inFlight;if(dirty)return flush();return}
  if(blocked.value||stopped||scope!==toValue(owner))throw Error('Borrador pendiente de comprobar.')
  saveFailed.value=false
  inFlight=(async()=>{
   while(dirty){
    dirty=false
    const data=getData(),encoded=JSON.stringify(data)
    if(encoded===lastData){message.value=data?'Borrador guardado. Puedes retomarlo en otro dispositivo.':'';continue}
    try{
     const result=await $fetch(path(),{method:'PUT',headers:{'X-FastRestaurant-Request':'1'},body:{revision:revision.value,operation:operation.value,data}})
     revision.value=result.revision;operation.value=result.draft?result.operation:null;lastData=encoded;planExpiry(result)
     message.value=dirty?'Guardando borrador en el servidor…':result.draft?'Borrador guardado. Puedes retomarlo en otro dispositivo.':''
    }catch(e){
     dirty=true
     saveFailed.value=true
     if(e.data?.code==='DRAFT_COMPLETED'){markEnded()}
     else if(e.statusCode===409){conflict.value=true;message.value=`${article} cambió en otro dispositivo. Carga la versión del servidor para continuar; tus cambios locales no se han sobrescrito.`}
     else if(subject==='pedido')message.value=e.data?.message || 'No se pudo guardar el pedido. Reintenta cuando se restablezca la conexión.'
     else message.value='No se pudo guardar en el servidor. Conserva esta pantalla y reintenta antes de continuar en otro dispositivo.'
     throw e
    }
   }
  })()
  try{await inFlight}finally{inFlight=null}
 }
 async function load(){
  clearTimeout(expiryTimer);clearTimeout(timer);saveFailed.value=false;loading.value=true;ready.value=false;conflict.value=false;ended.value=false
  try{
   if(inFlight)await inFlight.catch(()=>{})
   scope=toValue(owner)
   const result=await $fetch(path())
   if(stopped||scope!==toValue(owner))return
   revision.value=result.revision;operation.value=result.draft?result.operation:null
   if(result.draft){
    const adjusted=await restore(result.draft)
    lastData=JSON.stringify(adjusted ? result.draft.data : getData())
    dirty=adjusted===true
    message.value=subject==='pedido'?'Pedido recuperado del servidor para esta cuenta.':'Carga recuperada del servidor para esta cuenta.'
   }
   else if(result.revision||!hasLocal()){
    await clearLocal(result);lastData=JSON.stringify(getData());dirty=false;message.value=result.expired?'El borrador venció tras dos horas sin editar. Solo se descartó el formulario pendiente.':''
   }else{lastData='';dirty=true;message.value=`Guardando ${subject==='pedido'?'el pedido iniciado':'la carga iniciada'} en este dispositivo…`}
   ready.value=true;planExpiry(result)
  }catch{message.value='No se pudo consultar el borrador. Reintenta para evitar crear una carga duplicada.'}
  finally{loading.value=false}
  if(ready.value&&dirty)await flush().catch(()=>{})
 }
 async function checkCurrent(){
  if(ended.value)return false
  if(blocked.value)throw Error('El borrador necesita actualizarse antes de continuar.')
  const result=await $fetch(path(),{query:operation.value?{operation:operation.value}:{}})
  if(result.completed&&operation.value){markEnded();return false}
  if(result.revision!==revision.value||operation.value&&(!result.draft||result.operation!==operation.value)){
   conflict.value=true;message.value=`${article} cambió en otro dispositivo. Carga la versión del servidor antes de continuar.`
   throw Object.assign(Error(message.value),{statusCode:409})
  }
  return true
 }
 function completed(){clearTimeout(expiryTimer);clearTimeout(timer);dirty=false;lastData='';ready.value=false;message.value=''}
 function warnUnsaved(event){if(dirty||inFlight){event.preventDefault();event.returnValue=''}}
 function saveWhenHidden(){if(document.visibilityState==='hidden'&&ready.value&&!conflict.value&&dirty)void flush().catch(()=>{})}
 onMounted(()=>{window.addEventListener('beforeunload',warnUnsaved);document.addEventListener('visibilitychange',saveWhenHidden)})
 onBeforeUnmount(()=>{window.removeEventListener('beforeunload',warnUnsaved);document.removeEventListener('visibilitychange',saveWhenHidden)})
 onBeforeUnmount(()=>{clearTimeout(expiryTimer);clearTimeout(timer);if(ready.value&&!conflict.value&&dirty)void flush().catch(()=>{});stopped=true})
 return {saveFailed,loading,ready,conflict,message,revision,operation,ended,blocked,load,change,flush,checkCurrent,markEnded,completed}
}
