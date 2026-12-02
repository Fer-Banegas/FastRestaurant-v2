const columns = 42
const spanish = new Map(Object.entries({
  á: 160, é: 130, í: 161, ó: 162, ú: 163, ñ: 164, ü: 129,
  Á: 181, É: 144, Í: 214, Ó: 224, Ú: 233, Ñ: 165, Ü: 154, '¿': 168, '¡': 173,
}))
const setup = [0x1b, 0x40, 0x1b, 0x74, 0x02, 0x1b, 0x32]
const finish = [0x1b, 0x64, 0x03, 0x1d, 0x56, 0x42, 0x00]

function wrap(value) {
  const lines = []
  for (const paragraph of String(value ?? '').normalize('NFC').split(/\r\n?|\n/)) {
    let remaining = paragraph.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
    while (remaining.length > columns) {
      const space = remaining.lastIndexOf(' ', columns)
      const end = space > 0 ? space : columns
      lines.push(remaining.slice(0, end))
      remaining = remaining.slice(end).trimStart()
    }
    lines.push(remaining)
  }
  return lines
}

function unitChanges(unit) {
  return unit.changes ?? (unit.options ? unit.options.split(/\r\n?|\n/).filter(Boolean).map(label => {
    const substitution = /^Cambiar (.+) por (.+)$/u.exec(label)
    return substitution && label.split(' por ').length === 2
      ? { from: substitution[1], to: substitution[2], quantity: 1 }
      : { label }
  }) : [])
}

function substitutionRows(change, arrow) {
  const prefix = `${change.from} ${arrow} `
  const suffix = change.quantity > 1 ? ` (${change.quantity} porciones)` : ''
  const text = `${prefix}${change.to}${suffix}`.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
  const boldStart = prefix.normalize('NFC').length
  let offset = 0
  return wrap(text).map(line => {
    const start = text.indexOf(line, offset)
    offset = start + line.length
    return offset > boldStart ? { text: line, boldFrom: Math.max(0, boldStart - start) } : line
  })
}

export function kitchenTicketRows(order, destination = 'kitchen', arrow = '→') {
  const center = value => wrap(value).map(line => ' '.repeat(Math.floor((columns - line.length) / 2)) + line)
  const rule = '-'.repeat(columns)
  const lines = [
    ...(order.business ? center(order.business) : []),
    ...center(destination === 'reception' ? 'ORDEN DE RECEPCIÓN' : 'ORDEN DE COCINA'),
    ...(!order.real ? center('ENVÍO DE PRUEBA') : []),
    ...center(`No. ${order.folio || order.number}`),
    ...wrap(`Fecha: ${order.date}`),
    ...wrap(`Cliente: ${order.customer}`),
    ...wrap(`Mesero: ${order.attendedBy}`),
    ...(order.tableLocation
      ? [...wrap(`Mesa: ${order.tableNumber}`), ...wrap(`Ubicación: ${order.tableLocation}`)]
      : wrap(`${order.destinationLabel}: ${order.destination}`)),
    ...(order.channel ? wrap(`Tipo de pedido: ${order.channel}`) : []),
    ...(order.people ? wrap(`Personas: ${order.people}`) : []),
    ...(order.schedule ? wrap(`Horario: ${order.schedule}`) : []),
    rule,
    'PEDIDO',
  ]
  for (const group of order.groups) {
    lines.push(...wrap(`${group.units.length} x ${group.name}`))
    const changesByUnit = group.units.map(unitChanges)
    if (changesByUnit.some(changes => changes.length)) lines.push('Cambios')
    group.units.forEach((unit, index) => {
      const changes = changesByUnit[index]
      if (!changes.length && !unit.notes) return
      if (group.units.length > 1) lines.push(`  Unidad ${index + 1}`)
      for (const change of changes) {
        lines.push(...(change.label ? wrap(change.label) : substitutionRows(change, arrow)))
      }
      if (unit.notes) lines.push(...wrap(unit.notes))
    })
  }
  for (const note of [order.customerNotes, order.instructions]) {
    if (note) lines.push(...wrap(`Nota: ${note}`))
  }
  lines.push(rule, `FIN DE LA ORDEN / ${order.count} UNID.`)
  return lines
}

export function kitchenTicketLines(order, destination) {
  return kitchenTicketRows(order, destination, '->').map(row => row.text ?? row)
}

export function kitchenEscPos(order, destination) {
  return encodeTicketLines(kitchenTicketRows(order, destination, '->'))
}

export function encodeTicketLines(lines, cut = true, feedLines = 3) {
  // ESC 2 selects nominal 1/6-inch spacing. Advance the requested lines after the last text.
  const encode = text => Array.from(text, char => {
    const code = char.charCodeAt(0)
    return spanish.get(char) ?? (code === 10 || (code >= 32 && code <= 126) ? code : 63)
  })
  const encoded = lines.flatMap(row => typeof row === 'string'
    ? [...encode(row), 10]
    : [...encode(row.text.slice(0, row.boldFrom)), 0x1b, 0x45, 1,
       ...encode(row.text.slice(row.boldFrom)), 0x1b, 0x45, 0, 10])
  // Put a printable tear guide after the blank lines so they aren't trailing whitespace.
  encoded.push(...encode(cut ? '\n'.repeat(Math.max(0, 15 - lines.length)) : '\n'.repeat(feedLines) + '-'.repeat(36) + '\n'))
  const advance = cut ? [...finish.slice(0, 2), feedLines, ...finish.slice(3)] : []
  return Uint8Array.from([...setup, ...encoded, ...advance])
}
