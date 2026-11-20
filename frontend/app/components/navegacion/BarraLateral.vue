<script setup>
defineProps({session:{type:Object,required:true},view:{type:String,default:'todos'},activeCount:{type:Number,default:0}})
const emit=defineEmits(['select','navigate'])
const route=useRoute()
const isOrder=computed(()=>route.path==='/pedidos/nuevo')
const isTables=computed(()=>route.path==='/mesas')
const {canPreviewOrder,canPreviewInventory,canReadInventory}=usePermissions()
const isSettings=computed(()=>route.path.startsWith('/configuracion'))
const isReports=computed(()=>route.path.startsWith('/reportes'))
const isNotifications=computed(()=>route.path==='/notificaciones')
const isUsers=computed(()=>route.path==='/usuarios')
const reportsOpen=ref(true)
const isInventory=computed(()=>route.path.startsWith('/inventario'))
const inventoryOpen=ref(true)
const inventoryHomeActive=computed(()=>isInventory.value&&!['/inventario/insumos','/inventario/proveedores'].includes(route.path))
const ordersOpen=ref(true)
const discountsOpen=ref(false)
</script>
<template>
  <div class="sidebar-content">
    <div class="sidebar-brand"><Logotipo /><small>{{ session.empresa }}</small></div>
    <nav class="dashboard-nav" aria-label="Navegación principal">
      <button :class="['nav-item',{selected:view==='todos' && !isOrder && !isTables && !isInventory && !isReports && !isUsers && !isSettings && !isNotifications}]" :aria-current="view==='todos' && !isOrder && !isTables && !isInventory && !isReports && !isUsers && !isSettings && !isNotifications?'page':undefined" @click="emit('select','todos')"><IconoAplicacion name="home" />Inicio</button>
      <button class="nav-item nav-group" :class="{selected:isOrder || view==='activos' || view==='historial'}" :aria-expanded="ordersOpen" @click="ordersOpen=!ordersOpen">
        <IconoAplicacion name="bag" />Nuevo pedido<span v-if="activeCount" class="nav-count">{{ activeCount }}</span><IconoAplicacion name="chevron" :class="{rotated:ordersOpen}" />
      </button>
      <div v-if="ordersOpen" class="nav-children order-nav-children">
        <NuxtLink v-if="canPreviewOrder" to="/pedidos/nuevo" :class="{selected:isOrder}" :aria-current="isOrder?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Iniciar pedido</NuxtLink>
        <button :class="{selected:view==='activos'}" :aria-current="view==='activos'?'page':undefined" @click="emit('select','activos')"><IconoAplicacion name="receipt" />Pedidos activos</button>
        <button :class="{selected:view==='historial'}" :aria-current="view==='historial'?'page':undefined" @click="emit('select','historial')"><IconoAplicacion name="history" />Historial de pedidos</button>
      </div>
      <NuxtLink v-if="canPreviewOrder" to="/mesas" :class="['nav-item',{selected:isTables}]" :aria-current="isTables?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="table" />Mesas</NuxtLink>
      <template v-if="canReadInventory"><button :class="['nav-item','nav-group',{selected:isInventory}]" :aria-expanded="inventoryOpen" @click="inventoryOpen=!inventoryOpen"><IconoAplicacion name="box" />Inventario<IconoAplicacion name="chevron" :class="{rotated:inventoryOpen}" /></button><div v-if="inventoryOpen" class="nav-children"><NuxtLink to="/inventario" :class="{selected:inventoryHomeActive}" :aria-current="inventoryHomeActive?(route.path==='/inventario'?'page':'location'):undefined" @click="emit('navigate')"><IconoAplicacion name="box" />Inventario</NuxtLink><NuxtLink to="/inventario/insumos" :class="{selected:route.path==='/inventario/insumos'}" :aria-current="route.path==='/inventario/insumos'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Categorías</NuxtLink><NuxtLink to="/inventario/proveedores" :class="{selected:route.path==='/inventario/proveedores'}" :aria-current="route.path==='/inventario/proveedores'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="truck" />Proveedores</NuxtLink></div></template>
      <button class="nav-item nav-group" :aria-expanded="discountsOpen" @click="discountsOpen=!discountsOpen"><IconoAplicacion name="tag" />Descuentos<IconoAplicacion name="chevron" :class="{rotated:discountsOpen}" /></button>
      <div v-if="discountsOpen" class="nav-children"><button disabled title="Descuentos pendientes de implementación"><IconoAplicacion name="tag" />Otorgar descuento</button></div>
      <template v-if="canPreviewInventory"><button class="nav-item nav-group" :class="{selected:isReports}" :aria-expanded="reportsOpen" @click="reportsOpen=!reportsOpen"><IconoAplicacion name="chart" />Reportes<IconoAplicacion name="chevron" :class="{rotated:reportsOpen}" /></button><div v-if="reportsOpen" class="nav-children"><NuxtLink to="/reportes/financiero" :class="{selected:route.path==='/reportes/financiero'}" :aria-current="route.path==='/reportes/financiero'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="chart" />Reporte financiero</NuxtLink><NuxtLink to="/reportes/insumos" :class="{selected:route.path==='/reportes/insumos'}" :aria-current="route.path==='/reportes/insumos'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="box" />Reporte de insumos</NuxtLink></div></template><NuxtLink v-if="canReadInventory" to="/notificaciones" :class="['nav-item',{selected:isNotifications}]" :aria-current="isNotifications?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bell" />Notificaciones</NuxtLink><template v-if="canPreviewInventory"><NuxtLink to="/usuarios" :class="['nav-item',{selected:isUsers}]" :aria-current="isUsers?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="users" />Usuarios y roles</NuxtLink></template>
    </nav>
    <div class="branch-status"><span class="status-dot" /><div><strong>{{ session.sucursal.nombre }}</strong><small>Sesión activa</small></div></div>
  </div>
</template>

<style scoped>
.dashboard-nav :is(.nav-item:not(.nav-group), .nav-group[aria-expanded="false"], .nav-children > :is(a, button)).selected {
  background: #d90e25;
  color: #fff;
}

.dashboard-nav :is(.nav-item:not(.nav-group), .nav-group[aria-expanded="false"], .nav-children > :is(a, button)).selected svg {
  color: inherit;
}

.dashboard-nav .order-nav-children > :is(a, button) {
  gap: 12px;
  padding: 10px 12px;
  min-height: 38px;
}

.dashboard-nav .order-nav-children > :is(a, button) svg {
  width: 14px;
  height: 14px;
  flex: none;
}
</style>
