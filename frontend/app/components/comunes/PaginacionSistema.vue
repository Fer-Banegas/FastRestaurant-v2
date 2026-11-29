<script setup>
/* Este archivo reúne el funcionamiento de paginacion sistema. */
const page=defineModel({type:Number,required:true})
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({
 pages:{type:Number,required:true},
 label:{type:String,default:'Paginación'},
 busy:Boolean
})
const currentPage=ref(null)
/* Mueve los datos que corresponden a página. */
function movePage(delta,event){
 const target=page.value+delta
 const hidesArrow=delta<0?target===1:target===props.pages
 if(hidesArrow&&document.activeElement===event.currentTarget){
  currentPage.value?.focus({preventScroll:true})
 }
 page.value=target
}
</script>

<template>
 <!-- Navegación que permite cambiar de sección o de página de resultados. -->
 <nav class="system-pagination" :aria-label="label">
  <div class="system-pagination-summary"><slot /></div>
  <div class="system-pagination-controls">
   <!-- Botón «Página anterior». Mueve los datos que corresponden a página. -->
   <button v-if="page>1" type="button" class="system-page-prev" aria-label="Página anterior" :disabled="busy" @click="movePage(-1,$event)"><span aria-hidden="true">←</span></button>
   <span ref="currentPage" tabindex="-1" class="system-current-page" aria-current="page" aria-live="polite" :aria-label="`Página ${page} de ${pages}`">{{ page }}</span>
   <!-- Botón «Página siguiente». Mueve los datos que corresponden a página. -->
   <button v-if="page<pages" type="button" class="system-page-next" aria-label="Página siguiente" :disabled="busy" @click="movePage(1,$event)"><span aria-hidden="true">→</span></button>
  </div>
 </nav>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «paginación». */
.system-pagination{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px;margin-top:18px;font-size:12px}
.system-pagination-controls{display:grid;grid-template-columns:32px minmax(32px,auto) 32px;align-items:center;justify-content:center;gap:8px}
.system-pagination-controls button,.system-current-page{grid-row:1;border:1px solid var(--pagination-border,#e0e6ef);border-radius:8px;background:var(--pagination-background,#f5f7fb);color:inherit}
:global(html[data-theme=dark] .system-pagination){--pagination-border:#ffffff20;--pagination-background:#2b2e3e}
.system-pagination-controls button{width:32px;height:32px;padding:0;font:inherit;font-size:16px;cursor:pointer}
.system-pagination-controls button:disabled{opacity:.5;cursor:default}
.system-pagination-controls button:focus-visible{outline:2px solid #ed142c;outline-offset:2px}
/* Ajusta el aspecto de «página». */
.system-page-prev{grid-column:1}
.system-current-page{grid-column:2;min-height:32px;padding:0 7px;display:grid;place-items:center;text-align:center;font-size:12px;font-weight:700}
.system-page-next{grid-column:3}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta la posición y la distribución de «paginación». */ .system-pagination-controls button{position:relative}.system-pagination-controls button::before{content:"";position:absolute;inset:-6px}}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:700px){/* Ajusta la posición y la distribución de «paginación». */ .system-pagination{grid-template-columns:minmax(0,1fr);text-align:center}}
</style>
