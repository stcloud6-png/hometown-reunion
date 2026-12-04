// "Classmate Status" (was "Who's paid"): own shirt line, and the July shirt choice.
import assert from "node:assert/strict";
import { julShirtLine, julShirtOptions, myShirtLine } from "@/lib/paid-list";

assert.equal(myShirtLine([]), "No shirt order on file.");
assert.equal(myShirtLine([{ size: "L", qty: 1, paid: true, shirt_only: false }]), "Shirt order: L (paid).");
assert.equal(myShirtLine([{ size: "XL", qty: 2, paid: true, shirt_only: false }, { size: null, qty: 1, paid: false, shirt_only: false }]),
  "Shirt order: 2 × XL (paid), size not given yet (not paid yet).");
// July: with a January order → use it or re-order; without → first order or none.
assert.deepEqual(julShirtOptions(true).map((o) => o.v), ["use_jan", "reorder"]);
assert.deepEqual(julShirtOptions(false).map((o) => o.v), ["first", "none"]);
const base = { has_jan: true, jan: "L paid", choice: null, size: null, qty: null, order: null } as const;
assert.equal(julShirtLine({ ...base }), "No July shirt choice yet.");
assert.equal(julShirtLine({ ...base, choice: "use_jan" }), "Wearing my January shirt (L paid).");
assert.equal(julShirtLine({ ...base, choice: "reorder", order: { size: "XL", qty: 2, paid: false } }), "July re-order: 2 × XL (not paid yet).");
assert.equal(julShirtLine({ ...base, has_jan: false, jan: null, choice: "first", order: { size: "M", qty: 1, paid: true } }), "July shirt: M (paid).");
console.log("paid-list: ok");
