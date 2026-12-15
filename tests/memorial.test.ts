// In Memory page helpers + change lines (2026-12-09).
import assert from "node:assert/strict";
import { diedLabel, pageImage, portraitCrop } from "@/lib/memorial";
import { describeChange } from "@/lib/organizer";

assert.equal(diedLabel({ died_year: 2026, died_on: null }), "2026");
assert.equal(diedLabel({ died_year: 2019, died_on: "2019-03-04" }), "March 4, 2019");
assert.equal(diedLabel({ died_year: null, died_on: null }), null);
assert.equal(pageImage(27), "/yearbook/page-027.jpg");
const c = portraitCrop([20, 10, 25, 20]);
assert.equal(c.img.width, "400.000%");
assert.equal(c.img.left, "-80.000%");
assert.equal(c.img.top, "-50.000%");
assert.equal(c.frame.aspectRatio, "24500.0 / 25360.0");

const base = { name: "Demo Classmate", reunion: null };
assert.equal(describeChange({ ...base, action: "memorial", old: null, new: "2026" }), "set Demo Classmate's In Memory year to 2026");
assert.equal(describeChange({ ...base, action: "memorial", old: null, new: "photo waiting for approval" }), "added a memorial photo (waiting for approval) for Demo Classmate");
assert.equal(describeChange({ ...base, action: "memorial", old: "photo waiting", new: "photo approved" }), "approved the memorial photo for Demo Classmate");
assert.equal(describeChange({ ...base, action: "new_name", old: "self", new: "approved: Demo Classmate" }), "Demo Classmate signed up; the name matches the yearbook, so it was accepted automatically");
assert.equal(describeChange({ ...base, action: "new_name", old: "pending", new: "approved: Demo Classmate" }), "approved the new name Demo Classmate (yearbook: Demo Classmate)");
assert.equal(describeChange({ ...base, action: "missing_photo", old: null, new: "photo added" }), "added a Missing photos picture for Demo Classmate");
console.log("memorial: ok");

// Memorial pages (2026-12-11)
import { firstNameOf, memorialLink, paragraphs, safeLink } from "@/lib/memorial";
assert.equal(firstNameOf("Sandi Graves (Rogers)"), "Sandi");
assert.equal(memorialLink("yb:Demo Name", null, "https://bhs87.com"), "https://bhs87.com/#/?tab=in-memory&person=yb%3ADemo%20Name");
assert.equal(memorialLink("yb:Demo Name", "demo-name", "https://bhs87.com"), "https://bhs87.com/in-memory/demo-name");
assert.equal(memorialLink("yb:Demo Name", "demo-name", "http://localhost:5000"), "https://bhs87.com/in-memory/demo-name");
assert.deepEqual(paragraphs("One\nline two\n\n  Two  \n\n\n"), ["One\nline two", "Two"]);
assert.deepEqual(paragraphs(null), []);
assert.equal(safeLink("javascript:alert(1)"), null);
assert.equal(safeLink("http://example.org"), null);
assert.equal(safeLink("https://example.org/obit"), "https://example.org/obit");
assert.equal(describeChange({ ...base, action: "memorial", old: null, new: "life story added" }), "wrote the life story on Demo Classmate's memorial page");
assert.equal(describeChange({ ...base, action: "memorial", old: null, new: "gallery photo waiting for approval" }), "added a photo (waiting for approval) to Demo Classmate's memorial page");
assert.equal(describeChange({ ...base, action: "memorial", old: "pending", new: "tribute approved" }), "approved a classmate's words on Demo Classmate's memorial page");
assert.equal(describeChange({ ...base, action: "memorial", old: null, new: "photo added" }), "added a memorial photo for Demo Classmate");
console.log("memorial pages ok");
assert.equal(describeChange({ name: "Demo Classmate", reunion: null, action: "memorial", old: null, new: "gallery photo sent by a classmate" }), "sent a photo to Demo Classmate's memorial page (waiting for approval)");
