import { previewProducts } from '~/data/menuPreview'
import { emptyOrderDetails } from '~/data/orderFlowPreview'
export function useOrderPreview() {
  const {session}=useAuth()
  const fresh=owner=>({owner,lines:[],nextId:1,channel:'local',step:1,details:emptyOrderDetails()})
  const state=useState('order-preview',()=>fresh(null))
  const owner=computed(()=>session.value?`${session.value.empresa}:${session.value.sucursal.nombre}:${session.value.usuario.identificador}`:null)
  watch(owner,value=>{
    if(state.value.owner!==value)state.value=fresh(value)
    else if(!state.value.details)Object.assign(state.value,{channel:'local',step:1,details:emptyOrderDetails()})
  },{immediate:true})
  const menu = useState('order-preview-menu', () => [...previewProducts])
  watch(owner, () => { menu.value = [...previewProducts] }, { flush: 'sync' })
  const productFor = id => menu.value.find(product => product.id === id)
  const lines=computed(()=>state.value.lines)
  const total=computed(()=>lines.value.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0))
  const count=computed(()=>lines.value.reduce((sum,line)=>sum+line.quantity,0))
  function configure(productId,quantity,optionIds,notes,id=null){
    const product=productFor(productId)
    if(!owner.value||!product||!Number.isInteger(quantity)||quantity<1||quantity>99||notes.length>200)return false
    if (product.active === false && id === null) return false
    const options=product.options.filter(o=>optionIds.includes(o.id))
    const line={id:id ?? state.value.nextId++,productId:product.id,quantity,optionIds:options.map(o=>o.id),notes:notes.trim(),basePrice:product.price,unitPrice:product.price+options.reduce((sum,o)=>sum+o.price,0)}
    if(id!==null){const index=state.value.lines.findIndex(l=>l.id===id);if(index<0)return false;state.value.lines[index]=line}
    else state.value.lines.push(line)
    return true
  }
  function changeQuantity(id,delta){
    const line=state.value.lines.find(l=>l.id===id)
    if(line && line.quantity+delta>=1 && line.quantity+delta<=99)line.quantity+=delta
  }
  function remove(id){state.value.lines=state.value.lines.filter(l=>l.id!==id)}
  function clear(){state.value=fresh(owner.value)}
  const channel=computed({get:()=>state.value.channel,set:value=>{if(['local','delivery','pickup'].includes(value)){state.value.channel=value;state.value.step=1}}})
  const step=computed({get:()=>state.value.step,set:value=>{if([1,2,3].includes(value))state.value.step=value}})
  const details=computed(()=>state.value.details)
  return {menu,productFor,lines,total,count,channel,step,details,configure,changeQuantity,remove,clear}
}
