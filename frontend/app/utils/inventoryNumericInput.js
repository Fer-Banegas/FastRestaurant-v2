// Keep invalid edits out of the input before Vue updates the form model.
/* Este archivo reúne el funcionamiento de inventario numeric input. */
const listeners = new WeakMap()

/* Define las opciones de inventario que se usan en esta sección. */
export const vInventoryNumber = {
  mounted(input) {
    const controller = new AbortController()
    listeners.set(input, controller)
    let previous = input.value

    const valid = value => {
      const integerLimit = Number(input.dataset.maxIntegerDigits) || Infinity
      if (value.split('.')[0].length > integerLimit) return false
      return input.inputMode === 'numeric'
        ? /^\d*$/.test(value)
        : /^\d*(?:\.\d*)?$/.test(value)
    }

    function canInsert(text) {
      return valid(input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd))
    }

    const options = { capture: true, signal: controller.signal }
    input.addEventListener('beforeinput', event => {
      previous = input.value
      const text = event.data ?? event.dataTransfer?.getData('text/plain')
      if (event.inputType.startsWith('insert') && text != null && !canInsert(text)) {
        event.preventDefault()
      }
    }, options)

    input.addEventListener('paste', event => {
      if (!canInsert(event.clipboardData.getData('text/plain'))) event.preventDefault()
    }, options)

    input.addEventListener('input', () => {
      if (valid(input.value)) previous = input.value
      else input.value = previous
    }, options)
  },
  unmounted(input) {
    listeners.get(input)?.abort()
    listeners.delete(input)
  }
}
