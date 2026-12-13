/** RUT chileno: limpieza, dígito verificador y formato 76.123.456-7. */

export function cleanRut(raw: string): string {
  return raw.replace(/[^0-9kK]/g, "").toUpperCase();
}

function verifierDigit(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  if (rest === 11) return "0";
  if (rest === 10) return "K";
  return String(rest);
}

export function isValidRut(raw: string): boolean {
  const clean = cleanRut(raw);
  if (clean.length < 2) return false;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^\d+$/.test(body)) return false;
  return verifierDigit(body) === dv;
}

export function formatRut(raw: string): string {
  const clean = cleanRut(raw);
  if (clean.length < 2) return raw.trim();
  const body = clean.slice(0, -1).replace(/^0+/, "");
  const dv = clean.slice(-1);
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}
