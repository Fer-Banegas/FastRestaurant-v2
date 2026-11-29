const width = 36;
const amountFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = amount => `L ${amountFormat.format(amount)}`;
const quantity = amount => String(amount).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

function wrap(text, columns) {
  const lines = [];
  for (let rest of String(text).replace(/[\t\r]/g, ' ').split('\n')) {
    while (rest.length > columns) {
      const space = rest.lastIndexOf(' ', columns);
      const end = space > 0 ? space : columns;
      lines.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    lines.push(rest);
  }
  return lines;
}

export function prebillBreakdown(items, includeEstimates = false) {
  const lines = items.map(item => includeEstimates && item.isv_estimado
    ? {...item,...item.isv_estimado} : item);
  const complete = lines.length > 0 && lines.every(item => item.tasa_isv === 15 || item.tasa_isv === 18);
  const sum = (items,field) => (items.reduce((total,item) => total + Math.round(Number(item[field])*100), 0)/100).toFixed(2);
  const summary = complete ? {
    subtotal:sum(lines,'subtotal_sin_isv'),
    isv15:sum(lines.filter(item => item.tasa_isv === 15),'importe_isv'),
    isv18:sum(lines.filter(item => item.tasa_isv === 18),'importe_isv'),
  } : null;
  return {lines,summary};
}

export function prebillLines(account, { taxExample = false, includeEstimates = false } = {}) {
  const lines = [];
  const add = text => lines.push(...wrap(text,width));
  const center = text => lines.push(...wrap(text,width).map(line =>
    ' '.repeat(Math.floor((width - line.length) / 2)) + line));
  const rule = () => add('-'.repeat(width));
  const pair = (left,right) => {
    const available = width - right.length - 1;
    if (available < 1) {
      add(left);
      add(right);
      return;
    }
    const [first,...rest] = wrap(left,available);
    add(first.padEnd(width-right.length) + right);
    for (const line of rest) add(line);
  };

  center('Restaurante Hotel Playa Caribe');
  center('Tela Atlántida');
  rule();
  center('ESTO NO ES UNA FACTURA,');
  center('ES UNA PRECUENTA');
  rule();
  add(`Orden: ${account.folio || account.codigo || account.id}`);
  add(`Mesa: ${account.numero_mesa ?? account.mesa ?? '—'}   Personas: ${account.personas ?? '—'}`);
  if (account.ubicacion_mesa) add(`Ubicación: ${account.ubicacion_mesa}`);
  add(`Cliente: ${account.cliente_nombre || 'Sin nombre'}`);
  add('Servicio: Consumo en local');
  if (account.test) center('PRUEBA - SIN COBRO');
  rule();
  center('RESUMEN DEL PEDIDO');
  const breakdown = prebillBreakdown(account.items,includeEstimates);
  for (const [index,item] of breakdown.lines.entries()) {
    if (index > 0) add('');
    const qty = quantity(item.cantidad);
    const label = qty === '1' ? item.producto : `${qty} x ${item.producto}`;
    const hasIsv = item.tasa_isv === 15 || item.tasa_isv === 18;
    if (hasIsv) {
      pair(label,money(item.subtotal_sin_isv));
      pair(`ISV(${item.tasa_isv}%)`,money(item.importe_isv));
      pair('Total',money(item.importe));
    } else {
      pair(label,money(item.importe));
      if (!account.test) add('ISV sin desglose registrado');
    }
    if (item.observaciones) {
      for (const line of wrap(item.observaciones,width-2)) add('  '+line);
    }
  }
  rule();
  add(`TOTAL DE PRODUCTOS: ${quantity(account.items.reduce((sum,item)=>sum+Number(item.cantidad),0))}`);
  if (breakdown.summary) {
    pair('SUBTOTAL',money(breakdown.summary.subtotal));
    pair('ISV 15%:',money(breakdown.summary.isv15));
    pair('ISV 18%:',money(breakdown.summary.isv18));
  }
  pair('PROPINA',money(account.propina ?? 0));
  pair('TOTAL A PAGAR',money(account.total_con_propina ?? account.total));
  rule();
  if (taxExample && account.test) {
    const base15 = 60000;
    const base18 = 20000;
    const discount = 2600;
    const tax15 = Math.round(base15 * 15 / 100);
    const tax18 = Math.round(base18 * 18 / 100);
    const amount = cents => money((cents / 100).toFixed(2));

    center('EJEMPLO PARA CAJA');
    center('Importes simulados');
    pair('Base gravada al 15%',amount(base15));
    pair('ISV 15%',amount(tax15));
    pair('Base gravada al 18% (alcohol)',amount(base18));
    pair('ISV 18%',amount(tax18));
    pair('Descuento tercera edad','- '+amount(discount));
    pair('Total del ejemplo',amount(base15 + base18 + tax15 + tax18 - discount));
    rule();
  }
  center('Esto no sustituye a una factura.');
  return lines;
}
