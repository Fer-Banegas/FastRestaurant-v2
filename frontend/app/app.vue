<script setup>
/* Este archivo reúne el punto de entrada de Nuxt y la pantalla correspondiente a cada ruta. */
const {apply}=useColorTheme()
/* Define el título que muestra el navegador. */
useHead({script:[{key:'initial-color-theme',innerHTML:"try{var t=localStorage.getItem('fastrestaurant.theme');document.documentElement.dataset.theme=(t==='dark'||t==='light')?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.style.colorScheme=document.documentElement.dataset.theme}catch(e){document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}"}]})
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 const media=matchMedia('(prefers-color-scheme: dark)')
 const sync=()=>{let saved;try{saved=localStorage.getItem('fastrestaurant.theme')}catch{}apply(saved==='light'||saved==='dark'?saved:media.matches?'dark':'light')}
 const storage=event=>{if(event.key==='fastrestaurant.theme'||event.key===null)sync()}
 sync();media.addEventListener('change',sync);window.addEventListener('storage',storage)
 onBeforeUnmount(()=>{media.removeEventListener('change',sync);window.removeEventListener('storage',storage)})
})
</script>
<template>
  <!-- Usa el componente NuxtRouteAnnouncer para el punto de entrada de Nuxt y la pantalla correspondiente a cada ruta. -->
  <NuxtRouteAnnouncer />
  <!-- Usa el componente NuxtPage para el punto de entrada de Nuxt y la pantalla correspondiente a cada ruta. -->
  <NuxtPage />
  <SelectorAndroid />
</template>

<style>
html.changing-color-theme::view-transition-old(root),
html.changing-color-theme::view-transition-new(root) {
  animation-duration: 240ms;
  animation-timing-function: ease-in-out;
}
html.changing-color-theme .theme-toggle {
  view-transition-name: color-theme-toggle;
}
html.changing-color-theme::view-transition-old(color-theme-toggle) {
  display: none;
}
html.changing-color-theme::view-transition-group(color-theme-toggle),
html.changing-color-theme::view-transition-new(color-theme-toggle) {
  animation: none;
}
</style>
