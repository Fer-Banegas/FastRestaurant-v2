// Comparte el catálogo confirmado por el servidor entre las pantallas de menú.
export function useMenuCatalog() {
  const { session } = useAuth()
  const menu = useState('order-preview-menu', () => [])
  const ambitoDelCatalogo = useState('menu-catalog-owner', () => null)
  const catalogError = useState('menu-catalog-error', () => '')
  const catalogPending = useState('menu-catalog-pending', () => false)
  const secuencia = useState('menu-catalog-sequence', () => 0)

  const ambitoActual = computed(() => {
    const sesion = session.value
    if (!sesion) return null
    return JSON.stringify([sesion.empresa, sesion.sucursal.nombre, sesion.usuario.identificador])
  })

  async function cargarMenu() {
    const ambito = ambitoActual.value
    const solicitud = ++secuencia.value
    if (!ambito) {
      menu.value = []
      return
    }

    catalogPending.value = true
    catalogError.value = ''
    try {
      const respuesta = await $fetch('/api/menu')
      // Una respuesta anterior puede llegar después de cambiar de sesión o guardar un producto.
      if (ambito === ambitoActual.value && solicitud === secuencia.value) {
        menu.value = respuesta.products
        ambitoDelCatalogo.value = ambito
      }
    } catch (error) {
      if (ambito === ambitoActual.value && solicitud === secuencia.value) {
        catalogError.value = error.data?.message || 'No se pudo cargar el menú desde la base de datos. Reintenta.'
      }
    } finally {
      if (solicitud === secuencia.value) {
        catalogPending.value = false
      }
    }
  }

  async function guardarProducto(producto) {
    const ambito = ambitoActual.value
    if (!ambito) throw Error('Inicia sesión antes de guardar.')

    ++secuencia.value
    const respuesta = await $fetch(`/api/menu/productos/${encodeURIComponent(producto.id)}`, {
      method: 'PUT',
      headers: { 'X-FastRestaurant-Request': '1' },
      body: { ...producto, version: producto.version ?? null },
    })
    if (ambito !== ambitoActual.value) throw Error('La sesión cambió. Vuelve a consultar el menú.')

    ++secuencia.value
    catalogPending.value = false
    menu.value = respuesta.products
    ambitoDelCatalogo.value = ambito
    return respuesta
  }

  watch(ambitoActual, function actualizarAmbito(ambito) {
    if (ambitoDelCatalogo.value !== ambito) {
      menu.value = []
      ambitoDelCatalogo.value = ambito
      catalogError.value = ''
    }
    if (import.meta.client && ambito) {
      void cargarMenu()
    }
  }, { immediate: true })

  return { menu, loadMenu: cargarMenu, persistProduct: guardarProducto, catalogError, catalogPending }
}
