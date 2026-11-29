<script setup>
/* Este archivo reúne el funcionamiento de ingresar. */
definePageMeta({middleware:['auth','inventory-read']})
/* Define el título que muestra el navegador. */
useHead({title:'Ingresar inventario | FastRestaurant'})
</script>
<!-- Esta plantilla muestra el funcionamiento de ingresar. -->
<template><IngresoInventarioTabla /></template>
