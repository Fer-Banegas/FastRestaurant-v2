<script setup>
defineProps({product:{type:Object,required:true}})
</script>
<template>
  <div class="menu-photo" :class="{'menu-photo-placeholder':!product.photo}" role="img" :aria-label="product.name">
    <img v-if="product.photo?.src" class="menu-photo-image" :src="product.photo.src" alt="" loading="lazy" decoding="async">
    <svg v-else-if="product.photo" class="menu-photo-image" :viewBox="`${product.photo.x} ${product.photo.y} 512 512`" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="/images/menu/platillos-restaurante-v2.png" width="1536" height="1024" /></svg>
    <IconoAplicacion v-else :name="product.icon || 'cutlery'" />
  </div>
</template>

<style scoped>
.menu-photo-image{display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit}
</style>
