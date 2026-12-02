export function usePagedList(source, pageSize = 10, resetOn = []) {
  const page = ref(1)
  const pages = computed(() => Math.max(1, Math.ceil(toValue(source).length / pageSize)))
  const visible = computed(() => toValue(source).slice((page.value - 1) * pageSize, page.value * pageSize))

  watch(pages, count => { page.value = Math.min(page.value, count) })
  if (resetOn.length) watch(resetOn, () => { page.value = 1 })

  return { page, pages, visible }
}
