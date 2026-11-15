export function useTabPanelMotion(tab, panel) {
  let animation
  watch(tab, () => {
    animation?.cancel()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    animation = panel.value?.animate([
      { opacity: 0.55, transform: 'translateY(5px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 190, easing: 'ease-out' })
  }, { flush: 'post' })
  onBeforeUnmount(() => animation?.cancel())
}
