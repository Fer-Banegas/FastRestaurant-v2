const beverageCategories = new Set(['Bebidas', 'Jugos', 'Refrescos', 'Bebidas alcohólicas'])

export function isControlledMenuIngredient(name, supplyCategory, menuCategory) {
  const normalized = name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
  if (menuCategory && menuCategory !== 'bebidas' && beverageCategories.has(supplyCategory)) return false
  return !/^(?:salsas?|aderezos?|barbacoa|bbq|escabeche|chimichurri|sal|pimienta|condimentos?|jamon rebanado|apio en bastones|cebolla caramelizada|mezcla de ceviche|fruta fresca mixta|vegetales para saltear|tomate y lechuga para hamburguesa o club)\b/.test(normalized)
}

export function menuIngredientName(name) {
  if (name === 'Queso fresco para baleadas y platos catrachos') return 'Queso'
  return name === 'Zanahoria en bastones o salteado' ? 'Zanahoria' : name
}
