<script setup>
definePageMeta({
  middleware: ['auth', function comprobarAccesoAlReporteDeInsumos() {
    if (import.meta.server) {
      return
    }
    if (!usePermissions().canReadInventory.value) {
      return navigateTo('/dashboard')
    }
  }],
})
useHead({ title: 'Reportes | FastRestaurant' })
</script>

<template><ReporteOperativo kind="supplies" /></template>
