// Runs the plain-assert unit tests with no network and no database.
// Usage: node tests/run-unit.mjs
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";

const tests = ["tests/event-review.test.ts", "tests/class-events.test.ts", "tests/weather-estimate.test.ts", "tests/weather-places.test.ts", "tests/organizer.test.ts", "tests/tshirts.test.ts", "tests/paid-list.test.ts", "tests/july-plan.test.ts", "tests/cluster-windows.test.ts", "tests/directory.test.ts", "tests/polls.test.ts", "tests/leads.test.ts", "tests/memorial.test.ts", "tests/messaging.test.ts", "tests/yearbook-index.test.ts", "tests/passing.test.ts", "tests/event-page.test.ts", "tests/phone.test.ts", "tests/memorial-site.test.ts", "tests/media.test.ts", "tests/shirt-requests.test.ts", "tests/yearbook-reunions.test.ts", "tests/photo-tags.test.ts", "tests/demo.test.ts", "tests/missing-photo-prompt.test.ts"];
const outdir = "/tmp/reunion-unit";
await mkdir(outdir, { recursive: true });
tests.push("tests/cluster-phones.test.ts");
tests.push("tests/name-claims.test.ts");
tests.push("tests/device.test.ts");
tests.push("tests/organizer-send.test.ts");
tests.push("tests/archive-project.test.ts");
tests.push("tests/auth-return.test.ts");
tests.push("tests/week-plan.test.ts");
let failed = 0;
for (const entry of tests) {
  const outfile = `${outdir}/${entry.split("/").pop().replace(/\.ts$/, ".mjs")}`;
  await build({
    entryPoints: [entry], bundle: true, platform: "node", format: "esm", outfile, logLevel: "error",
    alias: { "@": `${process.cwd()}/client/src` },
    define: { "import.meta.env": "{}", "import.meta.env.VITE_STUB_DATA": '"true"', "import.meta.env.BASE_URL": '"/"' },
  });
  try {
    process.stdout.write(execFileSync("node", [outfile], { encoding: "utf8" }));
  } catch (e) {
    failed++;
    process.stdout.write(`FAIL ${entry}\n${e.stdout ?? ""}${e.stderr ?? ""}\n`);
  }
}
process.exit(failed ? 1 : 0);
