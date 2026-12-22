// Phone numbers on the Group dashboard's interest clusters (2026-12-22). Made-up data only.
import assert from "node:assert/strict";
import { canSeePhones, codeBoxOpen, codeRefused, fetchPhonesByCode, phoneNote } from "@/lib/cluster-phones";
const w = (isOrganizer: boolean, isAdmin: boolean, unlocked: boolean) => canSeePhones({ isOrganizer, isAdmin, unlocked });
assert.equal(w(true, false, false), true);
assert.equal(w(false, true, true), true);
assert.equal(w(false, true, false), false);
assert.equal(w(false, false, true), false); // the PIN alone never shows numbers
assert.equal(w(false, false, false), false);
assert.match(phoneNote(undefined), /No phone/);
assert.match(phoneNote({ person_id: "a", phone: "+1 (555) 555-0100", whatsapp: false, shared: true }), /Not marked/);
assert.equal(codeBoxOpen(Date.parse("2027-01-05T20:00:00Z")), true);
assert.equal(codeBoxOpen(Date.parse("2027-01-06T12:00:00Z")), false);
assert.equal(codeRefused(new Error("code not valid")), true);
assert.equal(codeRefused(new Error("Failed to fetch")), false);
void (async () => {
  await assert.rejects(fetchPhonesByCode({ stub: true, accessToken: null }, "wrong"));
  assert.equal((await fetchPhonesByCode({ stub: true, accessToken: null }, "demo-code", ["a", "b"])).phones.size, 2);
  console.log("cluster-phones: ok");
})();
