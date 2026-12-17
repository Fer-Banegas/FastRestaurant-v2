/* Este archivo reúne el funcionamiento de use pedido vista previa. */
import {compositionPricing} from '~/utils/orderCompositionPricing.js'
import { emptyOrderDetails } from '~/data/orderFlowPreview'
/* Prepara los datos de pedido, vista previa que usa esta operación. */
export function useOrderPreview() {
  const {session}=useAuth()
  const fresh=owner=>({owner,lines:[],products:[],nextId:1,channel:'local',step:1,details:emptyOrderDetails(),accountId:null})
  const state=useState('order-preview',()=>fresh(null))
  const owner=computed(()=>session.value?`${session.value.empresa}:${session.value.sucursal.nombre}:${session.value.usuario.identificador}`:null)
  watch(owner,value=>{
    if(state.value.owner!==value)state.value=fresh(value)
    else if(!state.value.details)Object.assign(state.value,{channel:'local',step:1,details:emptyOrderDetails()})
  },{immediate:true})
  const {menu,catalogError:menuError,catalogPending:menuPending,loadMenu}=useMenuCatalog()
  const productFor = id => menu.value.find(product => product.id === id) ?? state.value.products?.find(product=>product.id===id)
  const lines=computed(()=>state.value.lines)
  const total=computed(()=>lines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
  const count=computed(()=>lines.value.reduce((sum,line)=>sum+line.quantity,0))
  function configure(productId,quantity,optionIds,notes,id=null,unitIndex=null,composition=null,saleExtras=null){
    const product=productFor(productId)
    if(!owner.value||!product||!Number.isInteger(quantity)||quantity<1||quantity>99||notes.length>200)return false
    if (product.active === false && id === null) return false
    if(composition!==null&&(!Array.isArray(composition)||composition.length>60||composition.some(i=>!i.supplyId||!i.name||!Number.isSafeInteger(i.portions)||i.portions<1||i.portions>100000)||new Set(composition.map(i=>i.supplyId)).size!==composition.length))return false
    if(composition?.length===0 && product.ingredients?.length)return false
    const pricing=compositionPricing(product,composition,saleExtras??menu.value)
    if(!pricing.valid)return false
    const options=product.options.filter(o=>optionIds.includes(o.id))
    const line={id:id ?? state.value.nextId++,productId:product.id,quantity,optionIds:options.map(o=>o.id),notes:notes.trim(),composition:composition?.map(i=>({supplyId:i.supplyId,name:i.name,portions:i.portions,...(i.replaces?.length?{replaces:i.replaces.map(origin=>({...origin}))}:{})}))??null,basePrice:product.price,unitPrice:pricing.price+options.reduce((sum,o)=>sum+o.price,0)}
    if (id !== null) return replaceLine(id, unitIndex, line)
    else state.value.lines.push(line)
    return true
  }
  function replaceLine(id, unitIndex, replacement) {
    const index = state.value.lines.findIndex(line => line.id === id)
    if (index < 0) return false
    const original = state.value.lines[index]
    const next = replacement ? [replacement] : []
    if (unitIndex !== null) {
      if (!Number.isInteger(unitIndex) || unitIndex < 0 || unitIndex >= original.quantity) return false
      const remainingAfter = original.quantity - unitIndex - 1
      // Keep the other units' original price and instructions.
      if (unitIndex > 0) next.unshift({ ...original, id: state.value.nextId++, quantity: unitIndex })
      if (remainingAfter > 0) next.push({ ...original, id: state.value.nextId++, quantity: remainingAfter })
    }
    state.value.lines.splice(index, 1, ...next)
    return true
  }
  function configureBatch(selections) {
    if (!selections.length || lines.value.length + selections.length > 100) return false
    const previousLength = lines.value.length
    const previousId = state.value.nextId
    for (const {productId,quantity,optionIds,notes,composition,extraPrices} of selections) {
      if (configure(productId,quantity,optionIds,notes,null,null,composition,extraPrices)) continue
      state.value.lines.splice(previousLength)
      state.value.nextId = previousId
      return false
    }
    return true
  }
  function remove(id, unitIndex = null) {
    return replaceLine(id, unitIndex, null)
  }
  function clear(){state.value=fresh(owner.value)}
  const channel=computed({get:()=>state.value.channel,set:value=>{if(['local','delivery','pickup'].includes(value)){state.value.channel=value;state.value.step=1}}})
  const step=computed({get:()=>state.value.step,set:value=>{if([1,2,3].includes(value))state.value.step=value}})
  const accountId=computed({get:()=>state.value.accountId??null,set:value=>{state.value.accountId=value}})
  const details=computed(()=>state.value.details)
  function crearDatosDelBorrador() {
    if (!lines.value.length) {
      return null
    }

    const identificadores = new Set(lines.value.map(linea => linea.productId))
    // Guarda la ficha necesaria para recuperar el carrito, sin incluir las imágenes.
    const productos = [...identificadores].map(productFor).filter(Boolean).map(producto => ({
      ...producto,
      photo: undefined,
      options: producto.options || [],
      ingredients: producto.ingredients || [],
    }))
    const borrador = {
      lines: lines.value,
      channel: channel.value,
      step: step.value,
      details: details.value,
      accountId: accountId.value,
      products: productos,
    }
    return JSON.parse(JSON.stringify(borrador))
  }

  function recuperarDatosDelBorrador(datos) {
    if (!datos) {
      clear()
      return
    }

    // Conserva los identificadores de las líneas y asigna uno libre a la siguiente.
    const identificadores = datos.lines.map(linea => linea.id)
    const siguienteIdentificador = Math.max(0, ...identificadores) + 1
    state.value = {
      ...fresh(owner.value),
      lines: datos.lines,
      products: datos.products,
      nextId: siguienteIdentificador,
      channel: datos.channel,
      step: datos.step,
      details: datos.details,
      accountId: datos.accountId ?? null,
    }
  }
  return {menu,menuError,menuPending,loadMenu,productFor,lines,total,count,channel,step,details,accountId,configure,configureBatch,remove,clear,draftData:crearDatosDelBorrador,restoreDraft:recuperarDatosDelBorrador,draftOwner:owner}
}
