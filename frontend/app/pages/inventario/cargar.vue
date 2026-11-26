<script setup>
definePageMeta({middleware:['auth','inventory-read']})
await navigateTo('/inventario/ingresar',{replace:true})
</script>
<template><p>Abriendo el formulario conectado a la base de datos…</p></template>
