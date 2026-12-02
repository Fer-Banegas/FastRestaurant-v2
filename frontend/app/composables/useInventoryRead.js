// Datos privados de lectura, limitados al ciclo de vida de la pantalla y sesión actuales.
/* Este archivo reúne el funcionamiento de use inventario read. */
export function useInventoryRead(path,{refreshInterval=0}={}){
 const {session}=useAuth()
 const data=ref(null),pending=ref(false),error=ref('')
 let controller,sequence=0,focusTimer,interval
 function refreshWhenVisible(){
  clearTimeout(focusTimer)
  if(document.visibilityState!=='visible')return
  focusTimer=setTimeout(()=>refresh({preserveData:true}),150)
 }
 onMounted(()=>{
  window.addEventListener('focus',refreshWhenVisible)
  document.addEventListener('visibilitychange',refreshWhenVisible)
  if(refreshInterval)interval=setInterval(()=>{
   if(!pending.value&&document.visibilityState==='visible')refresh({preserveData:true})
  },refreshInterval)
 })
 async function refresh({preserveData=true}={}){
  if(import.meta.server)return
  controller?.abort();const token=++sequence;if(!preserveData)data.value=null;error.value=''
  if(!session.value?.permisos.includes('inventario.ver')){data.value=null;pending.value=false;return}
  pending.value=true;controller=new AbortController()
  try{const result=await $fetch(toValue(path),{signal:controller.signal});if(token===sequence)data.value=result}
  catch(e){if(token===sequence&&[401,403,404].includes(e.statusCode))data.value=null;if(token===sequence&&e.name!=='AbortError')error.value=e.statusCode===404?'No encontramos esta ubicación en tu sucursal.':e.statusCode===403?'No tienes permiso para consultar el inventario.':e.statusCode===401?'Tu sesión ha expirado. Inicia sesión nuevamente.':'No se pudo consultar el inventario. Comprueba el backend y vuelve a intentar.'}
  finally{if(token===sequence)pending.value=false}
 }
 const initialRead=refresh({preserveData:false})
 watch([()=>toValue(path),()=>session.value?.usuario.identificador,()=>session.value?.sucursal.nombre,()=>session.value?.empresa],()=>refresh({preserveData:false}))
 onBeforeUnmount(()=>{
  clearInterval(interval)
  clearTimeout(focusTimer)
  window.removeEventListener('focus',refreshWhenVisible)
  document.removeEventListener('visibilitychange',refreshWhenVisible)
  sequence++;controller?.abort();data.value=null
 })
 return {data,pending,error,refresh,initialRead}
}
