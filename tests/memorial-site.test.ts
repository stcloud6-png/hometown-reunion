// Public memorial pages (bhs87.com/in-memory/<slug>), 2026-12-15.
import assert from "node:assert/strict";
import {
  INDEX_DESCRIPTION, INDEX_TITLE, esc, pageDescription, pageTitle, renderIndexPage, renderMemorialPage, renderNotFound, renderSitemap, slugFrom,
  type PublicMemorial,
} from "../api/_lib/memorial-site";

const names = ["Al Ng", "Demo Classmate", "Demo Married-Name (Maiden)", "Inocencio Bartholomew Rodriguez-Villalobos", "Maria de los Angeles Fernandez Castillo (Gonzalez)"];
for (const n of names) {
  assert.ok(pageTitle(n).length <= 60, `title too long: ${pageTitle(n)}`);
  for (const died of [{ died_year: null, died_on: null }, { died_year: 2026, died_on: "2026-05-23" }, { died_year: 2019, died_on: null }]) {
    const d = pageDescription({ name: n, ...died });
    assert.ok(d.length >= 120 && d.length <= 155, `description ${d.length}: ${d}`);
  }
}
assert.equal(pageTitle("Demo Classmate"), "Demo Classmate · In Memory | Balboa High Class of 1987");
assert.ok(INDEX_TITLE.length <= 60);
assert.ok(INDEX_DESCRIPTION.length >= 120 && INDEX_DESCRIPTION.length <= 155, String(INDEX_DESCRIPTION.length));
assert.equal(esc(`<b>"Tom's" & co</b>`), "&lt;b&gt;&quot;Tom&#39;s&quot; &amp; co&lt;/b&gt;");

const m = (o: Partial<PublicMemorial>): PublicMemorial => ({
  slug: "demo-classmate", key: "yb:Demo Classmate", name: "Demo Classmate", page: 27, box: [11, 35, 19, 20], died_year: 2026, died_on: "2026-05-23",
  photo_path: null, missing_photo_path: null, photos: [], tributes: [], updated_at: "2026-12-15T10:00:00Z", ...o,
});
const a = m({ tributes: [{ id: "t1", author: "Derek M.", body: "Great friend.\n\nMiss you <3", created_at: "2026-12-12T15:00:00Z" }],
  photos: [{ id: "11111111-2222-3333-4444-555555555555", path: "uploads/memorial/x.jpg", caption: "Senior trip" }] });
const b = m({ slug: "no-portrait", key: "r:x", name: "No Portrait", page: null, box: null, died_on: null, died_year: null });
const html = renderMemorialPage(a, [a, b]);
assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, "exactly one H1");
assert.ok(html.includes('<link rel="canonical" href="https://bhs87.com/in-memory/demo-classmate" />'));
assert.ok(html.includes('content="https://bhs87.com/in-memory/demo-classmate/share.jpg"'), "share image");
assert.ok(html.includes("Derek M. · December 12, 2026"));
assert.ok(html.includes("Miss you &lt;3") && !html.includes("Miss you <3"), "words escaped");
assert.ok(html.includes("Passed away May 23, 2026"));
assert.ok(html.includes('/in-memory/demo-classmate/photo/11111111-2222-3333-4444-555555555555.jpg'));
assert.ok(html.includes('href="/in-memory/no-portrait"'), "links to the others");
assert.ok(html.includes("/#/?tab=in-memory&amp;person=yb%3ADemo%20Classmate"), "share-a-memory button opens the app page");
assert.ok(!/life story|bio/i.test(html), "no life stories on public pages");
const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
assert.equal(ld["@graph"][0].mainEntity.deathDate, "2026-05-23");
assert.equal(ld["@graph"][0].mainEntity.alumniOf.name, "Balboa High School");
const bh = renderMemorialPage(b, [a, b]);
assert.ok(bh.includes('content="https://bhs87.com/og-image.jpg"'), "no portrait → site card");
assert.ok(bh.includes("No words yet. Did you know No?"));
assert.ok(!bh.includes("Passed away"));

const idx = renderIndexPage([a, b]);
assert.equal((idx.match(/<h1[\s>]/g) ?? []).length, 1);
assert.ok(idx.includes('href="/in-memory/demo-classmate"') && idx.includes('href="/in-memory/no-portrait"'));
assert.ok(renderNotFound().includes('content="noindex"'));
const sm = renderSitemap([a, b]);
assert.ok(sm.includes("<loc>https://bhs87.com/in-memory</loc>\n    <lastmod>2026-12-15</lastmod>"));
assert.ok(sm.includes("<loc>https://bhs87.com/in-memory/no-portrait</loc>"));

assert.equal(slugFrom("/api/in-memory?slug=alex-hand"), "alex-hand");
assert.equal(slugFrom("/in-memory/alex-hand/portrait.jpg"), "alex-hand");
assert.equal(slugFrom("/in-memory"), null);
assert.equal(slugFrom("/api/in-memory?slug=../../etc"), null);
console.log("memorial-site tests passed");
