<script setup>
/* Este archivo reúne el funcionamiento de foto adjunta platillo. */
import SelectorArchivoAdjunto from '../comunes/SelectorArchivoAdjunto.vue'
import {heicPreview} from '~/utils/heicPreview.client'
const photo=defineModel({default:null})
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({disabled:Boolean})
const emit=defineEmits(['busy'])
const input=ref(null),busy=ref(false),error=ref(''),imageRatio=ref(0)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>photo.value?.src,()=>{imageRatio.value=0})
/* Prepara los datos de imagen que usa esta operación. */
function imageLoaded(event){const image=event.target;imageRatio.value=image.naturalHeight?image.naturalWidth/image.naturalHeight:0}
let version=0
/* Lee los datos que corresponden a datos. */
function readData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
async function selectPhoto(event){
 const file=event.target.files?.[0];event.target.value='';if(!file||props.disabled)return
 const current=++version;error.value=''
 if(file.size>7*1024*1024||!(/\.(jpe?g|png|heic|heif)$/i.test(file.name))){error.value='Selecciona una fotografía JPG, PNG o HEIC de hasta 7 MB.';return}
 busy.value=true;emit('busy',true)
 let url
 try{
  const heic=/\.(heic|heif)$/i.test(file.name)
  const blob=heic?await heicPreview({datos:await readData(file)}):file
  url=URL.createObjectURL(blob)
  const image=new Image()
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url})
  if(!image.naturalWidth||!image.naturalHeight)throw Error('invalid image')
  const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight))
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height)
  const src=canvas.toDataURL('image/jpeg',.85)
  if(src.length>4194400)throw Error('size')
  if(current===version)photo.value={name:file.name.replace(/\.[^.]+$/,'').slice(0,150)+'.jpg',src}
 }catch{if(current===version)error.value='No se pudo preparar la fotografía. Prueba con otra imagen; la foto anterior se conserva.'}
 finally{if(url)URL.revokeObjectURL(url);if(current===version){busy.value=false;emit('busy',false)}}
}
function removePhoto(){version++;photo.value=null;error.value='';busy.value=false;emit('busy',false)}
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{version++;emit('busy',false)})
</script>
<template>
 <!-- Agrupa la parte de la pantalla llamada «Fotografía opcional». -->
 <section class="dish-photo-attachment" aria-label="Fotografía opcional">
  <label class="dish-photo-label">
   <span class="dish-photo-heading">
    <IconoAplicacion name="camera" aria-hidden="true" />
    <span><strong>Adjuntar fotografía (opcional)</strong><small>JPG, PNG, HEIC/HEIF · Máx. 7 MB</small></span>
   </span>
   <!-- Usa el componente SelectorArchivoAdjunto para el funcionamiento de foto adjunta platillo. -->
   <SelectorArchivoAdjunto :file-name="photo?.name || ''" :disabled="disabled||busy">
    <!-- Campo «Seleccionar fotografía del platillo». Recibe el dato que se usa en esta sección. -->
    <input ref="input" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" :disabled="disabled||busy" :title="photo?.name || 'Seleccionar fotografía del platillo'" aria-label="Seleccionar fotografía del platillo" @change="selectPhoto">
   </SelectorArchivoAdjunto>
  </label>
  <figure v-if="photo" :class="{'is-portrait':imageRatio>0&&imageRatio<1}" :style="{'--photo-ratio':imageRatio}">
   <img :src="photo.src" alt="Vista previa de la fotografía adjunta" @load="imageLoaded">
   <!-- Botón «Quitar adjunto». Permite usar esta acción con el ratón o el teclado. -->
   <button type="button" class="secondary-button" :disabled="disabled" @click="removePhoto">Quitar adjunto</button>
  </figure>
  <p v-if="busy" role="status">Preparando la vista previa…</p>
  <p v-if="error" role="alert">{{ error }}</p>
 </section>
</template>
<style scoped>
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «adjunto». */
.dish-photo-attachment{display:grid;gap:12px;min-width:0;color:var(--menu-field-ink,#24344b)}
.dish-photo-label{display:grid;gap:10px;min-width:0}
.dish-photo-heading{display:flex;align-items:flex-start;gap:6px}
.dish-photo-heading svg{width:18px;height:18px;color:var(--menu-field-muted,#6b7890)}
.dish-photo-label strong{display:block;font-size:inherit}
.dish-photo-label small{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--menu-field-muted,#6b7890)}
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con figure. */
figure{margin:0;display:grid;gap:8px;min-width:0;width:100%;justify-self:start;--portrait-preview-height:clamp(220px,45dvh,360px)}
figure.is-portrait{width:min(100%,calc(var(--portrait-preview-height)*var(--photo-ratio)))}
figure img{display:block;width:100%;height:auto;box-sizing:border-box;object-fit:contain;border:1px solid var(--menu-field-border,#bfc9da);border-radius:8px}
figure button{width:100%;min-height:44px;padding:10px;border-radius:8px;font:inherit;white-space:normal;cursor:pointer}
figure button:focus-visible{outline:2px solid #6fa7ff;outline-offset:3px}
p{margin:0;font-size:14px}p[role=alert]{color:#df2341}
</style>
