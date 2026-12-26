import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The kit's posts go to Facebook: public pages only, and nothing that belongs behind sign-in.
const { pins, posts } = JSON.parse(readFileSync("client/public/facebook-kit/posts.json", "utf8"));
const PUBLIC = ["/facebook", "/orlando-2027", "/in-memory", "/yearbook"];
const rewrites = JSON.parse(readFileSync("vercel.json", "utf8")).rewrites.map((r: { source: string }) => r.source);

assert.equal(pins.length, 3);
for (const p of [...pins, ...posts]) {
  const links = p.text.match(/https?:\/\/\S+/g) ?? [];
  assert.equal(links.length, 1, `${p.title}: one link, so Facebook shows one preview card`);
  const path = new URL(links[0]).pathname;
  assert.ok(links[0].startsWith("https://bhs87.com/") && PUBLIC.includes(path) && rewrites.includes(path), p.title);
  assert.doesNotMatch(p.text, /@|\$|whatsapp|zelle|venmo|yacht|\d{3}[-. ]\d{4}|\d ?[ap]\.?m\b/i, p.title);
}
const dates = posts.map((p: { date: string }) => p.date);
assert.deepEqual(dates, [...dates].sort());
assert.equal(new Set([...pins, ...posts].map((p: { id: string }) => p.id)).size, pins.length + posts.length);
console.log("facebook-kit: ok");
