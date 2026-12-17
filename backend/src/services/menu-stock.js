// Referencias de los ingredientes principales de la carta actual.
// Se consideran solo si la receta vigente todavía contiene el código indicado.
const ingredientesPrincipales = new Map(Object.entries({
  Continental: ['INS-055'],
  Ranchero: ['INS-055'],
  Burrita: ['RC-TEST-116'],
  Panqueques: ['INS-059'],
  'Chicken Fingers': ['RC-TEST-004'],
  'Fish Fingers': ['RC-TEST-012'],
  'Alitas BBQ/Búfalo': ['INS-043'],
  'Club Sándwich': ['INS-053', 'INS-045'],
  'Bacon Burger': ['INS-041'],
  'Nachos Chili': ['RC-TEST-043', 'RC-TEST-006'],
  'Nachos de pollo': ['RC-TEST-043', 'RC-TEST-005'],
  'Baleadas Teleñas': ['INS-056'],
  'Pescado frito entero': ['INS-064'],
  'Pescado frito entero (segunda tarifa)': ['RC-TEST-014'],
  'Filete de Pescado': ['RC-TEST-011'],
  Camarón: ['INS-046'],
  Caracol: ['RC-TEST-015'],
  'Sopa de caracol': ['INS-047'],
  'Sopa de camarón': ['RC-TEST-010'],
  'Sopa Marinera': ['RC-TEST-019', 'RC-TEST-011', 'INS-046', 'RC-TEST-017', 'RC-TEST-015'],
  'Ceviche de Camarón': ['RC-TEST-010'],
  'Ceviche de Caracol': ['RC-TEST-015'],
  'Ceviche Mixto': ['RC-TEST-010', 'RC-TEST-015'],
  Churrasco: ['INS-067'],
  'Pasta Alfredo de Pollo': ['RC-TEST-045', 'RC-TEST-004'],
  'Pasta Alfredo de Pollo y Brócoli': ['RC-TEST-045', 'RC-TEST-003'],
  'Pasta de camarones al ajo': ['RC-TEST-045', 'INS-046'],
  'Pasta Carbonara': ['RC-TEST-045'],
  'Mar y Tierra': ['INS-040', 'RC-TEST-009'],
  'Cena Típica': ['INS-040'],
  Caribeño: ['RC-TEST-011', 'INS-046'],
  'Pechuga Caribeña': ['INS-045', 'INS-046'],
  'Churrasco Catracho': ['RC-TEST-001'],
  'Pechuga de pollo catracha': ['RC-TEST-002'],
  'Camarón en coco': ['INS-046'],
  'Salteado de pollo': ['RC-TEST-003'],
  'Filete de pescado a la plancha': ['RC-TEST-011'],
}))

export function menuStockStatus(producto, porcionesDisponibles) {
  const ingredientes = producto.ingredients
  if (!ingredientes.length) {
    return producto.category === 'bebidas' ? null : 'out_of_stock'
  }

  const faltantes = ingredientes.filter(ingrediente => {
    const disponibles = porcionesDisponibles.get(ingrediente.supplyId) ?? 0
    return disponibles < ingrediente.portions
  })
  if (!faltantes.length) return null

  const codigosPrincipales = ingredientesPrincipales.get(producto.name)
  // Una bebida con faltantes o un plato sin sus ingredientes principales queda sin stock.
  if (producto.category === 'bebidas') return 'out_of_stock'
  if (faltantes.length === ingredientes.length) return 'out_of_stock'
  if (faltantes.some(ingrediente => codigosPrincipales?.includes(ingrediente.code))) {
    return 'out_of_stock'
  }

  return 'incomplete'
}
