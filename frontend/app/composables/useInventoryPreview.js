/* Este archivo reúne el funcionamiento de use inventario vista previa. */
import {inventoryProducts,inventoryCategories,inventorySuppliers,sampleInventoryRows} from '~/data/inventoryPreview'
import {estimatedLineCents} from '~/utils/inventoryDecimal'
/* Prepara los datos de inventario, vista previa que usa esta operación. */
export function useInventoryPreview(){
 const {session}=useAuth()
 const fresh=owner=>({owner,products:inventoryProducts.map(p=>({...p})),categories:inventoryCategories.map(name=>({name,description:''})),suppliers:inventorySuppliers.map(name=>({name,phone:'',email:'',address:''})),rows:[],nextId:1,result:null,recordDate:''})
 const state=useState('inventory-preview',()=>fresh(null))
 const owner=computed(()=>session.value?`${session.value.empresa}:${session.value.sucursal.nombre}:${session.value.usuario.identificador}`:null)
 watch(owner,value=>{
   if(state.value.owner!==value){
     if(import.meta.client)for(const p of state.value.products??[])if(p.imageUrl?.startsWith('blob:'))URL.revokeObjectURL(p.imageUrl)
     state.value=fresh(value)
   }else{
     state.value.categories??=inventoryCategories.map(name=>({name,description:''}))
     state.value.suppliers??=inventorySuppliers.map(name=>({name,phone:'',email:'',address:''}))
   }
 },{immediate:true})
 const rows=computed(()=>state.value.rows)
 const products=computed(()=>state.value.products)
 const categories=computed(()=>state.value.categories)
 const suppliers=computed(()=>state.value.suppliers)
 function addCategory(category){state.value.categories.push({...category})}
 function addSupplier(supplier){state.value.suppliers.push({...supplier})}
 const recordDate=computed({get:()=>state.value.recordDate,set:value=>{state.value.recordDate=value}})
 const result=computed(()=>state.value.result)
 const total=computed(()=>rows.value.reduce((sum,row)=>sum+(estimatedLineCents(row.quantity,row.cost)??0n),0n))
 function add(productId){
  const product=products.value.find(p=>p.id===productId);if(!product)return
  state.value.rows.push({id:state.value.nextId++,productId:product.id,location:product.location,current:product.current,quantity:'',cost:product.cost,supplier:product.supplier??'',expiry:'',notes:''});state.value.result=null
 }
 function chooseProduct(row){
  const p=products.value.find(p=>p.id===row.productId)
  if(p)Object.assign(row,{location:p.location,current:p.current,cost:p.cost})
 }
 function loadExample(){state.value.rows=sampleInventoryRows();state.value.nextId=Math.max(9,state.value.nextId);state.value.result=null}
 function remove(id){state.value.rows=rows.value.filter(row=>row.id!==id);state.value.result=null}
 function clear(){state.value.rows=[];state.value.result=null}
 function createProduct(product){
  const id=`local-${state.value.nextId++}`
  state.value.products.push({...product,id,current:'0',cost:product.cost??'0.00',code:product.code||`DEMO-${id.slice(6).padStart(3,'0')}`})
  add(id)
 }
 function finish(){
  state.value.result={date:recordDate.value,user:session.value.usuario.nombre,company:session.value.empresa,branch:session.value.sucursal.nombre,roles:session.value.usuario.roles.join(' · '),timezone:session.value.sucursal.zonaHoraria,reviewedAt:new Date().toISOString(),rows:rows.value.map(row=>({...row,product:{...products.value.find(p=>p.id===row.productId)}})),totalCents:total.value.toString(),locations:new Set(rows.value.map(r=>r.location)).size}
 }
 return {rows,products,categories,suppliers,addCategory,addSupplier,total,recordDate,result,add,chooseProduct,loadExample,remove,clear,createProduct,finish}
}
