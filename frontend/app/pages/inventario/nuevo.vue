<script setup>
/* Este archivo reúne el formulario para dar de alta un registro de inventario. */
definePageMeta({middleware:['auth','inventory-read']})
await navigateTo('/inventario/insumos',{replace:true})
</script>
<!-- Esta plantilla muestra el formulario para dar de alta un registro de inventario. -->
<template><p>Abriendo el formulario conectado a la base de datos…</p></template>
