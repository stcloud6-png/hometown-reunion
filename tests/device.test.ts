// "Is this your own device?" (2026-12-24): where the sign-in is kept. Made-up data only.
import assert from "node:assert/strict";
class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } }
const w = { localStorage: new Mem(), sessionStorage: new Mem(), name: "" };
(globalThis as Record<string, unknown>).window = w;
/** Closes the tab: the session store and window.name go, the browser's own storage stays. */
const newTab = () => { w.sessionStorage = new Mem(); w.name = ""; };
const D = await import("@/lib/device");
const R = await import("@/lib/reunion");
const K = R.STORAGE_KEYS, at = () => R.storage.get(K.refreshToken);
const local = () => [...w.localStorage.m.values()].join("|");
const signIn = (email: string, t: string) => R.saveSignIn({ accessToken: `a-${t}`, refreshToken: `r-${t}`, email });

// New sign-in, not answered yet: usable now, nothing left behind.
signIn("One@x.invalid", "1");
assert.equal(at(), "r-1"); assert.ok(!local().includes("r-1")); assert.ok(!w.name.includes("r-1"));
w.name = ""; assert.equal(at(), "r-1"); // a refresh before answering, on phones that drop window.name
// Own device: survives closing the browser, and a token refresh stays remembered.
R.saveDeviceAnswer("own", "One@x.invalid"); newTab();
assert.equal(at(), "r-1"); assert.equal(D.deviceAnswerFor("one@x.invalid"), "own");
R.storage.set(K.refreshToken, "r-1b"); newTab(); assert.equal(at(), "r-1b");
// Same person signs in again: still remembered, not asked. Someone else: asked, not remembered.
signIn("one@x.invalid", "1c"); newTab(); assert.equal(at(), "r-1c");
signIn("two@x.invalid", "2"); assert.equal(D.deviceAnswerFor("two@x.invalid"), null); assert.equal(at(), "r-2");
assert.ok(!local().includes("r-")); newTab(); assert.equal(at(), null);
// Shared: refreshes stay in the tab, other settings are kept, closing forgets everything about the person.
signIn("two@x.invalid", "2"); R.saveDeviceAnswer("shared", "two@x.invalid");
R.storage.set(K.refreshToken, "r-2b"); R.storage.set(K.myIdentity, { name: "Demo", email: "two@x.invalid" }); R.storage.set("dark", true);
assert.equal(at(), "r-2b"); assert.ok(!/r-2b|two@x/.test(local() + w.name)); newTab();
assert.equal(at(), null); assert.equal(R.storage.get("dark"), true); assert.equal(D.deviceAnswerFor("two@x.invalid"), null);
// Signing out clears the answer, so the next person is asked; on a shared device the leftovers go too.
signIn("two@x.invalid", "3"); R.saveDeviceAnswer("shared", "two@x.invalid"); w.localStorage.setItem("czr-pending-claim", "{}"); R.storage.set(K.myIdentity, { name: "Demo", email: "two@x.invalid" });
R.clearSignIn(); assert.equal(at(), null); assert.equal(w.localStorage.getItem("czr-pending-claim"), null); assert.equal(R.storage.get(K.myIdentity), null);
signIn("one@x.invalid", "4"); R.saveDeviceAnswer("own", "one@x.invalid"); R.clearSignIn(); newTab(); assert.equal(at(), null); assert.equal(D.deviceAnswerFor("one@x.invalid"), null);
// People already signed in before this release stay signed in, until they say it's shared.
w.localStorage.setItem("hr-store", JSON.stringify({ [K.accessToken]: "a-5", [K.refreshToken]: "r-5", [K.email]: "old@x.invalid" })); newTab();
assert.equal(at(), "r-5"); R.storage.set(K.refreshToken, "r-5b"); newTab(); assert.equal(at(), "r-5b");
R.saveDeviceAnswer("shared", "old@x.invalid"); assert.equal(at(), "r-5b"); assert.ok(!local().includes("r-5b")); newTab(); assert.equal(at(), null);
// 30 minutes idle, shared only.
const t = Date.now();
signIn("two@x.invalid", "6"); R.saveDeviceAnswer("shared", "two@x.invalid"); D.touchActivity(t);
assert.equal(D.sharedAndIdle("two@x.invalid", t + 29 * 60_000), false); assert.equal(D.sharedAndIdle("two@x.invalid", t + 30 * 60_000), true);
R.saveDeviceAnswer("own", "two@x.invalid"); D.touchActivity(t); assert.equal(D.sharedAndIdle("two@x.invalid", t + 9e9), false);
// Device kinds.
const ua = { iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1", mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", pixel: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari/537.36", tab: "Mozilla/5.0 (Linux; Android 14; SM-X910) Chrome/140 Safari/537.36", win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140" };
assert.deepEqual([D.deviceType(ua.iphone, 5), D.deviceType(ua.mac, 0), D.deviceType(ua.mac, 5), D.deviceType(ua.pixel, 5), D.deviceType(ua.tab, 5), D.deviceType(ua.win, 10)], ["phone", "computer", "tablet", "phone", "tablet", "computer"]);
assert.deepEqual(D.deviceTable([{ device: "phone", own: true, total: 3, last30: 1 }, { device: "phone", own: false, total: 2, last30: 2 }])[0], { device: "phone", label: "Phone", own: 3, shared: 2, last30: 3 });
console.log("device: ok");
