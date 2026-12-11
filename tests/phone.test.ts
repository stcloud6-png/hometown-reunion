// Directory phone format (2026-12-11): mirrors private.phone_normalize. Made-up numbers only.
import assert from "node:assert/strict";
import { normalizePhone } from "@/lib/phone";
const ok = (a: string, b: string) => assert.equal(normalizePhone(a), b, a);
const bad = (a: string) => assert.ok(typeof normalizePhone(a) === "object" && normalizePhone(a) !== null, a);
ok("5075550123", "+1 (507) 555-0123");          // southern Minnesota, not Panama
ok("(507) 555-0123", "+1 (507) 555-0123");
ok("+1 507 555 0123", "+1 (507) 555-0123");
ok("1-507-555-0123", "+1 (507) 555-0123");
ok("+1 (555) 5550123", "+1 (555) 555-0123");
ok("+507 6555-0123", "+507 6555-0123");
ok("50765550123", "+507 6555-0123");
ok("+507 65550123", "+507 6555-0123");
ok("+507 212-3456", "+507 212-3456");
ok("6555 0123", "+507 6555-0123");
ok("+44 20 7946 0958", "+44 20 7946 0958");
ok("0044 20 7946 0958", "+44 20 7946 0958");
assert.equal(normalizePhone(""), null);
assert.equal(normalizePhone("   "), null);
bad("555-0123");
bad("+1 (555) 0123");
bad("+507 555");
bad("12345");
console.log("phone ok");
