<script setup>
const androidPhone = useAndroidPhone()
const route = useRoute()
const menu = ref(null)
const host = shallowRef('body')
const source = shallowRef(null)
const title = ref('')
const options = ref([])
const selectedIndex = ref(-1)
const menuId = useId()

function eligible(target) {
  return androidPhone.value && target instanceof HTMLSelectElement &&
    !target.matches(':disabled') && !target.multiple && target.size <= 1
}

function preventNativePopup(event) {
  if (event.button === 0 && eligible(event.target)) event.preventDefault()
}

function positionMenu() {
  const select = source.value
  const panel = menu.value
  if (!select || !panel) return
  if (!select.isConnected || !select.getClientRects().length) {
    close()
    return
  }
  const rect = select.getBoundingClientRect()
  const viewport = window.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const width = viewport?.width ?? window.innerWidth
  const height = viewport?.height ?? window.innerHeight
  const below = top + height - rect.bottom - 12
  const above = rect.top - top - 12
  if (rect.bottom <= top || rect.top >= top + height) {
    close()
    return
  }
  const openAbove = below < 52 && above > below
  const menuWidth = Math.min(Math.max(rect.width, 160), width - 16)
  const menuLeft = Math.max(left + 8, Math.min(rect.left, left + width - menuWidth - 8))
  panel.style.width = `${menuWidth}px`
  panel.style.left = `${menuLeft}px`
  panel.style.maxHeight = `${Math.max(0, Math.min(280, openAbove ? above : below))}px`
  panel.style.top = openAbove ? 'auto' : `${rect.bottom + 4}px`
  panel.style.bottom = openAbove ? `${window.innerHeight - rect.top + 4}px` : 'auto'
  panel.classList.toggle('opens-above', openAbove)
}

async function open(event) {
  const select = event.target
  if (!eligible(select)) return
  event.preventDefault()
  if (source.value === select) {
    close(true)
    return
  }
  close()
  source.value = select
  host.value = select.closest('dialog:modal, [popover]:popover-open') ?? 'body'
  title.value = select.getAttribute('aria-label') ||
    select.getAttribute('aria-labelledby')?.split(/\s+/)
      .map(id => document.getElementById(id)?.textContent.trim()).filter(Boolean).join(' ') ||
    [...select.labels].map(label => [...label.childNodes]
      .filter(node => node !== select && !node.contains(select))
      .map(node => node.textContent.trim()).filter(Boolean).join(' ')).filter(Boolean).join(' ') ||
    'Seleccionar opción'
  selectedIndex.value = select.selectedIndex
  options.value = Array.from(select.options, (option, index) => ({
    index,
    label: option.label,
    hidden: option.hidden || Boolean(option.closest('optgroup[hidden]')),
    disabled: option.matches(':disabled'),
    group: option.closest('optgroup')?.label,
  })).filter(option => !option.hidden)
  await nextTick()
  if (!select.isConnected || source.value !== select || !androidPhone.value || !menu.value) return
  const viewport = window.visualViewport
  const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)
  if (bottom - select.getBoundingClientRect().bottom < 100) {
    select.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }
  select.focus({ preventScroll: true })
  positionMenu()
  if (source.value !== select) return
  menu.value.showPopover()
  select.setAttribute('aria-expanded', 'true')
  select.setAttribute('aria-controls', menuId)
  const selected = menu.value.querySelector('button[aria-selected="true"]:enabled') ?? menu.value.querySelector('button:enabled')
  selected?.focus()
}

function keydown(event) {
  if (event.key === 'Enter' || event.key === ' ' || (event.altKey && event.key === 'ArrowDown')) {
    void open(event)
  }
}

function navigateOptions(event) {
  const items = [...menu.value.querySelectorAll('button:enabled')]
  const index = items.indexOf(document.activeElement)
  if (event.key === 'Escape' || event.key === 'Tab') {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
    }
    close(true)
    return
  }
  if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length
  items[next].focus()
}

function choose(index) {
  const select = source.value
  const option = select?.options[index]
  if (!select?.isConnected || select.matches(':disabled') || !option || option.matches(':disabled')) return
  close(true)
  if (select.selectedIndex === index) return
  select.selectedIndex = index
  select.dispatchEvent(new Event('input', { bubbles: true }))
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

function close(restoreFocus = false) {
  const select = source.value
  source.value = null
  select?.removeAttribute('aria-expanded')
  select?.removeAttribute('aria-controls')
  if (restoreFocus && select?.isConnected) select.focus({ preventScroll: true })
  if (menu.value?.matches(':popover-open')) menu.value.hidePopover()
}

function outside(event) {
  if (source.value && event.target !== source.value && !menu.value?.contains(event.target)) close()
}

watch(() => route.fullPath, () => close())
watch(androidPhone, active => { if (!active) close() })
onMounted(() => {
  document.addEventListener('pointerdown', preventNativePopup, true)
  document.addEventListener('mousedown', preventNativePopup, true)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside)
  document.addEventListener('click', open, true)
  document.addEventListener('keydown', keydown, true)
  window.addEventListener('scroll', positionMenu, true)
  window.addEventListener('resize', positionMenu)
  window.visualViewport?.addEventListener('resize', positionMenu)
  window.visualViewport?.addEventListener('scroll', positionMenu)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', preventNativePopup, true)
  document.removeEventListener('mousedown', preventNativePopup, true)
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside)
  document.removeEventListener('click', open, true)
  document.removeEventListener('keydown', keydown, true)
  window.removeEventListener('scroll', positionMenu, true)
  window.removeEventListener('resize', positionMenu)
  window.visualViewport?.removeEventListener('resize', positionMenu)
  window.visualViewport?.removeEventListener('scroll', positionMenu)
})
</script>

<template>
  <Teleport v-if="androidPhone" :to="host">
    <div :id="menuId" ref="menu" popover="manual" class="android-select-menu" role="listbox" :aria-label="title" @keydown="navigateOptions">
      <template v-for="(option, position) in options" :key="option.index">
        <p v-if="option.group && option.group !== options[position - 1]?.group">{{ option.group }}</p>
        <button type="button" role="option" tabindex="-1" :disabled="option.disabled" :aria-selected="option.index === selectedIndex" @click="choose(option.index)">
          {{ option.label }}
          <IconoAplicacion v-if="option.index === selectedIndex" name="check" />
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.android-select-menu {
  position:fixed; inset:auto; margin:0;
  box-sizing: border-box;
  padding: 4px;
  border: 1px solid #dfe5ef;
  border-radius: 10px;
  background: #fff;
  color: #17243b;
  box-shadow:0 8px 24px #17243b25;
  overflow:auto;
  overscroll-behavior:contain;
}
.android-select-menu:popover-open { display:grid; gap:2px; }
@media (prefers-reduced-motion: no-preference) {
  .android-select-menu:popover-open { animation:android-select-enter 180ms cubic-bezier(.2,.75,.3,1) both; }
  .android-select-menu.opens-above:popover-open { --selector-enter-shift:4px; --selector-enter-clip:inset(20% 0 0); }
  @keyframes android-select-enter {
    from { opacity:0; transform:translateY(var(--selector-enter-shift,-4px)); clip-path:var(--selector-enter-clip,inset(0 0 20%)); }
    to { opacity:1; transform:none; clip-path:inset(0); }
  }
}
.android-select-menu p { margin: 8px 8px 2px; color: inherit; font-size: .8125rem; font-weight: 700; }
.android-select-menu button {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  min-height: 44px; padding: 8px 10px; border: 1px solid transparent; border-radius: 9px;
  background: transparent; color: inherit; font: inherit; font-size:.875rem; text-align: start; overflow-wrap: anywhere;
}
.android-select-menu button:disabled { opacity: .55; }
.android-select-menu button[aria-selected="true"] { background: #fff0f2; color: #ac1930; font-weight: 700; }
.android-select-menu button:focus-visible { outline:0; box-shadow:none; background:#e9edf5; }
.android-select-menu button svg { flex: none; width: 18px; height: 18px; }
html[data-theme="dark"] .android-select-menu { background: #222632; color: #eff3fb; border-color: #41495d; }
html[data-theme="dark"] .android-select-menu button[aria-selected="true"] { background: #432831; color: #ffa6b2; }
html[data-theme="dark"] .android-select-menu button:focus-visible { background:#343c4c; }
</style>
