// El estado reactivo es una copia de lectura; PostgreSQL confirma todas las escrituras.
/* Este archivo reúne el funcionamiento de use menú catalog. */
export function useMenuCatalog(){
 const {session}=useAuth()
 const menu=useState('order-preview-menu',()=>[])
 const catalogOwner=useState('menu-catalog-owner',()=>null)
 const catalogError=useState('menu-catalog-error',()=>''),catalogPending=useState('menu-catalog-pending',()=>false)
 const owner=computed(()=>session.value?JSON.stringify([session.value.empresa,session.value.sucursal.nombre,session.value.usuario.identificador]):null)
 const sequence=useState('menu-catalog-sequence',()=>0)
 async function loadMenu(){
  const scope=owner.value,token=++sequence.value
  if(!scope){menu.value=[];return}
  catalogPending.value=true;catalogError.value=''
  try{
   const result=await $fetch('/api/menu')
   if(scope===owner.value&&token===sequence.value){menu.value=result.products;catalogOwner.value=scope}
  }catch(e){if(scope===owner.value&&token===sequence.value)catalogError.value=e.data?.message||'No se pudo cargar el menú desde la base de datos. Reintenta.'}
  finally{if(token===sequence.value)catalogPending.value=false}
 }
 async function persistProduct(product){
  const scope=owner.value
  if(!scope)throw Error('Inicia sesión antes de guardar.')
  ++sequence.value
  const result=await $fetch(`/api/menu/productos/${encodeURIComponent(product.id)}`,{method:'PUT',headers:{'X-FastRestaurant-Request':'1'},body:{...product,version:product.version??null}})
  if(scope!==owner.value)throw Error('La sesión cambió. Vuelve a consultar el menú.')
  ++sequence.value;catalogPending.value=false
  menu.value=result.products;catalogOwner.value=scope
  return result
 }
 watch(owner,value=>{if(catalogOwner.value!==value){menu.value=[];catalogOwner.value=value;catalogError.value=''}if(import.meta.client&&value)void loadMenu()},{immediate:true})
 return {menu,loadMenu,persistProduct,catalogError,catalogPending}
}
