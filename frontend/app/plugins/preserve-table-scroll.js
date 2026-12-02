const isPageChange = ({ value, oldValue }) =>
  Number.isFinite(value) && Number.isFinite(oldValue) && value !== oldValue

export default defineNuxtPlugin(({ vueApp }) => {
  const transitions = new WeakMap()

  vueApp.directive('preserve-table-scroll', {
    beforeUpdate(element, binding) {
      if (!isPageChange(binding)) return
      const table = element.closest('table')
      if (!table) return

      const previous = transitions.get(element)
      const scrollPositions = []
      for (let node = table.parentElement; node; node = node.parentElement) {
        if (node.scrollTop) scrollPositions.push([node, node.scrollTop])
      }

      transitions.set(element, {
        table,
        scrollPositions,
        margin: previous?.margin ?? table.style.marginBlockEnd,
        baseMargin: previous?.baseMargin ?? (Number.parseFloat(getComputedStyle(table).marginBlockEnd) || 0),
        occupiedHeight: table.offsetHeight + (previous?.spacer ?? 0),
        spacer: 0,
      })
    },
    updated(element, binding) {
      if (!isPageChange(binding)) return
      const transition = transitions.get(element)
      if (!transition) return

      const { table, scrollPositions, baseMargin, margin, occupiedHeight } = transition
      // Keep the preceding content in place when the new page contains fewer rows.
      transition.spacer = Math.max(0, occupiedHeight - table.offsetHeight)
      table.style.marginBlockEnd = transition.spacer ? `${baseMargin + transition.spacer}px` : margin
      for (const [node, top] of scrollPositions) {
        if (node.scrollTop !== top) node.scrollTo({ top, behavior: 'instant' })
      }
    },
    beforeUnmount(element) {
      const transition = transitions.get(element)
      if (!transition) return
      transition.table.style.marginBlockEnd = transition.margin
    },
  })
})
