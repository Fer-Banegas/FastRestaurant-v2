const width = 36;
const money = amount => `L ${amount}`;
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

export function prebillLines(account, { taxExample = false } = {}) {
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
  add(`Mesa: ${account.mesa}   Personas: ${account.personas ?? '—'}`);
  add(`Cliente: ${account.cliente_nombre || 'Sin nombre'}`);
  add('Servicio: Consumo en local');
  if (account.test) center('PRUEBA - SIN COBRO');
  else add('Destino: Cocina');
  rule();
  center('RESUMEN DEL PEDIDO');
  pair('CANT. PRODUCTO','IMPORTE');
  for (const item of account.items) {
    const prefix = `${quantity(item.cantidad).padStart(3)}   `;
    const amount = money(item.importe);
    const nameWidth = width - prefix.length - amount.length - 1;
    if (nameWidth > 0) {
      const [first,...rest] = wrap(item.producto,nameWidth);
      pair(prefix+first,amount);
      for (const line of wrap(rest.join(' '), width-prefix.length)) {
        if(line) add(' '.repeat(prefix.length)+line);
      }
    } else {
      add(prefix+item.producto);
      add(amount.padStart(width));
    }
    if (item.observaciones) {
      for (const line of wrap(item.observaciones,width-6)) add('      '+line);
    }
  }
  rule();
  add(`TOTAL DE PRODUCTOS: ${quantity(account.items.reduce((sum,item)=>sum+Number(item.cantidad),0))}`);
  pair('TOTAL A PAGAR',money(account.total));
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
