// "Who's paid": the line a classmate sees about their own shirt order.
import assert from "node:assert/strict";
import { myShirtLine } from "@/lib/paid-list";

assert.equal(myShirtLine([]), "No shirt order on file.");
assert.equal(myShirtLine([{ size: "L", qty: 1, paid: true, shirt_only: false }]), "Shirt order: L (paid).");
assert.equal(myShirtLine([{ size: "XL", qty: 2, paid: true, shirt_only: false }, { size: null, qty: 1, paid: false, shirt_only: false }]),
  "Shirt order: 2 × XL (paid), size not given yet (not paid yet).");
console.log("paid-list: ok");
