<script setup>
/* Este archivo reúne el funcionamiento de insumos. */
definePageMeta({middleware:['auth', () => {
 if(import.meta.server)return
 if(!usePermissions().canReadInventory.value)return navigateTo('/dashboard')
}]})
/* Define el título que muestra el navegador. */
useHead({title:'Reportes | FastRestaurant'})
</script>
<!-- Esta plantilla muestra el funcionamiento de insumos. -->
<template><ReporteOperativo kind="supplies" /></template>
