<script setup>
/* Este archivo reúne el funcionamiento de notificaciones campana. */
import {notificationPopoverPlacement} from '~/utils/notificationPopoverPlacement.js'
const {data,pending,error,refresh,unreadCount,filter,filters,filtered,markRead,markAll,destination}=useInventoryNotifications()
const emit=defineEmits(['unread-count'])
const androidPhone = useAndroidPhone()
watch(unreadCount,count=>emit('unread-count',count),{immediate:true})
const bellIcon=ref(null)
let bellAnimation, foldAnimation, identificadoresConocidos
function animarCampana(){
 if(!bellIcon.value?.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
 bellAnimation?.cancel()
 bellAnimation=bellIcon.value.animate([0,16,-14,10,-8,4,0].map(angle=>({transform:`rotate(${angle}deg)`})),{duration:650,easing:'ease-in-out'})
}
watch(data,result=>{
 if(!result){identificadoresConocidos=undefined;return}
 const ids=new Set(result.notifications.map(item=>item.id))
 if(identificadoresConocidos&&[...ids].some(id=>!identificadoresConocidos.has(id)))animarCampana()
 identificadoresConocidos=ids
})
const route=useRoute()
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const panel=ref(null),button=ref(null),opened=ref(false),placement=ref({})
const preview=computed(()=>filtered.value.slice(0,15))
function select(item){markRead([item]);close()}
function position(){
 if(!button.value)return
 const rect=button.value.getBoundingClientRect()
 const viewport=window.visualViewport
 const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0
 const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight
 const next=notificationPopoverPlacement(rect,{left,top,width,height})
 next['--notification-anchor']=`${rect.left+rect.width/2-parseFloat(next.left)}px`
 next['--notification-anchor-rise']=`${rect.top+rect.height/2-parseFloat(next.top)}px`
 if(JSON.stringify(next)!==JSON.stringify(placement.value))placement.value=next
}
function close(){panel.value?.hidePopover()}
function alPulsarCampana(event){
 position()
 const popup=panel.value
 if(popup?.matches(':popover-open')){
  if(!popup.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
  event.preventDefault()
  if(foldAnimation)return
  const source=popup.getBoundingClientRect()
  const target=button.value.getBoundingClientRect()
  const x=target.left+target.width/2-source.left-source.width/2
  const y=target.top+target.height/2-source.top-source.height/2
  popup.classList.add('notification-folding')
  const animation=popup.animate([
   {transform:'translate(0, 0) scale(1)',opacity:1},
   {transform:`translate(${x*.68}px, ${y*.68}px) scale(.36, .48)`,opacity:.9,offset:.64},
   {transform:`translate(${x}px, ${y}px) scale(.04, .02)`,opacity:0},
  ],{duration:480,easing:'cubic-bezier(.35, 0, .24, 1)',fill:'forwards'})
  foldAnimation=animation
  animation.finished.then(()=>popup.hidePopover(),()=>{}).finally(()=>animation.cancel())
  return
 }
 animarCampana()
}
let frame,anchorObserver
function detenerSeguimiento() {
 if (frame) {
  cancelAnimationFrame(frame)
 }
 frame = null
}

// Sigue la campana solo mientras el panel está abierto, incluso si la cabecera se desplaza.
function seguirPosicionDeCampana() {
 detenerSeguimiento()
 if (!opened.value) return

 function seguirCampana() {
  if (!opened.value) return
  position()
  frame = requestAnimationFrame(seguirCampana)
 }
 frame = requestAnimationFrame(seguirCampana)
}
function antesDeCambiarPanel(event){
 if(event.newState==='open'){
  panel.value?.classList.remove('notification-folding')
  position()
 }
}
function changed(event){
 opened.value=event.newState==='open'
 if(opened.value){position();seguirPosicionDeCampana();refresh()}
 else{detenerSeguimiento();foldAnimation?.cancel();foldAnimation=undefined}
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 window.addEventListener('resize',position)
 window.addEventListener('scroll',position,true)
 window.visualViewport?.addEventListener('resize',position)
 window.visualViewport?.addEventListener('scroll',position)
 anchorObserver=new ResizeObserver(()=>{if(opened.value)position()});if(button.value)anchorObserver.observe(button.value)
})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{
 bellAnimation?.cancel()
 foldAnimation?.cancel()
 detenerSeguimiento();anchorObserver?.disconnect()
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
 <button ref="button" type="button" class="icon-button notification-bell" :aria-label="`Notificaciones: ${unreadCount} sin leer`" :aria-expanded="opened" aria-controls="notification-preview" popovertarget="notification-preview" title="Ver notificaciones" @click="alPulsarCampana">
  <span ref="bellIcon" class="notification-bell-icon" aria-hidden="true"><IconoAplicacion name="bell" /></span>
  <span v-if="unreadCount" class="notification-badge">{{ unreadCount>99?'99+':unreadCount }}</span>
 </button>
 <div id="notification-preview" ref="panel" popover="auto" class="notification-popover" :class="{ 'notification-popover-compact': androidPhone }" :style="placement" aria-labelledby="notification-preview-title" @beforetoggle="antesDeCambiarPanel" @toggle="changed">
  <header>
   <span v-if="!androidPhone" class="notification-header-icon"><IconoAplicacion name="bell" /></span>
   <div><h2 id="notification-preview-title">Notificaciones</h2><p>{{ unreadCount }} sin leer</p></div>
   <button v-if="unreadCount > 0" type="button" class="notification-read-all" @click="markAll">Marcar todas como leídas</button>
  </header>
  <p v-if="error" class="notification-state" role="alert">No se pudieron actualizar las alertas. <button type="button" @click="refresh()">Reintentar</button></p>
  <p v-else-if="pending && !data" class="notification-state" role="status">Consultando notificaciones…</p>
  <ListaNotificacionesInventario v-else v-model="filter" :items="preview" :filters="filters" :destination="destination" :compact="androidPhone" @select="select" />
  <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
  <footer>
   <NuxtLink to="/notificaciones" @click="close">Ver todas las notificaciones <span aria-hidden="true">→</span></NuxtLink>
  </footer>
 </div>
</template>
<style scoped>
/* Posición, dimensiones y animación del panel de notificaciones. */
/* Ajusta la posición y la distribución de «notificación». */
.notification-bell {
  position: relative;
  cursor: pointer;
}
.notification-bell-icon {
  display: grid;
  place-items: center;
  transform-origin: 50% 18%;
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
 .notification-bell:hover .notification-bell-icon svg {
  transform-origin:50% 20%;
  animation:notification-hover-ring 380ms ease-in-out;
 }
 @keyframes notification-hover-ring {
  0%, 100% {
      transform: rotate(0);
    }
  32% {
      transform: rotate(8deg);
    }
  65% {
      transform: rotate(-5deg);
    }
 }
}
.notification-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  box-sizing: border-box;
  display: grid;
  place-items: center;
  border-radius: 20px;
  background: #df1029;
  color: white;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  border: 2px solid #fff;
}
.notification-popover {
  --notice-bg: #fff;
  --notice-text: #17264a;
  --notice-muted: #74839d;
  --notice-border: #e1e7f1;
  --notice-link: #2864b8;
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  border: 1px solid var(--notice-border);
  border-radius: 14px;
  background: var(--notice-bg);
  color: var(--notice-text);
  box-shadow: 0 14px 40px #17264a24;
  overflow: hidden;
  overscroll-behavior: contain;
  font: inherit;
  font-size: 14px;
  line-height: 1.45;
}
.notification-popover:popover-open {
  display: flex;
  flex-direction: column;
}
@media (prefers-reduced-motion: no-preference) {
 .notification-popover {
  --notification-fold-transform: translateY(var(--notification-anchor-rise, 0px)) scale(.65, .025);
  --notification-fold: polygon(
   calc(var(--notification-anchor) - 12px) 0, calc(var(--notification-anchor) + 12px) 0,
   calc(var(--notification-anchor) + 18px) 45%, calc(var(--notification-anchor) + 34px) 100%,
   calc(var(--notification-anchor) - 34px) 100%, calc(var(--notification-anchor) - 18px) 45%
  );
  --notification-unfold: polygon(-60px -60px, calc(100% + 60px) -60px,
   calc(100% + 60px) 45%, calc(100% + 60px) calc(100% + 60px),
   -60px calc(100% + 60px), -60px 45%);
  transform-origin: var(--notification-anchor, 100%) top;
 }
 .notification-popover:popover-open {
    animation: notification-enter 320ms cubic-bezier(.2, .75, .25, 1) both;
  }
 @keyframes notification-enter {
  from {
      opacity: 0;
      transform: var(--notification-fold-transform);
      clip-path: var(--notification-fold);
    }
  75% {
      opacity: 1;
    }
  to {
      opacity: 1;
      transform: none;
      clip-path: var(--notification-unfold);
    }
 }
 @supports (transition-behavior: allow-discrete) and (overlay: auto) {
  .notification-popover {
   opacity: 0;
   transform: var(--notification-fold-transform);
   clip-path: var(--notification-fold);
   transition:
    opacity 240ms 160ms ease-in,
    transform 400ms cubic-bezier(.55, .05, .75, .45),
    clip-path 400ms cubic-bezier(.55, .05, .75, .45),
    display 400ms allow-discrete,
    overlay 400ms allow-discrete;
  }
  .notification-popover:popover-open {
   animation: none;
   opacity: 1;
   transform: none;
   clip-path: var(--notification-unfold);
   transition-duration: 320ms;
   transition-delay: 0ms;
   transition-timing-function: cubic-bezier(.2, .75, .25, 1);
  }
 .notification-popover:not(:popover-open) {
      pointer-events: none;
    }
  @starting-style {
   .notification-popover:popover-open {
    opacity: 0;
    transform: var(--notification-fold-transform);
    clip-path: var(--notification-fold);
   }
  }
 }
}
.notification-popover.notification-folding {
 animation: none;
 transition: none;
 clip-path: none;
 transform-origin: center;
 pointer-events: none;
}
/* Define los estilos base de el funcionamiento de notificaciones campana. */
.notification-popover::backdrop {
  background: transparent;
}
.notification-popover header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 12px;
  flex: none;
}
.notification-popover h2 {
  font-size: 18px;
  margin: 0;
}
.notification-popover header p {
  font-size: 12px;
  margin: 3px 0 0;
  color: var(--notice-muted);
}
.notification-header-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  background: #f3203b15;
  color: #d9102c;
}
.notification-header-icon svg {
  width: 22px;
  height: 22px;
}
.notification-read-all {
  margin-inline-start: auto;
  padding: 5px 4px;
  min-height: 44px;
  border: 0;
  background: none;
  color: var(--notice-link);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
}
.notification-read-all:disabled {
  opacity: .55;
}
.notification-popover-compact header {
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  padding-block-end: 2px;
}
.notification-popover-compact header p {
  font-size: 12.6px;
}
.notification-popover-compact .notification-read-all {
  margin-inline-start: 0;
  padding-inline: 0;
}
.notification-popover footer {
  flex: none;
  border-top: 1px solid var(--notice-border);
}.notification-popover footer a {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  text-decoration: none;
  color: var(--notice-link);
  font-size: 14px;
  font-weight: 700;
  min-height: 44px;
  box-sizing: border-box;
}.notification-popover footer a:hover {
  background: #2864b80a;
}.notification-popover :is(a,button):focus-visible,.notification-bell:focus-visible {
  outline: 2px solid #2864b8;
  outline-offset: -3px;
}
.notification-state {
  padding: 12px 10px;
  margin: 0;
  color: var(--notice-muted);
  font-size: 13px;
}.notification-state button {
  background: none;
  border: 0;
  color: var(--notice-link);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
  min-height: 44px;
}/* Ajusta el aspecto de «notificación». */ .notification-empty {
  text-align: center;
}.notification-empty>svg {
  display: block;
  width: 28px;
  height: 28px;
  margin: 0 auto 10px;
}.notification-empty strong {
  display: block;
  color: var(--notice-text);
}.notification-empty p {
  margin: 5px 0 0;
}
</style>
<style>
/* Ajusta los colores y bordes de «notificación». */
html[data-theme="dark"] .notification-popover {
  --notice-bg: #282b38;
  --notice-text: #e6edf8;
  --notice-muted: #b0bbcf;
  --notice-border: #3a4255;
  --notice-link: #94bbff;
  box-shadow: 0 14px 40px #0006;
}
html[data-theme="dark"] .notification-header-icon {
  color: #ff9cab;
}
html[data-theme="dark"] .notification-badge {
  border-color: #22222d;
}
</style>
