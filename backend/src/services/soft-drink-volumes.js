// Los volúmenes se comparan como cadenas en mililitros, tal como llegan de las fichas.
export const softDrinkVolumes = ['354', '500', '1000', '2000', '3000'];
export const alcoholicDrinkVolumes = ['330', '354', '355', '473', '500', '650', '700', '750', '1000', '2000', '3000'];

export const isBottledDrinkCategory = categoria => ['Refrescos', 'Bebidas alcohólicas'].includes(categoria);

export const validDrinkVolume = (categoria, volumen) => {
  const volumenesPermitidos = categoria === 'Bebidas alcohólicas' ? alcoholicDrinkVolumes : softDrinkVolumes;
  return volumenesPermitidos.includes(volumen);
};
