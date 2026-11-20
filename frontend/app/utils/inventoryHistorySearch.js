function normalize(value) {
 return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function inventoryHistoryMatcher(query) {
 const terms = normalize(query).trim().split(/\s+/).filter(Boolean)

 return (...values) => {
  if (!terms.length) return true
  const cells = values.map(normalize)
  return terms.every(term => cells.some(cell => cell.includes(term)))
 }
}

export function inventoryHistoryLongDate(isoDay) {
 return isoDay.split('-').reverse().join('/')
}
