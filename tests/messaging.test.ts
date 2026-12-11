// Directory messaging: BCC batches, WhatsApp links, first names, ready-made messages.
import assert from "node:assert/strict";
import { firstName, mailtoBatches, personalize, reachable, templates, whatsappChat } from "@/lib/messaging";

assert.equal(firstName("Pat Placeholder"), "Pat");
assert.equal(firstName("Sandi Graves (Rogers)"), "Sandi");
assert.equal(firstName("  "), "there");
assert.equal(personalize("Hi {first},\nBye {first}", "Alex Example"), "Hi Alex,\nBye Alex");
assert.equal(personalize("Hi {first},", null), "Hi everyone,");

// One short list: one link, everyone in BCC, subject + body encoded, "Hi everyone".
const one = mailtoBatches(["a@example.invalid", "b@example.invalid"], "Hello & welcome", "Hi {first},\nSee you");
assert.equal(one.length, 1);
assert.ok(one[0].startsWith("mailto:?bcc=a%40example.invalid,b%40example.invalid&subject=Hello%20%26%20welcome&body=Hi%20everyone%2C%0ASee%20you"));
// 100 addresses: split, every address exactly once, each link under the limit, at most 40 per batch.
const many = Array.from({ length: 100 }, (_, i) => `classmate${i}@example.invalid`);
const b = mailtoBatches(many, "Subject", "Short body");
assert.ok(b.length >= 3);
assert.ok(b.every((u) => u.length <= 1900));
const back = b.flatMap((u) => decodeURIComponent(u.slice("mailto:?bcc=".length, u.indexOf("&subject="))).split(","));
assert.deepEqual(back, many);
assert.ok(b.every((u) => u.slice(0, u.indexOf("&subject=")).split(",").length <= 40));

// WhatsApp: digits only, message typed in; too-short numbers refused.
assert.equal(whatsappChat("+507 6000-0000", "Hi Sam"), "https://wa.me/50760000000?text=Hi%20Sam");
assert.equal(whatsappChat("123", "x"), null);

// Picking rules per channel.
const p = { roster_id: "x", name: "X", email: "x@example.invalid", whatsapp: null, events: [] };
assert.equal(reachable(p, "email"), true);
assert.equal(reachable(p, "whatsapp"), false);

// The group invite message only exists when the event has a WhatsApp link.
assert.ok(!templates({}).some((t) => t.id === "group"));
const g = templates({ eventLabel: "Coronado Beach", chatLink: "https://chat.whatsapp.com/Demo" }).find((t) => t.id === "group")!;
assert.match(g.body, /chat\.whatsapp\.com\/Demo/);
assert.match(g.label, /Coronado Beach/);
// Payment message: both events, separate prices, no phone number in it.
const pay = templates({}).find((t) => t.id === "payment")!;
assert.match(pay.body, /\$50 per person, \$40 for a plus-one/);
assert.match(pay.body, /\$40 per classmate, \$30 per guest/);
assert.ok(!/\d{3}-\d{3}-\d{4}/.test(pay.body));
assert.ok(templates({}).every((t) => !/yacht/i.test(t.body)));
console.log("messaging: ok");
