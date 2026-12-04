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
