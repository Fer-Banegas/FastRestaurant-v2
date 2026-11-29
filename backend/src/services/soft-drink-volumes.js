// Presentaciones seleccionadas expresamente por el propietario en su referencia.
/* Este archivo reúne los tamaños permitidos en las fichas de bebidas. */
export const softDrinkVolumes=['354','500','1000','2000','3000'];

export const alcoholicDrinkVolumes=['330','354','355','473','500','650','700','750','1000','2000','3000'];
/* Comprueba los datos que corresponden a categoría. */
export const isBottledDrinkCategory=category=>['Refrescos','Bebidas alcohólicas'].includes(category);
export const validDrinkVolume=(category,volume)=>(category==='Bebidas alcohólicas'?alcoholicDrinkVolumes:softDrinkVolumes).includes(volume);
