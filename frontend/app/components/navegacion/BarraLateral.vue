<script setup>
defineProps({session:{type:Object,required:true},view:{type:String,default:'todos'},activeCount:{type:Number,default:0}})
const emit=defineEmits(['select','navigate'])
const route=useRoute()
const isOrder=computed(()=>route.path==='/pedidos/nuevo')
const isTables=computed(()=>route.path==='/mesas')
const {canPreviewOrder,canPreviewInventory,canReadInventory}=usePermissions()
const isSettings=computed(()=>route.path.startsWith('/configuracion'))
const isReports=computed(()=>route.path.startsWith('/reportes'))
const isUsers=computed(()=>route.path==='/usuarios')
const reportsOpen=ref(true)
const isInventory=computed(()=>route.path.startsWith('/inventario'))
const inventoryOpen=ref(true)
const ordersOpen=ref(true)
const discountsOpen=ref(false)
</script>
<template>
  <div class="sidebar-content">
    <div class="sidebar-brand"><Logotipo /><small>{{ session.empresa }}</small></div>
    <nav class="dashboard-nav" aria-label="Navegación principal">
      <button :class="['nav-item',{selected:view==='todos' && !isOrder && !isTables && !isInventory && !isReports && !isUsers && !isSettings}]" :aria-current="view==='todos' && !isOrder && !isTables && !isInventory && !isReports && !isUsers && !isSettings?'page':undefined" @click="emit('select','todos')"><IconoAplicacion name="home" />Inicio</button>
      <NuxtLink v-if="canPreviewOrder" to="/pedidos/nuevo" :class="['nav-item',{selected:isOrder}]" :aria-current="isOrder?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Nuevo pedido</NuxtLink>
      <NuxtLink v-if="canPreviewOrder" to="/mesas" :class="['nav-item',{selected:isTables}]" :aria-current="isTables?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="table" />Mesas</NuxtLink>
      <button class="nav-item nav-group" :aria-expanded="ordersOpen" @click="ordersOpen=!ordersOpen"><IconoAplicacion name="receipt" />Pedidos<span v-if="activeCount" class="nav-count">{{ activeCount }}</span><IconoAplicacion name="chevron" :class="{rotated:ordersOpen}" /></button>
      <div v-if="ordersOpen" class="nav-children">
        <button :class="{selected:view==='activos'}" @click="emit('select','activos')"><IconoAplicacion name="receipt" />Pedidos activos</button>
        <button :class="{selected:view==='historial'}" @click="emit('select','historial')"><IconoAplicacion name="history" />Historial de pedidos</button>
      </div>
      <template v-if="canReadInventory"><button :class="['nav-item','nav-group',{selected:isInventory}]" :aria-expanded="inventoryOpen" @click="inventoryOpen=!inventoryOpen"><IconoAplicacion name="box" />Inventario<IconoAplicacion name="chevron" :class="{rotated:inventoryOpen}" /></button><div v-if="inventoryOpen" class="nav-children"><NuxtLink to="/inventario" :class="{selected:isInventory&&!['/inventario/insumos','/inventario/proveedores'].includes(route.path)}" :aria-current="route.path==='/inventario'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="box" />Inventario</NuxtLink><NuxtLink to="/inventario/insumos" :class="{selected:route.path==='/inventario/insumos'}" :aria-current="route.path==='/inventario/insumos'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Insumos</NuxtLink><NuxtLink to="/inventario/proveedores" :class="{selected:route.path==='/inventario/proveedores'}" :aria-current="route.path==='/inventario/proveedores'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="truck" />Proveedores</NuxtLink></div></template>
      <button class="nav-item nav-group" :aria-expanded="discountsOpen" @click="discountsOpen=!discountsOpen"><IconoAplicacion name="tag" />Descuentos<IconoAplicacion name="chevron" :class="{rotated:discountsOpen}" /></button>
      <div v-if="discountsOpen" class="nav-children"><button disabled title="Descuentos pendientes de implementación"><IconoAplicacion name="tag" />Otorgar descuento</button></div>
      <template v-if="canPreviewInventory"><button class="nav-item nav-group" :aria-expanded="reportsOpen" @click="reportsOpen=!reportsOpen"><IconoAplicacion name="chart" />Reportes<IconoAplicacion name="chevron" :class="{rotated:reportsOpen}" /></button><div v-if="reportsOpen" class="nav-children"><NuxtLink to="/reportes/financiero" :class="{selected:route.path==='/reportes/financiero'}" @click="emit('navigate')"><IconoAplicacion name="chart" />Reporte financiero</NuxtLink><NuxtLink to="/reportes/insumos" :class="{selected:route.path==='/reportes/insumos'}" @click="emit('navigate')"><IconoAplicacion name="box" />Reporte de insumos</NuxtLink></div><NuxtLink to="/usuarios" :class="['nav-item',{selected:isUsers}]" :aria-current="isUsers?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="users" />Usuarios y roles</NuxtLink></template>
    </nav>
    <div class="branch-status"><span class="status-dot" /><div><strong>{{ session.sucursal.nombre }}</strong><small>Sesión activa</small></div></div>
  </div>
</template>
