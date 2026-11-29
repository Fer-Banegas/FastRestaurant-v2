/* Este archivo reúne la sesión compartida y las acciones de entrada y salida. */
import {clearInventoryDrafts} from '~/utils/inventoryDraftStore'
/* Prepara los datos de autenticación que usa esta operación. */
export function useAuth() {
  const session=useState('auth-session',()=>null)
  const previewCart=useState('order-preview')
  const inventoryPreview=useState('inventory-preview')
  async function refresh(){
    try { session.value=await $fetch('/api/auth/me'); return session.value }
    catch(error){session.value=null;throw error}
  }
  async function login(body){
    await $fetch('/api/auth/login',{method:'POST',body,headers:{'X-FastRestaurant-Request':'1'}})
    return await refresh()
  }
  async function logout(){
    try{await $fetch('/api/auth/logout',{method:'POST',body:{},headers:{'X-FastRestaurant-Request':'1'}})}
    catch(error){if(error.statusCode!==401)throw error}
    if(import.meta.client){try{clearInventoryDrafts(localStorage)}catch{/* Almacenamiento bloqueado por el navegador. */}}
    session.value=null
    if(previewCart.value)previewCart.value={owner:null,lines:[],nextId:1}
    if(import.meta.client)for(const product of inventoryPreview.value?.products??[])if(product.imageUrl?.startsWith('blob:'))URL.revokeObjectURL(product.imageUrl)
    if(inventoryPreview.value)inventoryPreview.value={owner:null,products:[],rows:[],nextId:1,result:null,recordDate:''}
    await navigateTo('/login')
  }
  return {session,refresh,login,logout}
}
