<script setup>
/* Este archivo reúne el funcionamiento de buscador historial inventario. */
const model = defineModel({ type: String, required: true })
</script>

<!-- Esta plantilla muestra el funcionamiento de buscador historial inventario. -->
<template>
 <label class="inventory-history-search">
  <span class="sr-only">Buscar en todas las columnas del historial</span>
  <input v-model="model" type="search" placeholder=" " />
  <span class="history-search-hint" aria-hidden="true">Buscar por fecha, ubicación o cualquier elemento de la tabla</span>
 </label>
</template>
