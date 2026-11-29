<script setup>
/* Este archivo reúne el funcionamiento de pasos pedido. */
const props = defineProps({
  step: { type: Number, required: true },
  detailsLabel: { type: String, required: true },
  skipDetails: Boolean,
  canReturnToReview: Boolean,
  busy: Boolean,
})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['navigate'])
const steps = computed(() => [
  { id: 1, label: 'Menú' },
  ...(props.skipDetails ? [] : [{ id: 2, label: props.detailsLabel }]),
  { id: 3, label: 'Revisión' },
])
</script>
<!-- Esta plantilla muestra el funcionamiento de pasos pedido. -->
<template>
  <ol class="order-steps flow-steps" aria-label="Pasos del pedido">
    <li v-for="({ id, label }, index) in steps" :key="id" :aria-current="step === id ? 'step' : undefined" :class="{ completed: step > id }">
      <button
        type="button"
        :disabled="busy || id === step || (id > step && !(step === 2 && id === 3 && canReturnToReview))"
        :aria-label="step > id ? `Volver a ${label}` : label"
        @click="emit('navigate', id)"
      ><span><IconoAplicacion v-if="step > id" name="check" /><template v-else>{{ index + 1 }}</template></span>{{ label }}</button>
    </li>
  </ol>
</template>
