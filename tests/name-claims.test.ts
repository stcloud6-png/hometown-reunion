// Claiming a name (2026-12-22). Made-up data only.
import assert from "node:assert/strict";
import { describeChange } from "@/lib/organizer";
const d = (o: string, n: string) => describeChange({ action: "name_claim", name: "Demo", reunion: null, old: o, new: n });
assert.match(d("self", "email on file"), /signed up on their own; their email matched our records/);
assert.match(d("self", "waiting"), /linked to Demo.*New names/);
assert.match(d("new", "waiting"), /added as Demo/);
assert.equal(d("waiting", "approved"), "approved the sign-up for Demo");
assert.match(d("waiting", "rejected"), /turned down/);
console.log("name-claims: ok");
