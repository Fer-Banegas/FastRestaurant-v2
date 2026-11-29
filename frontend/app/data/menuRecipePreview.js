// Porciones, costos en centavos y saldos ficticios para la configuración local.
/* Este archivo reúne el funcionamiento de menú receta vista previa. */
export const previewSupplies = [
  { id: 'res', nombre: 'Carne de res', codigo: 'DEMO-01', cost: 4200, stock: 38 },
  { id: 'pan', nombre: 'Pan de hamburguesa', codigo: 'DEMO-02', cost: 800, stock: 30 },
  { id: 'vegetales', nombre: 'Vegetales para hamburguesa', codigo: 'DEMO-03', cost: 600, stock: 24 },
  { id: 'cheddar', nombre: 'Queso cheddar', codigo: 'DEMO-04', cost: 650, stock: 40 },
  { id: 'naranja', nombre: 'Porción de naranja para jugo', codigo: 'DEMO-05', cost: 2200, stock: 56 },
  { id: 'flan', nombre: 'Porción de flan', codigo: 'DEMO-06', cost: 2800, stock: 14 },
  { id: 'papas', nombre: 'Porción de papas fritas', codigo: 'DEMO-07', cost: 1800, stock: 18 },
  // Referencias porcionadas de las capturas, con costos de ejemplo.
  { id: 'camaron-8oz', nombre: 'Camarones 8oz', codigo: 'VMAR-002', cost: 7400, stock: 0 },
  { id: 'res-8oz', nombre: 'Carne de Res 8oz', codigo: 'VCAR-001', cost: 4400, stock: 0 },
]

export const previewSuppliesById = new Map(previewSupplies.map(item => [item.id, item]))

/* Define las opciones de vista previa que se usan en esta sección. */
export const previewRecipes = {
  hamburguesa: ['res', 'pan', 'vegetales', 'cheddar'],
  jugo: ['naranja'],
  flan: ['flan'],
  'extra-papas-fritas': ['papas'],
}

/* Prepara los datos de vista previa, receta que usa esta operación. */
export function summarizePreviewRecipe(ingredients, suppliesById = previewSuppliesById) {
  if (!ingredients?.length) return { cost: null, capacity: null }
  let cost = 0
  let capacity = Infinity
  for (const { supplyId, portions } of ingredients) {
    const supply = suppliesById.get(supplyId)
    if (!supply || !Number.isSafeInteger(portions) || portions < 1) {
      return { cost: null, capacity: null }
    }
    cost = cost === null || supply.cost === null ? null : cost + supply.cost * portions
    capacity = Math.min(capacity, Math.floor(supply.stock / portions))
  }
  return { cost, capacity }
}

/* Lee el costo de una porción del insumo, en centavos. */
export function recipeIngredientUnitCost(supply) {
  return Number.isSafeInteger(supply?.cost) && supply.cost >= 0 ? supply.cost : null
}

// Importes en centavos; un insumo sin costo nunca se trata como gratuito.
/* Calcula los datos que corresponden a receta, costo. */
export function calculateRecipeCost(ingredients, suppliesById = previewSuppliesById) {
  let knownCost=0,pricedRows=0,incompleteRows=0
  const missingCosts=[]
  for(const row of ingredients??[]){
    if(!row.supplyId||!Number.isSafeInteger(row.portions)||row.portions<1){incompleteRows++;continue}
    const supply=suppliesById.get(row.supplyId)
    const unitCost=recipeIngredientUnitCost(supply)
    if(unitCost===null){missingCosts.push({supplyId:row.supplyId,name:supply?.nombre||row.name||'Insumo'});continue}
    const subtotal=unitCost*row.portions
    if(!Number.isSafeInteger(subtotal)||!Number.isSafeInteger(knownCost+subtotal)){incompleteRows++;continue}
    knownCost+=subtotal;pricedRows++
  }
  const complete=Boolean(ingredients?.length)&&!incompleteRows&&!missingCosts.length
  return {cost:complete?knownCost:null,knownCost,pricedRows,incompleteRows,missingCosts,complete}
}
