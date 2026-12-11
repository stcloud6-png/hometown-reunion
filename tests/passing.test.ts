// Report a classmate's passing (2026-12-11).
import assert from "node:assert/strict";
import { lastActiveLabel, recentlyActive, reporterStatus, validateReport, type ReportInput } from "@/lib/passing";
import { describeChange } from "@/lib/organizer";

const base: ReportInput = { pick: null, typedName: "", year: "", date: "", source: "", link: "", note: "", okContact: true };
const pick = { roster_id: null, yearbook_name: "Demo Name", name: "Demo Name", page: 21, already_rip: false };
assert.equal(validateReport(base), "Pick the classmate, or type their name.");
assert.equal(validateReport({ ...base, typedName: "Demo Typed" }), null);
assert.equal(validateReport({ ...base, pick }), null);
assert.match(validateReport({ ...base, pick: { ...pick, already_rip: true } })!, /already on the In Memory page/);
assert.equal(validateReport({ ...base, pick, year: "1980" }, 2026), "Please enter a year between 1987 and now.");
assert.equal(validateReport({ ...base, pick, year: "2027" }, 2026), "Please enter a year between 1987 and now.");
assert.equal(validateReport({ ...base, pick, year: "2021" }, 2026), null);
assert.equal(validateReport({ ...base, pick, link: "http://x.org" }), "The link should start with https://");
assert.equal(validateReport({ ...base, pick, date: "2999-01-01" }), "That date is in the future.");

const now = Date.parse("2026-12-11T12:00:00Z");
assert.equal(lastActiveLabel(null, now), "Never signed in to bhs87.com");
assert.equal(lastActiveLabel("2026-12-11T08:00:00Z", now), "Active on bhs87.com today");
assert.equal(lastActiveLabel("2026-12-10T08:00:00Z", now), "Active on bhs87.com yesterday");
assert.equal(lastActiveLabel("2026-12-01T08:00:00Z", now), "Active on bhs87.com 10 days ago");
assert.match(lastActiveLabel("2025-06-01T08:00:00Z", now), /^Last active on bhs87.com Jun 2025$/);
assert.equal(recentlyActive("2026-12-09T00:00:00Z", "2026-12-11T00:00:00Z"), true);
assert.equal(recentlyActive("2025-01-01T00:00:00Z", "2026-12-11T00:00:00Z"), false);
assert.equal(recentlyActive(null, "2026-12-11T00:00:00Z"), false);

assert.match(reporterStatus("confirmed"), /In Memory/);
assert.match(reporterStatus("not_correct"), /wasn't correct/);

const c = { name: "Demo Classmate", reunion: null, action: "passing_report", old: "new" };
assert.equal(describeChange({ ...c, new: "confirmed" }), "confirmed a report that Demo Classmate has passed away (added to In Memory)");
assert.equal(describeChange({ ...c, new: "not_correct" }), "marked a report about Demo Classmate as not correct");
assert.equal(describeChange({ ...c, new: "unconfirmed" }), "marked a report about Demo Classmate as \"can't confirm yet\"");
console.log("passing reports ok");
