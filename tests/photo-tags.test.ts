import assert from "node:assert/strict";
import { closeUp, deleteTag, fetchMySuggestions, suggestTag, undoSuggestion, fetchPhotoTags, nearestTag, saveTag } from "../client/src/lib/photo-tags";

const t = (id: string, x: number, y: number) => ({ id, x, y, name: id, guest: false });
const tags = [t("a", 10, 10), t("b", 14, 10), t("c", 80, 80)];
assert.equal(nearestTag(tags, 100, 100, 1000, 1000, 50)?.id, "a");
assert.equal(nearestTag(tags, 125, 100, 1000, 1000, 50)?.id, "b");
assert.equal(nearestTag(tags, 500, 500, 1000, 1000, 50), null);
const o = { stub: true, accessToken: null }, who = { roster_id: "1", yearbook_name: null, name: "Demo Classmate", note: null };
await saveTag(o, "p", 1, 2, who); await saveTag(o, "p", 3, 4, null); await saveTag(o, "p", 5, 6, null);
await assert.rejects(saveTag(o, "p", 7, 8, who), /already tagged/);
let d = (await fetchPhotoTags(o, "p"))!;
assert.deepEqual(d.tags.map((x) => x.name), ["Demo Classmate", "Guest", "Guest"]);
await deleteTag(o, "p", d.tags[0].id); d = (await fetchPhotoTags(o, "p"))!; assert.equal(d.tags.length, 2);
assert.equal(await fetchPhotoTags({ stub: false, accessToken: null }, "p"), null); // signed out: no names asked for
// Classmates' suggestions: only theirs, and they can take one back.
await suggestTag(o, "p", 9, 9, who);
const m = await fetchMySuggestions(o, "p"); assert.deepEqual(m.map((x) => x.name), ["Demo Classmate"]);
assert.equal((await fetchMySuggestions(o, "other")).length, 0);
await undoSuggestion(o, m[0].id); assert.equal((await fetchMySuggestions(o, "p")).length, 0);
// Close-up: centred on the face, but never past the photo's edge.
assert.deepEqual([closeUp(50, 50, 1000, 500, 100, 1000).left, closeUp(50, 50, 1000, 500, 100, 1000).dotX], [450, 50]);
assert.deepEqual([closeUp(1, 1, 1000, 500, 100, 1000).left, closeUp(1, 1, 1000, 500, 100, 1000).dotX], [0, 10]);
console.log("ok photo-tags");
