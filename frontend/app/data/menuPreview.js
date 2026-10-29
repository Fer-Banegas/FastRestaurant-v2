// Referencia visual local; no representa catálogo, precios ni disponibilidad de producción.
export const previewCategories = [
  {id:'alimentos',name:'Alimentos',icon:'cutlery'},
  {id:'bebidas',name:'Bebidas',icon:'drink'},
  {id:'postres',name:'Postres',icon:'cake'},
  {id:'extras',name:'Extras',icon:'plus'},
]
export const previewProducts = [
  {id:'hamburguesa',name:'Hamburguesa Clásica',description:'Carne de res, lechuga, tomate y queso cheddar.',category:'alimentos',price:18000,photo:{x:451,y:416},options:[
    {id:'sin-cebolla',label:'Sin cebolla',price:0},{id:'extra-queso',label:'Extra queso',price:1500},
    {id:'sin-tomate',label:'Sin tomate',price:0},{id:'extra-tocino',label:'Extra tocino',price:2500},
    {id:'sin-lechuga',label:'Sin lechuga',price:0},{id:'poco-picante',label:'Poco picante',price:0},
    {id:'sin-queso',label:'Sin queso',price:0},{id:'sin-salsas',label:'Sin salsas',price:0},
  ]},
  {id:'bistec',name:'Bistec a la Parrilla',description:'Bistec de res a la parrilla, acompañado de papas y vegetales.',category:'alimentos',price:25000,photo:{x:802,y:416},options:[{id:'bien-cocido',label:'Bien cocido',price:0},{id:'sin-salsas',label:'Salsa aparte',price:0}]},
  {id:'tacos',name:'Tacos de Pollo',description:'Tortillas de maíz con pollo asado, cebolla y cilantro.',category:'alimentos',price:12000,photo:{x:1152,y:416},options:[{id:'salsa-aparte',label:'Salsa aparte',price:0},{id:'sin-cebolla',label:'Sin cebolla',price:0},{id:'poco-picante',label:'Poco picante',price:0}]},
  {id:'pasta',name:'Pasta Alfredo',description:'Pasta en salsa cremosa con pollo y queso parmesano.',category:'alimentos',price:20000,photo:{x:451,y:706},options:[{id:'sin-queso',label:'Sin queso',price:0},{id:'salsa-aparte',label:'Salsa aparte',price:0}]},
  {id:'pizza',name:'Pizza Margherita',description:'Salsa de tomate, queso mozzarella y albahaca.',category:'alimentos',price:22000,photo:{x:802,y:706},options:[{id:'extra-queso',label:'Extra queso',price:1500},{id:'sin-albahaca',label:'Sin albahaca',price:0}]},
  {id:'ensalada',name:'Ensalada César',description:'Lechuga romana, pollo a la parrilla, crutones y aderezo césar.',category:'alimentos',price:15000,photo:{x:1152,y:706},options:[{id:'aderezo-aparte',label:'Aderezo aparte',price:0},{id:'sin-crutones',label:'Sin crutones',price:0}]},
  {id:'jugo',name:'Jugo de Naranja',description:'Jugo de naranja servido al momento.',category:'bebidas',price:6000,icon:'drink',options:[{id:'sin-hielo',label:'Sin hielo',price:0},{id:'poco-hielo',label:'Poco hielo',price:0}]},
  {id:'pastel',name:'Pastel de Chocolate',description:'Porción de pastel de chocolate.',category:'postres',price:9500,icon:'cake',options:[]},
  {id:'queso',name:'Porción de queso',description:'Un extra para acompañar tu selección.',category:'extras',price:1500,icon:'plus',options:[]},
]
export function formatPreviewMoney(cents) {
  return `L ${new Intl.NumberFormat('es-HN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100)}`
}
