<script setup>
/* Este archivo reúne el funcionamiento de selector archivo adjunto. */
defineProps({fileName:{type:String,default:''},disabled:Boolean})
</script>
<!-- Esta plantilla muestra el funcionamiento de selector archivo adjunto. -->
<template>
 <span class="attachment-file-picker entry-file-picker" :class="{'is-disabled':disabled}">
  <slot />
  <span class="entry-file-button" aria-hidden="true">Seleccionar archivo</span>
  <span class="entry-file-name" :title="fileName">{{ fileName || 'Ningún archivo seleccionado' }}</span>
 </span>
</template>
<style scoped>
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «adjunto · archivo». */
.attachment-file-picker{position:relative;display:flex;align-items:center;gap:8px;min-width:0;min-height:44px;box-sizing:border-box;padding:7px 10px;border:1px solid var(--entry-lines,var(--menu-field-border,#d8e0eb));border-radius:8px;background:var(--entry-control,var(--menu-field-bg,#fff));color:var(--entry-ink,var(--menu-field-ink,#26364e));overflow:hidden}
.attachment-file-picker :deep(input[type=file]){position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;box-sizing:border-box;opacity:0;cursor:pointer}
.attachment-file-picker:focus-within{outline:2px solid #ed142c;outline-offset:2px}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «entrada · archivo · botón». */
.entry-file-button{flex:none;border-radius:5px;padding:5px 8px;background:#e0e4eb;color:inherit;font-size:12px}
.entry-file-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;pointer-events:none}
.is-disabled{opacity:.6}.is-disabled :deep(input){cursor:default}
/* Ajusta los colores y bordes de «adjunto · archivo». */
:global(html[data-theme="dark"] .attachment-file-picker){background:#252b39;border-color:#465166;color:#c4cee0}
:global(html[data-theme="dark"] .attachment-file-picker .entry-file-button){background:#404b60;color:#f0f4fc;box-shadow:inset 0 0 0 1px #59667d}
:global(html[data-theme="dark"] .attachment-file-picker:hover .entry-file-button){background:#4a5870}
</style>
