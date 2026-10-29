<script setup>
defineProps({step:{type:Number,required:true},detailsLabel:{type:String,required:true}})
const emit=defineEmits(['back'])
</script>
<template>
  <ol class="order-steps flow-steps" aria-label="Pasos del pedido">
    <li v-for="(label,index) in ['Menú',detailsLabel,'Revisión']" :key="index" :aria-current="step===index+1?'step':undefined" :class="{completed:step>index+1}">
      <button :disabled="index+1>=step" :aria-label="step>index+1?`Volver a ${label}`:label" @click="emit('back',index+1)"><span><IconoAplicacion v-if="step>index+1" name="check" /><template v-else>{{ index+1 }}</template></span>{{ label }}</button>
    </li>
  </ol>
</template>
