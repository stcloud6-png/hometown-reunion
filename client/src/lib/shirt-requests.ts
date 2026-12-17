/**
 * T-shirt requests (2026-12-17): once an order is with the class organizer/treasurer, a classmate can't change it.
 * They send a request (change / add / remove); the order changes only when the treasurer approves it.
 * Also the copy-ready paid list organizers can paste into an email. The database checks who may do what.
 */
import { supabaseRpc } from "@/lib/reunion";
import { SIZES } from "@/lib/tshirts";

export type Opts = { stub: boolean; accessToken: string | null };
export type RequestKind = "change" | "add" | "remove";
export interface MyOrder { id: number; size: string | null; qty: number; paid: boolean }
export interface MyRequest {
  id: number; kind: RequestKind; order_id: number | null; old_size: string | null; old_qty: number | null; size: string | null; qty: number | null;
  note: string | null; status: "pending" | "approved" | "declined"; created_at: string; decided_at: string | null; decision_note: string | null;
}
export interface MyShirts { orders: MyOrder[]; requests: MyRequest[] }
export interface PendingRequest {
  id: number; name: string; kind: RequestKind; order_id: number | null; old_size: string | null; old_qty: number | null; size: string | null; qty: number | null;
  note: string | null; created_at: string; now_size: string | null; now_qty: number | null; now_paid: boolean | null; missing: boolean;
}
export interface PaidPerson { name: string; on_paid_list: boolean; shirt_only: boolean; shirts: { size: string | null; qty: number }[] }
export interface PaidSummary { reunion: string; label: string; people: PaidPerson[] }

export const shirtText = (size: string | null, qty: number | null) => `${size ?? "size not given"}${(qty ?? 1) > 1 ? ` ×${qty}` : ""}`;

/** "L → XL ×2", "new shirt: M", "cancel L". `now` is the order as it stands today. */
export function requestText(r: { kind: RequestKind; old_size: string | null; old_qty: number | null; size: string | null; qty: number | null }, now?: { size: string | null; qty: number | null }): string {
  if (r.kind === "add") return `New shirt: ${shirtText(r.size, r.qty)}`;
  const from = now ? shirtText(now.size, now.qty) : shirtText(r.old_size, r.old_qty);
  return r.kind === "remove" ? `Cancel: ${from}` : `Change: ${from} → ${shirtText(r.size, r.qty)}`;
}

/** The database's own plain-English message when there is one. */
export function shirtError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e ?? "");
  const m = raw.match(/^Supabase request failed \((\d+)\): ([\s\S]*)$/);
  if (!m) return raw || "Something went wrong. Please try again.";
  try {
    const body = JSON.parse(m[2]) as { code?: string; message?: string };
    if (body.code === "P0001" && body.message) return body.message;
  } catch { /* not JSON */ }
  return "Something went wrong. Please try again in a moment.";
}

/** Plain text for an email: numbered names with shirt sizes, then totals per size. Paid people only. */
export function paidListText(s: PaidSummary, now = new Date()): string {
  const shirtsOf = (p: PaidPerson) => p.shirts.map((x) => shirtText(x.size, x.qty)).join(", ");
  const section = (title: string, people: PaidPerson[], none = "") =>
    people.length ? [`${title} (${people.length})`, ...people.map((p, i) => `${i + 1}. ${p.name}${p.shirts.length ? ` - ${shirtsOf(p)}` : none}`), ""] : [];
  const shirtOnly = s.people.filter((p) => p.shirt_only);
  const paid = s.people.filter((p) => !p.shirt_only && p.on_paid_list);
  const shirtPaid = s.people.filter((p) => !p.shirt_only && !p.on_paid_list);
  const totals = new Map<string, number>();
  let noSize = 0;
  for (const x of s.people.flatMap((p) => p.shirts)) { if (x.size) totals.set(x.size, (totals.get(x.size) ?? 0) + x.qty); else noSize += x.qty; }
  const sizes = SIZES.filter((z) => totals.has(z)).map((z) => `${z}: ${totals.get(z)}`);
  const total = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  const asOf = now.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  return [
    `BHS '87 Reunion, ${s.label}: who's paid`, `As of ${asOf} ET`, "",
    ...(s.people.length ? [] : ["No payments recorded yet.", ""]),
    ...section("ON THE PAID LIST, WITH SHIRT SIZE", paid, " - no paid shirt"),
    ...section("PAID FOR A SHIRT", shirtPaid),
    ...section("SHIRT ONLY, NOT ATTENDING", shirtOnly),
    ...(total || noSize ? [`SHIRTS PAID: ${total}`, ...(sizes.length ? [sizes.join(", ")] : []), ...(noSize ? [`Size not given: ${noSize}`] : []), ""] : []),
    "Wrong size, or want another shirt? Sign in and send a request:", "https://bhs87.com/#/?tab=paid-list",
  ].join("\n");
}

// --- Demo data (stub mode only) ---
const demo = {
  orders: [{ id: 101, size: "L", qty: 1, paid: true }] as MyOrder[],
  requests: [] as MyRequest[],
  pending: [
    { id: 1, name: "Demo Classmate A", kind: "change", order_id: 1, old_size: "L", old_qty: 1, size: "XL", qty: 1, note: "The L runs small on me", created_at: "2026-12-16T15:00:00Z", now_size: "L", now_qty: 1, now_paid: true, missing: false },
    { id: 2, name: "Demo Classmate E", kind: "add", order_id: null, old_size: null, old_qty: null, size: "M", qty: 2, note: null, created_at: "2026-12-16T18:30:00Z", now_size: null, now_qty: null, now_paid: null, missing: false },
  ] as PendingRequest[],
  seq: 10,
};
const demoPaid: PaidPerson[] = [
  { name: "Demo Classmate A", on_paid_list: true, shirt_only: false, shirts: [{ size: "L", qty: 1 }] },
  { name: "Demo Classmate B", on_paid_list: true, shirt_only: false, shirts: [{ size: "XL", qty: 2 }, { size: "L", qty: 1 }] },
  { name: "Demo Classmate C", on_paid_list: false, shirt_only: true, shirts: [{ size: "M", qty: 1 }] },
  { name: "Demo Classmate F", on_paid_list: true, shirt_only: false, shirts: [] },
];

export async function fetchMyShirts(o: Opts, reunion: string): Promise<MyShirts> {
  if (o.stub) return reunion === "jul2027" ? { orders: [], requests: [] } : { orders: [...demo.orders], requests: [...demo.requests] };
  return supabaseRpc<MyShirts>("tshirt_my_orders", { p_reunion: reunion }, o.accessToken);
}
export async function sendShirtRequest(o: Opts, reunion: string, r: { kind: RequestKind; order: MyOrder | null; size: string | null; qty: number | null; note: string }): Promise<MyShirts> {
  if (o.stub) {
    demo.requests.unshift({ id: ++demo.seq, kind: r.kind, order_id: r.order?.id ?? null, old_size: r.order?.size ?? null, old_qty: r.order?.qty ?? null, size: r.size, qty: r.qty, note: r.note || null, status: "pending", created_at: new Date().toISOString(), decided_at: null, decision_note: null });
    return fetchMyShirts(o, reunion);
  }
  return supabaseRpc<MyShirts>("tshirt_request", { p_reunion: reunion, p_kind: r.kind, p_order_id: r.order?.id ?? null, p_size: r.size, p_qty: r.qty, p_note: r.note || null }, o.accessToken);
}
export async function withdrawShirtRequest(o: Opts, reunion: string, id: number): Promise<MyShirts> {
  if (o.stub) { demo.requests = demo.requests.filter((q) => q.id !== id); return fetchMyShirts(o, reunion); }
  return supabaseRpc<MyShirts>("tshirt_request_withdraw", { p_id: id }, o.accessToken);
}
export async function fetchPaidSummary(o: Opts, reunion: string): Promise<PaidSummary> {
  if (o.stub) return { reunion, label: reunion === "jul2027" ? "Jul 2027" : "Jan 2027", people: reunion === "jul2027" ? [] : demoPaid };
  return supabaseRpc<PaidSummary>("org_paid_summary", { p_reunion: reunion }, o.accessToken);
}
export async function fetchPendingCounts(o: Opts): Promise<Record<string, number>> {
  if (o.stub) return { jan2027: demo.pending.length };
  return supabaseRpc<Record<string, number>>("tshirt_requests_pending", {}, o.accessToken);
}
export async function fetchPendingRequests(o: Opts, reunion: string): Promise<PendingRequest[]> {
  if (o.stub) return reunion === "jan2027" ? [...demo.pending] : [];
  return supabaseRpc<PendingRequest[]>("tshirt_requests_list", { p_reunion: reunion }, o.accessToken);
}
export async function decideShirtRequest(o: Opts, id: number, approve: boolean, note: string): Promise<void> {
  if (o.stub) { demo.pending = demo.pending.filter((q) => q.id !== id); return; }
  await supabaseRpc("tshirt_request_decide", { p_id: id, p_approve: approve, p_note: note || null }, o.accessToken);
}
