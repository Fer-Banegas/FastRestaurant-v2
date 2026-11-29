<script setup>
/* Este archivo reúne el funcionamiento de icono mesa plano. */
defineProps({number:{type:[Number,String],required:true}})
</script>
<!-- Esta plantilla muestra el funcionamiento de icono mesa plano. -->
<template>
  <svg class="floor-table-icon" viewBox="0 0 180 150" fill="none" aria-hidden="true">
    <g class="floor-table-chairs" stroke-width="1.8">
      <rect x="64" y="3" width="52" height="32" rx="4" />
      <rect x="64" y="115" width="52" height="32" rx="4" />
      <rect x="5" y="48" width="31" height="49" rx="4" />
      <rect x="144" y="48" width="31" height="49" rx="4" />
    </g>
    <g class="chair-texture" stroke-width="1" opacity=".16"><path d="M70 5v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21 M70 124v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21m6-21v21 M8 54h19M8 60h19M8 66h19M8 72h19M8 78h19M8 84h19M8 90h19 M153 54h19m-19 6h19m-19 6h19m-19 6h19m-19 6h19m-19 6h19m-19 6h19" /></g>
    <rect class="floor-table-top" x="28" y="26" width="124" height="96" rx="6" stroke-width="1.8" />
    <text class="floor-table-number" x="90" y="76" text-anchor="middle" dominant-baseline="middle">{{ number }}</text>
  </svg>
</template>
