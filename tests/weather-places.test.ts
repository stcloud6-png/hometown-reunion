import assert from "node:assert/strict";
import { cautionDay, cautionFor, cautionRuns, cautionScore, type CautionData } from "../client/src/lib/weather-places";
import { pollenWeight, sortTrails } from "../client/src/lib/weather-places";
import { addReportedToChart, indexActuals, reportedFor, reportedKey, reportedSummary, signed } from "../client/src/lib/weather-places";
import { addPlacesToChart, addTrailToChart, DEMO_PLACES, monthlyRows, placeKey, placeWindows, trailCost, trailKey, trailRows, TRAILS, type CostRow, visiblePlaces, windowsFor, type Season } from "../client/src/lib/weather-places";
import { buildChart, toDay } from "../client/src/lib/weather-estimate";

let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log(`ok ${name}`); };
const all = new Set<Season>(["spring", "summer", "fall"]);
const P = (code: string) => DEMO_PLACES.find((p) => p.code === code)!;
const inGroups = (...g: number[]) => new Set(DEMO_PLACES.filter((p) => g.includes(p.geo_group)).map((p) => p.code));

t("groups match the owner's buttons", () => {
  const g = (k: number) => DEMO_PLACES.filter((p) => p.geo_group === k).map((p) => p.code).join(",");
  assert.equal(g(1), "B,E"); assert.equal(g(2), "I,Al,Se,Po1,Po2,Ma,Sc,En,Ta,Ri,Gd"); assert.equal(g(3), "O,N1,N2"); assert.equal(g(4), "Qu,Pu,Sa,Bu");
});
t("periods match the owner's list", () => {
  const s = (id: Season) => DEMO_PLACES.filter((p) => p.seasons.includes(id)).map((p) => p.code).sort().join(",");
  assert.equal(s("spring"), "B,E,Ma,O,Po1,Se");
  assert.equal(s("summer"), "Bu,En,I,N1,Po2,Pu,Qu,Sa,Sc,Ta");
  assert.equal(s("fall"), "Al,Gd,N2,O,Po2,Ri");
});
t("O shows in two separate windows; Po2 summer+fall merge into one", () => {
  assert.equal(windowsFor(P("O"), all).length, 2);
  const po2 = windowsFor(P("Po2"), all);
  assert.equal(po2.length, 1);
  assert.equal(po2[0][0], toDay("2027-05-01")); assert.equal(po2[0][1], toDay("2027-11-30"));
});
t("owner's months (22:10 + 22:36 ET)", () => {
  const w = (code: string) => placeWindows(P(code)).map(([a, b]) => `${new Date(a).toISOString().slice(5, 10)}..${new Date(b).toISOString().slice(5, 10)}`).join(" ");
  assert.equal(w("I"), "06-01..09-30");
  for (const c of ["Po1", "Qu"]) assert.equal(w(c), "01-01..12-31", c);
  assert.equal(w("Se"), "01-01..05-14 10-02..12-31");
  assert.equal(w("Bu"), "03-15..06-19 08-25..11-07");
  assert.equal(w("O"), "02-01..07-01 09-01..10-27");
  assert.equal(w("N1"), "05-21..09-30");
  assert.equal(w("Pu"), "03-15..05-20 10-01..11-07");
  assert.equal(w("Sa"), "03-15..06-01 09-01..11-07");
  assert.equal(w("Al"), "02-01..05-14 09-02..11-30");
  assert.equal(w("B"), "02-01..04-30"); // unchanged: its period
});
t("a place shows when any of its months are in a selected period", () => {
  const v = visiblePlaces(DEMO_PLACES, inGroups(1, 2, 3, 4), new Set<Season>(["spring"]));
  assert.deepEqual(v.map((x) => x.place.code).sort(), ["Al", "B", "Bu", "E", "Ma", "O", "Po1", "Pu", "Qu", "Sa", "Se"]);
  const summerOnly = visiblePlaces(DEMO_PLACES, inGroups(2), new Set<Season>(["summer"])).map((x) => x.place.code);
  assert.ok(summerOnly.includes("I") && !summerOnly.includes("B"));
});
t("Sa's 1 Jun end doesn't add a June column", () => {
  const sa = monthlyRows(visiblePlaces(DEMO_PLACES, inGroups(4), all)).find((r) => r.code === "Sa")!;
  assert.deepEqual(sa.months.map((m) => m.label), ["Mar", "Apr", "May", "Sep", "Oct", "Nov"]);
});
t("no location buttons → chart unchanged", () => {
  const c = buildChart([]);
  assert.equal(addPlacesToChart(c.points, visiblePlaces(DEMO_PLACES, new Set<string>(), all)), c.points);
});
t("place values only inside windows, unbroken within, broken between", () => {
  const c = buildChart([]);
  const v = visiblePlaces(DEMO_PLACES, inGroups(3), all);
  const pts = addPlacesToChart(c.points, v) as unknown as Record<string, number>[];
  const k = placeKey("O", "hi");
  const inWin = (x: number) => (x >= toDay("2027-02-01") && x <= toDay("2027-07-01")) || (x >= toDay("2027-09-01") && x <= toDay("2027-10-27"));
  for (const r of pts) assert.equal(r[k] != null, inWin(r.t), `row ${new Date(r.t).toISOString()}`);
  assert.ok(pts.some((r) => r.t === toDay("2027-02-01")) && pts.some((r) => r.t === toDay("2027-11-30")));
  // Orlando estimate now runs to the end of December 2027.
  assert.ok(pts.find((r) => r.t === toDay("2027-12-31"))?.oHighEst != null);
});
t("monthly table lists each selected month once", () => {
  const rows = monthlyRows(visiblePlaces(DEMO_PLACES, inGroups(2), all));
  const po2 = rows.find((r) => r.code === "Po2")!;
  assert.deepEqual(po2.months.map((m) => m.label), ["May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]);
});
t("checking one box shows just that location", () => {
  const v = visiblePlaces(DEMO_PLACES, new Set(["Po2"]), all);
  assert.deepEqual(v.map((x) => x.place.code), ["Po2"]);
});
t("trail letters run A–H, J–N, P, Q in display order; favourites A–F", () => {
  assert.deepEqual(TRAILS.map((t) => t.id), ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "Q"]);
  assert.deepEqual(TRAILS.filter((t) => t.group === "fav").map((t) => t.id), ["A", "B", "C", "D", "E", "F"]);
  assert.ok(TRAILS.every((t) => t.label === `Option ${t.id}`));
  const b = TRAILS.find((t) => t.id === "G")!;
  assert.ok(b.stops.some((s) => s.code === "Po1" && s.from === "07-31" && s.to === "10-28"));
})
t("trail lines only over each stop's days; reunion cities use city normals", () => {
  const city = { Orlando: [[72, 50], [75, 53], [79, 56], [84, 61], [88, 66], [91, 72], [92, 74], [92, 74], [90, 72], [85, 66], [78, 58], [74, 53]] as [number, number][], Panama: Array(12).fill([88, 76]) as [number, number][] };
  for (const tr of TRAILS) {
    const pts = addTrailToChart(buildChart([]).points, tr, DEMO_PLACES, city) as unknown as Record<string, number>[];
    tr.stops.forEach((s, i) => {
      const a = toDay(`2027-${s.from}`), b = toDay(`2027-${s.to}`);
      for (const r of pts) assert.equal(r[trailKey(i, "hi")] != null, r.t >= a && r.t <= b, `${tr.id} stop ${i}`);
    });
    for (const r of trailRows(tr, DEMO_PLACES, city)) assert.ok(r.high != null && r.low != null, `${tr.id} ${r.code}`);
  }
});
t("every trail stop is a known code or a reunion city", () => {
  const known = new Set([...DEMO_PLACES.map((p) => p.code), "Orlando", "Panama"]);
  for (const tr of TRAILS) for (const s of tr.stops) assert.ok(known.has(s.code), `${tr.id}: ${s.code}`);
});
t("trail + locations together: no line is broken mid-window", () => {
  const city = { Orlando: Array(12).fill([80, 60]) as [number, number][], Panama: Array(12).fill([88, 76]) as [number, number][] };
  const tr = TRAILS.find((t) => t.id === "G")!;
  const v = visiblePlaces(DEMO_PLACES, new Set(["Se"]), all);
  const pts = addTrailToChart(addPlacesToChart(addTrailToChart(buildChart([]).points, tr, DEMO_PLACES, city), v), tr, DEMO_PLACES, city) as unknown as Record<string, number>[];
  const k = placeKey("Se", "hi");
  const runs = pts.filter((r, i) => r[k] != null && pts[i + 1]?.[k] == null).length;
  assert.equal(runs, placeWindows(P("Se")).length);
  tr.stops.forEach((s, i) => assert.equal(pts.filter((r, j) => r[trailKey(i, "hi")] != null && pts[j + 1]?.[trailKey(i, "hi")] == null).length, 1, `stop ${i}`));
});
// Costs: synthetic numbers only (real ones live behind the PIN).
const fakeCosts: CostRow[] = [
  { kind: "lodging", code_a: "X", code_b: null, usd: 365 },   // $12/day
  { kind: "lodging", code_a: "Y", code_b: null, usd: 730 },   // $24/day
  { kind: "fare", code_a: "Orlando", code_b: "X", usd: 100 },
  { kind: "fare", code_a: "X", code_b: "Y", usd: 50 },
];
const fakeTrail = (stops: { code: string; from: string; to: string }[]) => ({ id: "z", label: "Z", group: "more" as const, stops });
t("cost: Orlando lodging is $0; fares x2 travelers, either direction", () => {
  const c = trailCost(fakeTrail([
    { code: "Orlando", from: "01-01", to: "01-10" },
    { code: "X", from: "01-11", to: "01-20" },      // 10 days x $12
    { code: "Orlando", from: "01-21", to: "01-31" },
  ]), fakeCosts);
  assert.equal(c.lodging, 120);
  assert.equal(c.travel, 400);                     // (100 out + 100 back) x 2
  assert.equal(c.total, 520);
  assert.deepEqual(c.missing, []);
});
t("cost: parallel stops share one unit (average rent); missing fare flagged", () => {
  const c = trailCost(fakeTrail([
    { code: "X", from: "02-01", to: "02-10" },
    { code: "Y", from: "02-01", to: "02-10" },     // same days: avg $18/day x 10
    { code: "Q", from: "02-11", to: "02-11" },
  ]), fakeCosts);
  assert.equal(c.lodging, 180);
  assert.equal(c.travel, 100);                     // X->Y only; Y->Q unknown
  assert.deepEqual(c.missing, ["Y→Q"]);
});
t("cost never changes the trail order", () => {
  const before = TRAILS.map((x) => x.id).join();
  for (const x of TRAILS) trailCost(x, fakeCosts);
  assert.equal(TRAILS.map((x) => x.id).join(), before);
});


t("K, L, M copy G, H, J with Ma in place of Se (same dates)", () => {
  for (const [nw, old] of [["K", "G"], ["L", "H"], ["M", "J"]]) {
    const a = TRAILS.find((t) => t.id === nw)!, b = TRAILS.find((t) => t.id === old)!;
    assert.deepEqual(a.stops.map((s) => ({ ...s, code: s.code === "Ma" ? "Se" : s.code })), b.stops);
    assert.ok(a.stops.some((s) => s.code === "Ma") && !a.stops.some((s) => s.code === "Se"));
  }
});
t("reported weather: own day first, else same date a year earlier", () => {
  const idx = indexActuals([
    { code: "Ma", observed_on: "2026-02-10", high_f: 66, low_f: 55 },
    { code: "Ma", observed_on: "2027-02-11", high_f: "70.4", low_f: "58.1" },
    { code: "Ma", observed_on: "2026-02-12", high_f: null, low_f: 50 },
  ]);
  assert.deepEqual(reportedFor(idx, "Ma", "2027-02-10"), { v: [66, 55], year: 2026 });
  assert.deepEqual(reportedFor(idx, "Ma", "2027-02-11"), { v: [70.4, 58.1], year: 2027 });
  assert.equal(reportedFor(idx, "Ma", "2027-02-12"), null);
});
t("reported series sit only on their stop's days; summary compares with the estimate", () => {
  const city = { Orlando: Array(12).fill([80, 60]) as [number, number][], Panama: Array(12).fill([88, 76]) as [number, number][] };
  const tr = TRAILS.find((t) => t.id === "K")!;
  const rows: { code: string; observed_on: string; high_f: number; low_f: number }[] = [];
  for (let d = 0; d < 365; d++) {
    const iso = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
    for (const c of ["Orlando", "Ma", "I", "Po1", "Po2"]) rows.push({ code: c, observed_on: iso, high_f: 82, low_f: 61 });
  }
  const idx = indexActuals(rows);
  const base = addTrailToChart(buildChart([]).points, tr, DEMO_PLACES, city, 1);
  const { points, years } = addReportedToChart(base, tr, idx);
  assert.deepEqual([...years], [2026]);
  const pts = points as unknown as Record<string, number>[];
  tr.stops.forEach((s, i) => {
    const a = toDay(`2027-${s.from}`), b = toDay(`2027-${s.to}`);
    for (const r of pts) assert.equal(r[reportedKey(i, "hi")] != null, r.t >= a && r.t <= b, `${tr.id} stop ${i}`);
  });
  const sum = reportedSummary(tr, idx, DEMO_PLACES, city);
  const orl = sum[0];
  assert.equal(orl.high, 82);
  assert.equal(orl.diffHigh, 2); // Orlando table is a flat 80/60 here
  assert.equal(orl.diffLow, 1);
  assert.equal(signed(2), "+2.0°");
  assert.equal(signed(-1.25), "−1.3°");
});

const fakeCaution: CautionData = {
  months: [
    ...Array.from({ length: 12 }, (_, i) => ({ code: "Se", month: i + 1, level: [0, 1, 2, 2, 2, 1, 0, 0, 0, 0, 0, 0][i], causes: i >= 2 && i <= 4 ? ["Tree A"] : [] })),
    ...Array.from({ length: 12 }, (_, i) => ({ code: "I", month: i + 1, level: i === 4 ? 2 : 0, causes: i === 4 ? ["Tree B"] : [] })),
    ...Array.from({ length: 12 }, (_, i) => ({ code: "Ma", month: i + 1, level: 0, causes: [] })),
    ...Array.from({ length: 12 }, (_, i) => ({ code: "Po1", month: i + 1, level: 0, causes: [] })),
    ...Array.from({ length: 12 }, (_, i) => ({ code: "Po2", month: i + 1, level: 0, causes: [] })),
  ],
  dates: [
    { code: "Orlando", from: "01-01", to: "02-06", level: 0.5, causes: [] },
    { code: "Orlando", from: "02-07", to: "04-15", level: 2, causes: ["Tree C"] },
    { code: "Orlando", from: "04-16", to: "12-31", level: 0.5, causes: [] },
  ],
  places: [{ code: "I", indoor: ["Mites"], thin: false }],
};
t("caution: date windows beat months; months used otherwise", () => {
  assert.deepEqual(cautionFor(fakeCaution, "Orlando", "2027-03-01"), { level: 2, causes: ["Tree C"] });
  assert.deepEqual(cautionFor(fakeCaution, "Orlando", "2027-04-16"), { level: 0.5, causes: [] });
  assert.equal(cautionFor(fakeCaution, "Se", "2027-04-10")!.level, 2);
  assert.equal(cautionFor(fakeCaution, "Zz", "2027-04-10"), null);
});
t("caution: a day takes the highest stop; hand-over days merge equal levels", () => {
  const g = TRAILS.find((t) => t.id === "G")!;
  const may1 = cautionDay(fakeCaution, g, toDay("2027-05-01"))!; // Se (2) only
  assert.equal(may1.level, 2);
  const may10 = cautionDay(fakeCaution, g, toDay("2027-05-10"))!; // I in May
  assert.deepEqual([may10.level, may10.causes, may10.indoor], [2, ["Tree B"], ["Mites"]]);
});
t("caution: G scores red for Se spring + I May; K (Ma) only I May", () => {
  const g = cautionScore(fakeCaution, TRAILS.find((t) => t.id === "G")!);
  const k = cautionScore(fakeCaution, TRAILS.find((t) => t.id === "K")!);
  assert.equal(k[2], 30); // May 2–31 in I
  assert.ok(g[2] > k[2]);
  const runs = cautionRuns(fakeCaution, TRAILS.find((t) => t.id === "K")!);
  assert.ok(runs.every((r, i) => i === 0 || r.from > runs[i - 1].to));
  assert.equal(runs.filter((r) => r.level === 2).reduce((a, r) => a + (r.to - r.from) / 86_400_000 + 1, 0), 30);
});

t("N: 90 Schengen days or fewer in any 180, counting arrival and departure days", () => {
  const n = TRAILS.find((t) => t.id === "N")!;
  const schengen = new Set(["Ma", "Po1", "Po2", "Ta", "Ri", "Gd"]);
  const days = new Set<number>();
  for (const s of n.stops) if (schengen.has(s.code))
    for (let t = toDay(`2027-${s.from}`); t <= toDay(`2027-${s.to}`) + 86_400_000; t += 86_400_000) days.add(t);
  // the day after each Schengen stop is a travel day out (counted) only when the next stop is outside Schengen
  const outDays = [toDay("2027-04-26"), toDay("2027-10-31")];
  const all = [...days].filter((d) => {
    const iso = new Date(d).toISOString().slice(5, 10);
    const inside = n.stops.some((s) => schengen.has(s.code) && s.from <= iso && iso <= s.to);
    return inside || outDays.includes(d);
  });
  for (const d of all) {
    const inWindow = all.filter((x) => x <= d && x > d - 180 * 86_400_000).length;
    assert.ok(inWindow <= 90, `${new Date(d).toISOString().slice(0, 10)}: ${inWindow}`);
  }
  assert.equal(all.filter((d) => d >= toDay("2027-08-03")).length, 90);
});

t("F is a favourite now; Q has Gd, Ri, Ta (30 days each, 90 Schengen days) and Sa + Bu in parallel", () => {
  assert.equal(TRAILS.find((t) => t.id === "F")!.group, "fav");
  const p = TRAILS.find((t) => t.id === "Q")!;
  const len = (code: string) => { const s = p.stops.find((x) => x.code === code)!; return (toDay(`2027-${s.to}`) - toDay(`2027-${s.from}`)) / 86_400_000 + 1; };
  assert.deepEqual(["Gd", "Ri", "Ta"].map(len), [30, 30, 30]);
  const sch = (toDay("2027-05-01") - toDay("2027-02-01")) / 86_400_000 + 1; // arrival + departure days count
  assert.equal(sch, 90);
  const sa = p.stops.find((x) => x.code === "Sa")!, bu = p.stops.find((x) => x.code === "Bu")!;
  assert.deepEqual([sa.from, sa.to], [bu.from, bu.to]);
});
t("sorting: by key ascending, unknown last, ties keep list order", () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id).join("");
  const few = TRAILS.filter((t) => "ABCD".includes(t.id));
  const k: Record<string, number | null> = { A: 3, B: 1, C: null, D: 1 };
  assert.equal(ids(sortTrails(few, "cost", (id) => k[id], () => 0)), "BDAC");
  assert.equal(ids(sortTrails(few, "default", () => 0, () => 0)), "ABCD");
  assert.equal(pollenWeight({ 0: 10, 0.5: 4, 1: 2, 1.5: 1, 2: 1 }), 3 + 2 + 2 + 1);
});

t("P (N #2): leaves Orlando by 6 Feb; spring Schengen block is exactly 90 days and ends before I in June", () => {
  const p = TRAILS.find((t) => t.id === "P")!;
  assert.equal(p.stops[0].to, "02-06");
  const sch = ["Po2", "Po1", "Ma"].map((c) => p.stops.find((s) => s.code === c)!);
  const from = toDay(`2027-${sch[0].from}`), to = toDay(`2027-${sch[2].to}`);
  assert.equal((to - from) / 86_400_000 + 1, 90);
  assert.equal(p.stops.find((s) => s.code === "I")!.from, "06-01");
  const ta = p.stops.find((s) => s.code === "Ta")!, gd = p.stops.find((s) => s.code === "Gd")!;
  assert.equal((toDay(`2027-10-31`) - toDay(`2027-${ta.from}`)) / 86_400_000 + 1, 90); // Ta → Gd + flight day out
  assert.equal(gd.to, "10-30");
});
console.log(`weather-places: ${n} passed`);
