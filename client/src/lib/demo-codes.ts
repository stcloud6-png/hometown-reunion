/** Demo tour access codes (2026-12-21). Top-level organizers only; the database checks. */
import { supabaseRpc } from "@/lib/reunion";

export const DEMO_URL = "https://demo.bhs87.com";
export interface DemoVisit { started_at: string; last_seen_at: string; screens: string[] }
export interface DemoCode {
  id: string; code: string; label: string; by: string | null;
  created_at: string; expires_at: string; turned_off_at: string | null; visits: DemoVisit[];
}
export type DemoState = "active" | "ended" | "off";

export const demoState = (c: Pick<DemoCode, "expires_at" | "turned_off_at">, now = Date.now()): DemoState =>
  c.turned_off_at ? "off" : new Date(c.expires_at).getTime() <= now ? "ended" : "active";
export const prettyCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;
export const demoInvite = (c: Pick<DemoCode, "code" | "expires_at">) =>
  `Here's a look at the class site we built, with made-up sample data: ${DEMO_URL}\nYour access code: ${prettyCode(c.code)}\nIt works until ${new Date(c.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" })}.`;

type Opts = { stub: boolean; accessToken: string | null };
const day = 86_400_000;
let stubCodes: DemoCode[] = [
  { id: "d1", code: "ABCDE23456", label: "Demo guest, Class of 1988", by: "Demo Organizer", created_at: new Date(Date.now() - day).toISOString(), expires_at: new Date(Date.now() + 6 * day).toISOString(), turned_off_at: null,
    visits: [{ started_at: new Date(Date.now() - 7_200_000).toISOString(), last_seen_at: new Date(Date.now() - 6_600_000).toISOString(), screens: ["welcome", "planner", "yearbook"] }] },
];
function rpc<T>(o: Opts, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!o.accessToken) return Promise.reject(new Error("sign-in required"));
  return supabaseRpc<T>(fn, args, o.accessToken);
}
export async function fetchDemoCodes(o: Opts): Promise<DemoCode[]> {
  return o.stub ? stubCodes.map((c) => ({ ...c })) : (await rpc<DemoCode[]>(o, "org_demo_codes")) ?? [];
}
export async function createDemoCode(o: Opts, label: string, days: number): Promise<void> {
  if (!o.stub) { await rpc(o, "org_demo_code_create", { p_label: label, p_days: days }); return; }
  stubCodes = [{ id: `d${stubCodes.length + 1}`, code: "FGHJK78923", label, by: "Demo Organizer", created_at: new Date().toISOString(), expires_at: new Date(Date.now() + days * day).toISOString(), turned_off_at: null, visits: [] }, ...stubCodes];
}
export async function turnOffDemoCode(o: Opts, id: string): Promise<void> {
  if (!o.stub) { await rpc(o, "org_demo_code_off", { p_id: id }); return; }
  stubCodes = stubCodes.map((c) => (c.id === id ? { ...c, turned_off_at: new Date().toISOString() } : c));
}
