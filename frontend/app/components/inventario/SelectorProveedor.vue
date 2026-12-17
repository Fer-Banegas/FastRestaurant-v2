<script setup>
/* Este archivo reúne el funcionamiento de selector proveedor. */
import {inventoryDropdownPlacement,dropdownViewport} from '~/utils/inventoryDropdownPlacement.js'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({modelValue:{type:String,default:''},options:{type:Array,default:()=>[]},label:{type:String,required:true},disabled:Boolean,wrapValue:Boolean,anchored:Boolean,errorMessage:{type:String,default:''},direction:{type:String,default:'down'}})
const emit=defineEmits(['update:modelValue','select'])
const input=ref(null),opened=ref(false),search=ref(''),highlight=ref(-1),host=ref(null),menu=ref(null),menuStyle=ref({})
const id=useId(),listId=`supplier-${id}`
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const filtered=computed(()=>{const query=search.value.trim().toLocaleLowerCase();return props.options.filter(p=>!query||`${p.nombre} ${p.codigo||''}`.toLocaleLowerCase().includes(query))})
function position(){
 if(!input.value)return
 if(props.anchored){menuStyle.value=inventoryDropdownPlacement(input.value.parentElement.getBoundingClientRect(),dropdownViewport(),menu.value?.scrollHeight||320);return}
 const field=input.value.getBoundingClientRect(),wrapper=input.value.parentElement.getBoundingClientRect(),r={left:field.left,top:field.top,bottom:Math.max(field.bottom,wrapper.bottom),width:wrapper.width},v=window.visualViewport,top=v?.offsetTop||0,bottom=top+(v?.height||innerHeight)
 const below=bottom-r.bottom-8,above=r.top-top-8,up=props.direction!=='down'&&below<160&&above>below,height=Math.max(0,Math.min(260,up?above:below))
 const width = Math.min(Math.max(props.wrapValue ? 300 : 280, r.width), innerWidth - 16)
 menuStyle.value={position:'fixed',left:Math.max(8,Math.min(r.left,innerWidth-width-8))+'px',top:(up?r.top-height:r.bottom+4)+'px',width:width+'px',maxHeight:height+'px'}
 if (props.wrapValue) {
  menuStyle.value['--supplier-option-font-size'] = getComputedStyle(input.value).fontSize
 }
}
function open(){if(props.disabled)return;if(!props.anchored&&props.direction==='down'&&input.value.getBoundingClientRect().bottom>(window.visualViewport?.height||innerHeight)+(window.visualViewport?.offsetTop||0)-180)input.value.scrollIntoView({block:'center',behavior:'instant'});host.value=input.value.closest('dialog')||document.body;search.value='';highlight.value=-1;opened.value=true;position();nextTick(()=>{if(opened.value){if(!props.anchored)menu.value?.showPopover?.();position()}})}
function close(){if(!props.anchored)menu.value?.hidePopover?.();opened.value=false;highlight.value=-1}
function choose(p){emit('update:modelValue',p.nombre);emit('select',p);close();input.value?.focus({preventScroll:true})}
function change(event){emit('update:modelValue',event.target.value);if(!opened.value)open();search.value=event.target.value;highlight.value=-1}
/* Prepara los datos de clave que usa esta operación. */
function key(event){
 if(event.key==='Escape'){close();event.preventDefault()}
 if(event.key==='Tab')close()
 if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();if(!opened.value)open();const n=filtered.value.length;if(n)highlight.value=(highlight.value+(event.key==='ArrowDown'?1:-1)+n)%n;nextTick(()=>document.getElementById(`${listId}-${highlight.value}`)?.scrollIntoView({block:'nearest'}))}
 if(event.key==='Enter'&&opened.value){event.preventDefault();const p=filtered.value[highlight.value>=0?highlight.value:0];if(p)choose(p)}
}
function blur(event){if(!event.relatedTarget?.closest?.(`[data-supplier-menu="${id}"]`))close()}
function outside(event){if(event.target===input.value||event.target.closest?.(`[data-supplier-menu="${id}"]`))return;close()}
function scrolled(event){if(event.target.closest?.(`[data-supplier-menu="${id}"]`))return;if(opened.value&&props.direction==='down')position();else close()}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>props.disabled,value=>{if(value)close()})
watch(filtered,()=>{if(opened.value)nextTick(position)})
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{document.addEventListener('pointerdown',outside);window.addEventListener('scroll',scrolled,true);window.addEventListener('resize',close);window.visualViewport?.addEventListener('resize',position)})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('scroll',scrolled,true);window.removeEventListener('resize',close);window.visualViewport?.removeEventListener('resize',position)})
</script>
<template>
 <span class="supplier-combobox" :class="{ 'supplier-wrap-value': wrapValue && modelValue, 'is-open': opened }">
  <input ref="input" :value="modelValue" :disabled="disabled" :aria-label="label" role="combobox" aria-autocomplete="list" :aria-expanded="opened" :aria-controls="opened?listId:undefined" :aria-activedescendant="opened&&highlight>=0?`${listId}-${highlight}`:undefined" autocomplete="off" maxlength="120" placeholder="Seleccionar proveedor…" @click="open" @input="change" @keydown="key" @blur="blur" />
  <span v-if="wrapValue && modelValue" class="supplier-value" aria-hidden="true">{{ modelValue }}</span>
  <small v-if="errorMessage" role="alert" class="supplier-validation-tip">{{ errorMessage }}</small>
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
 <!-- Coloca visualmente este bloque en otro lugar de la página, manteniendo sus datos y eventos. -->
 <Teleport v-if="opened&&host" :to="host" :disabled="anchored"><div ref="menu" :popover="anchored ? undefined : 'manual'" :id="listId" :data-supplier-menu="id" role="listbox" :aria-label="label" :style="menuStyle" class="supplier-options"><button v-for="(p,index) in filtered" :id="`${listId}-${index}`" :key="p.id||p.codigo||p.nombre" type="button" role="option" :aria-selected="p.nombre===modelValue" :class="{'is-highlighted':index===highlight}" @pointerdown.prevent @click="choose(p)"><strong :title="p.nombre">{{ p.nombre }}</strong><small>{{ p.codigo }}</small></button><p v-if="!filtered.length" role="status">No hay proveedores coincidentes.</p></div></Teleport>
 </span>
</template>
<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor». */
.supplier-combobox {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
}.supplier-combobox input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 36px;
  padding: 8px 28px 8px 10px!important;
  border: 1px solid var(--entry-lines,#d8e0eb);
  border-radius: 7px;
  background: var(--entry-control,#fff);
  color: var(--entry-ink,#26364e);
  font: inherit;
  text-align: left!important;
}.supplier-combobox input:focus {
  outline: 2px solid #ed142c88;
  outline-offset: 1px;
}.supplier-combobox svg {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 14px;
  height: 14px;
  pointer-events: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
}.supplier-combobox:has(input:disabled) {
  opacity: .8;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «proveedor · opciones». */
.supplier-options {
  margin: 0;
  inset: auto;
  box-sizing: border-box;
  z-index: 100;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid #d8e0eb;
  border-radius: 10px;
  background: #fff;
  color: #26364e;
  box-shadow: 0 8px 24px #0003;
  padding: 4px;
}.supplier-options button {
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 9px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}.supplier-options strong {
  display: block;
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}.supplier-options small {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  opacity: .7;
}.supplier-options button:hover,.supplier-options .is-highlighted,.supplier-options button[aria-selected=true] {
  background: #ed142c12;
}.supplier-options p {
  padding: 10px;
  font-size: 13px;
}
:global(html[data-theme="dark"] .supplier-options) {
  background: #252b39;
  color: #edf1f9;
  border-color: #536078;
  color-scheme: dark;
}
:global(html[data-theme="dark"] .supplier-options small) {
  color: #bac6d9;
  opacity: 1;
}
/* Ajusta los colores y bordes de «proveedor · opciones». */
:global(html[data-theme="dark"] .supplier-options button:is(:hover,:focus-visible,[aria-selected="true"],.is-highlighted)) {
  background: #34445e;
  color: #fff;
}

.supplier-wrap-value {
  display: grid;
  box-sizing: border-box;
  min-height: var(--entry-field-height, 40px);
  border: 1px solid var(--entry-lines, #d8e0eb);
  border-radius: 7px;
  background: var(--entry-control, #fff);
  color: var(--entry-ink, #26364e);
}
.supplier-options strong {
  font-size: max(15px, var(--supplier-option-font-size, 15px));
  white-space: normal;
  overflow-wrap: anywhere;
}
.supplier-options small {
  font-size: 13px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · valor». */
.supplier-wrap-value > input {
  position: absolute;
  inset: 0;
  height: 100% !important;
  min-height: 0;
  border-width: 0;
}
.supplier-wrap-value:focus-within {
  outline: 2px solid #ed142c88;
  outline-offset: 1px;
}
.supplier-wrap-value > input:focus {
  outline: none;
}
/* Ajusta el tamaño y el espacio de «proveedor». */
.supplier-combobox > input,
.supplier-value {
  font-size: var(--entry-supplier-font-size, inherit);
}
.supplier-value {
  z-index: 1;
  align-self: center;
  min-width: 0;
  padding: 4px 21px 4px 6px;
  line-height: 1.3;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  pointer-events: none;
}
.supplier-wrap-value.is-open .supplier-value {
  visibility: hidden;
}
.supplier-wrap-value:not(.is-open) > input {
  opacity: 0;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «proveedor». */
.supplier-validation-tip {
  position: absolute;
  bottom: calc(100% + 7px);
  left: calc(100% - 12px);
  right: auto;
  z-index: 45;
  width: max-content;
  max-width: min(210px,70vw);
  padding: 6px 8px;
  border: 1px solid #e6848f;
  border-radius: 7px;
  background: var(--entry-control,#fff);
  color: var(--entry-ink,#26364e);
  box-shadow: 0 4px 14px #0002;
  font-size: 12px;
  line-height: 1.3;
  text-align: left;
  white-space: normal;
  pointer-events: none;
}
</style>
