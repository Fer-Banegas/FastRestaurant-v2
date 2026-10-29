<script setup>
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Ingresar inventario por ubicación | FastRestaurant'})
</script>
<template><IngresoInventarioTabla /></template>
