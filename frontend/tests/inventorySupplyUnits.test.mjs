// Comprueba las unidades que ofrece el catálogo por modalidad y categoría.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inventorySupplyUnits } from '../app/utils/inventorySupplyUnits.js'

test('Unidades por modalidad y unión híbrida sin duplicados', () => {
  const unidadesEnBruto = inventorySupplyUnits('bruto').map(([codigo]) => codigo)
  const unidadesPorcionadas = inventorySupplyUnits('porcionado').map(([codigo]) => codigo)
  const unidadesMixtas = inventorySupplyUnits('mixto').map(([codigo]) => codigo)

  assert.deepEqual(unidadesEnBruto, ['lb', 'kg', 'L', 'caja', 'carton', 'unidad'])
  assert.deepEqual(unidadesPorcionadas, ['oz', 'g', 'mg', 'ml', 'unidad'])
  assert.deepEqual(new Set(unidadesMixtas), new Set([...unidadesEnBruto, ...unidadesPorcionadas]))
  assert.equal(unidadesMixtas.length, new Set(unidadesMixtas).size)
  assert.deepEqual(inventorySupplyUnits('otro'), [])
})

test('Volumen solo Bebidas y cajas disponibles para bebidas porcionadas', () => {
  for (const modalidad of ['bruto', 'porcionado', 'mixto']) {
    const unidadesCarnes = inventorySupplyUnits(modalidad, 'carnes')
    assert.ok(unidadesCarnes.every(([codigo]) => codigo !== 'L' && codigo !== 'ml'))
  }

  const bebidasEnBruto = inventorySupplyUnits('bruto', 'bebidas')
  const carnesPorcionadas = inventorySupplyUnits('porcionado', 'carnes')
  const bebidasMixtas = inventorySupplyUnits('mixto', 'bebidas')
  const bebidasPorcionadas = inventorySupplyUnits('porcionado', 'bebidas')

  assert.ok(bebidasEnBruto.some(([codigo]) => codigo === 'L'))
  assert.ok(carnesPorcionadas.every(([codigo]) => codigo !== 'caja' && codigo !== 'carton'))
  assert.ok(bebidasMixtas.some(([codigo]) => codigo === 'L'))
  assert.ok(bebidasMixtas.some(([codigo]) => codigo === 'ml'))

  for (const unidadEsperada of ['ml', 'caja', 'carton']) {
    assert.ok(bebidasPorcionadas.some(([codigo]) => codigo === unidadEsperada))
  }
})

test('Refrescos ofrece solo volumen ML con las presentaciones marcadas', async () => {
  const { softDrinkVolumes } = await import('../app/utils/softDrinkVolumes.js')
  assert.deepEqual(softDrinkVolumes.map(([volumen]) => volumen), ['354', '500', '1000', '2000', '3000'])

  for (const modalidad of ['bruto', 'porcionado', 'mixto']) {
    assert.deepEqual(inventorySupplyUnits(modalidad, 'refrescos'), [['ml', 'Mililitros']])
  }
})

test('Bebidas alcohólicas separan volumen de la unidad de almacenamiento', async () => {
  const { isBottledDrinkCategory, drinkVolumeOptions } = await import('../app/utils/softDrinkVolumes.js')

  assert.equal(isBottledDrinkCategory('alcoholicas'), true)
  assert.equal(isBottledDrinkCategory('carnes'), false)
  assert.ok(drinkVolumeOptions('alcoholicas').some(([volumen]) => volumen === '355'))
  assert.deepEqual(inventorySupplyUnits('porcionado', 'alcoholicas'), [['ml', 'Mililitros']])
})
