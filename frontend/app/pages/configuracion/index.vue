<script setup>
definePageMeta({middleware:['auth','inventory-preview']})
useHead({title:'Configuración | FastRestaurant'})
const {session}=useAuth()
const search=ref('')
</script>
<template><EstructuraSistema v-if="session" v-model:search="search" view="configuracion" search-label="Buscar opciones de configuración" search-placeholder="Buscar configuración…"><main class="management-main"><header class="management-heading"><div><h1><IconoAplicacion name="settings" />Configuración</h1><p>Opciones de instalación y dispositivos del restaurante.</p></div></header><p class="management-notice"><span class="preview-badge">Vista previa</span>La configuración de dispositivos es ilustrativa; no altera la instalación real.</p><NuxtLink v-if="!search||'impresoras y dispositivos'.includes(search.toLowerCase())" class="management-panel settings-entry" to="/configuracion/impresoras"><IconoAplicacion name="print" /><div><h2>Impresoras y dispositivos</h2><p>Prepara impresoras térmicas, opciones de impresión y enrutamiento de comandas.</p></div><IconoAplicacion name="arrow" /></NuxtLink><p v-else class="management-empty">No se encontraron opciones.</p></main></EstructuraSistema></template>
