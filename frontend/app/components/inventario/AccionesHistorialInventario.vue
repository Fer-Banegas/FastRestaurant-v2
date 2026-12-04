<script setup>
/* Este archivo reúne el funcionamiento de acciones historial inventario. */
defineProps({ disabled: Boolean })
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit = defineEmits(['exportar'])

function share(action, event) {
 const menu = event.currentTarget.closest('details')
 menu.open = false
 menu.querySelector('summary').focus()
 emit('exportar', action)
}

function closeOnEscape(event) {
 const menu = event.currentTarget
 if (!menu.open) return
 event.preventDefault()
 event.stopPropagation()
 menu.open = false
 menu.querySelector('summary').focus()
}
</script>

<template>
 <div class="history-export-actions">
  <!-- Botón «Exportar PDF». Permite usar esta acción con el ratón o el teclado. -->
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'pdf')"><IconoAplicacion name="download" aria-hidden="true" />Exportar PDF</button>
  <!-- Botón «Imprimir». Permite usar esta acción con el ratón o el teclado. -->
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'print')"><IconoAplicacion name="print" aria-hidden="true" />Imprimir</button>
  <details class="history-share-menu" @keydown.esc="closeOnEscape">
   <summary class="inventory-primary-button">Compartir<IconoAplicacion name="chevron" aria-hidden="true" /></summary>
   <div class="history-share-options">
    <!-- Botón «Compartir PDF…». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('share', $event)">Compartir PDF…</button>
    <!-- Botón «WhatsApp · enviar listado». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('whatsapp', $event)">WhatsApp · enviar listado</button>
   </div>
  </details>
 </div>
</template>

<style scoped>
.history-export-actions > button, .history-share-menu > summary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 44px;
  text-align: center;
  font-weight: 650;
  padding-inline: 8px;
  overflow-wrap: anywhere;
}
.history-export-actions > button {
  background: #e9f1fc;
  color: #19477d;
  border-color: #bfd1e9;
}
.history-export-actions > button:hover:not(:disabled) { background: #dae8fb; }
:global(html[data-theme="dark"]) .history-export-actions > button {
  background: #263951;
  color: #dfecff;
  border-color: #55749b;
}
:global(html[data-theme="dark"]) .history-export-actions > button:hover:not(:disabled) { background: #324b69; }
.history-export-actions > button svg, .history-share-menu > summary svg { width: 14px; height: 14px; flex: none; }
.history-share-menu > summary:hover { background: #be1024; border-color: #be1024; }
.history-share-menu[open] summary svg { transform: rotate(180deg); }
</style>
