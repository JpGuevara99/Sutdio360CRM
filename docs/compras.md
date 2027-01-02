# Compras

Para qué sirve: juntar todas las compras de la empresa en un lugar y decir de qué es cada una, de un proyecto o gasto general.

## Qué puedes hacer aquí

- Importar las facturas que aparecen en el Registro de Compras del SII.
- Agregar a mano lo que no viene en ese archivo, como las boletas.
- Asignar una compra, o varias juntas, a un proyecto o a gasto general.
- Descartar lo que no corresponde, por ejemplo una compra personal.

## Cómo se importa

1. En el SII, entra a **Registro de Compras y Ventas** y elige el mes.
2. Abre **Compras** y descarga el detalle (un archivo CSV).
3. En el CRM, entra a **Compras**, toca **Importar del SII** y elige el archivo. Puedes elegir varios meses a la vez.

## Cómo se conecta el SII

Un administrador abre **Preferencias** desde el círculo de la cuenta, toca **Conectar** e ingresa el RUT de la empresa, el RUT y la clave de un usuario autorizado y la API key de [SimpleAPI](https://www.simpleapi.cl), el servicio que lee el SII.

- Las facturas llegan solas cada 4 días con el plan gratis (10 consultas al mes), o cada día con uno mayor. Hasta el día 10 se consulta el mes anterior.
- **Actualizar desde el SII** trae al momento el mes que elijas y usa una consulta.
- Si el SII rechaza el ingreso, la conexión queda en pausa para no bloquear la clave. Se reactiva al guardarla de nuevo en Preferencias.
- Los documentos reclamados no se importan. Si una factura se reclama después de importada, hay que descartarla a mano.

Importar el mismo mes dos veces no duplica nada ni cambia lo ya asignado.

## Cómo se asigna

- **Proyecto:** la compra queda como gasto del proyecto y se ve en su ficha, en el panel lateral y en Finanzas. Si el proyecto tenía una orden de compra pendiente, se puede cerrar con esa factura.
- **Gasto general:** arriendo, herramientas, software y otros. El total se ve en Finanzas.
- **Descartar:** no se cuenta como gasto.

También se puede hacer al revés: en un proyecto, **Traer desde Compras** muestra lo que está por asignar.

## Reglas que hay que respetar

- El gasto se registra por el **total con IVA** de la factura.
- Las notas de crédito restan.
- Solo reciben compras los proyectos aprobados o en ejecución con presupuesto aprobado.
- Si alguien ya había anotado la factura a mano, con el mismo número y monto, la importación la enlaza en vez de sumarla de nuevo.
- Al dejar una compra por asignar, su gasto sale del proyecto. Al eliminar el gasto en el proyecto, la compra vuelve a **Por asignar**.
- Las compras del SII no se editan ni se eliminan. Las agregadas a mano sí, mientras estén por asignar.
- Cada asignación a un proyecto queda en su historial de cambios.

## Errores frecuentes

- **"Este archivo es de ventas"**: se descargó la pestaña Ventas en vez de Compras.
- **"No reconozco las columnas"**: se descargó el resumen o se modificó el archivo. Descarga el detalle y súbelo sin abrirlo en Excel.
- **"En pausa" o "No se pudo entrar al SII"**: revisa en Preferencias el RUT, la clave y que el usuario tenga permiso sobre la empresa.
- **"Ya se usaron las consultas de este mes"**: espera al día 1 o importa el archivo.
- **"El proyecto ya tiene un gasto con ese número"**: revisa si es la misma compra con otro monto antes de asignarla igual.

## Qué no trae el archivo del SII

Las boletas comunes, los productos comprados y la sucursal. El archivo trae proveedor, RUT, número, fecha, neto, IVA y total.
