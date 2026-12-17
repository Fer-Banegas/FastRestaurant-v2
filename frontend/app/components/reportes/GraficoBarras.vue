<script setup>
const props = defineProps({
  series: { type: Array, required: true },
  labels: { type: Array, required: true },
  maximum: { type: Number, required: true },
  unit: { type: String, default: 'L' },
})

const divisionesVerticales = 4
function etiquetaDelEje(division) {
  const valor = props.maximum * division / divisionesVerticales
  return Math.round(valor).toLocaleString('es-HN')
}

function alturaDeBarra(valor) {
  // La altura es un porcentaje del eje vertical, limitado al tamaño del gráfico.
  const porcentaje = (valor || 0) / props.maximum * 100
  return Math.min(100, porcentaje) + '%'
}
</script>
<template><div class="preview-chart" role="img" :aria-label="series.map(s=>`${s.name}: ${s.values.join(', ')} ${unit}`).join('; ')"><div class="chart-y"><span v-for="n in [4,3,2,1,0]" :key="n">{{ etiquetaDelEje(n) }}</span></div><div class="chart-plot" tabindex="0" aria-label="Área desplazable del gráfico"><div v-for="(label,i) in labels" :key="i" class="chart-group"><div class="chart-bars"><span v-for="s in series" :key="s.name" :style="{height:alturaDeBarra(s.values[i]),background:s.color}" :title="`${label}: ${s.name} ${s.values[i]||0} ${unit}`" /></div><small>{{ label }}</small></div></div></div><div class="chart-legend"><span v-for="s in series" :key="s.name"><i :style="{background:s.color}" />{{ s.name }}</span></div></template>

<style scoped>
.chart-plot {
  overflow-x: auto;
  justify-content: safe center;
}
.chart-group {
  min-width: 3.5rem;
}
.chart-group > small {
  max-width:100%;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
</style>
