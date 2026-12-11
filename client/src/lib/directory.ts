/**
 * Class directory (2026-12-04). Signed-in classmates only; organizers can edit anyone.
 * Email is always shown; spouse, phone (+ WhatsApp) and hometown can be hidden by the classmate.
 * Data: public.directory + private.directory_emails via directory_* / org_directory_* functions.
 * No contact details live in site code.
 */
import { normalizePhone } from "@/lib/phone";
import { supabaseRpc } from "@/lib/reunion";

export interface DirEntry {
  roster_id: string;
  name: string;
  yearbook_name: string | null;
  honorary: boolean;
  claimed: boolean;
  email: string | null;
  email_confirmed: boolean;
  spouse: string | null;
  phone: string | null;
  whatsapp: boolean;
  hometown: string | null;
  show_spouse: boolean;
  show_phone: boolean;
  show_hometown: boolean;
  confirmed_at: string | null;
  updated_at: string | null;
}
export interface DirMe { entry: DirEntry; suggested_emails: string[]; complete: boolean; prompt_due: boolean; first_time: boolean }
export interface DirForm { spouse: string; phone: string; whatsapp: boolean; hometown: string; email: string; show_spouse: boolean; show_phone: boolean; show_hometown: boolean }
export interface OpenEmail { email: string; confidence: string; reason: string | null; suggested: string | null; suggested_id: string | null; alternatives: { id: string; name: string }[] }
export interface YearbookLink { page: number; box: [number, number, number, number]; roster_id: string }

type Opts = { stub: boolean; accessToken: string | null };

export function formFrom(e: DirEntry | null | undefined): DirForm {
  return {
    spouse: e?.spouse ?? "", phone: e?.phone ?? "", whatsapp: !!e?.whatsapp, hometown: e?.hometown ?? "", email: e?.email ?? "",
    show_spouse: e?.show_spouse ?? true, show_phone: e?.show_phone ?? true, show_hometown: e?.show_hometown ?? true,
  };
}

/** Digits only (keeps a leading +) for tel: and WhatsApp links. */
export function phoneDigits(phone: string | null | undefined): string {
  const p = (phone ?? "").trim();
  return (p.startsWith("+") ? "+" : "") + p.replace(/\D/g, "");
}
export function whatsappLink(phone: string | null | undefined): string | null {
  const d = phoneDigits(phone).replace(/^\+/, "");
  return d.length >= 7 ? `https://wa.me/${d}` : null;
}
export function looksLikeEmail(s: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());
}

// Built from an escaped string so the bundle stays plain ASCII (a literal range breaks when a page isn't served as UTF-8).
const COMBINING_MARKS = new RegExp("[\\u0300-\\u036f]", "g");

/** Case- and accent-insensitive search over name, yearbook name, spouse and hometown. */
export function matchesSearch(e: DirEntry, q: string): boolean {
  const n = (s: string | null | undefined) => (s ?? "").normalize("NFKD").replace(COMBINING_MARKS, "").toLowerCase();
  const t = n(q).trim();
  if (!t) return true;
  return [e.name, e.yearbook_name, e.spouse, e.hometown].some((x) => n(x).includes(t));
}

// --- stub data (no network) ------------------------------------------------
const STUB: DirEntry[] = ["Demo Classmate", "Alex Example", "Sam Sample", "Pat Placeholder"].map((name, i) => ({
  roster_id: `r${i}`, name, yearbook_name: i < 3 ? name : null, honorary: i === 3, claimed: i < 2,
  email: i < 3 ? `person${i}@example.invalid` : null, email_confirmed: i === 0,
  spouse: i === 0 ? "Demo Spouse" : null, phone: i < 2 ? "+1 555 0100" : null, whatsapp: i === 0, hometown: i < 3 ? "Demo Town, FL" : null,
  show_spouse: true, show_phone: true, show_hometown: true, confirmed_at: i === 0 ? "2026-12-04T12:00:00Z" : null, updated_at: null,
}));
let stubMe: DirMe = { entry: { ...STUB[1] }, suggested_emails: ["other-address@example.invalid"], complete: false, prompt_due: true, first_time: true };

export async function fetchDirectory(o: Opts): Promise<DirEntry[]> {
  if (o.stub) return STUB;
  return supabaseRpc<DirEntry[]>("directory_list", {}, o.accessToken);
}
export async function fetchDirMe(o: Opts): Promise<DirMe> {
  if (o.stub) return stubMe;
  return supabaseRpc<DirMe>("directory_me", {}, o.accessToken);
}
export async function dirPromptSeen(o: Opts, skipped: boolean): Promise<void> {
  if (o.stub) { stubMe = { ...stubMe, prompt_due: false, first_time: false }; return; }
  await supabaseRpc("directory_prompt_seen", { p_skipped: skipped }, o.accessToken);
}
/** Format the phone before saving (same rules as the database); throws a friendly message if it can't be read. */
function cleanPhone(f: DirForm): DirForm {
  const p = normalizePhone(f.phone);
  if (p && typeof p === "object") throw new Error(p.error);
  return { ...f, phone: p ?? "" };
}

export async function saveMyDir(o: Opts, fIn: DirForm): Promise<DirMe> {
  const f = cleanPhone(fIn);
  if (o.stub) {
    stubMe = { ...stubMe, complete: true, prompt_due: false, entry: { ...stubMe.entry, ...f, email_confirmed: true, confirmed_at: new Date().toISOString() } };
    return stubMe;
  }
  return supabaseRpc<DirMe>("directory_save_mine", {
    p_spouse: f.spouse, p_phone: f.phone, p_whatsapp: f.whatsapp, p_hometown: f.hometown, p_email: f.email,
    p_show_spouse: f.show_spouse, p_show_phone: f.show_phone, p_show_hometown: f.show_hometown,
  }, o.accessToken);
}
export async function fetchDirYearbook(o: Opts): Promise<YearbookLink[]> {
  if (o.stub) return [];
  return supabaseRpc<YearbookLink[]>("directory_yearbook", {}, o.accessToken);
}
export async function fetchOrgDirectory(o: Opts): Promise<{ entries: DirEntry[]; open_emails: OpenEmail[] }> {
  if (o.stub) return { entries: STUB, open_emails: [{ email: "someone@example.invalid", confidence: "several", reason: "first name only", suggested: "Alex Example", suggested_id: "r1", alternatives: [{ id: "r2", name: "Sam Sample" }] }] };
  return supabaseRpc("org_directory_list", {}, o.accessToken);
}
export async function orgSaveDir(o: Opts, rosterId: string, fIn: DirForm): Promise<void> {
  const f = cleanPhone(fIn);
  if (o.stub) return;
  await supabaseRpc("org_directory_save", {
    p_roster_id: rosterId, p_spouse: f.spouse, p_phone: f.phone, p_whatsapp: f.whatsapp, p_hometown: f.hometown, p_email: f.email,
    p_show_spouse: f.show_spouse, p_show_phone: f.show_phone, p_show_hometown: f.show_hometown,
  }, o.accessToken);
}
export async function orgAssignEmail(o: Opts, email: string, rosterId: string | null, notClassmate = false): Promise<void> {
  if (o.stub) return;
  await supabaseRpc("org_directory_assign_email", { p_email: email, p_roster_id: rosterId, p_not_classmate: notClassmate }, o.accessToken);
}
