/**
 * Reunion T-shirt orders (2026-12-01). Each reunion has its own shirt manager(s), chosen by the owner
 * (Jan 2027 / 40th: one classmate). Only a manager can see or change orders; the database checks this.
 * One row = one size line for one person (most people have one row; someone with 2 XL + 1 L has two rows).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseRpc } from "@/lib/reunion";

export const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"] as const;
export type Size = (typeof SIZES)[number];

export interface TshirtOrder {
  id: number;
  roster_id: string | null;
  name: string;
  on_roster: boolean;
  size: Size | null;
  qty: number;
  paid: boolean;
  paid_on: string | null;
  shirt_only: boolean;
  note: string | null;
  updated_at: string;
}
export interface TshirtReunion { code: string; label: string }
export interface TshirtHistoryRow { at: string; by_name: string | null; action: string; name: string | null; old: Record<string, unknown> | null; new: Record<string, unknown> | null }
export interface TshirtSave {
  id: number | null; roster_id: string | null; name_text: string | null; size: Size | null; qty: number; paid: boolean; shirt_only: boolean; note: string | null;
}

export interface SizeTotals { size: string; paid: number; unpaid: number }
/** Shirts per size (paid / not paid), people counts and grand totals. Rows with no size count as "No size". */
export function tshirtTotals(orders: TshirtOrder[]) {
  const map = new Map<string, SizeTotals>();
  // No size usually means no shirt was requested (owner, 2026-12-01): listed, but not counted as shirts.
  for (const s of SIZES) map.set(s, { size: s, paid: 0, unpaid: 0 });
  const paidPeople = new Set<string>(), unpaidPeople = new Set<string>();
  for (const o of orders) {
    if (o.size) { const t = map.get(o.size)!; if (o.paid) t.paid += o.qty; else t.unpaid += o.qty; }
    (o.paid ? paidPeople : unpaidPeople).add(o.roster_id ?? `name:${o.name.toLowerCase()}`);
  }
  const bySize = Array.from(map.values()).filter((t) => t.paid + t.unpaid > 0);
  return {
    bySize,
    paidShirts: bySize.reduce((n, t) => n + t.paid, 0),
    unpaidShirts: bySize.reduce((n, t) => n + t.unpaid, 0),
    paidPeople: paidPeople.size,
    // Someone with one paid and one unpaid line counts in both.
    unpaidPeople: unpaidPeople.size,
    noSize: orders.filter((o) => !o.size).length,
  };
}

/** Spreadsheet-friendly export (Excel/Google Sheets open it). */
export function tshirtCsv(orders: TshirtOrder[]): string {
  const q = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["Name", "Size", "Qty", "Paid", "Paid on", "Shirt only", "Note"];
  const rows = orders.map((o) => [o.name, o.size ?? "", o.qty, o.paid ? "Yes" : "No", o.paid_on ?? "", o.shirt_only ? "Yes" : "", o.note ?? ""]);
  return [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// Demo data for stub mode only. Any email starting with "organizer@" manages the demo shirts.
// ---------------------------------------------------------------------------
const stub = {
  orders: [
    { id: 1, roster_id: "s-1", name: "Demo Classmate A", on_roster: true, size: "L", qty: 1, paid: true, paid_on: "2026-11-20", shirt_only: false, note: null, updated_at: "2026-12-01T12:00:00Z" },
    { id: 2, roster_id: "s-2", name: "Demo Classmate B", on_roster: true, size: "XL", qty: 2, paid: true, paid_on: "2026-11-21", shirt_only: false, note: null, updated_at: "2026-12-01T12:00:00Z" },
    { id: 3, roster_id: "s-2", name: "Demo Classmate B", on_roster: true, size: "L", qty: 1, paid: true, paid_on: "2026-11-21", shirt_only: false, note: null, updated_at: "2026-12-01T12:00:00Z" },
    { id: 4, roster_id: "s-3", name: "Demo Classmate C", on_roster: true, size: "M", qty: 1, paid: true, paid_on: "2026-11-22", shirt_only: true, note: "SO on the list", updated_at: "2026-12-01T12:00:00Z" },
    { id: 5, roster_id: "s-4", name: "Demo Classmate D", on_roster: true, size: "XXL", qty: 1, paid: false, paid_on: null, shirt_only: false, note: null, updated_at: "2026-12-01T12:00:00Z" },
    { id: 6, roster_id: null, name: "Demo Not On List", on_roster: false, size: null, qty: 1, paid: false, paid_on: null, shirt_only: false, note: null, updated_at: "2026-12-01T12:00:00Z" },
  ] as TshirtOrder[],
  log: [] as TshirtHistoryRow[],
  names: [{ roster_id: "s-1", name: "Demo Classmate A" }, { roster_id: "s-5", name: "Demo Classmate E" }],
};
async function stubRpc(fn: string, a: Record<string, any>): Promise<any> {
  await new Promise((r) => setTimeout(r, 100));
  switch (fn) {
    case "tshirt_my_reunions": return [{ code: "jan2027", label: "Jan 2027" }];
    case "tshirt_orders_list": return [...stub.orders].sort((x, y) => x.name.localeCompare(y.name) || x.id - y.id);
    case "tshirt_name_search": return stub.names.filter((n) => n.name.toLowerCase().includes(String(a.q).toLowerCase()));
    case "tshirt_history": return [...stub.log].reverse();
    case "tshirt_delete": {
      const o = stub.orders.find((x) => x.id === a.p_id);
      stub.orders = stub.orders.filter((x) => x.id !== a.p_id);
      stub.log.push({ at: new Date().toISOString(), by_name: "Demo Organizer", action: "delete", name: o?.name ?? null, old: o as any, new: null });
      return null;
    }
    case "tshirt_save": {
      const now = new Date().toISOString();
      if (a.p_id == null) {
        const id = Math.max(0, ...stub.orders.map((o) => o.id)) + 1;
        const name = a.p_roster_id ? stub.names.find((n) => n.roster_id === a.p_roster_id)?.name ?? "Demo" : a.p_name_text;
        const o: TshirtOrder = { id, roster_id: a.p_roster_id, name, on_roster: !!a.p_roster_id, size: a.p_size, qty: a.p_qty, paid: a.p_paid, paid_on: a.p_paid ? now.slice(0, 10) : null, shirt_only: a.p_shirt_only, note: a.p_note, updated_at: now };
        stub.orders.push(o);
        stub.log.push({ at: now, by_name: "Demo Organizer", action: "add", name, old: null, new: o as any });
        return id;
      }
      const o = stub.orders.find((x) => x.id === a.p_id)!;
      const old = { ...o };
      Object.assign(o, { size: a.p_size, qty: a.p_qty, paid: a.p_paid, shirt_only: a.p_shirt_only, note: a.p_note, updated_at: now,
        paid_on: a.p_paid ? (old.paid ? old.paid_on : now.slice(0, 10)) : null });
      stub.log.push({ at: now, by_name: "Demo Organizer", action: "edit", name: o.name, old: old as any, new: { ...o } as any });
      return o.id;
    }
    default: throw new Error(`unknown ${fn}`);
  }
}

/** Which reunions' shirts the signed-in classmate manages (usually none), plus the calls the T-shirts screen needs. */
export function useTshirts(opts: { stub: boolean; accessToken: string | null; sessionEmail: string | null }) {
  const { stub: isStub, accessToken, sessionEmail } = opts;
  const [reunions, setReunions] = useState<TshirtReunion[]>([]);
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const signedIn = isStub ? !!sessionEmail && /^organizer@/i.test(sessionEmail) : !!accessToken;

  const rpc = useCallback(async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    if (isStub) return stubRpc(fn, args) as Promise<T>;
    if (!tokenRef.current) throw new Error("sign-in required");
    return supabaseRpc<T>(fn, args, tokenRef.current);
  }, [isStub]);

  useEffect(() => {
    if (!signedIn) { setReunions([]); return; }
    let cancelled = false;
    rpc<TshirtReunion[]>("tshirt_my_reunions").then((r) => !cancelled && setReunions(r ?? [])).catch(() => !cancelled && setReunions([]));
    return () => { cancelled = true; };
  }, [rpc, signedIn, sessionEmail]);

  return {
    reunions,
    list: (reunion: string) => rpc<TshirtOrder[]>("tshirt_orders_list", { p_reunion: reunion }),
    save: (reunion: string, s: TshirtSave) => rpc<number>("tshirt_save", {
      p_reunion: reunion, p_id: s.id, p_roster_id: s.roster_id, p_name_text: s.name_text, p_size: s.size,
      p_qty: s.qty, p_paid: s.paid, p_shirt_only: s.shirt_only, p_note: s.note,
    }),
    remove: (reunion: string, id: number) => rpc("tshirt_delete", { p_reunion: reunion, p_id: id }),
    searchNames: (reunion: string, q: string) => rpc<{ roster_id: string; name: string }[]>("tshirt_name_search", { p_reunion: reunion, q }),
    history: (reunion: string) => rpc<TshirtHistoryRow[]>("tshirt_history", { p_reunion: reunion, p_limit: 100 }),
  };
}
export type TshirtApi = ReturnType<typeof useTshirts>;
