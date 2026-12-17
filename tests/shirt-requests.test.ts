// T-shirt requests and the copy-ready paid list (no database).
import assert from "node:assert/strict";
import { paidListText, requestText, shirtError, type PaidSummary } from "@/lib/shirt-requests";

const r = { old_size: "L", old_qty: 1, size: "XL", qty: 2 };
assert.equal(requestText({ kind: "change", ...r }), "Change: L → XL ×2");
assert.equal(requestText({ kind: "change", ...r }, { size: "M", qty: 1 }), "Change: M → XL ×2");
assert.equal(requestText({ kind: "add", ...r }), "New shirt: XL ×2");
assert.equal(requestText({ kind: "remove", ...r }), "Cancel: L");

assert.equal(shirtError(new Error('Supabase request failed (400): {"code":"P0001","message":"Please pick a size."}')), "Please pick a size.");
assert.ok(!/Supabase|permission/.test(shirtError(new Error('Supabase request failed (403): {"code":"42501","message":"permission denied"}'))));

const s: PaidSummary = { reunion: "jan2027", label: "Jan 2027", people: [
  { name: "Demo A", on_paid_list: true, shirt_only: false, shirts: [{ size: "XL", qty: 2 }, { size: "L", qty: 1 }] },
  { name: "Demo B", on_paid_list: true, shirt_only: false, shirts: [] },
  { name: "Demo C", on_paid_list: false, shirt_only: true, shirts: [{ size: "M", qty: 1 }] },
  { name: "Demo D", on_paid_list: false, shirt_only: false, shirts: [{ size: null, qty: 1 }] },
] };
const t = paidListText(s, new Date("2026-12-17T20:00:00Z"));
assert.ok(t.startsWith("BHS '87 Reunion, Jan 2027: who's paid\nAs of Dec 17, 2026"));
assert.ok(t.includes("WITH SHIRT SIZE (2)\n1. Demo A - XL ×2, L\n2. Demo B - no paid shirt\n"));
assert.ok(t.includes("PAID FOR A SHIRT (1)\n1. Demo D - size not given\n"));
assert.ok(t.includes("NOT ATTENDING (1)\n1. Demo C - M\n"));
assert.ok(t.includes("SHIRTS PAID: 4\nM: 1, L: 1, XL: 2\nSize not given: 1"));
assert.ok(paidListText({ ...s, people: [] }).includes("No payments recorded yet."));
console.log("shirt-requests: ok");
