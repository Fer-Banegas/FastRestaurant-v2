<script setup>
/* Este archivo reúne el funcionamiento de subtotal lote. */
defineProps({ amount: { type: String, required: true } })

/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const field = ref(null)
const measure = ref(null)
let observer

/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(() => {
 const fit = () => {
  const available = field.value.getBoundingClientRect().width
  const natural = measure.value.getBoundingClientRect().width
  if (available > 0 && natural > 0) {
   field.value.style.setProperty('--subtotal-size', `${Math.min(1, available / natural)}em`)
  }
 }
 observer = new ResizeObserver(fit)
 observer.observe(field.value)
 observer.observe(measure.value)
 fit()
})

/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(() => observer?.disconnect())
</script>

<!-- Esta plantilla muestra el funcionamiento de subtotal lote. -->
<template>
 <span ref="field" class="lot-subtotal">
  <span ref="measure" class="lot-subtotal-measure" aria-hidden="true">{{ amount }}</span>
  <span class="lot-subtotal-value">{{ amount }}</span>
 </span>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «lote». */
.lot-subtotal {
 position:relative;
 display:block;
 white-space:nowrap;
 font-variant-numeric:tabular-nums;
}
.lot-subtotal-measure {
 position:absolute;
 inset-inline-start:0;
 width:max-content;
 visibility:hidden;
}
.lot-subtotal-value { font-size:var(--subtotal-size, 1em); }
</style>
