const categoriasDeBebidas = new Set(['Bebidas', 'Jugos', 'Refrescos', 'Bebidas alcohólicas'])

export function isControlledMenuIngredient(nombre, categoriaDelInsumo, categoriaDelMenu) {
  const nombreNormalizado = nombre.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
  if (categoriaDelMenu && categoriaDelMenu !== 'bebidas' && categoriasDeBebidas.has(categoriaDelInsumo)) {
    return false
  }
  return !/^(?:salsas?|aderezos?|barbacoa|bbq|escabeche|chimichurri|sal|pimienta|condimentos?|jamon rebanado|apio en bastones|cebolla caramelizada|mezcla de ceviche|fruta fresca mixta|vegetales para saltear|tomate y lechuga para hamburguesa o club)\b/.test(nombreNormalizado)
}

// Estos nombres son etiquetas de menú. La identidad del insumo se conserva por separado.
export function menuIngredientName(nombre) {
  if (nombre === 'Queso fresco para baleadas y platos catrachos') {
    return 'Queso'
  }
  if (nombre === 'Zanahoria en bastones o salteado') {
    return 'Zanahoria'
  }
  return nombre
}
