<script setup>
/* Este archivo reúne el funcionamiento de foto producto menú. */
import { previewCategories } from '~/data/menuPreview'

/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props = defineProps({ product: { type: Object, required: true } })
const iconoSinFoto = computed(() =>
  previewCategories.find(category => category.id === props.product.category)?.icon || props.product.icon || 'cutlery',
)
</script>
<!-- Esta plantilla muestra el funcionamiento de foto producto menú. -->
<template>
  <div class="menu-photo" :class="{'menu-photo-placeholder':!product.photo}" role="img" :aria-label="product.name">
    <img v-if="product.photo?.src" class="menu-photo-image" :src="product.photo.src" alt="" loading="lazy" decoding="async">
    <svg v-else-if="product.photo" class="menu-photo-image" :viewBox="`${product.photo.x} ${product.photo.y} 512 512`" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="/images/menu/platillos-restaurante-v2.png" width="1536" height="1024" /></svg>
    <IconoAplicacion v-else :name="iconoSinFoto" />
  </div>
</template>

<style scoped>
/* La imagen ocupa el contenedor y conserva su proporción al recortarse. */
/* Ajusta la posición y la distribución, el tamaño y el espacio de «menú · imagen». */
.menu-photo-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}
</style>
