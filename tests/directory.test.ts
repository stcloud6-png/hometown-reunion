// Class directory helpers: phone/WhatsApp links, email check, search, form defaults.
import assert from "node:assert/strict";
import { formFrom, looksLikeEmail, matchesSearch, phoneDigits, whatsappLink, type DirEntry } from "@/lib/directory";

assert.equal(phoneDigits("+1 (555) 010-0100"), "+15550100100");
assert.equal(phoneDigits("507 6123 4567"), "50761234567");
assert.equal(whatsappLink("+507 6123-4567"), "https://wa.me/50761234567");
assert.equal(whatsappLink("12"), null, "too short");
assert.equal(whatsappLink(null), null);

assert.equal(looksLikeEmail("a@b.co"), true);
assert.equal(looksLikeEmail(" a@b.co "), true);
assert.equal(looksLikeEmail("a@b"), false);
assert.equal(looksLikeEmail("not an email"), false);

const e: DirEntry = { roster_id: "1", name: "José Tuñon", yearbook_name: "Jose Tunon", honorary: false, claimed: false, email: null, email_confirmed: false,
  spouse: "Ana", phone: null, whatsapp: false, hometown: "Panamá City", show_spouse: true, show_phone: true, show_hometown: true, confirmed_at: null, updated_at: null };
assert.equal(matchesSearch(e, "tunon"), true, "accents ignored");
assert.equal(matchesSearch(e, "panama"), true, "hometown searched");
assert.equal(matchesSearch(e, "ana"), true, "spouse searched");
assert.equal(matchesSearch(e, "smith"), false);
assert.equal(matchesSearch(e, "  "), true);

const f = formFrom(null);
assert.equal(f.show_phone, true, "shown by default");
assert.equal(f.email, "");
assert.equal(formFrom({ ...e, show_phone: false }).show_phone, false);

console.log("directory: ok");
