// July 2027 planner: totals, reminder rule, pill toggling, status lines.
import assert from "node:assert/strict";
import { EMPTY_PLAN, dinnerLine, dinnerTotal, isJulSlot, needsPayReminder, pillsFor, togglePill, type JulSummary } from "@/lib/july-plan";

assert.equal(dinnerTotal(0), 40);
assert.equal(dinnerTotal(2), 100);
assert.equal(dinnerTotal(99), 220, "guests capped at 6");

assert.equal(isJulSlot("thu-night"), true);
assert.equal(isJulSlot("mon-day"), false);
assert.equal(isJulSlot(null), false);

assert.equal(needsPayReminder(null), false);
assert.equal(needsPayReminder(EMPTY_PLAN), false, "no answers yet → no nag");
assert.equal(needsPayReminder({ ...EMPTY_PLAN, answers: { "thu-day": "in" } }), true);
assert.equal(needsPayReminder({ ...EMPTY_PLAN, answers: { "thu-day": "no" } }), false);
assert.equal(needsPayReminder({ ...EMPTY_PLAN, dinner_status: "planning" }), true);
assert.equal(needsPayReminder({ ...EMPTY_PLAN, dinner_status: "paid", answers: { "wed-day": "in" } }), false);
assert.equal(needsPayReminder({ ...EMPTY_PLAN, dinner_status: "not_attending", answers: { "wed-day": "in" } }), false);
assert.equal(needsPayReminder({ ...EMPTY_PLAN, arrive_early: true }), true);

assert.equal(dinnerLine(EMPTY_PLAN), "Not answered yet.");
assert.equal(dinnerLine({ ...EMPTY_PLAN, dinner_status: "planning", guests: 1 }), "Planning to pay: $70 to the class organizer/treasurer.");
assert.equal(dinnerLine({ ...EMPTY_PLAN, dinner_status: "planning", treasurer_first: "Pat" }), "Planning to pay: $40 to Pat.");
assert.equal(dinnerLine({ ...EMPTY_PLAN, dinner_status: "paid", treasurer_first: "Pat" }), "Paid: waiting for Pat to confirm.");
assert.equal(dinnerLine({ ...EMPTY_PLAN, dinner_status: "paid", paid_confirmed: true }), "Paid: confirmed by the class organizer/treasurer.");

// Tapping an idea marks the slot "maybe" if unanswered; tapping again removes the idea but keeps the answer.
let p = togglePill(EMPTY_PLAN, "fri-day", 7);
assert.deepEqual(p.pills["fri-day"], ["7"]);
assert.equal(p.answers["fri-day"], "maybe");
p = togglePill({ ...p, answers: { "fri-day": "in" } }, "fri-day", 7);
assert.deepEqual(p.pills["fri-day"], []);
assert.equal(p.answers["fri-day"], "in");

const s: JulSummary = { signed_in: false, min_interest: 4, slots: {}, arrive_early: 0, dinner: { paid: 0, planning: 0 }, pills: [
  { id: 1, slot: "wed-day", label: "B", starter: true, count: 1 },
  { id: 2, slot: "wed-day", label: "A", starter: true, count: 5 },
  { id: 3, slot: "wed-night", label: "C", starter: true, count: 9 },
] };
assert.deepEqual(pillsFor(s, "wed-day").map((x) => x.id), [2, 1], "most popular first, one slot only");

console.log("july-plan: ok");
