<script setup>
defineProps({ disabled: Boolean })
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
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'pdf')">Exportar PDF</button>
  <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="emit('exportar', 'print')">Imprimir</button>
  <details class="history-share-menu" @keydown.esc="closeOnEscape">
   <summary class="inventory-primary-button">Compartir</summary>
   <div class="history-share-options">
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('share', $event)">Compartir PDF…</button>
    <button type="button" class="inventory-secondary-button" :disabled="disabled" @click="share('whatsapp', $event)">WhatsApp · enviar listado</button>
   </div>
  </details>
 </div>
</template>
