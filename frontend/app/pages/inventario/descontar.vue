<script setup>
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Descontar inventario por ubicación | FastRestaurant'})
</script>
<template><FormularioMovimientoZona operation="descuento" /></template>
