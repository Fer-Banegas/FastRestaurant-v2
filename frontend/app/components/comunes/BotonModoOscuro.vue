<script setup>
const {theme,toggle}=useColorTheme()
const icons=ref(null)
const preview=ref(false)
const themeIcons=[{mode:'light',name:'sun'},{mode:'dark',name:'moon'}]
let exitAnimation
let waitForPointerExit=false

function previewTheme(event) {
  if (waitForPointerExit) return
  preview.value=event.pointerType==='mouse' || event.pointerType==='pen'
}

function stopPreview(event) {
  const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect()
  // El cambio de tema puede generar una salida aunque el puntero siga sobre el botón.
  if (waitForPointerExit && event.clientX>=left && event.clientX<right &&
      event.clientY>=top && event.clientY<bottom) return
  waitForPointerExit=false
  preview.value=false
}

function changeTheme(event) {
  if (preview.value || event.currentTarget.matches(':hover')) waitForPointerExit=true
  toggle()
}

watch(theme, (_mode, previous) => {
  const outgoing=icons.value?.querySelector(`[data-theme-icon="${previous}"]`)
  exitAnimation?.cancel()
  if (outgoing?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const {transform,opacity}=getComputedStyle(outgoing)
    exitAnimation=outgoing.animate([
      {transform,opacity},
      {transform:'translateX(24px) rotate(25deg)',opacity:0},
    ], {duration:240,easing:'ease-in',fill:'forwards'})
    const animation=exitAnimation
    animation.finished.then(() => animation.cancel(), () => {})
  }
  preview.value=false
}, {flush:'sync'})

onBeforeUnmount(() => exitAnimation?.cancel())
</script>

<template>
  <button type="button" class="icon-button theme-toggle" :aria-label="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :title="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :aria-pressed="theme==='dark'" @pointerenter="previewTheme" @pointerleave="stopPreview" @click="changeTheme">
    <span ref="icons" class="theme-icons" :class="{ 'is-previewing': preview }" aria-hidden="true">
      <span v-for="icon in themeIcons" :key="icon.mode" class="theme-icon"
       :class="{ 'is-current': theme===icon.mode }" :data-theme-icon="icon.mode">
        <IconoAplicacion :name="icon.name" />
      </span>
    </span>
  </button>
</template>

<style scoped>
.theme-icons {
  display:grid;
  place-items:center;
  inline-size:26px;
  block-size:26px;
  overflow:hidden;
}
.theme-icon {
  display:grid;
  place-items:center;
  grid-area:1 / 1;
  opacity:0;
  transform:translateX(-26px);
}
.theme-icon.is-current { opacity:1; transform:none; }
@media (prefers-reduced-motion: no-preference) {
  .theme-icon { transition:transform 240ms cubic-bezier(.22,.72,.28,1),opacity 200ms ease; }
  .theme-icons.is-previewing .theme-icon:not(.is-current) { opacity:.48; transform:translateX(-16px); }
  .theme-icons.is-previewing .theme-icon.is-current { transform:translateX(10px); }
}
</style>
