/**
 * Historial de navegación interno del CRM (por pestaña, en sessionStorage).
 *
 * Lo alimenta `NavigationTracker` (layout del CRM) y lo usa el botón "Volver"
 * de la barra superior. No usamos `history.back()` porque los anclajes de la
 * ficha (#gastos, #notas…) también crean entradas en el historial del
 * navegador y el botón quedaría "atascado" en la misma página.
 */

const STORAGE_KEY = "crm:nav-stack";
const MAX_ENTRIES = 50;

/** Evento que se dispara cada vez que cambia la pila. */
export const NAV_HISTORY_EVENT = "crm:nav-history";

/**
 * Evento cancelable que se dispara antes de navegar desde la barra superior
 * (Volver / migas). Una página con cambios sin guardar puede cancelarlo con
 * `preventDefault()` y pedir confirmación con su propio diálogo.
 */
export const BEFORE_NAVIGATE_EVENT = "crm:before-navigate";
export type BeforeNavigateDetail = { href: string };

export function currentEntry(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function readNavStack(): string[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function writeNavStack(stack: string[]) {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(stack.slice(-MAX_ENTRIES)),
    );
  } catch {
    // sessionStorage lleno o bloqueado: el botón usará su destino por defecto.
  }
  window.dispatchEvent(new Event(NAV_HISTORY_EVENT));
}

const BACK_TARGET_KEY = "crm:nav-back-target";

/**
 * Marca que la próxima navegación es un retroceso hacia `href` (botón Volver
 * de la barra superior). Si la página la cancela y el usuario confirma después
 * en su propio diálogo, la marca sigue sirviendo.
 */
export function markBackNavigation(href: string) {
  try {
    window.sessionStorage.setItem(BACK_TARGET_KEY, href);
  } catch {
    // sin sessionStorage: se registrará como navegación normal
  }
}

function takeBackTarget(): string | null {
  try {
    const target = window.sessionStorage.getItem(BACK_TARGET_KEY);
    window.sessionStorage.removeItem(BACK_TARGET_KEY);
    return target;
  } catch {
    return null;
  }
}

/**
 * Registra la página actual. `isBack` = vino de la flecha atrás del
 * navegador. Al retroceder se recorta la pila hasta esa página; al avanzar
 * (aunque sea a una página ya visitada) se agrega al final.
 */
export function recordNavigation(entry: string, isBack = false) {
  const stack = readNavStack();
  const backTarget = takeBackTarget();
  if (stack[stack.length - 1] === entry) {
    window.dispatchEvent(new Event(NAV_HISTORY_EVENT));
    return;
  }
  const goingBack = isBack || backTarget === entry;
  const index = goingBack ? stack.lastIndexOf(entry) : -1;
  if (index >= 0) {
    stack.length = index + 1;
  } else {
    stack.push(entry);
  }
  writeNavStack(stack);
}

/** Última página registrada (para distinguir cambios de solo #anclaje). */
export function lastRecordedEntry(): string | null {
  const stack = readNavStack();
  return stack[stack.length - 1] ?? null;
}

/** Página a la que lleva "Volver" desde `entry`, o null si no hay. */
export function previousEntry(entry: string): string | null {
  const stack = readNavStack();
  while (stack.length > 0 && stack[stack.length - 1] === entry) stack.pop();
  return stack[stack.length - 1] ?? null;
}

/**
 * Avisa a la página antes de navegar. Devuelve false si la página lo canceló
 * (por ejemplo, el cotizador con cambios sin guardar).
 */
export function confirmNavigation(href: string): boolean {
  const event = new CustomEvent<BeforeNavigateDetail>(BEFORE_NAVIGATE_EVENT, {
    detail: { href },
    cancelable: true,
  });
  return window.dispatchEvent(event);
}
