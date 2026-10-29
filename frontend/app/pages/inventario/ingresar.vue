<script setup>
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Ingresar inventario | FastRestaurant'})
</script>
<template><IngresoInventarioTabla /></template>
