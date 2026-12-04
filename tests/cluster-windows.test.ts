// Interest-cluster windows: fitting time of day, never Wed Jan 20, one line per day; Napoli membership.
import assert from "node:assert/strict";
import { bestWindowsForActivity, clusterSummaries, type Person } from "@/lib/reunion";

const days = ["2027-01-17", "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21", "2027-01-22"];
function person(name: string, interests: string[], extra: Partial<Person> = {}): Person {
  const slots: Person["slots"] = {};
  for (const d of days) slots[d] = { m: { s: "ok" }, a: { s: "ok" }, e: { s: "ok" } };
  return { name, arrival: days[0], departure: days[days.length - 1], slots, interests, ...extra } as Person;
}
const people = [
  person("A", ["coronado", "rooftop-dinner-casco", "karaoke", "scuba-diving", "napoli"]),
  person("B", ["coronado", "rooftop-dinner-casco", "karaoke", "scuba-diving"]),
  person("C", [], { event_answers: { "napoli-lunch-20": "planning" } }),
];

for (const id of ["coronado", "rooftop-dinner-casco", "karaoke", "scuba-diving", "napoli"]) {
  const w = bestWindowsForActivity(people, id, 3);
  assert.equal(w.length, 3, id);
  assert.ok(w.every((x) => x.iso !== "2027-01-20"), `${id}: no Jan 20`);
  assert.equal(new Set(w.map((x) => x.iso)).size, 3, `${id}: different days`);
  if (id === "rooftop-dinner-casco" || id === "karaoke") assert.ok(w.every((x) => x.period === "e"), `${id}: evenings`);
  if (id === "coronado" || id === "scuba-diving") assert.ok(w.every((x) => x.period !== "e"), `${id}: daytime`);
  if (id === "napoli") assert.ok(w.every((x) => x.period === "e"), "napoli: evening on a tie");
}

const napoli = clusterSummaries(people, []).find((c) => c.activity.id === "napoli")!;
assert.deepEqual(napoli.interestedNames.sort(), ["A", "C"], "Napoli counts the pill or a saved Napoli answer");
console.log("cluster-windows: ok");
