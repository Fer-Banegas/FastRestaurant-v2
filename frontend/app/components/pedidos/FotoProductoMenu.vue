<script setup>
defineProps({product:{type:Object,required:true}})
</script>
<template>
  <div class="menu-photo" :class="{'menu-photo-placeholder':!product.photo}" role="img" :aria-label="product.name">
    <svg v-if="product.photo" class="menu-photo-image" :viewBox="`${product.photo.x} ${product.photo.y} 325 145`" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="/images/menu/referencia-menu.webp" width="2048" height="1056" /></svg>
    <IconoAplicacion v-else :name="product.icon || 'cutlery'" />
  </div>
</template>
