/**
 * Class Directory phone format (owner, 2026-12-11), the same rules as the database's private.phone_normalize:
 *   US / Canada: +1 (507) 555-1234   (10 digits without +, or 11 starting with 1). "507" without + is a
 *                                     southern-Minnesota area code, not Panama.
 *   Panama:      +507 6123-4567 (mobile) or +507 212-3456 (landline, typed with +507); 8 digits starting with 6 = Panama mobile
 *   Elsewhere:   + and the country code, kept as typed.
 * Returns the formatted number, null for empty, or { error } when it can't be read.
 */
export const PHONE_HELP = "US: +1 (555) 123-4567 · Panama: +507 6123-4567 · other countries: + and the country code";

export function normalizePhone(input: string | null | undefined): string | null | { error: string } {
  const t = (input ?? "").trim();
  if (!t) return null;
  const intl00 = t.startsWith("00");
  const plus = t.startsWith("+") || intl00;
  let d = t.replace(/\D/g, "");
  if (intl00) d = d.slice(2);
  const us = (x: string) => `+1 (${x.slice(0, 3)}) ${x.slice(3, 6)}-${x.slice(6, 10)}`;
  if (d.length === 11 && d[0] === "1") return us(d.slice(1));
  if (d.length === 10 && !plus) return us(d);
  if (d.length === 11 && d.startsWith("507")) return `+507 ${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10 && plus && d.startsWith("507")) return `+507 ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 8 && !plus && d[0] === "6") return `+507 ${d.slice(0, 4)}-${d.slice(4)}`;
  if (plus && !(d[0] === "1" || d.startsWith("507")) && d.length >= 7 && d.length <= 15) {
    return "+" + t.slice(intl00 ? 2 : 1).replace(/[^0-9 ()-]/g, "").replace(/\s+/g, " ").trim();
  }
  return { error: `Please check the phone number. ${PHONE_HELP}.` };
}
