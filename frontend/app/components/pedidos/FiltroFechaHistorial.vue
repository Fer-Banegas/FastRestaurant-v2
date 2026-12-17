<script setup>
const props = defineProps({
  modelValue: { type: Object, required: true },
  timeZone: { type: String, required: true },
  compact: Boolean,
})
const emit = defineEmits(['update:modelValue'])
const periods = [
  ['todos', 'Todo el periodo'], ['hoy', 'Hoy'], ['ayer', 'Ayer'],
  ['7dias', 'Últimos 7 días'], ['30dias', 'Últimos 30 días'],
  ['este-mes', 'Este mes'], ['mes-anterior', 'Mes anterior'],
  ['este-anio', 'Este año'], ['anio-anterior', 'Año anterior'],
  ['personalizado', 'Personalizado'],
]
const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('es-HN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, index, 1))))
const open = ref(false)
const trigger = ref(null)
const panel = ref(null)
const period = ref('todos')
const year = ref('')
const month = ref('')
const day = ref('')
const currentYear = ref(0)
const years = computed(() => Array.from({ length: 101 }, (_, index) => currentYear.value - index))
const days = computed(() => month.value ? new Date(Date.UTC(year.value, month.value, 0)).getUTCDate() : 0)
const label = computed(() => {
  const { periodo, anio, mes, dia } = props.modelValue
  if (periodo !== 'personalizado') return periods.find(([value]) => value === periodo)?.[1]
  if (!mes) return anio
  const name = months[Number(mes) - 1]
  return dia ? `${dia} de ${name} de ${anio}` : `${name} de ${anio}`
})

async function toggle() {
  if (open.value) return close()
  const [todayYear, todayMonth] = new Intl.DateTimeFormat('sv-SE', { timeZone: props.timeZone }).format(new Date()).split('-')
  const filter = props.modelValue
  currentYear.value = Number(todayYear)
  period.value = filter.periodo
  year.value = filter.anio ?? todayYear
  month.value = filter.periodo === 'personalizado' ? (filter.mes ?? '') : String(Number(todayMonth))
  day.value = filter.dia ?? ''
  open.value = true
  await nextTick()
  panel.value?.querySelector('[aria-pressed="true"]')?.focus()
}

function close() {
  open.value = false
  trigger.value?.focus()
}

function dismiss(event) {
  if (props.compact && event.relatedTarget?.closest('.android-select-menu')) return
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) open.value = false
}

function apply() {
  const filter = { periodo: period.value }
  if (period.value === 'personalizado') {
    filter.anio = year.value
    if (month.value) filter.mes = month.value
    if (day.value) filter.dia = day.value
  }
  emit('update:modelValue', filter)
  close()
}

function clear() {
  emit('update:modelValue', { periodo: 'todos' })
  if (open.value) close()
}
</script>

<template>
  <div class="date-filter" :class="{ 'date-filter-compact': compact }">
    <span v-if="!compact" class="date-label"><IconoAplicacion name="calendar" />Filtrar por fecha</span>
    <div class="date-control" @focusout="dismiss" @keydown.esc.stop.prevent="close">
      <button ref="trigger" type="button" class="date-trigger" :aria-expanded="open"
        :aria-controls="open ? 'history-date-panel' : undefined" :aria-label="compact ? 'Filtrar por fecha: ' + label : undefined" @click="toggle">
        <IconoAplicacion name="calendar" /><span>{{ compact && modelValue.periodo === 'todos' ? 'Filtrar por fecha' : label }}</span><IconoAplicacion name="chevron" />
      </button>
      <div v-if="open" id="history-date-panel" ref="panel" class="date-panel" role="group" aria-label="Periodo del historial">
        <div class="date-periods">
          <button v-for="[value, text] in periods" :key="value" type="button" :aria-pressed="period === value" @click="period = value">
            <IconoAplicacion name="calendar" />{{ text }}<IconoAplicacion v-if="period === value" name="check" class="date-check" />
          </button>
        </div>
        <div class="date-options">
          <div class="date-fields">
            <label>Año<select v-model="year" @change="period = 'personalizado'; day = ''">
              <option v-for="option in years" :key="option" :value="String(option)">{{ option }}</option>
            </select></label>
            <label>Mes<select v-model="month" @change="period = 'personalizado'; day = ''">
              <option value="">Todos los meses</option>
              <option v-for="(name, index) in months" :key="name" :value="String(index + 1)">{{ name }}</option>
            </select></label>
            <label>Día<select v-model="day" :disabled="!month" @change="period = 'personalizado'">
              <option value="">Todos los días</option>
              <option v-for="option in days" :key="option" :value="String(option)">{{ option }}</option>
            </select></label>
          </div>
          <div class="date-actions">
            <button type="button" class="date-secondary" @click="close">Cancelar</button>
            <button type="button" class="date-apply" @click="apply"><IconoAplicacion name="check" />Aplicar filtro</button>
          </div>
        </div>
      </div>
    </div>
    <button v-if="!compact || modelValue.periodo !== 'todos'" type="button" class="date-secondary date-clear" @click="clear"><IconoAplicacion name="refresh" />{{ compact ? 'Limpiar' : 'Limpiar filtros' }}</button>
  </div>
</template>

<style scoped>
.date-filter {
  width: min(100%, 633px);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px;
  margin-bottom: 12px;
  background: var(--account-header);
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 12px;
}
.date-label {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}
.date-filter svg {
  flex: none;
  width: 18px;
  height: 18px;
}
.date-label svg {
  color: var(--primary, #e60923);
  width: 24px;
  height: 24px;
}
.date-control {
  position: relative;
  flex: 1;
  min-width: 0;
  max-width: 245px;
}
.date-filter :where(button), .date-fields select {
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 8px;
  font: inherit;
  color: inherit;
}
.date-trigger, .date-fields select {
  background: var(--account-surface);
  width: 100%;
  min-height: 42px;
}
.date-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  text-align: left;
  font-weight: 700;
}
.date-trigger span {
  flex: 1;
}
.date-panel {
  position: absolute;
  z-index: 5;
  inset: calc(100% + 6px) auto auto 0;
  width: min(565px, calc(100vw - 32px));
  display: grid;
  grid-template-columns: minmax(145px, 34%) minmax(0, 1fr);
  gap: 12px;
  padding: 10px;
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 12px;
  background: var(--account-surface);
  box-shadow: 0 8px 24px #15254124;
}
.date-periods {
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 9px;
  padding: 4px;
}
.date-periods button {
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  width: 100%;
  min-height: 34px;
  padding: 5px 7px;
}
.date-periods button:hover, .date-periods button[aria-pressed="true"] {
  background: color-mix(in srgb, #e60923 11%, var(--account-surface));
}
.date-check {
  margin-left: auto;
  padding: 2px;
  border-radius: 50%;
  background: #d90820;
  color: white;
}
.date-options {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
}
.date-fields {
  display: grid;
  grid-template-columns: .85fr 1.15fr 1fr;
  gap: 6px;
  padding-top: 6px;
}
.date-fields label {
  min-width: 0;
  font-size: .85rem;
}
.date-fields select {
  margin-top: 4px;
  padding-inline: 5px;
}
.date-fields label:nth-child(2) select {
  text-transform: capitalize;
}
.date-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.date-secondary, .date-apply {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 42px;
  padding: 7px 12px;
}
.date-secondary {
  background: var(--account-header);
}
.date-filter .date-apply {
  background: #d90820;
  color: white;
}
.date-clear {
  flex: none;
  white-space: nowrap;
}
@media (max-width: 1100px) {
  .date-filter {
    position: relative;
    flex-wrap: wrap;
  }
  .date-label {
    flex-basis: 100%;
  }
  .date-control {
    position: static;
  }
  .date-panel {
    inset: calc(100% + 6px) 0 auto;
    width: min(565px, 100%);
  }
}
@media (max-width: 540px) {
  .date-filter {
    gap: 8px;
    padding: 10px;
  }
  .date-panel {
    grid-template-columns: 1fr;
  }
  .date-periods {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .date-periods button {
    min-height: 44px;
  }
}
.date-filter-compact {
  width: 100%;
  gap: 6px;
  padding: 0;
  margin-bottom: 8px;
  border: 0;
  background: transparent;
}
.date-filter-compact .date-control {
  max-width: none;
}
.date-filter-compact :is(.date-trigger,.date-clear) {
  min-height: 44px;
  padding: 5px 8px;
}
.date-filter-compact .date-trigger {
  gap: 6px;
  font-size: .875rem;
}
.date-filter-compact .date-clear {
  font-size: .8125rem;
}
</style>
