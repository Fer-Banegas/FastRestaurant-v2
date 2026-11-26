# Carga de prueba de la carta de Rincón Caribeño

El 22 de noviembre de 2026 se registraron 2,378 porciones o envases simulados en `fastrestaurant_v2_test`, sucursal `PRUEBAS-CENTRO`. Se crearon 117 fichas y se reutilizaron 25 por código. Los 142 insumos de la carga tienen costo positivo, mínimo y saldo superior al mínimo, y aparecen en el selector de ingredientes de recetas. Se verificaron los saldos de los insumos en bruto antes y después de la transacción.

| Ubicación | Fichas con ingreso | Porciones o envases simulados |
|---|---:|---:|
| Almacen Seco 1 | 27 | 424 |
| Freezer 1 | 31 | 530 |
| Refrigerador cocina | 48 | 756 |
| Refrigerador Piscina | 36 | 668 |
| **Total** | **142** | **2,378** |

Folios de la carga simulada: `ENT-H4L08G7T-O61J`, `ENT-6XGMNZFK-MLO2`, `ENT-ZCNBO0K9-5ATS`, `ENT-BOEW61DS-RV8F` y `ENT-YVW9LFJU-R7TH`. Los lotes llevan el prefijo `RC-PRUEBA-20261122`. Se registraron con un proveedor identificado como simulado. Las cantidades iniciales, costos y fechas se usan exclusivamente para pruebas. Botellas y medidas se cargaron como lotes de prueba independientes ya fraccionados, sin consumir botellas ni registrar producción interna.

## Equivalencias y decisiones

- Se reutilizaron, entre otros, `INS-066` para arroz blanco, `INS-065` para rice and beans, `INS-052` para tostones y `INS-046` para camarones de seis unidades. Se conservó el historial previo y sus mínimos. El selector puede mostrar un costo ponderado entre lotes anteriores y nuevos.
- Las papas wedges sazonadas, la papa salteada y la papa para hornear tienen fichas propias. Para las papas fritas se usó provisionalmente la ficha existente `INS-068` «Papas» de 120 g. Su nombre genérico requiere confirmación antes de usarla comercialmente.
- La orden de tres tortillas de maíz es una presentación distinta de la ficha existente de diez tortillas. Churrasco Catracho tiene la presentación de 7 oz descrita en la carta. Churrasco normal reutiliza la ficha existente de 12 oz y las fajitas de res reutilizan la ficha de 8 oz.
- La Pikadera Clásica impresa indica caracol empanizado. También se incluyó brócoli empanizado por la indicación del propietario, como componente distinto disponible para armar platillos.
- La limonada clásica, de fresa, de menta, de cereza y con soda se guardaron como fichas individuales refrigeradas de 12 fl oz estadounidenses (354.882 ml). Se conservó aparte la limonada histórica de 200 ml. Coca-Cola original se preparó como PET de 500 ml. Coca-Cola Zero se cargó como lata simulada de 500 ml según el encargo. La fuente local consultada confirma el volumen de 500 ml sin confirmar el envase lata, por lo que debe verificarse el SKU antes de comprar.
- Se conservaron las fichas históricas de ensalada de 5 g y 10 g con sus unidades declaradas. Esos gramajes merecen revisión antes de tratar cada ficha como una orden de venta.

## Costos de inventario

Son referencias de simulación por porción o envase. Para componentes preparados se estimaron ingredientes, rendimiento y preparación. Los importes sin una presentación comparable en la fuente son aproximaciones. No representan una factura ni una cotización de proveedor. Los costos de bebidas envasadas se estimaron por unidad y las medidas de marcas con botella cotizada se prorratearon por volumen. Los precios de las cartas permanecen como referencia comercial separada.

- [SAG–SIMPAH, hortalizas en San Pedro Sula, 19 de noviembre de 2026](https://sag.gob.hn/wp-content/uploads/2026/11/SPSCA_HOR_20261119_195-1.pdf)
- [SAG–SIMPAH, granos del Zonal Belén, 9 de noviembre de 2026](https://sag.gob.hn/wp-content/uploads/2026/11/TGAZB_GBMN_20261109_206.pdf)
- [SAG–SIMPAH, frutas del Zonal Belén, 9 de noviembre de 2026](https://sag.gob.hn/wp-content/uploads/2026/11/TGAZB_FRU_20261109_206.pdf)
- [SAG–SIMPAH, productos pecuarios y mariscos, 29 de octubre de 2026](https://sag.gob.hn/wp-content/uploads/2026/10/TGA_PEC_20261029_40.pdf)
- [Referencia de filete de res de La Colonia](https://precioshn.com/tienda/lacolonia-hn/Supermercado/Carnes%20y%20Aves/Res?sort=nombre)
- [Walmart Honduras, bebidas y cervezas](https://www.walmart.com.hn/cervezas-vinos-y-licores/cervezas?map=category-1%2Ccategory-2&page=2)
- [Walmart Honduras, Coca-Cola](https://www.walmart.com.hn/coca-cola) y [Canada Dry](https://www.walmart.com.hn/canada-dry)
- [Supermercado El Éxito, 1800 Cristalino 700 ml](https://tiendaenlinea.supermercadoelexito.hn/shop/7501035013483-tequila-1800-cristalino-700ml-36249)

## Armar los platillos y cócteles

El [detalle de insumos y precios de la carta](../database/postgresql/seeds/014_carta_rincon_caribeno_test.json) conserva la presentación, costo referencial y mínimo propuesto, junto con los 52 precios de venta de bebidas que se pueden trasladar al menú al crear los productos. No se cargaron ventas ni se poblaron recetas del menú.

- **Churrasco**: churrasco de 12 oz, chimichurri, papas wedges y brócoli. **Pikadera Clásica**: fajitas de res de 8 oz, camarón empanizado de seis unidades, pollo en fajitas de 8 oz, caracol empanizado, tajadas verdes y dos salsas.
- **Mojito**: una medida de ron blanco, una de jugo de limón, una de jarabe simple, una porción de menta, hielo y un mezclador. Hay soda sin sabor y Canada Dry como opciones independientes. Fresa y pulpa de maracuyá también están disponibles para las variantes.
- **Piña colada y Miami Vice**: ron blanco, jugo de piña, crema de coco y hielo. Para Miami Vice está el mix de fresa. **Daiquiri**: ron blanco, limón y jarabe. **Margarita**: tequila, triple sec, limón y sal. **Playa Azul**: blue curaçao, destilado a elección y mezclador. **Tequila Sunrise**: tequila, naranja y granadina.
- **Bloody Mary**: vodka, jugo de tomate, limón y salsa inglesa con picante. **Sangría**: vino tinto y fruta porcionada. **Michelada**: cerveza de la carta y mezcla refrigerada, con pulpa de maracuyá para su variante.
- **Cuba Libre, Vodka Tonic y Gin Tonic**: las medidas de licor y los mezcladores se pueden seleccionar por separado. Las medidas simuladas de destilado son de 45 ml. La presentación doble usa dos medidas.

El ejecutor [014](../database/postgresql/seeds/014_carta_rincon_caribeno_test.mjs) verifica destino, cuenta y permisos efectivos. Se probó la transacción con reversión, se confirmó la misma operación con `--aplicar` y se comprobó que una segunda ejecución reconoce los cinco folios sin duplicarlos.
