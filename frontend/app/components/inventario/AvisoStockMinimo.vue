<script setup>
/* Este archivo reúne el funcionamiento de aviso existencias minimo. */
const props=defineProps({count:{type:Number,default:0},interactive:{type:Boolean,default:false},countLink:{type:Boolean,default:false},state:{type:String,default:'sin_minimo'},compact:{type:Boolean,default:false}})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['filter'])
const text=computed(()=>`${props.count} ${props.count===1?'insumo':'insumos'} ${props.state==='bajo'?'con stock bajo':'sin stock mínimo'}`)
const hidden=ref(false)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>props.count,()=>hidden.value=false)
</script>
<template>
 <div v-if="count && !hidden" class="stock-minimum-notice" :class="{'stock-minimum-notice-compact':compact}" :title="compact?text:undefined" :aria-label="compact?text:undefined" role="status">
  <strong><template v-if="interactive&&countLink"><a href="#" @click.prevent="emit('filter')">{{ count }} {{ count===1?'insumo':'insumos' }}</a> sin stock mínimo</template><a v-else-if="interactive" href="#zone-products" @click.prevent="emit('filter')">{{ text }}</a><template v-else>{{ compact ? count+' '+(state==='bajo'?'con stock bajo':'sin mínimo') : text }}</template></strong>
  <!-- Botón «Cerrar aviso de stock mínimo». Permite usar esta acción con el ratón o el teclado. -->
  <button type="button" aria-label="Cerrar aviso de stock mínimo" @click="hidden=true">×</button>
 </div>
</template>
<style scoped>
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «existencias». */
.stock-minimum-notice{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:12px 0;padding:10px 12px;border-left:3px solid #ed142c;border-radius:7px;background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;font-size:13px;line-height:1.5;text-align:left}
.stock-minimum-notice strong{min-width:0;overflow-wrap:anywhere}
.stock-minimum-notice button{flex:none;display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font-size:23px;cursor:pointer}
.stock-minimum-notice button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
.stock-minimum-notice a{color:var(--inventory-link,#68aaff);text-decoration:underline;text-underline-offset:3px}
.stock-minimum-notice-compact{flex:none;gap:4px;margin:0;padding:0 4px 0 7px;height:32px;box-sizing:border-box;font-size:11px;line-height:1.2;white-space:nowrap}.stock-minimum-notice-compact strong{overflow-wrap:normal}.stock-minimum-notice-compact button{width:28px;height:28px;font-size:20px}
</style>
