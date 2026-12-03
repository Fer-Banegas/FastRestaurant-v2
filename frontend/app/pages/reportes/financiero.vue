<script setup>
/* Este archivo reúne el funcionamiento de financiero. */
definePageMeta({middleware:['auth', () => {
 if(import.meta.server)return
 if(!usePermissions().canViewCashier.value)return navigateTo('/dashboard')
}]})
/* Define el título que muestra el navegador. */
useHead({title:'Reportes | FastRestaurant'})
</script>
<!-- Esta plantilla muestra el funcionamiento de financiero. -->
<template><ReporteOperativo kind="financial" /></template>
