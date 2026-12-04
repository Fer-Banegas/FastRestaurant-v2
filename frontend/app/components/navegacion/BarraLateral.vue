<script setup>
/* Este archivo reúne la navegación lateral y sus accesos por permiso. */
defineProps({session:{type:Object,required:true},view:{type:String,default:'todos'},activeCount:Number,showCashier:Boolean,cashierCount:Number,unreadNotifications:Number})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['select','navigate'])
const route=useRoute()
const isCashier=computed(()=>route.path==='/caja')
const isRecipes=computed(()=>route.path==='/pedidos/recetas')
const isOrder=computed(()=>route.path==='/pedidos/nuevo')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const isTables=computed(()=>route.path==='/mesas')
const {canManageMenu,canPreviewOrder,canPreviewInventory,canReadInventory,canViewCashier}=usePermissions()
const isSettings=computed(()=>route.path.startsWith('/configuracion'))
const isReports=computed(()=>route.path.startsWith('/reportes'))
/* Mantiene al día los datos de notificaciones cuando cambia la información de la que dependen. */
const isNotifications=computed(()=>route.path==='/notificaciones')
const isUsers=computed(()=>route.path==='/usuarios')
const isInventory=computed(()=>route.path.startsWith('/inventario'))
const inventoryHomeActive=computed(()=>isInventory.value&&!['/inventario/insumos','/inventario/proveedores'].includes(route.path))
const storageKey = 'fastrestaurant.sidebar-groups'
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const openGroups = useState('sidebar-groups', () => ({ orders: false, inventory: false, discounts: false, reports: false }))
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(() => {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey))
    if (stored) {
      for (const group of Object.keys(openGroups.value)) openGroups.value[group] = stored[group] === true
    }
  } catch { /* El menú sigue disponible sin almacenamiento. */ }
})
function toggleGroup(group) {
  openGroups.value[group] = !openGroups.value[group]
  try {
    localStorage.setItem(storageKey, JSON.stringify(openGroups.value))
  } catch { /* El estado se mantiene durante la navegación. */ }
}
</script>
<template>
  <div class="sidebar-content">
    <div class="sidebar-brand"><Logotipo /></div>
    <!-- Navegación que permite cambiar de sección o de página de resultados. -->
    <nav class="dashboard-nav" aria-label="Navegación principal">
      <!-- Botón «Inicio». Permite usar esta acción con el ratón o el teclado. -->
      <button :class="['nav-item',{selected:view==='todos' && !isOrder && !isRecipes && !isCashier && !isTables && !isInventory && !isReports && !isUsers && !isSettings && !isNotifications}]" :aria-current="view==='todos' && !isOrder && !isRecipes && !isCashier && !isTables && !isInventory && !isReports && !isUsers && !isSettings && !isNotifications?'page':undefined" @click="emit('select','todos')"><IconoAplicacion name="home" />Inicio</button>
      <NuxtLink v-if="showCashier" class="nav-item" to="/caja" :class="{selected:isCashier}" :aria-current="isCashier ? 'page' : undefined" @click="emit('navigate')"><IconoAplicacion name="register" />Caja<span v-if="cashierCount > 0" class="nav-count cashier-nav-count" :aria-label="`${cashierCount} pendientes de cobro`">{{ cashierCount }}</span></NuxtLink>
      <!-- Botón «Pedidos». Permite usar esta acción con el ratón o el teclado. -->
      <button class="nav-item nav-group" :class="{selected:isOrder || isRecipes || view==='activos' || view==='historial'}" :aria-expanded="openGroups.orders" @click="toggleGroup('orders')">
        <IconoAplicacion name="bag" />Pedidos<span v-if="!openGroups.orders && activeCount > 0" class="nav-count">{{ activeCount }}</span><IconoAplicacion name="chevron" :class="{rotated:openGroups.orders}" />
      </button>
      <Transition name="sidebar-submenu">
        <div v-show="openGroups.orders" class="sidebar-submenu" :inert="!openGroups.orders">
          <div class="nav-children">
            <NuxtLink v-if="canPreviewOrder" to="/pedidos/nuevo" :class="{selected:isOrder}" :aria-current="isOrder?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Nuevo pedido</NuxtLink>
            <!-- Botón «Pedidos activos». Permite usar esta acción con el ratón o el teclado. -->
            <button :class="{selected:view==='activos'}" :aria-current="view==='activos'?'page':undefined" @click="emit('select','activos')"><IconoAplicacion name="receipt" /><span>Pedidos activos</span><span v-if="activeCount > 0" class="nav-count">{{ activeCount }}</span></button>
            <!-- Botón «Historial de pedidos». Permite usar esta acción con el ratón o el teclado. -->
            <button :class="{selected:view==='historial'}" :aria-current="view==='historial'?'page':undefined" @click="emit('select','historial')"><IconoAplicacion name="history" />Historial de pedidos</button>
            <NuxtLink v-if="canManageMenu" to="/pedidos/recetas" :class="{selected:isRecipes}" :aria-current="isRecipes?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="recipe-edit" />Ver / Editar recetas</NuxtLink>
          </div>
        </div>
      </Transition>
      <NuxtLink v-if="canPreviewOrder" to="/mesas" :class="['nav-item',{selected:isTables}]" :aria-current="isTables?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="table" />Mesas</NuxtLink>
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="canReadInventory"><button :class="['nav-item','nav-group',{selected:isInventory}]" :aria-expanded="openGroups.inventory" @click="toggleGroup('inventory')"><IconoAplicacion name="box" />Inventario<IconoAplicacion name="chevron" :class="{rotated:openGroups.inventory}" /></button>
        <Transition name="sidebar-submenu">
        <div v-show="openGroups.inventory" class="sidebar-submenu" :inert="!openGroups.inventory">
          <div class="nav-children">
            <NuxtLink to="/inventario" :class="{selected:inventoryHomeActive}" :aria-current="inventoryHomeActive?(route.path==='/inventario'?'page':'location'):undefined" @click="emit('navigate')"><IconoAplicacion name="box" />Inventario</NuxtLink>
            <NuxtLink to="/inventario/insumos" :class="{selected:route.path==='/inventario/insumos'}" :aria-current="route.path==='/inventario/insumos'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bag" />Categorías</NuxtLink>
            <NuxtLink to="/inventario/proveedores" :class="{selected:route.path==='/inventario/proveedores'}" :aria-current="route.path==='/inventario/proveedores'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="truck" />Proveedores</NuxtLink>
          </div>
        </div>
      </Transition>
      </template>
      <!-- Botón «Descuentos». Permite usar esta acción con el ratón o el teclado. -->
      <button class="nav-item nav-group" :aria-expanded="openGroups.discounts" @click="toggleGroup('discounts')"><IconoAplicacion name="tag" />Descuentos<IconoAplicacion name="chevron" :class="{rotated:openGroups.discounts}" /></button>
      <Transition name="sidebar-submenu">
        <div v-show="openGroups.discounts" class="sidebar-submenu" :inert="!openGroups.discounts">
          <div class="nav-children">
            <button disabled title="Descuentos pendientes de implementación"><IconoAplicacion name="tag" />Otorgar descuento</button>
          </div>
        </div>
      </Transition>
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="canViewCashier || canReadInventory"><button class="nav-item nav-group" :class="{selected:isReports}" :aria-expanded="openGroups.reports" @click="toggleGroup('reports')"><IconoAplicacion name="chart" />Reportes<IconoAplicacion name="chevron" :class="{rotated:openGroups.reports}" /></button>
        <Transition name="sidebar-submenu">
        <div v-show="openGroups.reports" class="sidebar-submenu" :inert="!openGroups.reports">
          <div class="nav-children">
            <NuxtLink v-if="canViewCashier" to="/reportes/financiero" :class="{selected:route.path==='/reportes/financiero'}" :aria-current="route.path==='/reportes/financiero'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="chart" />Reporte financiero</NuxtLink>
            <NuxtLink v-if="canReadInventory" to="/reportes/insumos" :class="{selected:route.path==='/reportes/insumos'}" :aria-current="route.path==='/reportes/insumos'?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="box" />Reporte de insumos</NuxtLink>
          </div>
        </div>
      </Transition>
      </template>
      <NuxtLink v-if="canReadInventory" to="/notificaciones" :class="['nav-item',{selected:isNotifications}]" :aria-current="isNotifications?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="bell" />Notificaciones<span v-if="unreadNotifications > 0" class="nav-count notification-nav-count" :aria-label="`${unreadNotifications} sin leer`">{{ unreadNotifications }}</span></NuxtLink><template v-if="canPreviewInventory"><NuxtLink to="/usuarios" :class="['nav-item',{selected:isUsers}]" :aria-current="isUsers?'page':undefined" @click="emit('navigate')"><IconoAplicacion name="users" />Usuarios y roles</NuxtLink></template>
    </nav>
    <div class="branch-status"><span class="status-dot" /><div><strong>{{ session.sucursal.nombre }}</strong><small>Sesión activa</small></div></div>
  </div>
</template>

<style scoped>
.sidebar-submenu {
  display: grid;
  grid-template-rows: 1fr;
  min-width: 0;
}

.sidebar-submenu > .nav-children {
  min-height: 0;
}

.sidebar-submenu-enter-active,
.sidebar-submenu-leave-active {
  overflow: hidden;
  transition: grid-template-rows 240ms cubic-bezier(.2, .65, .3, 1), opacity 200ms ease;
}

.sidebar-submenu-enter-active > .nav-children,
.sidebar-submenu-leave-active > .nav-children {
  transition: transform 240ms cubic-bezier(.2, .65, .3, 1), margin-bottom 240ms cubic-bezier(.2, .65, .3, 1);
}

.sidebar-submenu-enter-from,
.sidebar-submenu-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}

.sidebar-submenu-enter-from > .nav-children,
.sidebar-submenu-leave-to > .nav-children {
  margin-bottom: 0;
  transform: translateY(-5px);
}

@media (prefers-reduced-motion: reduce) {
  .sidebar-submenu-enter-active,
  .sidebar-submenu-leave-active,
  .sidebar-submenu-enter-active > .nav-children,
  .sidebar-submenu-leave-active > .nav-children,
  .dashboard-nav .nav-group > svg:last-child {
    transition: none;
  }
}

/* Ajusta los colores y bordes de los elementos que coinciden con dashboard-nav. */
.dashboard-nav :is(.nav-item:not(.nav-group), .nav-group[aria-expanded="false"], .nav-children > :is(a, button)).selected {
  background: #d90e25;
  color: #fff;
}

.dashboard-nav :is(.nav-item:not(.nav-group), .nav-group[aria-expanded="false"], .nav-children > :is(a, button)).selected svg {
  color: inherit;
}

.dashboard-nav .nav-children > :is(a, button) {
  gap: 12px;
  padding: 10px 12px;
  min-height: 38px;
}

/* Aplica el mismo contraste a los enlaces y botones de todos los submenús. */
.dashboard-nav .nav-children > :is(a, button):not(.selected, :disabled) {
  color: #65728a;
}

html[data-theme="dark"] .dashboard-nav .nav-children > :is(a, button):not(.selected, :disabled) {
  color: #aab1bf;
}

.dashboard-nav .nav-children > :is(a, button):not(.selected, :disabled):hover {
  background: #fff5f6;
  color: #d61129;
}

html[data-theme="dark"] .dashboard-nav .nav-children > :is(a, button):not(.selected, :disabled):hover {
  background: #1a2434;
  color: #f57f88;
}

.dashboard-nav .nav-count {
  display: inline-grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  min-inline-size: 23px;
  min-block-size: 23px;
  margin: 0;
  margin-inline-start: auto;
  padding: 2px 7px;
  border: 1px solid #f3c7ce;
  border-radius: 999px;
  background: #fce7eb;
  color: #a71a31;
  font-size: .75rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  white-space: nowrap;
}

.dashboard-nav .nav-group > .nav-count + svg:last-child {
  flex: none;
  margin-inline-start: 0;
}

:global(html[data-theme="dark"]) .dashboard-nav .nav-count {
  border-color: #794250;
  background: #422834;
  color: #ffc3ce;
}

.dashboard-nav .selected > .nav-count,
:global(html[data-theme="dark"]) .dashboard-nav .selected > .nav-count {
  border-color: transparent;
  background: #fff;
  color: #a71a31;
}

.dashboard-nav .nav-children > :is(a, button) svg {
  width: 14px;
  height: 14px;
  flex: none;
}
</style>
