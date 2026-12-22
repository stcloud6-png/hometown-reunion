// Event leads (2026-12-09): helpers for the Lead dashboard and the organizer change lines.
import assert from "node:assert/strict";
import { activityLabel, groupDescription, groupLinkFrom, groupName, inviteMessage, needsAttention, popularDays, slotLabel, stepsDone, type LeadEvent } from "@/lib/leads";
import { describeChange } from "@/lib/organizer";

assert.equal(activityLabel("hiking"), "Hiking");
assert.equal(activityLabel("coronado"), "Coronado Beach");
assert.equal(activityLabel("custom-x", [{ id: "custom-x", label: "Sunset sail" }]), "Sunset sail");
assert.equal(slotLabel("2027-01-21:a"), "Thu, Jan 21 afternoon");
assert.equal(slotLabel("2027-01-21"), "Thu, Jan 21");

// Popular days: one vote per person per day, most first, ties by date.
const days = popularDays([
  { name: "A", helps: false, slots: ["2027-01-21:m", "2027-01-21:a"] },
  { name: "B", helps: false, slots: ["2027-01-21:a", "2027-01-22:a"] },
  { name: "C", helps: false, slots: ["2027-01-20:e"] },
]);
assert.deepEqual(days.map((d) => [d.date, d.count]), [["2027-01-21", 2], ["2027-01-20", 1], ["2027-01-22", 1]]);

const ev: LeadEvent = { activity_id: "coronado", lead_name: "Demo Lead", chat_link: null, plan: null, steps: { intro: false, group: false, invited: false }, people: [], helpers_contact: [] };
assert.equal(stepsDone(ev), 0);
assert.ok(needsAttention(ev));
const done: LeadEvent = { ...ev, chat_link: "https://chat.whatsapp.com/x", plan: { status: "open", event_date: "2027-01-21", start_time: "9:00 a.m.", venue: "Coronado", max_size: null, cost: null, notes: null }, steps: { intro: true, group: true, invited: true } };
assert.equal(stepsDone(done), 3);
assert.ok(!needsAttention(done));

assert.equal(groupName("Coronado Beach"), "BHS '87 · Coronado Beach · 2027");
assert.ok(groupDescription("Coronado Beach", "Demo Lead", done.plan).length <= 512);
assert.match(groupDescription("Coronado Beach", "Demo Lead", null), /decide together/);
const en = inviteMessage("Coronado Beach", "Demo Lead", done.plan, done.chat_link, "en");
assert.match(en, /chat\.whatsapp\.com\/x/);
assert.match(en, /Thursday, January 21/);
assert.match(inviteMessage("Coronado Beach", "Demo Lead", null, null, "es"), /pega aquí el enlace/);

// Organizer change lines.
const base = { name: "Demo Lead", reunion: null };
assert.equal(describeChange({ ...base, action: "event_lead", old: null, new: "coronado" }), "Demo Lead is now leading Coronado Beach");
assert.equal(describeChange({ ...base, action: "event_lead", old: "Someone", new: "hiking" }), "made Demo Lead lead of Hiking (was Someone)");
assert.equal(describeChange({ ...base, action: "event_lead", old: "Demo Lead", new: null }), "Demo Lead is no longer leading an event");
assert.equal(describeChange({ ...base, action: "organizer_role", old: "Media", new: "Media organizer" }), "set Demo Lead's role to Media organizer");
assert.equal(describeChange({ ...base, action: "organizer_role", old: null, new: "added: Media" }), "added Demo Lead as an organizer, Media");
// Group link from whatever was pasted (2026-12-22). Made-up codes only.
const L = "https://chat.whatsapp.com/DemoDemoDemoDemoDemo12";
assert.equal(groupLinkFrom(L), L);
assert.equal(groupLinkFrom(`Open this link to join my WhatsApp group: ${L}`), L);
assert.equal(groupLinkFrom("chat.whatsapp.com/DemoDemoDemoDemoDemo12?mode=x"), L);
assert.equal(groupLinkFrom("https://wa.me/15555550123"), null); // a personal chat, not a group
assert.equal(groupLinkFrom("https://example.com/x"), null);
assert.equal(groupLinkFrom(""), null);
console.log("leads: ok");
