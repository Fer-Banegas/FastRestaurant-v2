export function useAndroidPhone() {
  const active = ref(false)
  let layout
  const update = () => { active.value = layout.matches }

  onMounted(() => {
    if (!window.FastRestaurantAndroid) return
    layout = matchMedia('(max-width: 599px), (max-width: 1000px) and (max-height: 480px) and (orientation: landscape)')
    update()
    layout.addEventListener('change', update)
  })
  onBeforeUnmount(() => layout?.removeEventListener('change', update))
  return active
}

export function useAndroidTablet() {
  const active = ref(false)
  const update = () => {
    const { userAgent, userAgentData, maxTouchPoints } = window.navigator
    const androidBrowser = /Android/i.test(userAgent) || userAgentData?.platform === 'Android'
    if (!window.FastRestaurantAndroid && (!androidBrowser || !maxTouchPoints)) return

    // El tamaño de pantalla permanece estable cuando Chrome muestra sus barras
    // o se abre el teclado. Android también identifica tablets omitiendo Mobile.
    const shortSide = Math.min(window.screen.width, window.screen.height)
    const tabletUserAgent = /Android/i.test(userAgent) && !/\bMobile\b/i.test(userAgent)
    active.value = shortSide >= 600 || tabletUserAgent
  }
  onMounted(() => {
    update()
    window.addEventListener('resize', update)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', update))
  return active
}
