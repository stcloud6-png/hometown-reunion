import assert from "node:assert/strict";
import { Readable } from "node:stream";
import handler from "../api/demo";
import { cookieValue, readCode } from "../api/_lib/demo-access";
import { demoInvite, demoState, prettyCode } from "../client/src/lib/demo-codes";

process.env.VITE_SUPABASE_URL = "https://stub.invalid"; process.env.VITE_SUPABASE_ANON_KEY = "k";
let live = true; const calls: string[] = [];
globalThis.fetch = (async (u: string, o: { body: string }) => {
  const fn = u.split("/").pop()!, a = JSON.parse(o.body); calls.push(`${fn}:${a.p_screen ?? a.p_code}`);
  return new Response(JSON.stringify(fn === "demo_enter" ? (a.p_code === "GOOD2-CODE3" ? "tok123" : null) : live && a.p_token === "tok123"));
}) as unknown as typeof fetch;
async function go(method: string, url: string, opt: { body?: string; cookie?: string } = {}) {
  const req = Object.assign(Readable.from(opt.body ? [opt.body] : []), { method, url, headers: { cookie: opt.cookie } });
  const h: Record<string, string> = {}; let body = "";
  const res = { statusCode: 200, setHeader: (k: string, v: string) => { h[k] = v; }, end: (b?: string) => { body = b ?? ""; } };
  await handler(req as never, res as never);
  return { status: res.statusCode, h, body };
}
const TOUR = "Sample High School";
let r = await go("GET", "/demo"); assert(!r.body.includes(TOUR)); assert.equal(r.h["Cache-Control"], "no-store");
r = await go("POST", "/demo", { body: "code=bad" }); assert.equal(r.status, 401); assert(!r.h["Set-Cookie"]);
r = await go("POST", "/demo", { body: "code=PREVIEW" }); assert.equal(r.status, 401, "preview code must not work on the live site");
r = await go("GET", "/demo", { cookie: "bhs_demo=PREVIEW" }); assert(!r.body.includes(TOUR));
r = await go("POST", "/demo", { body: "code=GOOD2-CODE3" }); assert.equal(r.status, 303); assert.match(r.h["Set-Cookie"], /^bhs_demo=tok123;.*HttpOnly; Secure/);
r = await go("GET", "/demo", { cookie: "a=1; bhs_demo=tok123" }); assert(r.body.includes(TOUR));
r = await go("GET", "/demo?check=yearbook", { cookie: "bhs_demo=tok123" }); assert.equal(r.body, '{"ok":true}'); assert.equal(calls.at(-1), "demo_check:yearbook");
live = false;
r = await go("GET", "/demo?check=media", { cookie: "bhs_demo=tok123" }); assert.equal(r.body, '{"ok":false}');
r = await go("GET", "/demo", { cookie: "bhs_demo=tok123" }); assert(!r.body.includes(TOUR));
process.env.VERCEL_ENV = "preview";
r = await go("POST", "/demo", { body: "code=preview" }); assert.equal(r.status, 303);

assert.equal(cookieValue("bhs_demo=a<b", "bhs_demo"), null);
assert.equal(await readCode({ body: { code: "X" } } as never), "X");
const c = { code: "ABCDE23456", expires_at: "2026-12-28T12:00:00Z", turned_off_at: null };
assert.equal(prettyCode(c.code), "ABCDE-23456");
assert.equal(demoState(c, Date.parse("2026-12-27")), "active"); assert.equal(demoState(c, Date.parse("2026-12-29")), "ended");
assert.equal(demoState({ ...c, turned_off_at: "2026-12-22" }, Date.parse("2026-12-23")), "off");
assert.match(demoInvite(c), /ABCDE-23456[\s\S]*December 28/);
console.log("demo: ok");
