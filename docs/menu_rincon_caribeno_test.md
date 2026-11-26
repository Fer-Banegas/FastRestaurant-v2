# Menú de Rincón Caribeño para pruebas

Carga confirmada en `fastrestaurant_v2_test`, sucursal `PRUEBAS-CENTRO`. El menú tiene 40 altas de comida (desayunos, aperitivos, mariscos, platos fuertes y pikaderas), 52 bebidas y 90 entradas de Extras. Las 90 incluyen 88 insumos de comida con un extra individual activo, el paquete de dos tortillas de harina y la segunda tarifa de tostones. La carta no trae postres. Se conservó el platillo existente `MEN-001`.

- Se mantuvieron las tarifas impresas. Los precios de prueba de extras sin tarifa son 1.6 veces el costo de inventario, redondeados al múltiplo superior de L 5, con L 5 de mínimo. Una tortilla de harina vale L 15, la mitad de la orden de dos que vale L 30. Estos valores son estimaciones comerciales de prueba y no cotizaciones locales por cada producto.
- Tostones figura a L 30 y a L 40 en distintas páginas. L 30 es la tarifa activa para personalizar. La variante de L 40 quedó registrada inactiva porque dos tarifas activas para la misma porción dejarían el precio automático sin resolver.
- Se declararon elecciones base en las notas de las recetas cuando la carta deja elegir. Por ejemplo, jugo de naranja en los desayunos, tajadas verdes como complemento de mariscos y dos salsas de la carta para cada pikadera. Se usó aderezo para agrupar preparaciones que comparten un insumo en inventario. El precio y el costo se calculan para esa composición base.
- En las bebidas mezcladas, las recetas usan las porciones enteras disponibles. Cuando se utiliza parte de un mezclador envasado, la receta cuenta un envase abierto y la nota indica cuánto servir. El mojito usa 45 ml de ron blanco, 30 ml de jugo de limón, 20 ml de jarabe, ocho hojas de menta, hielo y unos 90 ml de soda. Las medidas son adaptaciones de prueba, no una transcripción de la fórmula de bar del restaurante.
- Carne molida para tajadas, ribeye y cola de langosta estaban en el catálogo de comida sin disponible. Se registraron porciones simuladas en Freezer 1 con el folio `ENT-KYASM6E6-5VSE`. Se verificó que las 88 porciones de comida están disponibles para personalización. Las bebidas y los insumos exclusivos de barra quedan fuera de Extras.

## Fuentes de las adaptaciones

- [Recetario oficial de International Bartenders Association](https://iba-world.com/cocktails/) y [daiquiri de IBA](https://iba-world.com/iba-cocktail/daiquiri/).
- [Playa Azul adaptado del Blue Lagoon de Senior Liqueur](https://www.curacaoliqueur.com/cocktails/blue-lagoon), [Miami Vice de Liquor.com](https://www.liquor.com/recipes/miami-vice/) y [michelada de Modelo](https://www.modelousa.com/es/pages/recipe/michelada).
- [Costos de la carga anterior y referencias de mercado hondureño](carga_carta_rincon_caribeno_test.md) y [comparación de extras en un restaurante hondureño](https://vista-al-rio.menu-pick.com/menu).
- [Composiciones y medidas cargadas](../database/postgresql/seeds/015_carta_menu_rincon_caribeno_test.json).

## Costos y márgenes al momento de la carga

Importes en lempiras. El costo se calculó con el costo ponderado de los lotes disponibles y las cantidades de cada receta. El margen bruto se calculó como la ganancia bruta dividida entre el precio de venta. El sistema recalcula el costo cuando cambian los lotes disponibles.

### Entradas

| Código | Producto | Precio | Costo | Ganancia bruta | Margen |
|---|---|---:|---:|---:|---:|
| MEN-006 | Chicken Fingers | 190.00 | 54.60 | 135.40 | 71.26% |
| MEN-007 | Fish Fingers | 190.00 | 68.60 | 121.40 | 63.89% |
| MEN-008 | Alitas BBQ/Búfalo | 185.00 | 74.48 | 110.52 | 59.74% |
| MEN-009 | Club Sándwich | 180.00 | 106.10 | 73.90 | 41.06% |
| MEN-010 | Bacon Burger | 200.00 | 111.10 | 88.90 | 44.45% |
| MEN-011 | Nachos Chili | 195.00 | 64.00 | 131.00 | 67.18% |
| MEN-012 | Nachos de pollo | 180.00 | 66.00 | 114.00 | 63.33% |
| MEN-013 | Baleadas Teleñas | 140.00 | 63.33 | 76.67 | 54.76% |
| MEN-022 | Ceviche de Camarón | 250.00 | 98.50 | 151.50 | 60.60% |
| MEN-023 | Ceviche de Caracol | 250.00 | 79.50 | 170.50 | 68.20% |
| MEN-024 | Ceviche Mixto | 300.00 | 158.50 | 141.50 | 47.17% |
| MEN-039 | Pikadera Clásica | 400.00 | 313.73 | 86.27 | 21.57% |
| MEN-040 | Pikadera Del Mar | 420.00 | 262.00 | 158.00 | 37.62% |
| MEN-041 | Pikadera Casual | 380.00 | 136.38 | 243.62 | 64.11% |

### Desayunos, mariscos y platos fuertes

| Código | Producto | Precio | Costo | Ganancia bruta | Margen |
|---|---|---:|---:|---:|---:|
| MEN-002 | Continental | 160.00 | 76.16 | 83.84 | 52.40% |
| MEN-003 | Ranchero | 160.00 | 86.66 | 73.34 | 45.84% |
| MEN-004 | Burrita | 160.00 | 71.83 | 88.17 | 55.11% |
| MEN-005 | Panqueques | 140.00 | 60.00 | 80.00 | 57.14% |
| MEN-014 | Pescado frito entero | 290.00 | 100.00 | 190.00 | 65.52% |
| MEN-015 | Pescado frito entero (segunda tarifa) | 310.00 | 119.00 | 191.00 | 61.61% |
| MEN-016 | Filete de Pescado | 240.00 | 106.50 | 133.50 | 55.63% |
| MEN-017 | Camarón | 290.00 | 117.50 | 172.50 | 59.48% |
| MEN-018 | Caracol | 250.00 | 107.50 | 142.50 | 57.00% |
| MEN-019 | Sopa de caracol | 320.00 | 188.60 | 131.40 | 41.06% |
| MEN-020 | Sopa de camarón | 350.00 | 128.60 | 221.40 | 63.26% |
| MEN-021 | Sopa Marinera | 370.00 | 290.60 | 79.40 | 21.46% |
| MEN-025 | Churrasco | 300.00 | 231.65 | 68.35 | 22.78% |
| MEN-026 | Pasta Alfredo de Pollo | 180.00 | 71.00 | 109.00 | 60.56% |
| MEN-027 | Pasta Alfredo de Pollo y Brócoli | 190.00 | 94.00 | 96.00 | 50.53% |
| MEN-028 | Pasta de camarones al ajo | 200.00 | 95.50 | 104.50 | 52.25% |
| MEN-029 | Pasta Carbonara | 160.00 | 53.00 | 107.00 | 66.88% |
| MEN-030 | Mar y Tierra | 280.00 | 219.73 | 60.27 | 21.52% |
| MEN-031 | Cena Típica | 230.00 | 156.33 | 73.67 | 32.03% |
| MEN-032 | Caribeño | 270.00 | 175.00 | 95.00 | 35.19% |
| MEN-033 | Pechuga Caribeña | 260.00 | 153.00 | 107.00 | 41.15% |
| MEN-034 | Churrasco Catracho | 350.00 | 170.09 | 179.91 | 51.40% |
| MEN-035 | Pechuga de pollo catracha | 250.00 | 95.00 | 155.00 | 62.00% |
| MEN-036 | Camarón en coco | 300.00 | 123.00 | 177.00 | 59.00% |
| MEN-037 | Salteado de pollo | 180.00 | 70.60 | 109.40 | 60.78% |
| MEN-038 | Filete de pescado a la plancha | 200.00 | 78.00 | 122.00 | 61.00% |

### Bebidas

| Código | Producto | Precio | Costo | Ganancia bruta | Margen |
|---|---|---:|---:|---:|---:|
| MEN-042 | Limonada | 55.00 | 13.00 | 42.00 | 76.36% |
| MEN-043 | Limonada fresa | 110.00 | 24.00 | 86.00 | 78.18% |
| MEN-044 | Limonada menta | 110.00 | 16.00 | 94.00 | 85.45% |
| MEN-045 | Limonada cereza | 95.00 | 20.00 | 75.00 | 78.95% |
| MEN-046 | Limonada con soda | 110.00 | 21.00 | 89.00 | 80.91% |
| MEN-047 | Maracuyá | 55.00 | 17.00 | 38.00 | 69.09% |
| MEN-048 | Guanábana | 55.00 | 19.00 | 36.00 | 65.45% |
| MEN-049 | Piña | 55.00 | 14.00 | 41.00 | 74.55% |
| MEN-050 | Coca-Cola | 45.00 | 19.00 | 26.00 | 57.78% |
| MEN-051 | Coca-Cola Zero | 45.00 | 18.20 | 26.80 | 59.56% |
| MEN-052 | Canada Dry | 45.00 | 21.50 | 23.50 | 52.22% |
| MEN-053 | Canada Dry Zero | 45.00 | 22.00 | 23.00 | 51.11% |
| MEN-054 | Té frío | 45.00 | 24.00 | 21.00 | 46.67% |
| MEN-055 | Salva Vida | 55.00 | 27.80 | 27.20 | 49.45% |
| MEN-056 | Barena | 55.00 | 28.00 | 27.00 | 49.09% |
| MEN-057 | Imperial | 55.00 | 21.50 | 33.50 | 60.91% |
| MEN-058 | Ultra | 75.00 | 31.30 | 43.70 | 58.27% |
| MEN-059 | Corona | 75.00 | 37.00 | 38.00 | 50.67% |
| MEN-060 | Miller Draft | 75.00 | 33.17 | 41.83 | 55.77% |
| MEN-061 | Bud Light | 60.00 | 30.00 | 30.00 | 50.00% |
| MEN-062 | Black Label sencillo | 170.00 | 63.00 | 107.00 | 62.94% |
| MEN-063 | Black Label doble | 260.00 | 126.00 | 134.00 | 51.54% |
| MEN-064 | Buchanan sencillo | 180.00 | 69.00 | 111.00 | 61.67% |
| MEN-065 | Buchanan doble | 290.00 | 138.00 | 152.00 | 52.41% |
| MEN-066 | Cuba Libre | 140.00 | 56.00 | 84.00 | 60.00% |
| MEN-067 | Shot tequila 1800 Cristalino | 120.00 | 75.41 | 44.59 | 37.16% |
| MEN-068 | Shot tequila José Cuervo | 80.00 | 38.40 | 41.60 | 52.00% |
| MEN-069 | Shot vodka | 70.00 | 30.00 | 40.00 | 57.14% |
| MEN-070 | Vodka Tonic | 130.00 | 56.00 | 74.00 | 56.92% |
| MEN-071 | Gin Tonic | 150.00 | 73.40 | 76.60 | 51.07% |
| MEN-072 | Gin de fresa | 160.00 | 91.40 | 68.60 | 42.88% |
| MEN-073 | Mix michelada adicional | 80.00 | 14.00 | 66.00 | 82.50% |
| MEN-074 | Michelada · Cerveza nacional | 170.00 | 49.30 | 120.70 | 71.00% |
| MEN-075 | Michelada · Cerveza internacional | 190.00 | 58.50 | 131.50 | 69.21% |
| MEN-076 | Michelada · Maracuyá | 200.00 | 59.30 | 140.70 | 70.35% |
| MEN-077 | Piña Colada | 170.00 | 51.00 | 119.00 | 70.00% |
| MEN-078 | Mojito | 140.00 | 63.50 | 76.50 | 54.64% |
| MEN-079 | Mojito de fresa | 170.00 | 75.50 | 94.50 | 55.59% |
| MEN-080 | Mojito de maracuyá | 180.00 | 73.50 | 106.50 | 59.17% |
| MEN-081 | Daiquiri | 170.00 | 40.50 | 129.50 | 76.18% |
| MEN-082 | Margarita | 170.00 | 64.90 | 105.10 | 61.82% |
| MEN-083 | Playa Azul | 170.00 | 93.50 | 76.50 | 45.00% |
| MEN-084 | Tequila Sunrise | 175.00 | 54.90 | 120.10 | 68.63% |
| MEN-085 | Miami Vice | 175.00 | 71.00 | 104.00 | 59.43% |
| MEN-086 | Bloody Mary | 140.00 | 56.50 | 83.50 | 59.64% |
| MEN-087 | Sangría | 200.00 | 68.50 | 131.50 | 65.75% |
| MEN-088 | Black Label | 3,500.00 | 1,050.00 | 2,450.00 | 70.00% |
| MEN-089 | Buchanan | 2,900.00 | 1,150.00 | 1,750.00 | 60.34% |
| MEN-090 | 1800 Cristalino | 2,700.00 | 1,173.00 | 1,527.00 | 56.56% |
| MEN-091 | José Cuervo | 1,500.00 | 640.00 | 860.00 | 57.33% |
| MEN-092 | Flor de Caña 12 años | 1,500.00 | 900.00 | 600.00 | 40.00% |
| MEN-093 | Gin | 1,900.00 | 790.00 | 1,110.00 | 58.42% |

### Extras

| Código | Producto | Precio | Costo | Ganancia bruta | Margen |
|---|---|---:|---:|---:|---:|
| MEN-094 | 3 Tortillas maíz | 20.00 | 5.00 | 15.00 | 75.00% |
| MEN-095 | 2 Tortillas harina | 30.00 | 11.00 | 19.00 | 63.33% |
| MEN-096 | Frijoles | 30.00 | 10.00 | 20.00 | 66.67% |
| MEN-097 | Queso crema | 15.00 | 7.50 | 7.50 | 50.00% |
| MEN-098 | Mantequilla | 15.00 | 6.50 | 8.50 | 56.67% |
| MEN-099 | Tajadas de plátano maduro | 30.00 | 3.00 | 27.00 | 90.00% |
| MEN-100 | Frutas | 50.00 | 15.00 | 35.00 | 70.00% |
| MEN-101 | 1 Chorizo parrillero | 25.00 | 13.00 | 12.00 | 48.00% |
| MEN-102 | 1 Jamón | 20.00 | 6.50 | 13.50 | 67.50% |
| MEN-103 | Huevo | 25.00 | 20.33 | 4.67 | 18.68% |
| MEN-104 | Pan tostado | 20.00 | 3.00 | 17.00 | 85.00% |
| MEN-105 | Tajadas de plátano verde | 30.00 | 12.00 | 18.00 | 60.00% |
| MEN-106 | Papas fritas | 30.00 | 15.60 | 14.40 | 48.00% |
| MEN-107 | Tostones | 30.00 | 8.00 | 22.00 | 73.33% |
| MEN-108 | Tostones (complemento de Mariscos) (inactivo) | 40.00 | 8.00 | 32.00 | 80.00% |
| MEN-109 | Papa salteada | 30.00 | 11.00 | 19.00 | 63.33% |
| MEN-110 | Arroz blanco | 20.00 | 7.60 | 12.40 | 62.00% |
| MEN-111 | Rice and beans | 30.00 | 12.00 | 18.00 | 60.00% |
| MEN-112 | 1 Limón | 15.00 | 4.00 | 11.00 | 73.33% |
| MEN-113 | Escabeche | 20.00 | 7.00 | 13.00 | 65.00% |
| MEN-114 | Orden de vegetales | 50.00 | 14.00 | 36.00 | 72.00% |
| MEN-115 | Ensalada verde | 30.00 | 3.00 | 27.00 | 90.00% |
| MEN-116 | BBQ | 40.00 | 6.00 | 34.00 | 85.00% |
| MEN-117 | Tártara | 40.00 | 7.00 | 33.00 | 82.50% |
| MEN-118 | Búfalo | 40.00 | 8.00 | 32.00 | 80.00% |
| MEN-119 | Honey Mustard | 40.00 | 8.00 | 32.00 | 80.00% |
| MEN-120 | Salsa Chipotle | 40.00 | 8.50 | 31.50 | 78.75% |
| MEN-121 | Salsa Hondureña | 40.00 | 6.00 | 34.00 | 85.00% |
| MEN-122 | Salsa de la casa | 40.00 | 7.00 | 33.00 | 82.50% |
| MEN-123 | Carne de Res 8oz | 175.00 | 108.73 | 66.27 | 37.87% |
| MEN-124 | Carne para Hamburguesas | 85.00 | 52.00 | 33.00 | 38.82% |
| MEN-125 | Carne molida para tajadas | 70.00 | 42.00 | 28.00 | 40.00% |
| MEN-126 | Alitas | 75.00 | 45.88 | 29.12 | 38.83% |
| MEN-127 | Ribeye | 315.00 | 195.00 | 120.00 | 38.10% |
| MEN-128 | Pollo 10oz | 75.00 | 44.00 | 31.00 | 41.33% |
| MEN-129 | Camarones 6unidades | 115.00 | 70.00 | 45.00 | 39.13% |
| MEN-130 | Caracol para Sopas | 225.00 | 139.00 | 86.00 | 38.22% |
| MEN-131 | Langosta (cola) | 235.00 | 145.00 | 90.00 | 38.30% |
| MEN-132 | Ensalada de lechuga | 10.00 | 3.50 | 6.50 | 65.00% |
| MEN-133 | Pan Blanco | 15.00 | 9.00 | 6.00 | 40.00% |
| MEN-134 | Tortilla de Harina | 15.00 | 5.50 | 9.50 | 63.33% |
| MEN-135 | Tortilla de Maiz | 30.00 | 16.00 | 14.00 | 46.67% |
| MEN-136 | Panqueques | 15.00 | 7.00 | 8.00 | 53.33% |
| MEN-137 | Pescado Frito Entero | 115.00 | 69.00 | 46.00 | 40.00% |
| MEN-138 | Churrasco | 310.00 | 192.15 | 117.85 | 38.02% |
| MEN-139 | Churrasco Catracho porcionado | 180.00 | 112.09 | 67.91 | 37.73% |
| MEN-140 | Pechuga de pollo catracha | 55.00 | 32.00 | 23.00 | 41.82% |
| MEN-141 | Pollo a la plancha en fajitas | 60.00 | 36.00 | 24.00 | 40.00% |
| MEN-142 | Deditos de pollo empanizados | 55.00 | 32.00 | 23.00 | 41.82% |
| MEN-143 | Pollo en trocitos para nachos | 35.00 | 19.00 | 16.00 | 45.71% |
| MEN-144 | Carne chili para nachos | 45.00 | 27.00 | 18.00 | 40.00% |
| MEN-145 | Tocino | 20.00 | 12.00 | 8.00 | 40.00% |
| MEN-146 | Camarón empanizado | 125.00 | 77.00 | 48.00 | 38.40% |
| MEN-147 | Camarón para ceviche o sopa | 130.00 | 79.00 | 51.00 | 39.23% |
| MEN-148 | Filete de pescado | 85.00 | 52.00 | 33.00 | 38.82% |
| MEN-149 | Deditos de pescado empanizados (Fish Fingers) | 75.00 | 46.00 | 29.00 | 38.67% |
| MEN-150 | Filete de pescado empanizado | 100.00 | 60.00 | 40.00 | 40.00% |
| MEN-151 | Pescado entero grande para freír | 145.00 | 88.00 | 57.00 | 39.31% |
| MEN-152 | Caracol para ajillo, ceviche o marinera | 100.00 | 60.00 | 40.00 | 40.00% |
| MEN-153 | Caracol empanizado | 110.00 | 67.00 | 43.00 | 39.09% |
| MEN-154 | Aros de calamar para sopa | 45.00 | 27.00 | 18.00 | 40.00% |
| MEN-155 | Aros de calamar empanizados | 75.00 | 45.00 | 30.00 | 40.00% |
| MEN-156 | Jaiba para marinera | 55.00 | 32.00 | 23.00 | 41.82% |
| MEN-157 | Papas wedges sazonadas | 25.00 | 13.00 | 12.00 | 48.00% |
| MEN-158 | Papa para hornear | 20.00 | 12.00 | 8.00 | 40.00% |
| MEN-159 | Brócoli para guarnición | 35.00 | 19.00 | 16.00 | 45.71% |
| MEN-160 | Brócoli empanizado | 40.00 | 25.00 | 15.00 | 37.50% |
| MEN-161 | Zanahoria en bastones o salteado | 10.00 | 4.00 | 6.00 | 60.00% |
| MEN-162 | Apio en bastones | 10.00 | 4.00 | 6.00 | 60.00% |
| MEN-163 | Chimol | 15.00 | 6.50 | 8.50 | 56.67% |
| MEN-164 | Cebolla caramelizada | 15.00 | 6.50 | 8.50 | 56.67% |
| MEN-165 | Tomate y lechuga para hamburguesa o Club | 10.00 | 6.00 | 4.00 | 40.00% |
| MEN-166 | Pepinillos rebanados | 10.00 | 4.00 | 6.00 | 60.00% |
| MEN-167 | Mezcla de ceviche (cítricos y vegetales) | 20.00 | 12.00 | 8.00 | 40.00% |
| MEN-168 | Queso fresco para baleadas y platos catrachos | 15.00 | 9.00 | 6.00 | 40.00% |
| MEN-169 | Queso amarillo o cheddar en rebanada | 10.00 | 6.00 | 4.00 | 40.00% |
| MEN-170 | Queso cheddar para nachos | 30.00 | 16.00 | 14.00 | 46.67% |
| MEN-171 | Mantequilla amarilla | 10.00 | 5.00 | 5.00 | 50.00% |
| MEN-172 | Chips de tortilla de maíz | 25.00 | 14.00 | 11.00 | 44.00% |
| MEN-173 | Galletas soda para ceviche | 15.00 | 7.50 | 7.50 | 50.00% |
| MEN-174 | Pasta linguini seca | 25.00 | 13.00 | 12.00 | 48.00% |
| MEN-175 | Chimichurri | 15.00 | 7.50 | 7.50 | 50.00% |
| MEN-176 | Salsa ranchera | 15.00 | 7.00 | 8.00 | 53.33% |
| MEN-177 | Salsa Alfredo | 40.00 | 23.00 | 17.00 | 42.50% |
| MEN-178 | Salsa carbonara | 40.00 | 25.00 | 15.00 | 37.50% |
| MEN-179 | Salsa de coco | 35.00 | 19.00 | 16.00 | 45.71% |
| MEN-180 | Base de sopa costeña de coco y vegetales | 50.00 | 30.00 | 20.00 | 40.00% |
| MEN-181 | Aderezo al ajillo (aceite de oliva, ajo y hierbas) | 20.00 | 9.50 | 10.50 | 52.50% |
| MEN-182 | Salsa de soya para salteado | 10.00 | 4.00 | 6.00 | 60.00% |
| MEN-183 | Miel para panqueques | 15.00 | 8.00 | 7.00 | 46.67% |
