<script setup>
const page = defineModel({ type: Number, required: true })
const androidPhone = useAndroidPhone()
const props = defineProps({
  pages: { type: Number, required: true },
  label: { type: String, default: 'Paginación' },
  busy: Boolean,
})
const pageNumbers = computed(() => {
  const first = Math.max(1, Math.min(page.value - 1, props.pages - 2))
  return Array.from({ length: Math.min(3, props.pages) }, (_, index) => first + index)
})
async function goTo(target, event) {
  if (props.busy || target === page.value || target < 1 || target > props.pages) return
  const scrollPositions = []
  for (let node = event.currentTarget.parentElement; node; node = node.parentElement) {
    if (node.scrollTop) scrollPositions.push([node, node.scrollTop])
  }
  page.value = target
  await nextTick()
  for (const [node, top] of scrollPositions) {
    if (node.isConnected && node.scrollTop !== top) node.scrollTop = top
  }
}
</script>

<template>
  <nav v-if="!androidPhone || pages > 1" class="system-pagination" :class="{ 'system-pagination-compact': androidPhone }" :aria-label="label">
    <div class="system-pagination-summary" aria-live="polite"><slot /></div>
    <div class="system-pagination-controls">
      <button type="button" aria-label="Primera página" :aria-disabled="busy || page===1" @click="goTo(1,$event)">«</button>
      <button type="button" aria-label="Página anterior" :aria-disabled="busy || page===1" @click="goTo(page-1,$event)">‹</button>
      <button v-for="number in pageNumbers" :key="number" type="button" :aria-label="`Página ${number} de ${pages}`" :aria-current="number===page ? 'page' : undefined" :aria-disabled="busy" @click="goTo(number,$event)">{{ number }}</button>
      <button type="button" aria-label="Página siguiente" :aria-disabled="busy || page===pages" @click="goTo(page+1,$event)">›</button>
      <button type="button" aria-label="Última página" :aria-disabled="busy || page===pages" @click="goTo(pages,$event)">»</button>
    </div>
    <div v-if="$slots.options" class="system-pagination-options"><slot name="options" /></div>
  </nav>
</template>

<style scoped>
.system-pagination { display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); align-items:center; gap:10px; margin-top:18px; font-size:12px; }
.system-pagination-controls { display:flex; flex-wrap:wrap; justify-content:center; gap:6px; }
.system-pagination-options { justify-self:end; }
.system-pagination-controls button {
  min-width:36px; min-height:36px; padding:0 7px; font:inherit; font-size:16px; cursor:pointer;
  border:1px solid var(--pagination-border,#e0e6ef); border-radius:8px; background:var(--pagination-background,#f5f7fb); color:inherit;
}
:global(html[data-theme=dark] .system-pagination) { --pagination-border:#ffffff20; --pagination-background:#2b2e3e; }
.system-pagination-controls button[aria-current="page"] { background:#be1028; border-color:#be1028; color:#fff; font-weight:700; }
.system-pagination-controls button[aria-disabled="true"] { opacity:.5; cursor:default; }
.system-pagination-controls button:focus-visible { outline:2px solid #ed142c; outline-offset:2px; }
@media(pointer:coarse) {
  .system-pagination-controls button { min-width:44px; min-height:44px; }
}
@media(max-width:700px) {
  .system-pagination { grid-template-columns:minmax(0,1fr); text-align:center; }
  .system-pagination-options { justify-self:center; }
}
.system-pagination-compact { grid-template-columns:minmax(0,1fr); gap:4px; margin-block-start:8px; }
.system-pagination-compact .system-pagination-summary:empty { display:none; }
.system-pagination-compact .system-pagination-controls { gap:4px; }
.system-pagination-compact .system-pagination-controls button { min-width:44px; min-height:44px; }
.system-pagination-compact .system-pagination-controls button:is(:first-child,:last-child) { display:none; }
</style>
