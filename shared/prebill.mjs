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

export function prebillLines(account, { taxExample = false, includeEstimates = false, discountPreview, payment } = {}) {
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
  center(payment ? 'ESTO NO ES UNA FACTURA' : 'ESTO NO ES UNA FACTURA,');
  center(payment ? 'COMPROBANTE INTERNO DE COBRO' : 'ES UNA PRECUENTA');
  if (payment) center('(Uso interno del restaurante)');
  rule();
  add(`Orden: ${account.folio || account.codigo || account.id}`);
  if (account.tipo !== 'delivery' && account.tipo !== 'pickup') add(`Mesa: ${account.numero_mesa ?? account.mesa ?? '—'}   Personas: ${account.personas ?? '—'}`);
  if (account.ubicacion_mesa) add(`Ubicación: ${account.ubicacion_mesa}`);
  add(`Cliente: ${account.cliente_nombre || 'Sin nombre'}`);
  add('Tipo de pedido: '+({delivery:'Delivery',pickup:'Pickup'}[account.tipo] ?? 'Consumo en local'));
  if (payment) {
    const paidAt = new Intl.DateTimeFormat('es-HN',{
      timeZone: account.zona_horaria, dateStyle: 'short', timeStyle: 'short',
    }).format(new Date(payment.pagado_en));
    const method = {cash:'Efectivo',card:'Tarjeta',transfer:'Transferencia'}[payment.metodo];
    add(`Fecha de cobro: ${paidAt}`);
    if (payment.cajero) add(`Cajero: ${payment.cajero}`);
    if (method) add(`Método de pago: ${method}`);
  }
  if (account.test && !payment) center('PRUEBA - SIN COBRO');
  if (discountPreview) center('SIMULACIÓN DE DESCUENTO');
  rule();
  center('RESUMEN DEL PEDIDO');
  const senior = account.descuento_promocion ?? account.descuento_tercera_edad;
  const allocations = new Map(senior?.allocations.map(item => [item.detailId,item]));
  const breakdown = prebillBreakdown(account.items,includeEstimates);
  for (const [index,item] of breakdown.lines.entries()) {
    if (index > 0) add('');
    const qty = quantity(item.cantidad);
    const label = qty === '1' ? item.producto : `${qty} x ${item.producto}`;
    const hasIsv = item.tasa_isv === 15 || item.tasa_isv === 18;
    if (hasIsv) {
      pair(label,money(item.subtotal_sin_isv));
      const allocation = allocations.get(item.detalle_id);
      if (allocation) pair('Descuento (' + senior.name + ')', '- ' + money(allocation.discount / 100));
      pair(`ISV(${item.tasa_isv}%)`,money(Number(item.importe_isv) - (allocation?.taxReduction ?? 0) / 100));
      pair('Total',money(Number(item.importe) - ((allocation?.discount ?? 0) + (allocation?.taxReduction ?? 0)) / 100));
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
    pair('ISV 15%:',money(Number(breakdown.summary.isv15) - (senior?.tax15 ?? 0) / 100));
    pair('ISV 18%:',money(Number(breakdown.summary.isv18) - (senior?.tax18 ?? 0) / 100));
  }
  if (senior || discountPreview) {
    const discount = senior ? { name: senior.name, amount: senior.amount / 100 } : discountPreview;
    add('DESCUENTOS Y REBAJAS');
    pair(`(${discount.name})`, '- ' + money(discount.amount));
  } else {
    pair('DESCUENTOS Y REBAJAS',money(0));
  }
  pair('PROPINA',money(account.propina ?? 0));
  if (payment) {
    pair('TOTAL PAGADO',money(payment.total));
    if (payment.metodo === 'cash' && payment.recibido != null) {
      const received = Math.round(Number(payment.recibido)*100);
      const total = Math.round(Number(payment.total)*100);
      pair('EFECTIVO RECIBIDO',money(payment.recibido));
      pair('CAMBIO',money((received-total)/100));
    }
  } else {
    pair('TOTAL A PAGAR',money(account.total_con_propina ?? account.total));
  }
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

export function seniorDiscount(items, portions) {
  return percentageDiscount(items,25,'Tercera edad',new Map(Object.entries(portions)));
}

export function promotionDiscount(items) {
  return percentageDiscount(items,10,'Promoción');
}

function percentageDiscount(items,percent,name,selected) {
  if (!items.length || selected?.size === 0) return null;
  const allocations = [];
  for (const item of items) {
    if (selected && !selected.has(item.detalle_id)) continue;
    const quantity = Number(item.cantidad);
    const units = selected ? selected.get(item.detalle_id) : quantity;
    selected?.delete(item.detalle_id);
    const rate = item.tasa_isv;
    if (!Number.isFinite(units) || units <= 0 || (selected && !Number.isSafeInteger(units)) || units > quantity || ![15, 18].includes(rate)) return null;
    // Distribuye la base y el ISV de la línea entre las unidades elegidas.
    // El factor 100 convierte lempiras a centavos. Se redondea cada importe al centavo
    // antes de calcular el descuento y de comparar el ISV original con el recalculado.
    const base = Math.round(Number(item.subtotal_sin_isv) * 100 * units / quantity);
    const discount = Math.round(base * percent / 100);
    const originalTax = Math.round(Number(item.importe_isv) * 100 * units / quantity);
    const taxReduction = originalTax - Math.round((base - discount) * rate / 100);
    if (!Number.isSafeInteger(discount) || discount <= 0 || taxReduction < 0) return null;
    allocations.push({ detailId: item.detalle_id, units, rate, base, discount, taxReduction });
  }
  if (selected?.size) return null;
  return {
    name,
    allocations,
    amount: allocations.reduce((total, item) => total + item.discount, 0),
    tax15: allocations.reduce((total, item) => total + (item.rate === 15 ? item.taxReduction : 0), 0),
    tax18: allocations.reduce((total, item) => total + (item.rate === 18 ? item.taxReduction : 0), 0),
  };
}

export function seniorBirthDateStatus(birthDate, today) {
  if (!birthDate) return { age: null, error: 'Ingresa la fecha de nacimiento.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate < '0001-01-01' || birthDate > today) {
    return { age: null, error: 'Ingresa una fecha de nacimiento válida.' };
  }
  const date = new Date(birthDate + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate) {
    return { age: null, error: 'Ingresa una fecha de nacimiento válida.' };
  }
  const age = Number(today.slice(0, 4)) - date.getUTCFullYear() -
    Number(today.slice(5) < birthDate.slice(5));
  return { age, error: age < 60 ? 'No cumple el requisito de edad para el descuento de tercera edad. Debe tener al menos 60 años cumplidos.' : '' };
}
