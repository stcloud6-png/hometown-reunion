import assert from "node:assert/strict";
import { fileProblem, linkOk, progress, type ArchiveNeed } from "@/lib/archive-project";
const f = (name: string, type: string, mb: number) => ({ name, type, size: mb * 1048576 });
assert.equal(fileProblem(f("a.pdf", "application/pdf", 9)), null);
assert.match(fileProblem(f("a.pdf", "", 11))!, /over 10 MB/);
assert.equal(fileProblem(f("a.jpg", "image/jpeg", 30)), null); // resized before upload
assert.equal(fileProblem(f("a.HEIC", "", 3)), null);
assert.match(fileProblem(f("a.exe", "application/x-msdownload", 1))!, /picture or a PDF/);
assert.ok(linkOk(" https://drive.google.com/x "));
for (const bad of ["http://x.com", "javascript:alert(1)", "drive.google.com", "https://a b.com", ""]) assert.ok(!linkOk(bad), bad);
const n = (state: ArchiveNeed["state"]) => ({ id: state, title: state, detail: null, state, sort: 0 });
assert.deepEqual(progress([n("have"), n("partly"), n("needed"), n("needed")]), { have: 1, partly: 1, total: 4, percent: 38 });
assert.equal(progress([]).percent, 0);
console.log("archive-project: all checks passed");
