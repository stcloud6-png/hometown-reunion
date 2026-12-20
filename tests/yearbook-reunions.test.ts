import assert from "node:assert/strict";
import { GROUP_PHOTOS, PAST_REUNIONS, REUNION_VIDEOS, groupPhotoByCode, missingPhotoUrl, pageCredit, peopleByPage, portraitCrop, portraitKey, reunionByCode, reunionCodeFromHash, ripMode, stampText, whoLine, withReunionPeople, type ReunionPerson } from "../client/src/lib/yearbook-reunions";

assert.equal(portraitKey(9, [10.61, 9.78, 19.49, 21.45]), "9-10.61-9.78");
const p = (name: string, page: number | null, src: string | null = "a.jpg"): ReunionPerson => ({ name, page, yb_box: page ? [1, 1, 2, 3] : null, box: null, src, rip: false });
const m = peopleByPage([p("A", 9), p("B", 9, null), p("C", null)]);
assert.equal(m.get(9)?.length, 2); assert.equal(m.size, 1);
// In the 1987 book, and for anyone not on the reunion's list, the RIP always shows straight away.
assert.equal(ripMode(true, true, false), "shown");
assert.equal(ripMode(true, false, true), "shown");
assert.equal(ripMode(true, true, true), "reveal");
assert.equal(ripMode(false, true, true), "none");
assert.equal(new Set(PAST_REUNIONS.map((r) => r.code)).size, PAST_REUNIONS.length);
assert.ok(PAST_REUNIONS.every((r) => /^r\d{4}$/.test(r.code) && (!r.credit || r.credit.url.startsWith("https://"))));
// Neutral wording: nothing public says anything about payment.
assert.ok(PAST_REUNIONS.every((r) => !/pa(id|y)/i.test(r.who(3) + r.stamp + r.frost)));
assert.equal(reunionCodeFromHash("#/?tab=reunions&r=2012"), "r2012");
assert.equal(reunionCodeFromHash("#/?tab=reunions"), "r2017");
assert.equal(reunionCodeFromHash("#/?tab=reunions&r=x"), "r2017");
assert.equal(reunionCodeFromHash("#/?tab=reunions&r=1997"), "r1997");
assert.ok(GROUP_PHOTOS.every((g, i) => g.code === `r${g.year}` && /^groups\/\d{4}-[0-9a-f]{16}\.jpg$/.test(g.path) && (i === 0 || g.year < GROUP_PHOTOS[i - 1].year)));
assert.ok(GROUP_PHOTOS.flatMap((g) => g.more ?? []).every((m) => /^groups\/\d{4}-[0-9a-f]{16}\.jpg$/.test(m.path) && m.caption));
assert.deepEqual(PAST_REUNIONS.map((r) => r.code), ["r2022", "r2017", "r2012", "r2007"]);
assert.equal(pageCredit(groupPhotoByCode("r2022")!), null);
assert.deepEqual(REUNION_VIDEOS.map((v) => v.label), ["30th Reunion (2017)", "25th Reunion (2012)"]);
assert.equal(new Set(REUNION_VIDEOS.map((v) => v.url)).size, 2);
assert.equal(missingPhotoUrl(p("A B", null, null), [{ display_name: "a b", url: "x.jpg" }]), "x.jpg");
assert.equal(missingPhotoUrl(p("A B", 9, null), [{ display_name: "A B", url: "x.jpg" }]), null);
assert.equal(missingPhotoUrl(p("A B", null, "own.jpg"), [{ display_name: "A B", url: "x.jpg" }]), null);
assert.match(pageCredit(groupPhotoByCode("r1997")!)!.text, /^Class photo from the video$/);
assert.ok(PAST_REUNIONS.every((r) => GROUP_PHOTOS.some((g) => g.code === r.code)));
const c = portraitCrop("p.jpg", [0, 50, 20, 25]);
assert.equal(c.backgroundSize, "500.00% 400.00%"); assert.equal(c.backgroundPosition, "0.00% 66.67%");
const rows = [{ id: "1", display_name: "Robert Bell", url: "own.jpg" as string | null }, { id: "2", display_name: "Michael Grimes", url: null }];
const out = withReunionPeople(rows, [{ stamp: "25th Reunion", color: "#fff", people: [p("robert bell", null), p("Michael Grimes", null, "g.jpg"), p("Marcy Amaro", null, "m.jpg"), p("In Book", 9)] }], (id, display_name, url) => ({ id, display_name, url }));
assert.deepEqual(out.map((r) => [r.display_name, r.url, r.reunionStamps.length]), [["Marcy Amaro", "m.jpg", 1], ["Michael Grimes", "g.jpg", 1], ["Robert Bell", "own.jpg", 1]]);
// The 30th: people who were there without an updated photo don't count as updated photos, and have their own stamp.
const r30 = reunionByCode("r2017")!, r20 = reunionByCode("r2007")!, two = [p("A", 9), p("B", 10, null)];
assert.equal(whoLine(r30, two), "Updated 1 classmate photos"); assert.equal(whoLine(r20, two), "2 classmates we know were there");
assert.deepEqual(two.map((x) => stampText(r30, x)), ["30th yr photo", "30th Reunion"]);
assert.equal(stampText(r20, two[1]), "20th Reunion");
console.log("ok yearbook-reunions");
