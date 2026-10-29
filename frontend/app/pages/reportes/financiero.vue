<script setup>
definePageMeta({middleware:['auth','inventory-preview']})
useHead({title:'Reportes | FastRestaurant'})
</script>
<template><VistaPreviaReportes kind="financial" /></template>
