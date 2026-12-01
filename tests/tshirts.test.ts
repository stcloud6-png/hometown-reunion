// T-shirt totals and export (no database).
import assert from "node:assert/strict";
import { tshirtCsv, tshirtTotals, type TshirtOrder } from "@/lib/tshirts";

const o = (id: number, rid: string | null, name: string, size: TshirtOrder["size"], qty: number, paid: boolean): TshirtOrder =>
  ({ id, roster_id: rid, name, on_roster: !!rid, size, qty, paid, paid_on: null, shirt_only: false, note: null, updated_at: "" });
const orders = [
  o(1, "a", "Demo A", "L", 1, true),
  o(2, "b", "Demo B", "XL", 2, true), o(3, "b", "Demo B", "L", 1, true),
  o(4, "c", "Demo C", "XXL", 1, false),
  o(5, null, "Demo, Not Listed", null, 1, false),
];
const t = tshirtTotals(orders);
assert.equal(t.paidShirts, 4);
assert.equal(t.unpaidShirts, 1); // the no-size line isn't counted as a shirt
assert.equal(t.paidPeople, 2);
assert.equal(t.unpaidPeople, 2);
assert.equal(t.noSize, 1);
assert.deepEqual(t.bySize.map((s) => s.size), ["L", "XL", "XXL"]);
assert.deepEqual(t.bySize.find((s) => s.size === "L"), { size: "L", paid: 2, unpaid: 0 });

const csv = tshirtCsv(orders);
assert.ok(csv.startsWith("Name,Size,Qty,Paid,Paid on,Shirt only,Note\r\n"));
assert.ok(csv.includes('"Demo, Not Listed",,1,No'));
console.log("tshirts: ok");
