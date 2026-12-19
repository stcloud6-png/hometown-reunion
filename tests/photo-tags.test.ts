import assert from "node:assert/strict";
import { deleteTag, fetchPhotoTags, nearestTag, saveTag } from "../client/src/lib/photo-tags";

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
console.log("ok photo-tags");
