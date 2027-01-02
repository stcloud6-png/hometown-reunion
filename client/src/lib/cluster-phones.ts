/**
 * Group dashboard, interest clusters (2026-12-22): organizers, and admins with Maintenance on, see a classmate's phone / WhatsApp
 * number on hover (tap on a phone), to help an event lead set up the WhatsApp group.
 * The database decides who may see numbers, from the verified sign-in. The Maintenance PIN alone never shows any: it is in the
 * public site code. Numbers are kept in memory only.
 * Kickoff exception (owner, 2026-12-22; extended through Jan 26, 2027): with Maintenance on, a private temporary code also shows them. The code is checked
 * by the database, ends by itself, and is not in this repo.
 */
import { supabaseRpc } from "@/lib/reunion";

export interface ClusterPhone { person_id: string; phone: string; whatsapp: boolean; shared: boolean }
export type PhoneMap = Map<string, ClusterPhone>;
type Opts = { stub: boolean; accessToken: string | null };

export function canSeePhones(w: { isOrganizer: boolean; isAdmin: boolean; unlocked: boolean }): boolean {
  return w.isOrganizer || (w.isAdmin && w.unlocked);
}
export function phoneNote(p: ClusterPhone | undefined): string {
  if (!p) return "No phone number on file.";
  return p.whatsapp ? "On WhatsApp" : "Not marked as on WhatsApp. Ask first.";
}
export async function fetchClusterPhones(o: Opts, demoIds: string[] = []): Promise<PhoneMap> {
  const rows = o.stub
    ? demoIds.slice(0, 6).filter((_, i) => i % 3 !== 2).map((person_id, i) => ({ person_id, phone: `+1 (555) 555-010${i}`, whatsapp: i % 2 === 0, shared: i !== 2 }))
    : (await supabaseRpc<ClusterPhone[]>("org_cluster_phones", {}, o.accessToken)) ?? [];
  return new Map(rows.map((r) => [r.person_id, r]));
}

/** The code box is gone from the page after this day (the database ends the code itself, to the minute). */
const CODE_BOX_UNTIL = Date.parse("2027-01-27T05:00:00Z");
export const codeBoxOpen = (now: number) => now < CODE_BOX_UNTIL;

const CODE_KEY = "bhs87-phone-code";
export function savedPhoneCode(): string | null { try { return window.localStorage.getItem(CODE_KEY); } catch { return null; } }
export function savePhoneCode(code: string | null): void {
  try { if (code) window.localStorage.setItem(CODE_KEY, code); else window.localStorage.removeItem(CODE_KEY); } catch { /* storage blocked */ }
}
/** The database turned the code down (wrong, ended or switched off), as opposed to a connection problem. */
export const codeRefused = (e: unknown) => /code not valid/i.test(e instanceof Error ? e.message : String(e));

export async function fetchPhonesByCode(o: Opts, code: string, demoIds: string[] = []): Promise<{ until: string; phones: PhoneMap }> {
  if (o.stub) {
    if (code.replace(/[^a-z0-9]/gi, "").toUpperCase() !== "DEMOCODE") throw new Error("code not valid");
    return { until: "2027-01-26T12:00:00Z", phones: await fetchClusterPhones(o, demoIds) };
  }
  const r = await supabaseRpc<{ until: string; phones: ClusterPhone[] }>("cluster_phones_by_code", { p_code: code }, o.accessToken);
  return { until: r.until, phones: new Map(r.phones.map((x) => [x.person_id, x])) };
}

// The same private code opens the July status for 6 months (owner, 2026-12-22), longer than the phone numbers: kept on its own.
const STATUS_KEY = "bhs87-status-code";
export function savedStatusCode(): string | null { try { return window.localStorage.getItem(STATUS_KEY) ?? savedPhoneCode(); } catch { return null; } }
export function saveStatusCode(code: string | null): void {
  try { if (code) window.localStorage.setItem(STATUS_KEY, code); else window.localStorage.removeItem(STATUS_KEY); } catch { /* storage blocked */ }
}
