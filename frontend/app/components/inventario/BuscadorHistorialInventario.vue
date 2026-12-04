<script setup>
/* Este archivo reúne el funcionamiento de buscador historial inventario. */
const model = defineModel({ type: String, required: true })
</script>

<!-- Esta plantilla muestra el funcionamiento de buscador historial inventario. -->
<template>
 <label class="inventory-history-search">
  <span class="sr-only">Buscar en todas las columnas del historial</span>
  <IconoAplicacion name="search" class="history-search-icon" aria-hidden="true" />
  <input v-model="model" type="search" placeholder="Buscar en el historial…" />
 </label>
</template>
