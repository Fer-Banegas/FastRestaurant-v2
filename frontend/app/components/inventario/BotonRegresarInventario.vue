<script setup>
import {NuxtLink} from '#components'
const props=defineProps({to:{type:[String,Object],default:null}})
const element=computed(()=>props.to===null?'button':NuxtLink)
</script>
<template>
 <component :is="element" :to="to===null?undefined:to" :type="to===null?'button':undefined" class="inventory-back-button">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7" /></svg>
  <span><slot>Regresar</slot></span>
 </component>
</template>
<style scoped>
.inventory-back-button{
 display:inline-flex!important;align-items:center;justify-content:center;gap:6px;
 box-sizing:border-box;min-height:32px;padding:5px 10px;border:1px solid #2864b8!important;
 border-radius:8px;background:#2864b8!important;color:#fff!important;
 font:inherit;font-size:14px;line-height:1.2;text-decoration:none;white-space:nowrap;cursor:pointer;
}
.inventory-back-button:hover:not(:disabled){background:#20549e!important;border-color:#20549e!important}
.inventory-back-button:focus-visible{outline:2px solid #79aaf0;outline-offset:3px}
.inventory-back-button:disabled{opacity:.55;cursor:not-allowed}
.inventory-back-button svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media(pointer:coarse){.inventory-back-button{min-height:44px;height:auto!important}}
</style>
