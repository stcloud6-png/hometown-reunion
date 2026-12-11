// Yearbook thumb index + guide letters (2026-12-11).
import assert from "node:assert/strict";
import { LEFT_LETTERS, LETTER_FIRST_PAGE, PAGE_GUIDE, RIGHT_LETTERS, guideFor, lettersOnScreen, visiblePages } from "@/lib/yearbook-index";

assert.deepEqual([...LEFT_LETTERS, ...RIGHT_LETTERS].join(""), "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
assert.equal(LEFT_LETTERS.length, 13);
// First pages never go backwards, and every letter's page has guide letters covering it.
let last = 0;
for (const l of [...LEFT_LETTERS, ...RIGHT_LETTERS]) {
  const p = LETTER_FIRST_PAGE[l];
  if (p == null) continue;
  assert.ok(p >= last, `${l} page ${p} before ${last}`);
  last = p;
  const g = PAGE_GUIDE[p];
  assert.ok(g && g[0][0] <= l && l <= g[1][0], `${l} not on page ${p}`);
}
assert.equal(LETTER_FIRST_PAGE.X, null);
// Guide pages are in order.
const pages = Object.keys(PAGE_GUIDE).map(Number);
for (let i = 1; i < pages.length; i++) assert.ok(PAGE_GUIDE[pages[i - 1]][1] <= PAGE_GUIDE[pages[i]][1]);

// Spreads: cover alone, then (2,3), (4,5)… in viewer page numbers.
assert.deepEqual(visiblePages(0, false, 173), [1]);
assert.deepEqual(visiblePages(13, false, 173), [14, 15]);
assert.deepEqual(visiblePages(14, false, 173), [14, 15]);
assert.deepEqual(visiblePages(13, true, 173), [14]);
assert.deepEqual(visiblePages(172, false, 173), [172, 173]);

assert.deepEqual(guideFor([14, 15]), { left: "CU", right: "FA" });
assert.deepEqual(guideFor([8, 9]), { left: "AC", right: "AN" });
assert.equal(guideFor([40, 41]), null);
assert.equal(guideFor([33]), null);
const lit = lettersOnScreen([14, 15]);
assert.deepEqual([...lit].sort().join(""), "CDEF");
assert.ok(lettersOnScreen([24]).has("N") && lettersOnScreen([24]).has("O"));
console.log("yearbook-index ok");
