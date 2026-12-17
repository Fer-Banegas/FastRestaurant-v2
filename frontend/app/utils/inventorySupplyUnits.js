// Define las unidades disponibles según la modalidad y la categoría del insumo.
const unidadesEnBruto = [
  ['lb', 'Libras'],
  ['kg', 'Kilogramos'],
  ['L', 'Litros'],
  ['caja', 'Cajas'],
  ['carton', 'Cartones'],
  ['unidad', 'Unidades'],
]

const unidadesPorcionadas = [
  ['oz', 'Onzas'],
  ['g', 'Gramos'],
  ['mg', 'Miligramos'],
  ['ml', 'Mililitros'],
  ['unidad', 'Unidades'],
]

export function inventorySupplyUnits(modalidad, categoria) {
  // En refrescos y bebidas alcohólicas se indica el volumen de cada envase.
  if (categoria === 'refrescos' || categoria === 'alcoholicas') {
    return [['ml', 'Mililitros']]
  }

  let unidades = []

  if (modalidad === 'bruto') {
    unidades = unidadesEnBruto
  } else if (modalidad === 'porcionado') {
    unidades = unidadesPorcionadas
  } else if (modalidad === 'mixto') {
    // Las unidades en bruto aparecen primero y tienen prioridad si se repite un código.
    unidades = [...unidadesEnBruto]
    for (const unidad of unidadesPorcionadas) {
      const [codigo] = unidad
      const yaEstaEnBruto = unidadesEnBruto.some(([codigoEnBruto]) => codigoEnBruto === codigo)
      if (!yaEstaEnBruto) unidades.push(unidad)
    }
  }

  // Cuando se consulta una modalidad sin categoría se devuelve su catálogo general.
  if (categoria !== undefined && categoria !== 'bebidas') {
    unidades = unidades.filter(([codigo]) => codigo !== 'L' && codigo !== 'ml')
  }

  if (categoria === 'bebidas' && modalidad === 'porcionado') {
    unidades = [...unidades, ['caja', 'Cajas'], ['carton', 'Cartones']]
  }

  return unidades
}
