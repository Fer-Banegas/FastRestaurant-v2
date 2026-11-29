<script setup>
/* Este archivo reúne el funcionamiento de cargar. */
definePageMeta({middleware:['auth','inventory-read']})
await navigateTo('/inventario/ingresar',{replace:true})
</script>
<!-- Esta plantilla muestra el funcionamiento de cargar. -->
<template><p>Abriendo el formulario conectado a la base de datos…</p></template>
