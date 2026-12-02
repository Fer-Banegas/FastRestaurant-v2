/* Este archivo reúne el funcionamiento de pedido composición. */
export { compositionChanges, compositionChangeRows } from '../../../shared/order-composition.mjs'

export function replacementOrigins(row, base) {
  if (!row) return []
  const origins = (row.replaces ?? []).filter(origin => origin.supplyId !== row.supplyId)
  const ownPortions = Math.min(
    base.find(item => item.supplyId === row.supplyId)?.portions ?? 0,
    Math.max(0, row.portions - origins.reduce((total, origin) => total + origin.portions, 0)),
  )
  return ownPortions > 0 ? [...origins, { supplyId: row.supplyId, portions: ownPortions }] : origins
}
