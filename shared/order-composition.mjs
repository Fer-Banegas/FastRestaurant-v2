export function compositionChanges(base = [], composition = null) {
  if (composition === null) return []
  const before = new Map(base.map(item => [item.supplyId, item]))
  const after = new Map(composition.map(item => [item.supplyId, item]))
  const removed = new Map(base.map(item => [
    item.supplyId, Math.max(0, item.portions - (after.get(item.supplyId)?.portions ?? 0)),
  ]))
  const changes = []
  const extras = []

  for (const item of composition) {
    let added = Math.max(0, item.portions - (before.get(item.supplyId)?.portions ?? 0))
    for (const origin of item.replaces ?? []) {
      const quantity = Math.min(added, origin.portions, removed.get(origin.supplyId) ?? 0)
      if (!quantity) continue
      const original = before.get(origin.supplyId)
      changes.push(`Cambiar ${original.name} por ${item.name}${quantity === 1 ? '' : ` (${quantity} porciones)`}`)
      removed.set(origin.supplyId, removed.get(origin.supplyId) - quantity)
      added -= quantity
    }
    if (added) extras.push(`Extra ${item.name} (${added})`)
  }

  for (const [id, item] of before) {
    const quantity = removed.get(id)
    if (quantity === item.portions) changes.push(`Sin ${item.name}`)
    else if (quantity) changes.push(`Menos ${item.name} (${quantity})`)
  }
  return [...changes, ...extras]
}
