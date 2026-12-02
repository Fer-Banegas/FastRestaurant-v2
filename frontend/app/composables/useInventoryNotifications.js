const types = {
  bajo: { label: 'Stock bajo', icon: 'stock-low' },
  sin_stock: { label: 'Sin stock', icon: 'stock-empty' },
  por_vencer: { label: 'Próximo a vencer', icon: 'clock' },
  vencido: { label: 'Vencido', icon: 'warning' },
}

export function useInventoryNotifications() {
  const { session } = useAuth()
  const result = useInventoryRead('/api/inventario/notificaciones', { refreshInterval: 60_000 })
  const storageKey = computed(() => session.value && 'fr-inventory-notice:' + JSON.stringify([
    session.value.empresa, session.value.sucursal.nombre, session.value.usuario.identificador,
  ]))
  const readByScope = useState('fr-inventory-notice-read', () => ({}))
  const readIds = computed(() => new Set(readByScope.value[storageKey.value] ?? []))
  const notifications = computed(() => (result.data.value?.notifications ?? []).map(item => ({
    ...item,
    ...types[item.tipo],
    read: readIds.value.has(item.id),
  })))
  const unreadCount = computed(() => notifications.value.filter(item => !item.read).length)
  const filter = ref('all')
  const filters = computed(() => [
    { id: 'all', label: 'Todas', count: notifications.value.length },
    { id: 'unread', label: 'No leídas', count: unreadCount.value },
    { id: 'read', label: 'Leídas', count: notifications.value.length - unreadCount.value },
  ])
  const filtered = computed(() => notifications.value.filter(item => filter.value === 'all' || item.read === (filter.value === 'read')))

  function loadReads(key) {
    if (!key || Object.hasOwn(readByScope.value, key)) return
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '[]')
      readByScope.value[key] = Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : []
    } catch {
      readByScope.value[key] = []
    }
  }
  onMounted(() => loadReads(storageKey.value))
  watch(storageKey, key => { if (import.meta.client) loadReads(key) })

  function markRead(items) {
    const key = storageKey.value
    if (!key) return
    loadReads(key)
    const ids = [...new Set([...readIds.value, ...items.map(item => item.id)])].slice(-3000)
    readByScope.value[key] = ids
    try { localStorage.setItem(key, JSON.stringify(ids)) } catch { /* Mantiene la lectura en esta sesión. */ }
  }

  function destination(item) {
    if (item.lote) return { path: '/inventario', query: { vencimientos: item.tipo, lote: item.lote } }
    return {
      path: `/inventario/ubicaciones/${item.ubicacion_id}`,
      query: { modalidad: item.modalidad_stock, insumo: item.codigo, estado: item.estado },
      hash: '#zone-products',
    }
  }
  return { ...result, unreadCount, filter, filters, filtered, markRead, markAll: () => markRead(notifications.value), destination }
}
