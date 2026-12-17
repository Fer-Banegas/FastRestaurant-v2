<script setup>
definePageMeta({middleware:['auth','inventory-read']})
const {session}=useAuth()
const androidPhone = useAndroidPhone()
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
  <main class="inventory-main notification-page" :class="{ 'notification-page-compact': androidPhone }" :aria-busy="pending">
   <header class="notification-heading">
    <div>
     <h1>Notificaciones</h1>
     <p>{{ session.sucursal.nombre }} · <span>{{ unreadCount }} sin leer</span></p>
    </div>
    <button v-if="!androidPhone" type="button" class="inventory-secondary-button" :disabled="pending" @click="refresh()">Actualizar</button>
   </header>
   <section class="notification-panel" aria-labelledby="notification-list-title">
    <header>
     <h2 id="notification-list-title">Alertas de inventario</h2>
     <button v-if="androidPhone && unreadCount > 0" type="button" class="notification-mark-read" aria-label="Marcar todas como leídas" @click="markAll">
      <IconoAplicacion name="check" aria-hidden="true" />Marcar todas
     </button>
     <template v-if="!androidPhone">
      <button v-if="unreadCount > 0" type="button" class="inventory-secondary-button" @click="markAll">Marcar todas como leídas</button>
      <input v-model="search" type="search" maxlength="100" aria-label="Buscar notificaciones" placeholder="Buscar insumo, lote o ubicación…">
     </template>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="pending && !data" role="status">Consultando notificaciones…</p>
    <ListaNotificacionesInventario v-else v-model="filter" :items="androidPhone ? filtered : visible" :filters="filters" :destination="destination" :compact="androidPhone" :page-list="androidPhone" @select="markRead([$event])" />
   </section>
  </main>
 </EstructuraSistema>
</template>

<style scoped>
/* Disposición de la bandeja completa de notificaciones. */
.notification-page {
  color: var(--text-primary,#17264a);
  min-width: 0;
}
.notification-heading,.notification-panel > header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.notification-heading {
  margin-bottom: 20px;
}
.notification-heading h1 {
  margin: 0 0 6px;
  font-size: clamp(28px,4vw,38px);
}
.notification-heading p {
  margin: 0;
  color: var(--notice-muted,#526681);
}
.notification-page-compact .notification-heading {
  margin-bottom: 12px;
}
.notification-page-compact .notification-heading p span {
  font-size: 1.05em;
}
.notification-panel {
  padding: clamp(10px,2vw,20px);
  border: 1px solid var(--border-color,#dce4ef);
  border-radius: 14px;
  background: var(--bg-card,#fff);
  min-width: 0;
}
.notification-panel h2 {
  margin: 0;
  font-size: 20px;
}
.notification-page-compact .notification-panel {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.notification-page-compact .notification-panel > header {
  gap: 0 8px;
}
.notification-page-compact .notification-panel h2 {
  font-size: 22px;
  line-height: 1.2;
}
.notification-mark-read {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  margin-inline-start: auto;
  padding: 4px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #aa2035;
  font: inherit;
  font-size: .8125rem;
  font-weight: 700;
}
.notification-mark-read svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.notification-mark-read:active {
  background: #d7192e15;
}
html[data-theme="dark"] .notification-mark-read {
  color: #ffa1af;
}
.notification-panel input {
  flex-basis: 100%;
  max-width: 450px;
  min-width: 0;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--border-color,#dce4ef);
  border-radius: 8px;
  background: var(--bg-input,#f5f7fb);
  color: inherit;
  font: inherit;
  font-size: 16px;
}
html[data-theme="dark"] .notification-page {
  --notice-muted: #bac8df;
  --text-primary: #e6edf8;
  --bg-card: #282b38;
  --bg-input: #222b3c;
  --border-color: #505b73;
}
</style>
