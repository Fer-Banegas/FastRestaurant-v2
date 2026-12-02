<script setup>
definePageMeta({middleware:['auth','inventory-read']})
const {session}=useAuth()
const {data,pending,error,refresh,unreadCount,filter,filters,filtered,markRead,markAll,destination}=useInventoryNotifications()
const search=ref('')
const visible=computed(()=>{
 const query=search.value.trim().toLocaleLowerCase('es')
 return filtered.value.filter(item=>[item.nombre,item.codigo,item.ubicacion_nombre,item.lote,item.label]
  .some(value=>value?.toLocaleLowerCase('es').includes(query)))
})
</script>

<template>
 <EstructuraSistema v-if="session" :show-search="false" view="notificaciones">
  <main class="inventory-main notification-page" :aria-busy="pending">
   <header class="notification-heading">
    <div><h1>Notificaciones</h1><p>{{ session.sucursal.nombre }} · {{ unreadCount }} sin leer</p></div>
    <button type="button" class="inventory-secondary-button" :disabled="pending" @click="refresh()">Actualizar</button>
   </header>
   <section class="notification-panel" aria-labelledby="notification-list-title">
    <header>
     <h2 id="notification-list-title">Alertas de inventario</h2>
     <button type="button" class="inventory-secondary-button" :disabled="!unreadCount" @click="markAll">Marcar todas como leídas</button>
     <input v-model="search" type="search" maxlength="100" aria-label="Buscar notificaciones" placeholder="Buscar insumo, lote o ubicación…">
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="pending && !data" role="status">Consultando notificaciones…</p>
    <ListaNotificacionesInventario v-else v-model="filter" :items="visible" :filters="filters" :destination="destination" @select="markRead([$event])" />
   </section>
  </main>
 </EstructuraSistema>
</template>

<style scoped>
.notification-page { color:var(--text-primary,#17264a); min-width:0; }
.notification-heading,.notification-panel > header { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
.notification-heading { margin-bottom:20px; }
.notification-heading h1 { margin:0 0 6px; font-size:clamp(28px,4vw,38px); }
.notification-heading p { margin:0; color:var(--notice-muted,#526681); }
.notification-panel { padding:clamp(10px,2vw,20px); border:1px solid var(--border-color,#dce4ef); border-radius:14px; background:var(--bg-card,#fff); min-width:0; }
.notification-panel h2 { margin:0; font-size:20px; }
.notification-panel input { flex-basis:100%; max-width:450px; min-width:0; min-height:44px; padding:8px 12px; border:1px solid var(--border-color,#dce4ef); border-radius:8px; background:var(--bg-input,#f5f7fb); color:inherit; font:inherit; font-size:16px; }
:global(html[data-theme="dark"]) .notification-page { --notice-muted:#bac8df; --text-primary:#e6edf8; --bg-card:#282b38; --bg-input:#222b3c; --border-color:#505b73; }
</style>
