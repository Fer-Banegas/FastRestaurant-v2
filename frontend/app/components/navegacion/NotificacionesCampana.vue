<script setup>
/* Este archivo reúne el funcionamiento de notificaciones campana. */
import {notificationPopoverPlacement} from '~/utils/notificationPopoverPlacement.js'
const {data,pending,error,refresh}=useInventoryRead('/api/inventario/notificaciones')
const route=useRoute()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const panel=ref(null),button=ref(null),opened=ref(false),placement=ref({})
const notifications=computed(()=>data.value?.notifications||[])
const count=computed(()=>notifications.value.length)
const preview=computed(()=>notifications.value.slice(0,5))
const destination=item=>({path:`/inventario/ubicaciones/${item.ubicacion_id}`,query:{modalidad:item.modalidad_stock,insumo:item.codigo,estado:'bajo'},hash:'#zone-products'})
function position(){
 if(!button.value)return
 const rect=button.value.getBoundingClientRect()
 const viewport=window.visualViewport
 const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0
 const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight
 const menuSearch=document.querySelector('.menu-search')?.getBoundingClientRect()
 const next={...notificationPopoverPlacement(rect,{left,top,width,height},menuSearch?.bottom),
  '--notice-panel-width':`${Math.min(251,width-24)}px`,'--notice-min-left':`${left+12}px`,'--notice-max-left':`${left+width-Math.min(251,width-24)-12}px`}
 if(JSON.stringify(next)!==JSON.stringify(placement.value))placement.value=next
}
function close(){panel.value?.hidePopover()}
let frame,anchorObserver
function stopTracking(){if(frame)cancelAnimationFrame(frame);frame=null}
function track(){
 stopTracking()
 if(!opened.value||CSS.supports('top','anchor(bottom)'))return
 const follow=()=>{if(!opened.value)return;position();frame=requestAnimationFrame(follow)}
 frame=requestAnimationFrame(follow)
}
function beforeChanged(event){if(event.newState==='open')position()}
function changed(event){opened.value=event.newState==='open';if(opened.value){position();track();refresh()}else stopTracking()}
let timer
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 timer=setInterval(()=>{if(document.visibilityState==='visible')refresh()},60000)
 window.addEventListener('resize',position)
 window.addEventListener('scroll',position,true)
 window.visualViewport?.addEventListener('resize',position)
 window.visualViewport?.addEventListener('scroll',position)
 anchorObserver=new ResizeObserver(()=>{if(opened.value)position()});if(button.value)anchorObserver.observe(button.value)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
 stopTracking();anchorObserver?.disconnect()
 clearInterval(timer)
 window.removeEventListener('resize',position)
 window.removeEventListener('scroll',position,true)
 window.visualViewport?.removeEventListener('resize',position)
 window.visualViewport?.removeEventListener('scroll',position)
})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>route.fullPath,()=>{close();refresh()})
</script>
<template>
 <!-- Botón «Ver notificaciones». Permite usar esta acción con el ratón o el teclado. -->
 <button ref="button" type="button" class="icon-button notification-bell" :aria-label="`Notificaciones: ${count} alertas de stock bajo`" :aria-expanded="opened" aria-controls="notification-preview" popovertarget="notification-preview" popovertargetaction="toggle" title="Ver notificaciones" @click="position"><IconoAplicacion name="bell" /><span v-if="count" class="notification-badge">{{ count>99?'99+':count }}</span></button>
 <div id="notification-preview" ref="panel" popover="auto" class="notification-popover" :style="placement" aria-labelledby="notification-preview-title" @beforetoggle="beforeChanged" @toggle="changed">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header><div><h2 id="notification-preview-title">Notificaciones</h2></div><span v-if="count" class="notification-total">{{ count }}</span></header>
  <p v-if="error" class="notification-state" role="alert">No se pudieron actualizar las alertas. <button type="button" @click="refresh()">Reintentar</button></p>
  <p v-else-if="pending && !data" class="notification-state" role="status">Consultando notificaciones…</p>
  <ul v-else-if="preview.length">
   <li v-for="item in preview" :key="`${item.ubicacion_id}:${item.insumo_id}`"><NuxtLink :to="destination(item)" @click="close"><span class="notification-warning"><IconoAplicacion name="stock-low" /></span><span class="notification-copy"><strong :title="item.nombre">{{ item.nombre }}</strong><span :title="`Stock bajo · ${item.ubicacion_nombre}`">Stock bajo · {{ item.ubicacion_nombre }}</span></span></NuxtLink></li>
  </ul>
  <div v-else class="notification-state notification-empty"><IconoAplicacion name="bell" /><strong>Sin alertas de stock bajo</strong><p>Las nuevas alertas aparecerán aquí.</p></div>
  <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
  <footer><NuxtLink to="/notificaciones" @click="close">Ver todas las notificaciones <span aria-hidden="true">→</span></NuxtLink></footer>
 </div>
</template>
<style scoped>
/* Ajusta la posición y la distribución de «notificación». */
.notification-bell{position:relative;cursor:pointer;anchor-name:--notification-bell}
.notification-badge{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;display:grid;place-items:center;border-radius:20px;background:#df1029;color:white;font-size:10px;font-weight:700;line-height:1;border:2px solid #fff}
.notification-popover{--notice-bg:#fff;--notice-text:#17264a;--notice-muted:#74839d;--notice-border:#e1e7f1;--notice-link:#2864b8;position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid var(--notice-border);border-radius:14px;background:var(--notice-bg);color:var(--notice-text);box-shadow:0 14px 40px #17264a24;overflow:hidden;overscroll-behavior:contain;font:inherit;font-size:14px;line-height:1.45}
.notification-popover:popover-open{display:flex;flex-direction:column}
/* Define los estilos base de el funcionamiento de notificaciones campana. */
@supports(top:anchor(bottom)){
 /* Ajusta el aspecto de «notificación». */
 .notification-popover{position-anchor:--notification-bell;top:anchor(bottom)!important;left:clamp(var(--notice-min-left,12px),calc(anchor(right) - var(--notice-panel-width,251px)),var(--notice-max-left,calc(100vw - 263px)))!important}
}
.notification-popover::backdrop{background:transparent}
.notification-popover header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;flex:none;border-bottom:1px solid var(--notice-border)}
.notification-popover h2{font-size:14px;margin:0}.notification-popover header p{font-size:12px;margin:3px 0 0;color:var(--notice-muted)}
/* Ajusta los colores y bordes, el tamaño y el espacio de «notificación · total». */
.notification-total{border-radius:20px;background:#ed172712;color:#d90e25;padding:1px 7px;font-size:11px;font-weight:700}
.notification-popover ul{margin:0;padding:0;list-style:none;min-height:0;overflow-y:auto;overscroll-behavior:contain}.notification-popover li+li{border-top:1px solid var(--notice-border)}
.notification-popover li a{display:flex;align-items:center;gap:7px;padding:5px 10px;color:inherit;text-decoration:none;min-height:44px;box-sizing:border-box}.notification-popover li a:hover{background:#eaa51a0d}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «notificación». */
.notification-warning{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:6px;background:#eaa51a1a;color:#c88a12}.notification-warning svg{width:15px;height:15px}
.notification-copy{display:grid;gap:2px;min-width:0;line-height:1.25}.notification-copy strong{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.notification-copy>span{font-size:11px;color:var(--notice-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.notification-copy small{color:var(--notice-link);font-size:11px}
/* Ajusta la posición y la distribución de «notificación». */
.notification-popover footer{flex:none;border-top:1px solid var(--notice-border)}.notification-popover footer a{display:flex;gap:6px;align-items:center;justify-content:space-between;padding:8px 10px;white-space:nowrap;text-decoration:none;color:var(--notice-link);font-size:12px;font-weight:700;min-height:36px;box-sizing:border-box}.notification-popover footer a:hover{background:#2864b80a}.notification-popover a:focus-visible,.notification-bell:focus-visible{outline:2px solid #2864b8;outline-offset:-3px}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta el tamaño y el espacio de «notificación». */ .notification-popover footer a{min-height:44px}}
.notification-state{padding:12px 10px;margin:0;color:var(--notice-muted);font-size:13px}.notification-state button{background:none;border:0;color:var(--notice-link);font:inherit;text-decoration:underline;cursor:pointer;min-height:44px}/* Ajusta el aspecto de «notificación». */ .notification-empty{text-align:center}.notification-empty>svg{display:block;width:28px;height:28px;margin:0 auto 10px}.notification-empty strong{display:block;color:var(--notice-text)}.notification-empty p{margin:5px 0 0}
</style>
<style>
/* Ajusta los colores y bordes de «notificación». */
html[data-theme="dark"] .notification-popover{--notice-bg:#282b38;--notice-text:#e6edf8;--notice-muted:#b0bbcf;--notice-border:#3a4255;--notice-link:#94bbff;box-shadow:0 14px 40px #0006}
html[data-theme="dark"] .notification-popover .notification-total{background:#ed172725;color:#ff9cab}
html[data-theme="dark"] .notification-badge{border-color:#22222d}
</style>
