// Cada código conserva su dimensión física y las modalidades que admiten su uso.
// CAJA y CARTON miden empaques. El contenido físico se registra por separado.
export const supplyUnitDefinitions = {
  LB: { dimension: 'masa', modes: ['bruto', 'mixto'] },
  KG: { dimension: 'masa', modes: ['bruto', 'mixto'] },
  L: { dimension: 'volumen', modes: ['bruto', 'porcionado', 'mixto'] },
  CAJA: { dimension: 'conteo', modes: ['bruto', 'mixto'] },
  CARTON: { dimension: 'conteo', modes: ['bruto', 'mixto'] },
  UNIDAD: { dimension: 'conteo', modes: ['bruto', 'porcionado', 'mixto'] },
  OZ: { dimension: 'masa', modes: ['porcionado', 'mixto'] },
  G: { dimension: 'masa', modes: ['porcionado', 'mixto'] },
  MG: { dimension: 'masa', modes: ['porcionado', 'mixto'] },
  ML: { dimension: 'volumen', modes: ['bruto', 'porcionado', 'mixto'] },
};
