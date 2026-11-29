/* Este archivo reúne el funcionamiento de inventario vista previa. */
export const inventoryLocations=[
 {id:'freezer',name:'Freezer 1',icon:'snowflake',tone:'blue',items:28,capacity:'300',used:'195',percent:65,inStock:22,low:4,empty:2},
 {id:'fridge',name:'Refrigerador 1',icon:'fridge',tone:'green',items:24,capacity:'250',used:'175',percent:70,inStock:18,low:4,empty:2},
 {id:'dry',name:'Almacén / Secos',icon:'shelf',tone:'amber',items:52,capacity:'1,000',used:'600',percent:60,inStock:38,low:12,empty:2},
]
/* Define las opciones de inventario, categorías que se usan en esta sección. */
export const inventoryCategories=['Verduras','Carnes','Lácteos','Secos']
/* Define las opciones de inventario que se usan en esta sección. */
export const inventorySuppliers=['Mercado Municipal','Carnes del Atlántico','Supermercado Central','Distribuidora López']
/* Define las opciones de inventario, productos que se usan en esta sección. */
export const inventoryProducts=[
 {id:'tomate',code:'INS-001',name:'Tomate',category:'Verduras',unit:'lb',location:'fridge',current:'5',cost:'28.00'},
 {id:'lechuga',code:'INS-002',name:'Lechuga',category:'Verduras',unit:'lb',location:'fridge',current:'8',cost:'12.00'},
 {id:'pollo',code:'INS-003',name:'Pechuga de pollo',category:'Carnes',unit:'lb',location:'freezer',current:'2',cost:'62.00'},
 {id:'leche',code:'INS-004',name:'Leche',category:'Lácteos',unit:'L',location:'fridge',current:'5',cost:'25.00'},
 {id:'harina',code:'INS-005',name:'Harina de trigo',category:'Secos',unit:'lb',location:'dry',current:'40',cost:'18.00'},
 {id:'huevos',code:'INS-006',name:'Huevos',category:'Lácteos',unit:'unidad',location:'dry',current:'2',cost:'3.50'},
 {id:'cebolla',code:'INS-007',name:'Cebolla',category:'Verduras',unit:'lb',location:'dry',current:'15',cost:'16.00'},
 {id:'aceite',code:'INS-008',name:'Aceite vegetal',category:'Secos',unit:'L',location:'dry',current:'12',cost:'42.00'},
]
/* Prepara los datos de inventario, filas que usa esta operación. */
export function sampleInventoryRows(){
 const quantities=['10','12','8','15','25','30','20','5']
 const suppliers=[0,0,1,2,3,2,0,3]
 return inventoryProducts.map((p,index)=>({id:index+1,productId:p.id,location:p.location,current:p.current,quantity:quantities[index],cost:p.cost,supplier:inventorySuppliers[suppliers[index]],expiry:'',notes:['','Fresca','','','Bolsa 5 lb','Caja 30 unidades','',''][index]}))
}
