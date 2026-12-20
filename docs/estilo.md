# Estilo visual de Studio360 CRM

Este es el estilo oficial de la app desde diciembre de 2026. **Todo lo nuevo se construye con él**: pantallas, modales, tablas, botones. Si algo nuevo no calza con esta guía, se ajusta la pieza nueva, no la guía.

Para quién es: quien desarrolla o diseña una función nueva.

## La idea en una frase

Fondo lavanda muy claro, tarjetas blancas con esquinas redondeadas y sombra suave, un solo color de acento morado y la fuente Poppins. Mismo estilo en modo oscuro, con fondo casi negro y tinte morado.

## Colores

Los colores viven como variables en `src/app/globals.css` (claro en `:root`, oscuro en `html.dark`). En el código se usan **siempre** por su nombre de Tailwind, nunca con un hex fijo como `bg-[#5932ea]`. Así cada pantalla funciona en claro y en oscuro sin trabajo extra.

| Uso | Clase | Claro | Oscuro |
| --- | --- | --- | --- |
| Fondo de la página | `bg-background` | `#f6f7fb` | `#13121b` |
| Tarjetas y paneles | `bg-surface` | `#ffffff` | `#1d1c28` |
| Texto principal | `text-foreground` | `#292d32` | `#ecebf5` |
| Texto secundario | `text-muted` / `text-muted-strong` | `#6b7090` / `#3f4462` | `#a3a1b8` / `#cbc9dc` |
| Bordes y líneas | `border-border` | `#e7e9f2` | `#2e2c3d` |
| Botón principal (texto blanco) | `bg-brand hover:bg-brand-hover` | `#5932ea` | `#6d4cff` |
| Acento suave (fondos, hover) | `bg-primary-soft`, `text-primary-text` | `#f1edff` / `#4c24e0` | `#2d2650` / `#b9a9ff` |
| Peligro (eliminar) | `bg-danger-solid`, `text-danger`, `bg-danger-soft` | | |
| Éxito (pagado, aprobado) | `text-success`, `bg-success-soft`, `bg-success-solid` | | |
| Aviso (pendiente) | `text-warning`, `bg-warning-soft`, `bg-warning-solid` | | |

Reglas:

- Un solo acento: morado. No sumar azules, turquesas u otros colores de marca.
- Verde, rojo y ámbar solo para significado (éxito, peligro, aviso), nunca de decoración.
- Los estados de proyecto tienen su color fijo en `StatusBadge`. Para mostrar un estado, usar ese componente.

## Tipografía

- Fuente: **Poppins** (`next/font/google` en `src/app/layout.tsx`, variable `--font-poppins`).
- Título de página (en `TopBar`): `text-xl font-semibold`.
- Título de tarjeta o sección: `text-sm font-semibold` o `text-base font-semibold`.
- Texto normal: `text-sm`. Ayudas y etiquetas: `text-xs text-muted`.
- Encabezados de tabla: `text-[11px] font-semibold uppercase tracking-wide text-muted`.
- Cifras: `tabular-nums` para que las columnas de montos se alineen.

## Formas y espacios

- Esquinas: `rounded-lg` (12 px) en botones, inputs y selects; `rounded-xl` (20 px) en tarjetas; `rounded-2xl` (28 px) en paneles grandes y tarjetas de resumen. Los radios están ajustados en `@theme` dentro de `globals.css`.
- Tarjeta: `rounded-xl border border-border bg-surface`. La sombra suave se pone sola (regla en `globals.css`); también existe `shadow-card` para usarla a mano.
- Modales: `rounded-xl border border-border bg-surface shadow-xl` sobre un fondo `bg-black/35`.
- Separación entre tarjetas: `gap-4` o `gap-6`. Relleno interno de tarjeta: `p-4` a `p-6`.

## Piezas que ya existen (usarlas antes de crear otras)

| Pieza | Dónde | Para qué |
| --- | --- | --- |
| `TopBar` | `src/components/crm/TopBar.tsx` | Título de página, flecha Volver y migas. Toda página nueva lo usa. |
| `PageBody` / `FillPanel` | `src/components/crm/PageBody.tsx` | Contenedor de página con el relleno y el scroll correctos. |
| `StatusBadge` | `src/components/crm/StatusBadge.tsx` | Píldora de estado con borde y punto de color. |
| `ListPagination`, `usePagination`, `ListSearchInput` | `src/components/crm/ListPagination.tsx` | Búsqueda y paginación de cualquier lista larga. |
| Vista de lista de Proyectos | `src/components/crm/ProjectsListView.tsx` | Modelo de tabla con filtros, lápiz y "Abrir ficha". |
| Tarjeta de resumen con ícono | `StatCard` en `DashboardClient.tsx` | Cifra grande con ícono en círculo de color. |

## Botones

- Principal: `rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover`.
- Secundario: `rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover`.
- Peligro: igual al principal con `bg-danger-solid hover:bg-danger-solid-hover`.
- Solo ícono: `h-8 w-8 rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text`, siempre con `aria-label` y `title`.
- Editar se muestra con un **lápiz**, no con la palabra "Editar".

## Íconos

- Íconos de línea en SVG (trazo de 1,7 a 2 px, `stroke="currentColor"`), como los del menú lateral en `Sidebar.tsx`.
- No usar emojis ni caracteres sueltos (▣, ☰…) como íconos.
- Los íconos de Google Drive, Tasks y Calendar del menú se quedan a todo color: son accesos directos a esas apps.

## Lo que no se toca

- El modo oscuro: toda pieza nueva tiene que verse bien en los dos modos. Probar con el botón "Modo oscuro" del menú.
- Los accesos a Drive, Tasks y Calendar en el menú lateral, y su lugar.
- Los PDF (cotizaciones y órdenes de compra) tienen su propio formato de documento y no siguen esta paleta.

## Antes de dar por lista una pantalla nueva

1. ¿Usa `TopBar` y `PageBody`?
2. ¿Hay algún color escrito a mano (`#…`)? Cambiarlo por una clase de la tabla de colores.
3. ¿Se ve bien en modo oscuro?
4. ¿Las acciones de edición tienen ícono de lápiz?
5. ¿Las listas largas tienen búsqueda y paginación?
