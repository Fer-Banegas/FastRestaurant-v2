<script setup>
definePageMeta({middleware:['auth','inventory-preview']})
useHead({title:'Crear nuevo insumo | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {createProduct}=useInventoryPreview()
const search=ref('')
async function save(product){createProduct(product);await navigateTo('/inventario/cargar')}
</script>
<template><EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar insumo, categoría, código o ubicación…" search-label="Buscar insumos de ejemplo"><main class="inventory-main"><header class="inventory-page-heading"><div><h1>Crear nuevo insumo</h1><p>Prepara un producto para el catálogo local de esta vista previa.</p></div><NuxtLink class="inventory-secondary-button" to="/inventario"><IconoAplicacion name="arrow" class="inventory-back-icon" />Volver al inventario</NuxtLink></header><FormularioInsumo @save="save" @cancel="navigateTo('/inventario')" /></main></EstructuraSistema></template>
