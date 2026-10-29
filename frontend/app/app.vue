<script setup>
const {apply}=useColorTheme()
useHead({script:[{key:'initial-color-theme',innerHTML:"try{var t=localStorage.getItem('fastrestaurant.theme');document.documentElement.dataset.theme=(t==='dark'||t==='light')?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.style.colorScheme=document.documentElement.dataset.theme}catch(e){document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}"}]})
onMounted(()=>{
 const media=matchMedia('(prefers-color-scheme: dark)')
 const sync=()=>{let saved;try{saved=localStorage.getItem('fastrestaurant.theme')}catch{}apply(saved==='light'||saved==='dark'?saved:media.matches?'dark':'light')}
 const storage=event=>{if(event.key==='fastrestaurant.theme'||event.key===null)sync()}
 sync();media.addEventListener('change',sync);window.addEventListener('storage',storage)
 onBeforeUnmount(()=>{media.removeEventListener('change',sync);window.removeEventListener('storage',storage)})
})
</script>
<template>
  <NuxtRouteAnnouncer />
  <NuxtPage />
</template>
