/**
 * "Who's paid" list for signed-in classmates (2026-12-01). Everyone with a claimed name sees:
 * classmates the organizers have confirmed as attending, and paid T-shirt orders (incl. shirt only).
 * Unpaid orders are never listed; each classmate sees their own status (paid or not) under "You".
 * The database decides who may see it (`class_paid_list`, claimed names only).
 */
import { supabaseRpc } from "@/lib/reunion";

export interface PaidListShirt { name: string; sizes: string; shirts: number; shirt_only: boolean }
export interface PaidList {
  reunion: string;
  label: string;
  me: {
    name: string;
    attending: "yes" | "no" | null;
    shirts: { size: string | null; qty: number; paid: boolean; shirt_only: boolean }[];
  };
  attending: string[];
  shirts: PaidListShirt[];
  updated_at: string | null;
}

/** Plain-English line about the signed-in classmate's own shirt order. */
export function myShirtLine(shirts: PaidList["me"]["shirts"]): string {
  if (shirts.length === 0) return "No shirt order on file.";
  const parts = shirts.map((s) => `${s.qty > 1 ? `${s.qty} × ` : ""}${s.size ?? "size not given yet"} (${s.paid ? "paid" : "not paid yet"})`);
  return `Shirt order: ${parts.join(", ")}.`;
}

const STUB_LIST: PaidList = {
  reunion: "jan2027",
  label: "Jan 2027",
  me: { name: "Demo You", attending: null, shirts: [{ size: "L", qty: 1, paid: false, shirt_only: false }] },
  attending: ["Demo Classmate C"],
  shirts: [
    { name: "Demo Classmate A", sizes: "L", shirts: 1, shirt_only: false },
    { name: "Demo Classmate B", sizes: "XL ×2, L", shirts: 3, shirt_only: false },
    { name: "Demo Classmate D", sizes: "M", shirts: 1, shirt_only: true },
  ],
  updated_at: "2026-12-01T20:00:00Z",
};

export async function fetchPaidList(opts: { stub: boolean; accessToken: string | null }, reunion = "jan2027"): Promise<PaidList> {
  if (opts.stub) { await new Promise((r) => setTimeout(r, 100)); return reunion === "jul2027" ? { ...STUB_LIST, reunion, label: "Jul 2027", attending: [], shirts: [] } : STUB_LIST; }
  if (!opts.accessToken) throw new Error("sign-in required");
  return supabaseRpc<PaidList>("class_paid_list", { p_reunion: reunion }, opts.accessToken);
}

// ---------------------------------------------------------------------------
// July 2027 shirt choice (2026-12-04): use the January shirt, re-order, or a first order.
// Re-orders and first orders become unpaid July orders the treasurer manages (`jul_shirt_get` / `jul_shirt_save`).
// ---------------------------------------------------------------------------

export type JulShirtChoice = "use_jan" | "reorder" | "first" | "none";
export const SHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"] as const;
export interface JulShirt {
  has_jan: boolean;
  jan: string | null;
  choice: JulShirtChoice | null;
  size: string | null;
  qty: number | null;
  order: { size: string; qty: number; paid: boolean } | null;
}

/** The choices a classmate is offered: with a January order, use it or re-order; without one, a first order. */
export function julShirtOptions(hasJan: boolean): { v: JulShirtChoice; label: string }[] {
  return hasJan
    ? [{ v: "use_jan", label: "Use my shirt from the January order" }, { v: "reorder", label: "Order another shirt for July" }]
    : [{ v: "first", label: "Order a shirt for the first time" }, { v: "none", label: "No shirt for me" }];
}

export function julShirtLine(s: JulShirt): string {
  if (s.choice === "use_jan") return `Wearing my January shirt${s.jan ? ` (${s.jan})` : ""}.`;
  if (s.choice === "none") return "No July shirt.";
  if (s.order) return `July ${s.choice === "reorder" ? "re-order" : "shirt"}: ${s.order.qty > 1 ? `${s.order.qty} × ` : ""}${s.order.size} (${s.order.paid ? "paid" : "not paid yet"}).`;
  return "No July shirt choice yet.";
}

let stubShirt: JulShirt = { has_jan: true, jan: "L paid", choice: null, size: null, qty: null, order: null };

export async function fetchJulShirt(opts: { stub: boolean; accessToken: string | null }): Promise<JulShirt> {
  if (opts.stub) return stubShirt;
  return supabaseRpc<JulShirt>("jul_shirt_get", {}, opts.accessToken);
}

export async function saveJulShirt(opts: { stub: boolean; accessToken: string | null }, choice: JulShirtChoice, size: string | null, qty: number): Promise<JulShirt> {
  if (opts.stub) {
    const ordering = choice === "reorder" || choice === "first";
    stubShirt = { ...stubShirt, choice, size: ordering ? size : null, qty: ordering ? qty : null, order: ordering && size ? { size, qty, paid: false } : null };
    return stubShirt;
  }
  return supabaseRpc<JulShirt>("jul_shirt_save", { p_choice: choice, p_size: size, p_qty: qty }, opts.accessToken);
}
