const presentacionPorTipo = {
  bajo: { label: 'Stock bajo', icon: 'stock-low' },
  sin_stock: { label: 'Sin stock', icon: 'stock-empty' },
  por_vencer: { label: 'Próximo a vencer', icon: 'clock' },
  vencido: { label: 'Vencido', icon: 'warning' },
}

export function useInventoryNotifications() {
  const { session } = useAuth()
  const result = useInventoryRead('/api/inventario/notificaciones', { refreshInterval: 60_000 })
  const claveDeLectura = computed(() => session.value && 'fr-inventory-notice:' + JSON.stringify([
    session.value.empresa, session.value.sucursal.nombre, session.value.usuario.identificador,
  ]))
  const lecturasPorAmbito = useState('fr-inventory-notice-read', () => ({}))
  const identificadoresLeidos = computed(() => new Set(lecturasPorAmbito.value[claveDeLectura.value] ?? []))
  const notifications = computed(() => (result.data.value?.notifications ?? []).map(item => ({
    ...item,
    ...presentacionPorTipo[item.tipo],
    read: identificadoresLeidos.value.has(item.id),
  })))
  const unreadCount = computed(() => notifications.value.filter(item => !item.read).length)
  const filter = ref('all')
  const filters = computed(() => [
    { id: 'all', label: 'Todas', count: notifications.value.length },
    { id: 'unread', label: 'No leídas', count: unreadCount.value },
    { id: 'read', label: 'Leídas', count: notifications.value.length - unreadCount.value },
  ])
  const filtered = computed(() => {
    if (filter.value === 'all') return notifications.value.slice()

    const mostrarLeidas = filter.value === 'read'
    return notifications.value.filter(notificacion => notificacion.read === mostrarLeidas)
  })

  // Las lecturas se guardan en este navegador de forma separada por empresa, sucursal y usuario.
  function recuperarLecturas(key) {
    if (!key || Object.hasOwn(lecturasPorAmbito.value, key)) return
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '[]')
      lecturasPorAmbito.value[key] = Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : []
    } catch {
      lecturasPorAmbito.value[key] = []
    }
  }
  onMounted(() => recuperarLecturas(claveDeLectura.value))
  watch(claveDeLectura, key => { if (import.meta.client) recuperarLecturas(key) })

  function markRead(items) {
    const key = claveDeLectura.value
    if (!key) return
    recuperarLecturas(key)
    const idsNuevos = items.map(notificacion => notificacion.id)
    const idsUnicos = new Set([...identificadoresLeidos.value, ...idsNuevos])
    // Acota el historial local conservando el orden del conjunto de identificadores.
    const ids = [...idsUnicos].slice(-3000)
    lecturasPorAmbito.value[key] = ids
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
