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
