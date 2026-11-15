export const conservationOptions = [
  ['ambiente', 'Temperatura ambiente'],
  ['refrigerado', 'Refrigerado'],
  ['congelado', 'Congelado'],
]

export function compatibleConservation(enforced, locationType, supplyTypes) {
  return !enforced || Boolean(locationType && supplyTypes?.includes(locationType))
}
