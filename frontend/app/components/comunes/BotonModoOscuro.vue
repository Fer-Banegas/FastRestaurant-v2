<script setup>
const {theme,toggle}=useColorTheme()
</script>
<template><button type="button" class="icon-button theme-toggle" :aria-label="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :title="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :aria-pressed="theme==='dark'" @click="toggle"><IconoAplicacion :name="theme==='dark'?'sun':'moon'" /></button></template>
