export function usePermissions() {
  const { session } = useAuth()
  const hasPermission = code => Boolean(session.value?.permisos.includes(code))
  // Vista previa de lectura y carrito local; no autoriza crear pedidos ni cobrar.
  const canPreviewOrder = computed(() => hasPermission('dashboard.ver') &&
    (hasPermission('pedidos.ver_propios') || hasPermission('pedidos.ver_sucursal')))
  // Maqueta con ejemplos públicos del prototipo; no concede permisos de inventario real.
  const canPreviewInventory=computed(()=>hasPermission('dashboard.ver'))
  const canReadInventory=computed(()=>hasPermission('inventario.ver'))
  return { hasPermission, canPreviewOrder, canPreviewInventory, canReadInventory }
}
