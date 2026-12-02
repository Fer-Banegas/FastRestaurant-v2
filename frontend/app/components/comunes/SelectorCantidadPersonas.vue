<script setup>
/* Este archivo reúne el funcionamiento de selector cantidad personas. */
const props=defineProps({modelValue:{type:[Number,String],required:true},inputId:{type:String,required:true},label:{type:String,required:true},invalid:{type:Boolean,default:false},max:{type:Number,default:99}})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['update:modelValue'])
function adjust(delta){emit('update:modelValue',Math.min(props.max,Math.max(1,(Number(props.modelValue)||1)+delta)))}
</script>
<!-- Esta plantilla muestra el funcionamiento de selector cantidad personas. -->
<template>
 <div class="quantity-control table-form-stepper"><button type="button" :aria-label="`Disminuir ${label}`" :disabled="modelValue<=1" @click="adjust(-1)"><IconoAplicacion name="minus" /></button><input :id="inputId" :value="modelValue" type="number" min="1" :max="max" inputmode="numeric" :aria-invalid="invalid" @input="emit('update:modelValue',$event.target.value===''?'':Number($event.target.value))"><button type="button" :aria-label="`Aumentar ${label}`" :disabled="modelValue>=max" @click="adjust(1)"><IconoAplicacion name="plus" /></button></div>
</template>
