<script setup>
defineProps({ amount: { type: String, required: true } })

const field = ref(null)
const measure = ref(null)
let observer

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

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
 <span ref="field" class="lot-subtotal">
  <span ref="measure" class="lot-subtotal-measure" aria-hidden="true">{{ amount }}</span>
  <span class="lot-subtotal-value">{{ amount }}</span>
 </span>
</template>

<style scoped>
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
