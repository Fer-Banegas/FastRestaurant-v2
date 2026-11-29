/* Este archivo reúne el funcionamiento de soft drink volumes. */
export const softDrinkVolumes=[
 ['354','Lata · 354 ml'],['500','Personal · 500 ml'],['1000','1 litro · 1,000 ml'],
 ['2000','2 litros · 2,000 ml'],['3000','3 litros · 3,000 ml']
]

export const alcoholicDrinkVolumes=[
 ['330','330 ml'],['354','354 ml'],['355','355 ml'],['473','473 ml'],['500','500 ml'],
 ['650','650 ml'],['700','700 ml'],['750','750 ml'],['1000','1 litro · 1,000 ml'],
 ['2000','2 litros · 2,000 ml'],['3000','3 litros · 3,000 ml']
]
/* Comprueba los datos que corresponden a categoría. */
export const isBottledDrinkCategory=category=>['refrescos','alcoholicas'].includes(category)
/* Prepara los datos de opciones que usa esta operación. */
export const drinkVolumeOptions=category=>category==='alcoholicas'?alcoholicDrinkVolumes:softDrinkVolumes
