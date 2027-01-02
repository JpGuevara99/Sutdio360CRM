/** Contenido del Instructivo de la barra general, una sección por área. */
export type HelpTopic = {
  title: string;
  href: string;
  steps: string[];
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    title: "Dashboard",
    href: "/",
    steps: [
      "Muestra las visitas de hoy, las tareas pendientes y cómo van las cotizaciones.",
      "Con Personalizar eliges qué bloques se ven. Solo cambia tu vista.",
      "Sincronizar trae al momento lo nuevo de Google. Lo automático se maneja en Preferencias, en el círculo con tus iniciales.",
    ],
  },
  {
    title: "Proyectos",
    href: "/proyectos",
    steps: [
      "Arrastra una tarjeta para cambiarla de etapa, o cambia a la vista Lista.",
      "Al tocar una tarjeta se abre el panel lateral. Desde ahí entras a la ficha completa.",
      "La ficha reúne cotizaciones, pagos, gastos, órdenes de compra, tareas, visitas e historial de cambios.",
    ],
  },
  {
    title: "Calendario",
    href: "/calendario",
    steps: [
      "Toca un día para ver todo lo agendado y agendar una visita o una acción.",
      "Lo que guardas aparece también en Google Calendar.",
    ],
  },
  {
    title: "Tareas",
    href: "/tareas",
    steps: [
      "Anota con Nueva tarea y enlázala con un proyecto o un cliente, o déjala como general.",
      "Márcala como completada con el círculo. Son las mismas de Google Tasks.",
    ],
  },
  {
    title: "Clientes",
    href: "/clientes",
    steps: [
      "Busca un cliente y abre su ficha para ver sus datos y todos sus proyectos.",
      "Con el lápiz de la lista editas sus datos. Con el basurero lo envías a la papelera junto con sus proyectos (solo administradores).",
      "En la ficha, el lápiz de cada proyecto lo edita sin salir de ahí.",
    ],
  },
  {
    title: "Lista de Materiales",
    href: "/materiales",
    steps: [
      "Aquí están los materiales y precios de costo que usa el Cotizador.",
      "También puedes anotar el precio que ofrece cada proveedor.",
    ],
  },
  {
    title: "Cotizador",
    href: "/cotizador",
    steps: [
      "Crea una cotización para un proyecto y agrega los materiales de la lista.",
      "Revisa la vista previa antes de generar el PDF.",
    ],
  },
  {
    title: "Smart Optimizer",
    href: "/optimizador",
    steps: [
      "Ingresa las medidas de un techo, o dibuja su forma, para calcular los materiales.",
      "La medición guardada se puede llevar a una cotización.",
    ],
  },
  {
    title: "Finanzas",
    href: "/finanzas",
    steps: [
      "Registra los pagos del cliente y los gastos de cada proyecto.",
      "El disponible es lo que el cliente ya pagó menos los gastos.",
    ],
  },
  {
    title: "Compras",
    href: "/compras",
    steps: [
      "Descarga del SII el detalle del Registro de Compras de un mes y súbelo con Importar del SII. Repetirlo no duplica nada.",
      "Asigna cada compra a un proyecto, y queda como gasto ahí, o a gasto general de la empresa.",
      "Un administrador puede conectar el SII en Preferencias para que las facturas lleguen solas.",
      "Las boletas no vienen en el archivo del SII: anótalas con Agregar compra.",
    ],
  },
  {
    title: "Proveedores",
    href: "/proveedores",
    steps: [
      "Guarda sus datos una vez y elígelos al hacer una orden de compra.",
    ],
  },
  {
    title: "Papelera de Reciclaje",
    href: "/papelera",
    steps: [
      "Los proyectos y clientes eliminados quedan aquí 30 días y se pueden restaurar.",
    ],
  },
];
