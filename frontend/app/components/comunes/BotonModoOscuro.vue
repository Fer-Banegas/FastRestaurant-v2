<script setup>
/* Este archivo reúne el funcionamiento de boton modo oscuro. */
const {theme,toggle}=useColorTheme()
</script>
<!-- Esta plantilla muestra el funcionamiento de boton modo oscuro. -->
<template><button type="button" class="icon-button theme-toggle" :aria-label="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :title="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :aria-pressed="theme==='dark'" @click="toggle"><IconoAplicacion :name="theme==='dark'?'sun':'moon'" /></button></template>
