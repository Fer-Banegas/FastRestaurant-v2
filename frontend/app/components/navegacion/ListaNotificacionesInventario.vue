<script setup>
defineProps({
 items: { type: Array, required: true },
 filters: { type: Array, required: true },
 destination: { type: Function, required: true },
})
const filter = defineModel({ type: String, required: true })
defineEmits(['select'])
const date = value => value.split('-').reverse().join('/')
</script>

<template>
 <div class="notice-filters" role="group" aria-label="Filtrar por estado de lectura">
  <button v-for="item in filters" :key="item.id" type="button" :aria-pressed="filter===item.id" @click="filter=item.id">
   {{ item.label }} ({{ item.count }})
  </button>
 </div>
 <ul v-if="items.length" class="notice-list">
  <li v-for="item in items" :key="item.id">
   <NuxtLink :to="destination(item)" class="notice-row" :class="{ unread: !item.read }" @click="$emit('select',item)">
    <span class="notice-icon" :data-tone="item.tipo"><IconoAplicacion :name="item.icon" /></span>
    <span class="notice-copy">
     <strong>{{ item.nombre }}</strong>
     <span>{{ item.label }} · {{ item.ubicacion_nombre }}</span>
     <small v-if="item.lote">Lote {{ item.lote }} · {{ item.tipo==='vencido' ? 'Venció el' : 'Vence el' }} {{ date(item.fecha_vencimiento) }}</small>
    </span>
    <span v-if="!item.read" class="notice-dot"><span class="sr-only">Sin leer</span></span>
   </NuxtLink>
  </li>
 </ul>
 <p v-else class="notice-empty" role="status">No hay notificaciones en esta vista.</p>
</template>

<style scoped>
.notice-filters { flex: none; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; margin:8px 12px; }
.notice-filters button { min-height:44px; min-width:0; padding:5px 3px; border:1px solid var(--notice-border,#dce4ef); border-radius:9px; background:var(--notice-button,#f5f7fb); color:inherit; font:inherit; font-size:12px; font-weight:600; }
.notice-filters button[aria-pressed="true"] { background:#d90f29; color:#fff; border-color:#d90f29; }
.notice-list { min-height:0; display:grid; gap:6px; padding:0 10px 8px; margin:0; overflow:auto; overscroll-behavior:contain; list-style:none; }
.notice-row { display:grid; grid-template-columns:36px minmax(0,1fr) auto; gap:9px; align-items:center; padding:9px; min-height:54px; border-radius:10px; background:var(--notice-button,#f5f7fb); color:inherit; text-decoration:none; }
.notice-row.unread { background:var(--notice-unread,#fff2f3); }
.notice-row:hover { box-shadow:inset 0 0 0 1px var(--notice-border,#dce4ef); }
.notice-icon { width:36px; height:36px; display:grid; place-items:center; border-radius:8px; background:var(--notice-amber-bg,#fff4df); color:var(--notice-amber,#8b5205); }
.notice-icon:is([data-tone="vencido"],[data-tone="sin_stock"]) { background:var(--notice-red-bg,#ffe9ed); color:var(--notice-red,#a31b34); }
.notice-icon svg { width:21px; height:21px; }
.notice-copy { display:grid; gap:3px; overflow-wrap:anywhere; line-height:1.3; }
.notice-copy strong { font-size:14px; }
.notice-copy :is(span,small) { color:var(--notice-muted,#526681); font-size:12px; }
.notice-dot { width:8px; height:8px; border-radius:50%; background:#e51836; }
.notice-empty { padding:12px; margin:0; color:var(--notice-muted,#526681); }
</style>
<style>
html[data-theme="dark"] :is(.notice-filters,.notice-list) {
 --notice-button:#222b3c; --notice-unread:#392b39; --notice-amber-bg:#45341e; --notice-amber:#ffcf85; --notice-red-bg:#512d3d; --notice-red:#ff9eb0;
 --notice-muted:#bac8df; --notice-border:#505b73;
}
</style>
