// Organizer tools: change wording and the stamp rule (must match the database's reunion_stamp()).
import assert from "node:assert/strict";
import { describeChange, stampFor } from "@/lib/organizer";

const c = (action: string, nw: string | null, reunion: string | null = null, old: string | null = null) =>
  describeChange({ action, name: "Demo Classmate", reunion, old, new: nw });

assert.equal(c("attending", "no", "jan2027"), "marked Demo Classmate not attending Jan 2027");
assert.equal(c("attending", "yes", "jul2027"), "marked Demo Classmate attending Jul 2027");
assert.equal(c("attending", null, "jul2027", "yes"), "cleared Demo Classmate's Jul 2027 answer");
assert.equal(c("rip", "on"), "marked Demo Classmate RIP");
assert.equal(c("rip", "off"), "removed RIP from Demo Classmate");
assert.equal(c("honorary", "on"), "marked Demo Classmate Honorary '87");
assert.equal(c("new_name", "rejected"), "turned down the new name Demo Classmate");
assert.equal(c("new_name", "approved: Demo Yearbook"), "approved the new name Demo Classmate (yearbook: Demo Yearbook)");
assert.equal(c("new_name", "approved"), "approved the new name Demo Classmate");

// Stamp rule
assert.equal(stampFor("jan2027", { rip: true, attending: "yes", paid: true }), null);
assert.equal(stampFor("jan2027", { rip: false, attending: "no", paid: true }), null);
assert.equal(stampFor("jan2027", { rip: false, attending: null, paid: true }), "Jan 2027");
assert.equal(stampFor("jan2027", { rip: false, attending: "yes", paid: false }), "Jan 2027 – Soon");
assert.equal(stampFor("jan2027", { rip: false, attending: null, paid: false, pendingWithSize: true }), "Jan 2027 – Soon");
assert.equal(stampFor("jan2027", { rip: false, attending: null, paid: false }), "Jan 2027 – Soon?");
assert.equal(stampFor("jul2027", { rip: false, attending: null, paid: false, pendingWithSize: true }), "Jul 2027 – Soon?");
assert.equal(stampFor("jul2027", { rip: false, attending: "yes", paid: false }), "Jul 2027 – Soon");
assert.equal(stampFor("jul2027", { rip: false, attending: null, paid: true }), "Jul 2027");

console.log("organizer: ok");
