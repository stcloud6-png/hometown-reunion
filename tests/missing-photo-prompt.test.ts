// Sign-in prompt for classmates with no senior portrait (2026-12-22). Made-up data only.
import assert from "node:assert/strict";
import { canAddMissingPhoto, needsMissingPhoto, snoozed } from "@/lib/missing-photo-prompt";
const none = { yearbook_name: null, yearbook_confirmed: false }, open = { yearbook_name: "Demo Name", yearbook_confirmed: false };
const mine = (status: "pending" | "approved" | null, eligible = true) => ({ eligible, status, url: null });
assert.equal(needsMissingPhoto(none, mine(null)), true);
assert.equal(needsMissingPhoto(none, mine("pending")), false);
assert.equal(needsMissingPhoto(none, mine("approved")), false);
assert.equal(canAddMissingPhoto(none, mine("approved")), true); // can still replace it
assert.equal(needsMissingPhoto(none, mine(null, false)), false); // has a portrait
assert.equal(needsMissingPhoto(open, mine(null)), false); // answer "Is this you?" first
assert.equal(needsMissingPhoto(null, mine(null)), false);
assert.equal(needsMissingPhoto(none, null), false);
const day = 86_400_000, t = 1_800_000_000_000;
assert.equal(snoozed(`a|${t}`, "a", t + 2 * day), true);
assert.equal(snoozed(`a|${t}`, "a", t + 3 * day), false);
assert.equal(snoozed(`a|${t}`, "b", t + day), false); // someone else on the same computer
assert.equal(snoozed(null, "a", t), false);
assert.equal(snoozed("a|x", "a", t), false);
console.log("missing-photo-prompt: ok");
