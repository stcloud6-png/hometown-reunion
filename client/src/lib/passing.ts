/**
 * Report a classmate's passing (plan part 3, 2026-12-11).
 * Any signed-in classmate reports; it goes to a private queue and nothing public changes until an organizer with the
 * RIP permission confirms it (same RIP marking as the organizer RIP button, plus the In Memory year/date).
 * Any organizer can mark "Can't confirm yet" or "Not correct". The reporter sees the outcome.
 * Data: private.passing_reports via passing_report_* / org_passing_* (no names in site code).
 */
import { supabaseRpc } from "@/lib/reunion";

type Opts = { stub: boolean; accessToken: string | null };
export type ReportStatus = "new" | "unconfirmed" | "confirmed" | "not_correct";

export interface ClassmatePick { roster_id: string | null; yearbook_name: string | null; name: string; page: number | null; already_rip: boolean }
export interface ReportInput {
  pick: ClassmatePick | null; typedName: string; year: string; date: string; source: string; link: string; note: string; okContact: boolean;
}
export interface MyReport { id: string; name: string; status: ReportStatus; org_note: string | null; created_at: string; reviewed_at: string | null; unseen: boolean }
export interface OrgReport {
  id: string; status: ReportStatus; created_at: string; reviewed_at: string | null; reviewed_by: string | null; org_note: string | null;
  name: string; roster_id: string | null; yearbook_name: string | null; page: number | null; linked: boolean; already_rip: boolean;
  died_year: number | null; died_on: string | null; source: string | null; link: string | null; note: string | null;
  reporter: string; ok_contact: boolean; reporter_email: string | null; target_claimed: boolean; target_last_active: string | null; others: number;
}
export interface OrgReports { can_confirm: boolean; open: number; reports: OrgReport[] }

/** What the reporter sees for each status. */
export function reporterStatus(s: ReportStatus): string {
  switch (s) {
    case "new": return "Sent. The organizers will look into it.";
    case "unconfirmed": return "The organizers couldn't confirm it yet and are still checking.";
    case "confirmed": return "Confirmed. They're now on the In Memory page.";
    case "not_correct": return "The organizers found this wasn't correct.";
  }
}
export const STATUS_CHIP: Record<ReportStatus, string> = { new: "New", unconfirmed: "Can't confirm yet", confirmed: "Confirmed", not_correct: "Not correct" };

/** "Signed in 3 days ago" style text for organizers; null = never active on the site. */
export function lastActiveLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return "Never signed in to bhs87.com";
  const days = Math.floor((now - Date.parse(iso)) / 86400000);
  if (days < 1) return "Active on bhs87.com today";
  if (days === 1) return "Active on bhs87.com yesterday";
  if (days < 60) return `Active on bhs87.com ${days} days ago`;
  return `Last active on bhs87.com ${new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}
/** True when the classmate used the site recently enough that the report deserves a double-check. */
export function recentlyActive(iso: string | null, reportedAt: string): boolean {
  return !!iso && Date.parse(iso) > Date.parse(reportedAt) - 90 * 86400000;
}

/** Client-side check before sending (the database checks again). */
export function validateReport(r: ReportInput, thisYear = new Date().getFullYear()): string | null {
  if (!r.pick && r.typedName.trim().length < 2) return "Pick the classmate, or type their name.";
  if (r.pick?.already_rip) return `${r.pick.name} is already on the In Memory page.`;
  if (r.year && (!/^\d{4}$/.test(r.year) || +r.year < 1987 || +r.year > thisYear)) return "Please enter a year between 1987 and now.";
  if (r.date && r.date > new Date().toISOString().slice(0, 10)) return "That date is in the future.";
  if (r.link.trim() && !/^https:\/\/\S{4,}$/.test(r.link.trim())) return "The link should start with https://";
  return null;
}

// ---- stub data (harness / preview without a database)
let stubMine: MyReport[] = [
  { id: "m1", name: "Demo Earlier Report", status: "not_correct", org_note: "We spoke with them; all is well.", created_at: "2026-12-01T10:00:00Z", reviewed_at: "2026-12-02T10:00:00Z", unseen: true },
];
let stubOrg: OrgReport[] = [
  { id: "o1", status: "new", created_at: "2026-12-11T09:00:00Z", reviewed_at: null, reviewed_by: null, org_note: null, name: "Demo Yearbook Name", roster_id: null, yearbook_name: "Demo Yearbook Name", page: 21, linked: true, already_rip: false, died_year: 2024, died_on: null, source: "Heard from a mutual friend", link: "https://example.org/obituary", note: "Demo note from the reporter.", reporter: "Demo Reporter", ok_contact: true, reporter_email: "reporter@example.invalid", target_claimed: false, target_last_active: null, others: 0 },
  { id: "o2", status: "new", created_at: "2026-12-10T09:00:00Z", reviewed_at: null, reviewed_by: null, org_note: null, name: "Demo Active Classmate", roster_id: "r-demo", yearbook_name: null, page: null, linked: true, already_rip: false, died_year: null, died_on: null, source: "Facebook post", link: null, note: null, reporter: "Demo Reporter Two", ok_contact: false, reporter_email: null, target_claimed: true, target_last_active: "2026-12-09T15:00:00Z", others: 0 },
  { id: "o3", status: "new", created_at: "2026-12-09T09:00:00Z", reviewed_at: null, reviewed_by: null, org_note: null, name: "Demo Typed Name", roster_id: null, yearbook_name: null, page: null, linked: false, already_rip: false, died_year: 2019, died_on: null, source: null, link: null, note: "Typed in, not on the list.", reporter: "Demo Reporter", ok_contact: false, reporter_email: null, target_claimed: false, target_last_active: null, others: 0 },
];
const stubPicks: ClassmatePick[] = [
  { roster_id: null, yearbook_name: "Demo Yearbook Name", name: "Demo Yearbook Name", page: 21, already_rip: false },
  { roster_id: "r-demo", yearbook_name: null, name: "Demo Active Classmate", page: null, already_rip: false },
  { roster_id: null, yearbook_name: "Demo Remembered", name: "Demo Remembered", page: 14, already_rip: true },
];

export async function searchClassmates(o: Opts, q: string): Promise<ClassmatePick[]> {
  if (q.trim().length < 2) return [];
  if (o.stub) return stubPicks.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return supabaseRpc<ClassmatePick[]>("passing_report_search", { q }, o.accessToken);
}

export async function submitReport(o: Opts, r: ReportInput): Promise<void> {
  const err = validateReport(r);
  if (err) throw new Error(err);
  const args = {
    p_roster_id: r.pick?.roster_id ?? null, p_yearbook_name: r.pick && !r.pick.roster_id ? r.pick.yearbook_name : null,
    p_name: r.pick ? null : r.typedName.trim(), p_year: r.year ? Number(r.year) : null, p_date: r.date || null,
    p_source: r.source.trim() || null, p_link: r.link.trim() || null, p_note: r.note.trim() || null, p_ok_contact: r.okContact,
  };
  if (o.stub) {
    stubMine = [{ id: crypto.randomUUID(), name: r.pick?.name ?? r.typedName.trim(), status: "new", org_note: null, created_at: new Date().toISOString(), reviewed_at: null, unseen: false }, ...stubMine];
    return;
  }
  if (!o.accessToken) throw new Error("Please sign in to send a report.");
  await supabaseRpc("passing_report_submit", args, o.accessToken);
}

export async function fetchMyReports(o: Opts): Promise<MyReport[]> {
  if (o.stub) return structuredClone(stubMine);
  if (!o.accessToken) return [];
  return supabaseRpc<MyReport[]>("passing_report_mine", {}, o.accessToken);
}
export async function markReportsSeen(o: Opts): Promise<void> {
  if (o.stub) { stubMine = stubMine.map((m) => ({ ...m, unseen: false })); return; }
  if (!o.accessToken) return;
  await supabaseRpc("passing_report_seen", {}, o.accessToken);
}

export async function fetchOrgReports(o: Opts): Promise<OrgReports> {
  if (o.stub) return { can_confirm: true, open: stubOrg.filter((r) => r.status === "new" || r.status === "unconfirmed").length, reports: structuredClone(stubOrg) };
  return supabaseRpc<OrgReports>("org_passing_reports", {}, o.accessToken);
}
export async function reviewReport(o: Opts, id: string, action: "confirm" | "unconfirmed" | "not_correct",
  extra: { note?: string; pick?: ClassmatePick | null; year?: string; date?: string } = {}): Promise<void> {
  if (o.stub) {
    stubOrg = stubOrg.map((r) => r.id === id ? { ...r, status: action === "confirm" ? "confirmed" : action, org_note: extra.note || r.org_note, reviewed_at: new Date().toISOString(), reviewed_by: "Demo Organizer", already_rip: action === "confirm" || r.already_rip } : r);
    return;
  }
  await supabaseRpc("org_passing_review", {
    p_id: id, p_action: action, p_note: extra.note?.trim() || null,
    p_roster_id: extra.pick?.roster_id ?? null, p_yearbook_name: extra.pick && !extra.pick.roster_id ? extra.pick.yearbook_name : null,
    p_year: extra.year ? Number(extra.year) : null, p_date: extra.date || null,
  }, o.accessToken);
}
