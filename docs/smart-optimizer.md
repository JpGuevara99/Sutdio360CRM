# Smart Optimizer (medición de techos)

Para quién es: el equipo que visita leads y arma cotizaciones de techos de policarbonato.

## Para qué sirve

En la visita se mide el techo y, en el momento, se sabe cuántas planchas, perfiles, pernos y sellador hacen falta, a qué proveedor conviene comprar y cuánto cuestan los materiales. Después ese borrador se convierte en una cotización.

## Paso a paso

1. Menú **Smart Optimizer** › **+ Nuevo borrador**. También desde la ficha de un proyecto (o el panel lateral de Proyectos) › **Nueva medición**, que deja el proyecto ya elegido.
2. Ingresa las medidas (ancho, caída, pendiente, voladizo, aguas) o dibuja la forma del techo en la cuadrícula. Al cerrar la forma, escribe la medida real de cada lado (en el dibujo o en la lista): el cálculo usa esas medidas y el último lado se calcula solo. Si con esas medidas el último lado se desvía más de 2°, aparece un aviso para revisarlas.
3. Elige el calibre y revisa los resultados: costo por proveedor, resumen de compra, esquema de planchas.
4. **Guardar borrador**. Si aún no hay proyecto, se puede vincular después.
5. Con el borrador guardado y vinculado: **Crear cotización nueva** o **Agregar materiales** a una cotización existente del proyecto. Si un material ya estaba en esa cotización, se suma la cantidad.
6. En la cotización se agregan la mano de obra y los materiales extra. En el bloque **Medición del techo** se decide si la vista previa y el PDF muestran el esquema y el resumen de compra, y si ese resumen incluye proveedores y costos (por defecto no, para que el cliente no vea los costos).

Todo queda en el historial del proyecto: borrador creado, editado, vinculado y pasado a cotización.

## De dónde salen los precios

- **Proveedores** › ícono de etiqueta en cada proveedor: el precio que ese proveedor cobra por cada material de la lista de materiales. Se agregan buscando el material, y se editan (lápiz) o eliminan.
- Ese precio es distinto del precio de la **Lista de materiales**, que no cambia.
- El optimizador compara a los proveedores que tienen precios para las piezas del techo. Si a un proveedor le falta un precio (por ejemplo, pernos), para comparar se usa el más bajo de otro proveedor.
- Si ningún proveedor tiene precios, se usa la lista de materiales.
- Al agregar materiales a mano en una cotización, si hay precios de proveedores para ese material se puede elegir cuál usar.

## Qué material de la lista corresponde a cada pieza

El optimizador reconoce los materiales por el nombre (por ejemplo "Policarbonato 2,10 x 5,8 x 6mm", "Perfil H tipo clip ... 5,8 ml", "Perfil U 6 mm x 2,10", "Tornillos techo ...", "Sellador ..."). Si alguno no se reconoce, en la sección Materiales del optimizador › **Ver qué material de la lista se usa para cada pieza** se elige a mano y queda guardado para todos los borradores. Una pieza sin material en la lista no se puede pasar a la cotización.

## Límites

- Solo techos de policarbonato alveolar de 2,10 m de ancho, de 1 o 2 aguas.
- Es un cálculo referencial: las cantidades se confirman en terreno antes de comprar.
