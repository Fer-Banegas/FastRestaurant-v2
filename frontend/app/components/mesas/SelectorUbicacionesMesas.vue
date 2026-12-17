<script setup>
defineProps({
  locations: { type: Array, required: true },
  counts: { type: Map, required: true },
  selected: { type: String, default: '' },
  disabled: Boolean,
})
defineEmits(['select'])
</script>

<template>
  <div class="table-location-options" role="group" aria-label="Seleccionar ubicación de mesas">
    <button v-for="location in locations" :key="location.id" type="button" :disabled="disabled"
      :aria-pressed="location.id===selected" @click="$emit('select', location.id, $event)">
      <span>{{ location.name }}</span>
      <span class="table-location-count">{{ counts.get(location.id) ?? 0 }}</span>
    </button>
  </div>
</template>

<style scoped>
.table-location-options {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
}
.table-location-options button {
  display:inline-flex;
  align-items:center;
  gap:8px;
  min-height:44px;
  min-width:0;
  max-width:100%;
  padding:7px 12px;
  border:1px solid transparent;
  border-radius:8px;
  background:#eef3fa;
  color:#293451;
  font:inherit;
  text-align:start;
  overflow-wrap:anywhere;
}
.table-location-options button:enabled {
  cursor: pointer;
}
.table-location-count {
  flex: none;
  padding: 2px 7px;
  border-radius: 20px;
  background: #ffffff30;
}
.table-location-options button[aria-pressed="true"] {
  background: #d9162a;
  color: #fff;
}
html[data-theme="dark"] .table-location-options button[aria-pressed="false"] {
  background: #1e2a3c;
  color: #e6edf8;
}
.compact-android-app .table-location-options {
  flex-wrap: nowrap;
  gap: 5px;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  scrollbar-width: thin;
}
.compact-android-app .table-location-options button {
  flex: 0 0 auto;
  gap: 5px;
  padding-inline: 8px;
}
.compact-android-app .table-location-options button:focus-visible {
  outline-offset: -3px;
}
</style>
