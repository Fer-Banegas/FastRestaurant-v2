const columnasDelTicket = 42
const codigosEnEspanol = new Map(Object.entries({
  á: 160, é: 130, í: 161, ó: 162, ú: 163, ñ: 164, ü: 129,
  Á: 181, É: 144, Í: 214, Ó: 224, Ú: 233, Ñ: 165, Ü: 154, '¿': 168, '¡': 173,
}))
// Inicializa la impresora, selecciona la tabla de caracteres 0x02 y el espaciado ESC 2.
const comandosDeInicio = [0x1b, 0x40, 0x1b, 0x74, 0x02, 0x1b, 0x32]
// ESC d avanza el papel. GS V B ejecuta el corte en el modo existente.
const comandosDeCierre = [0x1b, 0x64, 0x03, 0x1d, 0x56, 0x42, 0x00]

function ajustarLineas(value) {
  const lines = []
  for (const paragraph of String(value ?? '').normalize('NFC').split(/\r\n?|\n/)) {
    let remaining = paragraph.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
    while (remaining.length > columnasDelTicket) {
      const space = remaining.lastIndexOf(' ', columnasDelTicket)
      const end = space > 0 ? space : columnasDelTicket
      lines.push(remaining.slice(0, end))
      remaining = remaining.slice(end).trimStart()
    }
    lines.push(remaining)
  }
  return lines
}

function cambiosDeUnidad(unit) {
  return unit.changes ?? (unit.options ? unit.options.split(/\r\n?|\n/).filter(Boolean).map(label => {
    const substitution = /^Cambiar (.+) por (.+)$/u.exec(label)
    return substitution && label.split(' por ').length === 2
      ? { from: substitution[1], to: substitution[2], quantity: 1 }
      : { label }
  }) : [])
}

function lineasDeSustitucion(change, arrow) {
  const prefix = `${change.from} ${arrow} `
  const suffix = change.quantity > 1 ? ` (${change.quantity} porciones)` : ''
  const text = `${prefix}${change.to}${suffix}`.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
  const boldStart = prefix.normalize('NFC').length
  let offset = 0
  return ajustarLineas(text).map(line => {
    const start = text.indexOf(line, offset)
    offset = start + line.length
    return offset > boldStart ? { text: line, boldFrom: Math.max(0, boldStart - start) } : line
  })
}

export function kitchenTicketRows(order, destination = 'kitchen', arrow = '→') {
  const center = value => ajustarLineas(value).map(line => ' '.repeat(Math.floor((columnasDelTicket - line.length) / 2)) + line)
  const rule = '-'.repeat(columnasDelTicket)
  const lines = [
    ...(order.business ? center(order.business) : []),
    ...center(destination === 'reception' ? 'ORDEN DE RECEPCIÓN' : 'ORDEN DE COCINA'),
    ...(!order.real ? center('ENVÍO DE PRUEBA') : []),
    ...center(`No. ${order.folio || order.number}`),
    ...ajustarLineas(`Fecha: ${order.date}`),
    ...ajustarLineas(`Cliente: ${order.customer}`),
    ...ajustarLineas(`Mesero: ${order.attendedBy}`),
    ...(order.tableLocation
      ? [...ajustarLineas(`Mesa: ${order.tableNumber}`), ...ajustarLineas(`Ubicación: ${order.tableLocation}`)]
      : ajustarLineas(`${order.destinationLabel}: ${order.destination}`)),
    ...(order.channel ? ajustarLineas(`Tipo de pedido: ${order.channel}`) : []),
    ...(order.people ? ajustarLineas(`Personas: ${order.people}`) : []),
    ...(order.schedule ? ajustarLineas(`Horario: ${order.schedule}`) : []),
    rule,
    'PEDIDO',
  ]
  for (const group of order.groups) {
    lines.push(...ajustarLineas(`${group.units.length} x ${group.name}`))
    const changesByUnit = group.units.map(cambiosDeUnidad)
    if (changesByUnit.some(changes => changes.length)) lines.push('Cambios')
    group.units.forEach((unit, index) => {
      const changes = changesByUnit[index]
      if (!changes.length && !unit.notes) return
      if (group.units.length > 1) lines.push(`  Unidad ${index + 1}`)
      for (const change of changes) {
        lines.push(...(change.label ? ajustarLineas(change.label) : lineasDeSustitucion(change, arrow)))
      }
      if (unit.notes) lines.push(...ajustarLineas(unit.notes))
    })
  }
  for (const note of [order.customerNotes, order.instructions]) {
    if (note) lines.push(...ajustarLineas(`Nota: ${note}`))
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

export function encodeTicketLines(lineas, cortar = true, lineasDeAvance = 3) {
  function codificarTexto(texto) {
    return Array.from(texto, caracter => {
      const codigo = caracter.charCodeAt(0)
      const codigoEnEspanol = codigosEnEspanol.get(caracter)
      if (codigoEnEspanol !== undefined) {
        return codigoEnEspanol
      }
      if (codigo === 10 || (codigo >= 32 && codigo <= 126)) {
        return codigo
      }
      return 63 // Conserva «?» para los caracteres que no admite la tabla.
    })
  }

  const bytesDeTexto = lineas.flatMap(linea => {
    if (typeof linea === 'string') {
      return [...codificarTexto(linea), 10]
    }

    const textoNormal = linea.text.slice(0, linea.boldFrom)
    const textoEnNegrita = linea.text.slice(linea.boldFrom)
    // ESC E activa y desactiva la negrita dentro de la misma línea.
    return [
      ...codificarTexto(textoNormal), 0x1b, 0x45, 1,
      ...codificarTexto(textoEnNegrita), 0x1b, 0x45, 0, 10,
    ]
  })

  // Los documentos sin corte terminan en una guía visible tras el avance de papel.
  const textoFinal = cortar
    ? '\n'.repeat(Math.max(0, 15 - lineas.length))
    : '\n'.repeat(lineasDeAvance) + '-'.repeat(36) + '\n'
  bytesDeTexto.push(...codificarTexto(textoFinal))

  const avanceYCorte = cortar ? [...comandosDeCierre.slice(0, 2), lineasDeAvance, ...comandosDeCierre.slice(3)] : []
  return Uint8Array.from([...comandosDeInicio, ...bytesDeTexto, ...avanceYCorte])
}
