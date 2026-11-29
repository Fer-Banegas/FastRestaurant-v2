<script setup>
/* Este archivo reúne el funcionamiento de cargar zona. */
definePageMeta({middleware:['auth','inventory-read']})
/* Define el título que muestra el navegador. */
useHead({title:'Ingresar inventario por ubicación | FastRestaurant'})
</script>
<!-- Esta plantilla muestra el funcionamiento de cargar zona. -->
<template><IngresoInventarioTabla /></template>
