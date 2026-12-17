<script setup>
definePageMeta({
  middleware: ['auth', function comprobarAccesoAlReporteFinanciero() {
    if (import.meta.server) {
      return
    }
    if (!usePermissions().canViewCashier.value) {
      return navigateTo('/dashboard')
    }
  }],
})
useHead({ title: 'Reportes | FastRestaurant' })
</script>

<template><ReporteOperativo kind="financial" /></template>
