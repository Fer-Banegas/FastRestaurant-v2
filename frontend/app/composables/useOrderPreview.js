import { previewProducts, formatPreviewMenuCode } from '~/data/menuPreview'
import { previewRecipes, previewSuppliesById } from '~/data/menuRecipePreview'
import { emptyOrderDetails } from '~/data/orderFlowPreview'
function createPreviewMenu() {
  return previewProducts.map((product, index) => ({
    ...product,
    code: formatPreviewMenuCode(index),
    ingredients: (previewRecipes[product.id] ?? []).map(supplyId => ({
      supplyId,
      portions: 1,
      name: previewSuppliesById.get(supplyId).nombre,
    })),
  }))
}

export function useOrderPreview() {
  const {session}=useAuth()
  const fresh=owner=>({owner,lines:[],nextId:1,channel:'local',step:1,details:emptyOrderDetails()})
  const state=useState('order-preview',()=>fresh(null))
  const owner=computed(()=>session.value?`${session.value.empresa}:${session.value.sucursal.nombre}:${session.value.usuario.identificador}`:null)
  watch(owner,value=>{
    if(state.value.owner!==value)state.value=fresh(value)
    else if(!state.value.details)Object.assign(state.value,{channel:'local',step:1,details:emptyOrderDetails()})
  },{immediate:true})
  const menu = useState('order-preview-menu', createPreviewMenu)
  watch(owner, () => { menu.value = createPreviewMenu() }, { flush: 'sync' })
  const productFor = id => menu.value.find(product => product.id === id)
  const lines=computed(()=>state.value.lines)
  const total=computed(()=>lines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
  const count=computed(()=>lines.value.reduce((sum,line)=>sum+line.quantity,0))
  function configure(productId,quantity,optionIds,notes,id=null,unitIndex=null){
    const product=productFor(productId)
    if(!owner.value||!product||!Number.isInteger(quantity)||quantity<1||quantity>99||notes.length>200)return false
    if (product.active === false && id === null) return false
    const options=product.options.filter(o=>optionIds.includes(o.id))
    const line={id:id ?? state.value.nextId++,productId:product.id,quantity,optionIds:options.map(o=>o.id),notes:notes.trim(),basePrice:product.price,unitPrice:product.price+options.reduce((sum,o)=>sum+o.price,0)}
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
  function remove(id, unitIndex = null) {
    return replaceLine(id, unitIndex, null)
  }
  function clear(){state.value=fresh(owner.value)}
  const channel=computed({get:()=>state.value.channel,set:value=>{if(['local','delivery','pickup'].includes(value)){state.value.channel=value;state.value.step=1}}})
  const step=computed({get:()=>state.value.step,set:value=>{if([1,2,3].includes(value))state.value.step=value}})
  const details=computed(()=>state.value.details)
  return {menu,productFor,lines,total,count,channel,step,details,configure,remove,clear}
}
