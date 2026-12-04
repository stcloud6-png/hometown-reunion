/**
 * July 2027 (Orlando 40th) class planner (2026-12-04).
 * Data lives in `jul_plans` / `jul_pills` and is reached only through database
 * functions: `jul_summary` (counts, no names), `jul_plan_get` / `jul_plan_save` /
 * `jul_pill_add` (claimed name required), `jul_dinner_review` / `jul_dinner_confirm`
 * (July treasurer only). See db-change-log-2026-12.md, 2026-12-04.
 */
import { supabaseRpc } from "@/lib/reunion";

export type JulSlot = "wed-day" | "wed-night" | "thu-day" | "thu-night" | "fri-day" | "sat-day" | "sun-stay";
export type JulAnswer = "in" | "maybe" | "no";
export type DinnerStatus = "planning" | "paid" | "not_attending";

export const JUL_SLOTS: { key: JulSlot; day: string; time: string; title: string }[] = [
  { key: "wed-day", day: "Wed, Jul 14", time: "10 a.m. – 4 p.m.", title: "Hang out at Universal CityWalk" },
  { key: "wed-night", day: "Wed, Jul 14", time: "6 p.m. – midnight", title: "Let's hit the town" },
  { key: "thu-day", day: "Thu, Jul 15", time: "8 a.m. – 3 p.m.", title: "Don't want to golf? Our own thing" },
  { key: "thu-night", day: "Thu, Jul 15", time: "6 p.m. – late", title: "Let's hit the town" },
  { key: "fri-day", day: "Fri, Jul 16", time: "9 a.m. – 3 p.m.", title: "Something different as a class" },
  { key: "sat-day", day: "Sat, Jul 17", time: "12 – 5 p.m.", title: "Something different as a class" },
  { key: "sun-stay", day: "Sun, Jul 18", time: "After check-out", title: "Stay a little longer" },
];

export function isJulSlot(v: string | null | undefined): v is JulSlot {
  return !!v && JUL_SLOTS.some((s) => s.key === v);
}

export interface JulPill { id: number; slot: JulSlot; label: string; starter: boolean; count: number }
export interface JulSummary {
  signed_in: boolean;
  min_interest: number;
  slots: Partial<Record<JulSlot, { in: number; maybe: number }>>;
  pills: JulPill[];
  arrive_early: number;
  dinner: { paid: number; planning: number };
}
export interface JulPlan {
  name: string;
  answers: Partial<Record<JulSlot, JulAnswer>>;
  pills: Partial<Record<JulSlot, string[]>>;
  arrive_early: boolean | null;
  dinner_status: DinnerStatus | null;
  guests: number;
  paid_confirmed: boolean;
  updated_at: string | null;
  treasurer: boolean;
  /** First name of the July treasurer, from the database (names stay out of site code). */
  treasurer_first?: string | null;
}
export interface DinnerReviewRow { roster_id: string; name: string; status: DinnerStatus; guests: number; confirmed: boolean; updated_at: string }

export const EMPTY_PLAN: JulPlan = {
  name: "", answers: {}, pills: {}, arrive_early: null, dinner_status: null, guests: 0, paid_confirmed: false, updated_at: null, treasurer: false,
};

/** Amount owed for the Class Special Night: $40 per classmate, $30 per guest. */
export function dinnerTotal(guests: number): number {
  return 40 + 30 * Math.max(0, Math.min(6, Math.floor(guests || 0)));
}

/** Show the payment reminder while the classmate is (or might be) coming and hasn't said they paid. */
export function needsPayReminder(plan: JulPlan | null): boolean {
  if (!plan) return false;
  if (plan.dinner_status === "paid" || plan.dinner_status === "not_attending") return false;
  const anyIn = Object.values(plan.answers).some((a) => a === "in" || a === "maybe");
  return plan.dinner_status === "planning" || anyIn || plan.arrive_early === true;
}

/** Short status line for the classmate's own Class Special Night answer. */
export function treasurerName(plan: JulPlan | null): string {
  return plan?.treasurer_first?.trim() || "the class organizer/treasurer";
}

export function dinnerLine(plan: JulPlan): string {
  const t = treasurerName(plan);
  if (plan.dinner_status === "paid") return plan.paid_confirmed ? `Paid: confirmed by ${t}.` : `Paid: waiting for ${t} to confirm.`;
  if (plan.dinner_status === "not_attending") return "Not coming to the Class Special Night.";
  if (plan.dinner_status === "planning") return `Planning to pay: $${dinnerTotal(plan.guests)} to ${t}.`;
  return "Not answered yet.";
}

/** Pills for one slot: what a visitor or classmate is allowed to see, most popular first. */
export function pillsFor(summary: JulSummary | null, slot: JulSlot): JulPill[] {
  return (summary?.pills ?? []).filter((p) => p.slot === slot).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function togglePill(plan: JulPlan, slot: JulSlot, id: number): JulPlan {
  const cur = plan.pills[slot] ?? [];
  const key = String(id);
  const next = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
  const answers = { ...plan.answers };
  // Picking an idea means you're at least interested in that time slot.
  if (!cur.includes(key) && !answers[slot]) answers[slot] = "maybe";
  return { ...plan, answers, pills: { ...plan.pills, [slot]: next } };
}

// ---------------------------------------------------------------------------
// Data access (stub mode keeps everything in memory, no network)
// ---------------------------------------------------------------------------

const STUB_PILLS: JulPill[] = JUL_SLOTS.flatMap((s, i) => [
  { id: i * 10 + 1, slot: s.key, label: `Idea A (${s.key})`, starter: true, count: 5 },
  { id: i * 10 + 2, slot: s.key, label: `Idea B (${s.key})`, starter: true, count: 1 },
]);
let stubPlan: JulPlan = { ...EMPTY_PLAN, name: "Demo Classmate", treasurer_first: "Demo" };
let stubReview: DinnerReviewRow[] = [
  { roster_id: "r1", name: "Demo Person One", status: "paid", guests: 1, confirmed: false, updated_at: "2026-12-04T08:00:00Z" },
  { roster_id: "r2", name: "Demo Person Two", status: "planning", guests: 0, confirmed: false, updated_at: "2026-12-04T08:00:00Z" },
];

type Opts = { stub: boolean; accessToken: string | null };

export async function fetchJulSummary(opts: Opts): Promise<JulSummary> {
  if (opts.stub) return { signed_in: true, min_interest: 4, slots: { "thu-day": { in: 3, maybe: 2 } }, pills: STUB_PILLS, arrive_early: 2, dinner: { paid: 1, planning: 3 } };
  return supabaseRpc<JulSummary>("jul_summary", {}, opts.accessToken);
}

export async function fetchJulPlan(opts: Opts): Promise<JulPlan> {
  if (opts.stub) return { ...stubPlan, treasurer: true };
  return { ...EMPTY_PLAN, ...(await supabaseRpc<JulPlan>("jul_plan_get", {}, opts.accessToken)) };
}

export async function saveJulPlan(opts: Opts, plan: JulPlan): Promise<JulPlan> {
  if (opts.stub) { stubPlan = { ...plan }; return { ...stubPlan, treasurer: true }; }
  return { ...EMPTY_PLAN, ...(await supabaseRpc<JulPlan>("jul_plan_save", {
    p_answers: plan.answers, p_pills: plan.pills, p_arrive_early: plan.arrive_early,
    p_dinner_status: plan.dinner_status, p_guests: plan.guests,
  }, opts.accessToken)) };
}

export async function addJulPill(opts: Opts, slot: JulSlot, label: string): Promise<{ id: number; slot: JulSlot; label: string }> {
  if (opts.stub) {
    const p = { id: 900 + STUB_PILLS.length, slot, label: label.trim(), starter: false, count: 0 };
    STUB_PILLS.push(p);
    return p;
  }
  return supabaseRpc("jul_pill_add", { p_slot: slot, p_label: label }, opts.accessToken);
}

export async function fetchDinnerReview(opts: Opts): Promise<DinnerReviewRow[]> {
  if (opts.stub) return stubReview;
  return supabaseRpc<DinnerReviewRow[]>("jul_dinner_review", {}, opts.accessToken);
}

export async function confirmDinner(opts: Opts, rosterId: string, confirmed: boolean): Promise<void> {
  if (opts.stub) { stubReview = stubReview.map((r) => (r.roster_id === rosterId ? { ...r, confirmed, status: confirmed ? "paid" : r.status } : r)); return; }
  await supabaseRpc("jul_dinner_confirm", { p_roster_id: rosterId, p_confirmed: confirmed }, opts.accessToken);
}
