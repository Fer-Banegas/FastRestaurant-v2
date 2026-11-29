/* Este archivo reúne el funcionamiento de use pestaña panel animación. */
export function useTabPanelMotion(tab, panel, startTransform = () => 'translateY(5px)') {
  let animation
  watch(tab, (current, previous) => {
    animation?.cancel()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    animation = toValue(panel)?.animate([
      { opacity: 0.55, transform: startTransform(current, previous) },
      { opacity: 1, transform: 'translate(0, 0)' },
    ], { duration: 190, easing: 'ease-out' })
  }, { flush: 'post' })
  onBeforeUnmount(() => animation?.cancel())
}
