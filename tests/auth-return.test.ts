// Back to the same page after signing in (2027-01-01).
import assert from "node:assert/strict";
class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } }
const w = { localStorage: new Mem() };
(globalThis as Record<string, unknown>).window = w;
const { rememberReturn, safeNext, takeReturn } = await import("@/lib/auth-return");
const o = "https://bhs87.com", poll = "tab=poll&p=8cebd2";
const back = rememberReturn({ hash: `#/?${poll}`, origin: o }, 0)!;
assert.equal(new URL(back).origin, o);
// Another browser: nothing kept there, the link alone is enough.
w.localStorage = new Mem();
assert.equal(takeReturn(new URL(back).search), poll);
// Same browser, link without ?next: the kept copy, once, for 2 hours.
rememberReturn({ hash: `#/?${poll}`, origin: o }, 0);
assert.equal(takeReturn("", 60_000), poll); assert.equal(takeReturn("", 60_000), null);
rememberReturn({ hash: `#/?${poll}`, origin: o }, 0);
assert.equal(takeReturn("", 3 * 60 * 60_000), null);
// A later ordinary sign-in goes to the front page.
rememberReturn({ hash: `#/?${poll}`, origin: o }, 0);
assert.equal(rememberReturn({ hash: "#/", origin: o }, 1), null); assert.equal(takeReturn("", 2), null);
// Nothing but this site's own pages.
for (const bad of ["https://evil.example", "//evil.example", "tab=poll&p=<script>", "tab=poll#x", "javascript:alert(1)", "tab=dashboard", "tab=entry", "tab=poll&p=a/b", ""]) assert.equal(safeNext(bad), null, bad);
for (const ok of ["tab=media&s=ai", "tab=photo", "tab=event&a=coronado"]) assert.equal(safeNext(ok), ok);
console.log("auth-return: all checks passed");
