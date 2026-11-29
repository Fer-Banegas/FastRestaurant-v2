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
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'pdf')">Exportar PDF</button>
  <!-- Botón «Imprimir». Permite usar esta acción con el ratón o el teclado. -->
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'print')">Imprimir</button>
  <details class="history-share-menu" @keydown.esc="closeOnEscape">
   <summary class="inventory-primary-button">Compartir</summary>
   <div class="history-share-options">
    <!-- Botón «Compartir PDF…». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('share', $event)">Compartir PDF…</button>
    <!-- Botón «WhatsApp · enviar listado». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('whatsapp', $event)">WhatsApp · enviar listado</button>
   </div>
  </details>
 </div>
</template>
