<script setup>
/* Este archivo reúne el funcionamiento de insumos. */
definePageMeta({middleware:['auth','inventory-preview']})
/* Define el título que muestra el navegador. */
useHead({title:'Reportes | FastRestaurant'})
</script>
<!-- Esta plantilla muestra el funcionamiento de insumos. -->
<template><VistaPreviaReportes kind="supplies" /></template>
