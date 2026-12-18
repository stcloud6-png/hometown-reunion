import assert from "node:assert/strict";
import { PAST_REUNIONS, photosByPage, portraitKey, ripMode } from "../client/src/lib/yearbook-reunions";

assert.equal(portraitKey(9, [10.61, 9.78, 19.49, 21.45]), "9-10.61-9.78");
const p = (page: number, x: number) => ({ page, yb_box: [x, 1, 2, 3] as [number, number, number, number], box: [x, 1, 2, 3] as [number, number, number, number], src: "a.jpg" });
const m = photosByPage([p(9, 1), p(9, 2), p(12, 1)]);
assert.equal(m.get(9)?.length, 2); assert.equal(m.get(12)?.length, 1); assert.equal(m.get(10), undefined);
// In the 1987 book, and for anyone with no 30th photo, the RIP always shows straight away.
assert.equal(ripMode(true, true, false), "shown");
assert.equal(ripMode(true, false, true), "shown");
assert.equal(ripMode(true, true, true), "reveal");
assert.equal(ripMode(false, true, true), "none");
assert.equal(new Set(PAST_REUNIONS.map((r) => r.code)).size, PAST_REUNIONS.length);
assert.ok(PAST_REUNIONS.every((r) => /^r\d{4}$/.test(r.code) && r.credit.url.startsWith("https://")));
console.log("ok yearbook-reunions");
