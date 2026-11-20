// Referencia visual local; no representa catálogo, precios ni disponibilidad de producción.
export const previewCategories = [
  {id:'entradas',name:'Entradas',icon:'cutlery',createLabel:'Nuevo platillo',singular:'platillo'},
  {id:'alimentos',name:'Platos fuertes',icon:'cutlery',createLabel:'Nuevo platillo',singular:'platillo'},
  {id:'bebidas',name:'Bebidas',icon:'drink',createLabel:'Nueva bebida',singular:'bebida'},
  {id:'postres',name:'Postres',icon:'cake',createLabel:'Nuevo postre',singular:'postre'},
  {id:'extras',name:'Extras',icon:'plus',createLabel:'Nuevos extras',singular:'extra'},
]
export const previewProducts = []

export function formatPreviewMoney(cents) {
  return `L ${new Intl.NumberFormat('es-HN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100)}`
}

export function formatPreviewMenuCode(index) {
  return `MEN-${String(index + 1).padStart(3, '0')}`
}
