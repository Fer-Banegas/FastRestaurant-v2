<script setup>
/* Este archivo reúne el funcionamiento de selector cantidad personas. */
const props=defineProps({modelValue:{type:[Number,String],required:true},inputId:{type:String,required:true},label:{type:String,required:true},invalid:{type:Boolean,default:false}})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['update:modelValue'])
function adjust(delta){emit('update:modelValue',Math.min(99,Math.max(1,(Number(props.modelValue)||1)+delta)))}
</script>
<!-- Esta plantilla muestra el funcionamiento de selector cantidad personas. -->
<template>
 <div class="quantity-control table-form-stepper"><button type="button" :aria-label="`Disminuir ${label}`" :disabled="modelValue<=1" @click="adjust(-1)"><IconoAplicacion name="minus" /></button><input :id="inputId" :value="modelValue" type="number" min="1" max="99" inputmode="numeric" :aria-invalid="invalid" @input="emit('update:modelValue',$event.target.value===''?'':Number($event.target.value))"><button type="button" :aria-label="`Aumentar ${label}`" :disabled="modelValue>=99" @click="adjust(1)"><IconoAplicacion name="plus" /></button></div>
</template>
