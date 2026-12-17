<script setup>
/* Este archivo reúne el funcionamiento de calendario vencimiento. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props = defineProps({
  min: { type: String, default: '' },
  max: { type: String, default: '' },
  label: { type: String, default: 'Vencimiento' },
  required: Boolean,
  permiteFechasPasadas: Boolean,
  hastaHoy: Boolean,
  zonaHoraria: { type: String, default: 'America/Tegucigalpa' },
  ocultarTextoVacio: Boolean,
  textoVacio: String,
  invalid: Boolean,
  describedBy: String,
})
const emit = defineEmits(['opening'])
const fecha = defineModel({ type: String, default: '' })
const hora = defineModel('hora', { type: String })
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const incluyeHora = computed(() => hora.value !== undefined)
const fechaPendiente = ref('')
const horas = ref('')
const minutos = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const periodo = ref('AM')
const dosDigitos = valor => String(valor).padStart(2, '0')
const horasValidas = computed(() => /^(?:[01]?\d|2[0-3])$/.test(horas.value))
const minutosValidos = computed(() => /^[0-5]?\d$/.test(minutos.value))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const horaValida = computed(() => horasValidas.value && minutosValidos.value)

function normalizarHoras() {
  if (!horasValidas.value) return
  const valor = Number(horas.value)
  if (valor === 0) periodo.value = 'AM'
  else if (valor > 12) periodo.value = 'PM'
  horas.value = dosDigitos(valor % 12 || 12)
}

function normalizarMinutos() {
  if (minutosValidos.value) minutos.value = dosDigitos(minutos.value)
}

const valorVisible = computed(() => {
  if (!fecha.value) return props.textoVacio || (incluyeHora.value ? 'Seleccionar fecha y hora' : 'Seleccionar fecha')
  const fechaVisible = fecha.value.split('-').reverse().join('/')
  return hora.value ? fechaVisible + ' · ' + hora.value : fechaVisible
})
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const dialogo = ref(null)
const mes = ref(null)
const hoy = ref(props.min)
const tituloId = useId()
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const fechaMinima = computed(() => !props.permiteFechasPasadas && !props.max && hoy.value > props.min ? hoy.value : props.min)
const fechaMaxima = computed(() => props.hastaHoy && (!props.max || hoy.value < props.max) ? hoy.value : props.max)
const formatoMes = new Intl.DateTimeFormat('es-HN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatoDia = new Intl.DateTimeFormat('es-HN', { dateStyle: 'full', timeZone: 'UTC' })
const diasSemana = ['D', 'L', 'M', 'M', 'J', 'V', 'S']

/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const mesVisible = computed(() => mes.value?.toISOString().slice(0, 7))
const fechaInicial = computed(() => {
  if (fecha.value && !fueraDeRango(fecha.value)) return fecha.value
  if (props.permiteFechasPasadas) return fechaEnRango(hoy.value)
  return fechaMaxima.value || fechaMinima.value
})

function fueraDeRango(valor) {
  return valor < fechaMinima.value || Boolean(fechaMaxima.value && valor > fechaMaxima.value)
}

function fechaEnRango(valor) {
  if (valor < fechaMinima.value) return fechaMinima.value
  if (fechaMaxima.value && valor > fechaMaxima.value) return fechaMaxima.value
  return valor
}

function volverAlMesActual() {
  const valor = fechaEnRango(hoy.value)
  mes.value = new Date(valor.slice(0, 7) + '-01T00:00:00Z')
}

async function abrir() {
  emit('opening')
  await nextTick()
  hoy.value = new Intl.DateTimeFormat('sv-SE', { timeZone: props.zonaHoraria }).format(new Date())
  mes.value = new Date(fechaInicial.value.slice(0, 7) + '-01T00:00:00Z')
  fechaPendiente.value = fechaInicial.value
  const [horaInicial, minutoInicial = '00'] = (hora.value || '00:00').split(':')
  horas.value = dosDigitos(Number(horaInicial) % 12 || 12)
  periodo.value = Number(horaInicial) >= 12 ? 'PM' : 'AM'
  minutos.value = minutoInicial
  await nextTick()
  if (dialogo.value && !dialogo.value.open) dialogo.value.showModal()
}

function moverMes(paso) {
  const siguiente = new Date(mes.value)
  siguiente.setUTCMonth(siguiente.getUTCMonth() + paso)
  mes.value = siguiente
}

/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const dias = computed(() => {
  if (!mes.value) return []
  const fin = new Date(mes.value)
  fin.setUTCMonth(fin.getUTCMonth() + 1, 0)
  return Array.from({ length: 42 }, (_, indice) => {
    const dia = new Date(mes.value)
    dia.setUTCDate(indice - mes.value.getUTCDay() + 1)
    const iso = dia.toISOString().slice(0, 10)
    return { iso, dia, fueraDelMes: dia < mes.value || dia > fin }
  })
})

function seleccionar(valor) {
  if (valor && fueraDeRango(valor)) return
  if (incluyeHora.value) {
    fechaPendiente.value = valor
    return
  }
  fecha.value = valor
  dialogo.value.close()
}
function manejarEnterHora(evento) {
  if (evento.target.tagName !== 'INPUT') return
  evento.preventDefault()
  aplicarFechaYHora()
}

function aplicarFechaYHora() {
  if (!horaValida.value || fueraDeRango(fechaPendiente.value)) return
  normalizarHoras()
  normalizarMinutos()
  fecha.value = fechaPendiente.value
  const hora24 = Number(horas.value) % 12 + (periodo.value === 'PM' ? 12 : 0)
  hora.value = dosDigitos(hora24) + ':' + dosDigitos(minutos.value)
  dialogo.value.close()
}
</script>

<template>
  <div class="calendario-campo">
    <span>{{ label }}{{ required ? ' *' : '' }}</span>
    <button type="button" class="calendario-entrada" aria-haspopup="dialog"
      :aria-label="label + ': ' + valorVisible"
      :aria-invalid="invalid || undefined" :aria-describedby="describedBy"
      @click="abrir">
      <span v-if="fecha || !ocultarTextoVacio">{{ valorVisible }}</span>
      <IconoAplicacion name="calendar" class="calendario-icono" aria-hidden="true" />
    </button>
    <slot />
    <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
    <dialog ref="dialogo" class="calendario-dialogo" :aria-labelledby="tituloId">
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="mes">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header>
          <h4 :id="tituloId" aria-live="polite">{{ formatoMes.format(mes) }}</h4>
          <div class="calendario-navegacion" role="group" aria-label="Navegación del calendario">
            <button type="button" aria-label="Mes anterior" :disabled="mesVisible <= fechaMinima.slice(0, 7)" @click="moverMes(-1)">‹</button>
            <button type="button" class="calendario-hoy" title="Volver al mes actual" @click="volverAlMesActual">Hoy</button>
            <button type="button" aria-label="Mes siguiente" :disabled="mesVisible >= (fechaMaxima ? fechaMaxima.slice(0, 7) : '9999-12')" @click="moverMes(1)">›</button>
          </div>
        </header>
        <div class="calendario-cuadricula">
          <span v-for="(dia, indice) in diasSemana" :key="indice" aria-hidden="true">{{ dia }}</span>
          <button v-for="dia in dias" :key="dia.dia.toISOString()" type="button"
            :aria-label="formatoDia.format(dia.dia)" :aria-pressed="dia.iso === (incluyeHora ? fechaPendiente : fecha)"
            :aria-current="dia.iso === hoy ? 'date' : undefined" :class="{ 'dia-actual': dia.iso===hoy }" :disabled="dia.fueraDelMes || fueraDeRango(dia.iso)"
            @click="seleccionar(dia.iso)">{{ dia.dia.getUTCDate() }}</button>
        </div>
        <fieldset v-if="incluyeHora" class="calendario-hora" @change.stop @keydown.enter="manejarEnterHora">
          <legend>Hora de recepción</legend>
          <div class="calendario-control-hora">
            <!-- Campo «Horas». Recibe el dato que se usa en esta sección. -->
            <input v-inventory-number v-model="horas" class="calendario-numero" type="text" inputmode="numeric" maxlength="2"
              aria-label="Horas" :aria-invalid="!horasValidas" @blur="normalizarHoras" />
            <span aria-hidden="true">:</span>
            <!-- Campo «Minutos». Recibe el dato que se usa en esta sección. -->
            <input v-inventory-number v-model="minutos" class="calendario-numero" type="text" inputmode="numeric" maxlength="2"
              aria-label="Minutos" :aria-invalid="!minutosValidos" @blur="normalizarMinutos" />
            <div class="calendario-periodos" role="group" aria-label="Periodo de la hora">
              <button v-for="opcion in ['AM', 'PM']" :key="opcion" type="button"
                :aria-pressed="periodo === opcion" @click="periodo = opcion">{{ opcion }}</button>
            </div>
          </div>
          <small v-if="!horaValida" class="calendario-hora-error" role="status">
            Escribe una hora de 00 a 23 y minutos de 00 a 59.
          </small>
        </fieldset>
        <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
        <footer>
          <!-- Botón «Borrar». Permite usar esta acción con el ratón o el teclado. -->
          <button v-if="fecha && (!max || permiteFechasPasadas) && !incluyeHora" type="button" @click="seleccionar('')">Borrar</button>
          <button type="button" @click="dialogo.close()">{{ incluyeHora ? 'Cancelar' : 'Cerrar' }}</button>
          <!-- Botón «Aceptar». Permite usar esta acción con el ratón o el teclado. -->
          <button v-if="incluyeHora" type="button" :disabled="!horaValida" @click="aplicarFechaYHora">Aceptar</button>
        </footer>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con calendario-campo. */
.calendario-campo {
  display: grid;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
}
.calendario-campo .calendario-entrada {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid #667085;
  border-radius: 12px;
  background: var(--entry-control,transparent);
  color: inherit;
  font: inherit;
  text-align: start;
}
.calendario-entrada svg {
  width: 18px;
  height: 18px;
  flex: none;
}
/* Ajusta el tamaño y el espacio de los elementos que coinciden con calendario-icono. */
.calendario-icono {
  margin-inline-start: auto;
}
.calendario-dialogo {
  --calendario-fondo: #fff;
  --calendario-texto: #172643;
  --calendario-suave: #edf2f9;
  --calendario-borde: #dbe3ef;
  --calendario-muted: #5b6d88;
  --calendario-acento: #215ba5;
  box-sizing: border-box;
  width: min(380px, calc(100% - 20px));
  max-height: calc(100dvh - 24px);
  padding: clamp(10px, 3vw, 18px);
  border: 1px solid var(--calendario-borde);
  border-radius: 16px;
  color: var(--calendario-texto);
  background: var(--calendario-fondo);
  box-shadow: 0 20px 55px #101f3d40;
  overflow: auto;
}
html[data-theme="dark"] .calendario-dialogo {
  --calendario-fondo: #22222d;
  --calendario-texto: #e8eefb;
  --calendario-suave: #30394b;
  --calendario-borde: #46536a;
  --calendario-muted: #b1bed4;
  --calendario-acento: #a5caff;
}
.calendario-dialogo::backdrop {
  background: #101c36a6;
  backdrop-filter: blur(2px);
}
.calendario-dialogo header, .calendario-dialogo footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.calendario-dialogo header {
  margin-bottom: 12px;
}
.calendario-dialogo h4 {
  flex: 1;
  margin: 0;
  font-size: 18px;
  min-width: max-content;
}
.calendario-dialogo h4::first-letter {
  text-transform: uppercase;
}
.calendario-navegacion {
  display: flex;
  gap: 4px;
  margin-inline-start: auto;
}
.calendario-cuadricula {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
  text-align: center;
}
.calendario-cuadricula span {
  padding: 6px 0;
  color: var(--calendario-muted);
  background: var(--calendario-suave);
  border-radius: 5px;
  font-size: 12px;
}
.calendario-dialogo button {
  min-width: 0;
  min-height: 44px;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.calendario-dialogo .calendario-navegacion button {
  min-width: 44px;
  border-color: var(--calendario-borde);
  font-size: 20px;
}
.calendario-dialogo .calendario-navegacion .calendario-hoy {
  color: var(--calendario-acento);
  font-size: 13px;
}
.calendario-dialogo button:not(:disabled):hover {
  background: var(--calendario-suave);
}
.calendario-dialogo button:disabled {
  color: var(--calendario-muted);
  opacity: .65;
  cursor: default;
}
.calendario-dialogo button:focus-visible {
  outline: 2px solid var(--calendario-acento);
  outline-offset: -2px;
}
.calendario-dialogo button.dia-actual {
  border-color: var(--calendario-acento);
}
.calendario-dialogo button[aria-pressed=true] {
  background: #b8122a;
  color: #fff;
}
.calendario-dialogo button[aria-pressed=true]:not(:disabled):hover {
  background: #a41126;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de los elementos que coinciden con calendario-hora. */
.calendario-hora{
  min-width:0;
  border:0;
  padding:8px 0 0;
  margin:12px 0 0;
}
.calendario-control-hora{
  display:flex;
  align-items:center;
  justify-content:center;
  gap:6px;
}
.calendario-hora{
  --hora-fondo:#e5dfed;
  --hora-texto:#29213a;
  --hora-foco:#ddd0f6;
  --hora-texto-foco:#332063;
  --hora-periodo:#efc5f1;
}
html[data-theme="dark"] .calendario-hora{
  --hora-fondo:#332d44;
  --hora-texto:#f0eafa;
  --hora-foco:#50406e;
  --hora-texto-foco:#f0eafa;
  --hora-periodo:#624269;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de los elementos que coinciden con calendario-dialogo. */
.calendario-dialogo .calendario-control-hora .calendario-numero{
  box-sizing:border-box;
  flex:0 1 56px;
  width:56px;
  min-width:0;
  min-height:44px;
  padding:4px 0;
  border:1px solid transparent;
  border-radius:8px;
  text-align:center;
  font:inherit;
  font-size:24px;
  font-weight:500;
  font-variant-numeric:tabular-nums;
  background:var(--hora-fondo);
  color:var(--hora-texto);
}
.calendario-dialogo .calendario-control-hora .calendario-numero:focus{
  background:var(--hora-foco);
  color:var(--hora-texto-foco);
}
.calendario-control-hora > span {
  font-size: 20px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de los elementos que coinciden con calendario-periodos. */
.calendario-periodos{
  display:grid;
  flex:none;
  min-width:48px;
  margin-inline-start:4px;
  border:1px solid var(--entry-lines,#667085);
  border-radius:8px;
  overflow:hidden;
}
.calendario-dialogo .calendario-periodos button{
  min-height:32px;
  border-radius:0;
  padding-inline:6px;
  font-size:13px;
}
.calendario-periodos button + button {
  border-top: 1px solid var(--entry-lines,#667085);
}
/* Ajusta los colores y bordes de los elementos que coinciden con calendario-dialogo. */
.calendario-dialogo .calendario-periodos button[aria-pressed=true]{
  background:var(--hora-periodo);
  color:var(--hora-texto);
}
.calendario-hora-error{
  display:block;
  margin-top:6px;
}
.calendario-dialogo footer {
  justify-content: flex-end;
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--calendario-borde);
}
.calendario-dialogo footer button {
  padding-inline: 12px;
  border-color: var(--calendario-borde);
}
</style>
