// Event page + lead nudges (part 4, 2026-12-11).
import assert from "node:assert/strict";
import { countsLine, leadNudgeMessage, memberNudgeMessage, planUpdateMessage, stageNote } from "@/lib/event-page";
import { describeChange } from "@/lib/organizer";

assert.equal(stageNote(null).text, "");
assert.equal(stageNote({ step: "done", since: "", days: 9, level: 0 }).tone, "ok");
assert.equal(stageNote({ step: "plan", since: "", days: 0, level: 0 }).tone, "ok");
assert.equal(stageNote({ step: "group", since: "", days: 1, level: 1 }).tone, "wait");
assert.match(stageNote({ step: "group", since: "", days: 1, level: 1 }).text, /for 1 day/);
assert.equal(stageNote({ step: "plan", since: "", days: 2, level: 2 }).tone, "nudge");
const flag = stageNote({ step: "invite", since: "", days: 6, level: 3 });
assert.equal(flag.tone, "flag");
assert.match(flag.text, /Stuck 6 days on "Invite classmates"\. Flagged for Ralph, John and Frank/);

assert.match(leadNudgeMessage("Demo Lead Person", "Coronado Beach", "plan"), /^Hi Demo!/);
assert.match(leadNudgeMessage("Demo Lead", "Coronado Beach", "group"), /create the WhatsApp group for Coronado Beach/);
assert.match(leadNudgeMessage("Demo Lead", "Coronado Beach", "invite"), /step 3/);

const m = memberNudgeMessage("Pat Placeholder", "Coronado Beach", "Demo Lead", "https://chat.whatsapp.com/X");
assert.match(m, /^Hi Pat! It's Demo\./);
assert.match(m, /https:\/\/chat\.whatsapp\.com\/X/);
assert.doesNotMatch(memberNudgeMessage("Pat", "Napoli", "Demo", null), /chat\.whatsapp/);

const u = planUpdateMessage("Coronado Beach", { status: null, event_date: "2027-01-21", start_time: "10:00 am", venue: "Demo spot", max_size: null, cost: "$25", notes: null, updated_at: null }, "Demo Lead");
assert.match(u, /When: Thursday, January 21, 10:00 am/);
assert.match(u, /Where: Demo spot/);
assert.match(u, /Cost: \$25/);
assert.match(u, /– Demo$/);
assert.doesNotMatch(planUpdateMessage("X", null, "Demo"), /When:/);

assert.equal(countsLine({ picked: 8, going: 3, maybe: 1, no: 0, guests: 2, joined: 2 }), "3 going (+2 guests) · 1 maybe");
assert.equal(countsLine({ picked: 8, going: 1, maybe: 0, no: 2, guests: 1, joined: 0 }), "1 going (+1 guest) · 0 maybe · 2 can't make it");

assert.equal(describeChange({ name: "Demo Lead", reunion: null, action: "lead_nudge", old: null, new: "group" }), "nudged Demo Lead about the next step (create the WhatsApp group)");
console.log("event page ok");
