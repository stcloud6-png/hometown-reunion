import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Lock, LockOpen } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import type { WeatherRow } from "@/components/weather-corner";
import { supabaseRest, supabaseRpc } from "@/lib/reunion";
import { DEMO_WEATHER } from "@/lib/use-reunion-data";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { buildChart, CITIES, dayIso, MONTHLY_NORMALS, PRIOR_DAYS, type ChartPoint, type City } from "@/lib/weather-estimate";
import {
  addPlacesToChart, addTrailToChart, DEMO_PLACES, GEO_GROUPS, monthlyRows, placeKey, SEASONS, stopRange, trailCost, trailKey, trailRows, usd, type CostRow, type TrailCost, TRAIL_GROUPS, TRAILS, visiblePlaces,
  type HiLo, type Season, type WeatherPlace,
  addReportedToChart, indexActuals, reportedKey, reportedSummary, signed, type ActualIndex, type ActualRow,
  addPlaceReportedToChart, placeReportedKey, placeReportedSummary, cautionMonth,
  CAUTION_LABEL, CAUTION_LEVELS, cautionDay, cautionRuns, cautionScore, type CautionData, type CautionLevel,
  pollenWeight, sortTrails, type TrailSort,
} from "@/lib/weather-places";

const STUB = import.meta.env.VITE_STUB_DATA === "true";
/** Stub mode only: made-up round numbers so the layout can be checked without the database. */
function stubCosts(): CostRow[] {
  const codes = Array.from(new Set(TRAILS.flatMap((t) => t.stops.map((s) => s.code)))).filter((c) => c !== "Orlando");
  const rows: CostRow[] = codes.map((c) => ({ kind: "lodging", code_a: c, code_b: null, usd: 900 }));
  for (const a of ["Orlando", ...codes]) for (const b of codes) if (a < b || a === "Orlando") rows.push({ kind: "fare", code_a: a, code_b: b, usd: 100 });
  return rows;
}

/** Stub mode only: made-up reported days (a gentle wave around 70/55 °F) for every trail code, 2026. */
function stubActuals(): ActualRow[] {
  const codes = Array.from(new Set([...TRAILS.flatMap((t) => t.stops.map((s) => s.code)), ...DEMO_PLACES.map((p) => p.code)]));
  const out: ActualRow[] = [];
  for (const c of codes) for (let d = 0; d < 365; d += 1) {
    const iso = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
    const w = Math.sin(d / 9) * 4;
    out.push({ code: c, observed_on: iso, high_f: Math.round(70 + w), low_f: Math.round(55 + w) });
  }
  return out;
}

/** Stub mode only: made-up caution levels (a spring peak for every code) so the band can be checked offline. */
function stubCaution(): CautionData {
  const codes = Array.from(new Set([...TRAILS.flatMap((t) => t.stops.map((s) => s.code)), ...DEMO_PLACES.map((p) => p.code)])).filter((c) => c !== "Orlando");
  const lv = [0, 1, 2, 2, 1.5, 1, 0, 0, 0.5, 0, 0, 0];
  return {
    months: codes.flatMap((c) => lv.map((l, i) => ({ code: c, month: i + 1, level: l, causes: l >= 1 ? ["Demo tree"] : [] }))),
    dates: [{ code: "Orlando", from: "01-01", to: "12-31", level: 0.5, causes: [] }],
    places: codes.map((c) => ({ code: c, indoor: ["Mites"], thin: c === "B" })),
  };
}
// Caution band: the status scale (good → critical), each level also named in the legend and hover.
const CAUTION_COLORS: Record<CautionLevel, string> = { 0: "#0aac23", 0.5: "#97c459", 1: "#fbb315", 1.5: "#f18a59", 2: "#dc3c3d" };
const CAUTION_TEXT = "Caution for travelers: these places and months commonly cause problems for most people with pollen allergies. Travel at your own risk.";

// Categorical slots 1–2 of the validated chart palette (light / dark steps).
const COLORS = {
  light: { "Orlando, FL": "#2a78d6", "Panama City": "#eb6834" },
  dark: { "Orlando, FL": "#3987e5", "Panama City": "#d95926" },
} as const;
// Location buttons #1–#5: categorical slots 3–6 of the same validated palette (one colour per button group);
// #5 (owner, 2026-12-11) is teal, and its four codes each get their own shade so their lines can be told apart.
const GROUP_COLORS = {
  light: { 1: "#1baf7a", 2: "#eda100", 3: "#e87ba4", 4: "#008300", 5: "#0e8fa6" },
  dark: { 1: "#199e70", 2: "#c98500", 3: "#d55181", 4: "#0ca30c", 5: "#2bb3c9" },
} as Record<"light" | "dark", Record<number, string>>;
const CODE_COLORS = {
  light: { Ti: "#0e8fa6", Du: "#8a5a1a", Vl: "#b8338a", Sr: "#3f6fd1" },
  dark: { Ti: "#2bb3c9", Du: "#c4904a", Vl: "#e06ab8", Sr: "#7aa2f0" },
} as Record<"light" | "dark", Record<string, string>>;
const SHORT: Record<City, string> = { "Orlando, FL": "Orlando", "Panama City": "Panama" };
// Button #5 trail: categorical slot 7 (violet), drawn thick so it reads as a path, plus stop labels.
const TRAIL_COLORS = { light: "#6250d6", dark: "#9085e9" };
const KEY: Record<City, "o" | "p"> = { "Orlando, FL": "o", "Panama City": "p" };

const fmtAxis = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const SERIES_LABEL: Record<string, string> = {
  oHigh: "Orlando high", oLow: "Orlando low", pHigh: "Panama high", pLow: "Panama low",
  oHighEst: "Orlando high (est.)", oLowEst: "Orlando low (est.)", pHighEst: "Panama high (est.)", pLowEst: "Panama low (est.)",
};

function ChartTooltip({ active, payload, label, placeLabel, trailStop, cautionAt }: { active?: boolean; payload?: { dataKey: string; value: number; color: string }[]; label?: number; placeLabel: (code: string) => string; trailStop: (i: number) => string; cautionAt?: (t: number) => string | null }) {
  if (!active || !payload?.length || label == null) return null;
  const caution = cautionAt?.(label) ?? null;
  const nameOf = (key: string) => {
    const tm = key.match(/^t_(\d+)_(hi|lo)$/);
    if (tm) return `Trail: ${trailStop(+tm[1])} ${tm[2] === "hi" ? "high" : "low"}`;
    const rm = key.match(/^r_(\d+)_(hi|lo)$/);
    if (rm) return `Reported: ${trailStop(+rm[1])} ${rm[2] === "hi" ? "high" : "low"}`;
    const m = key.match(/^x_(.+)_(hi|lo)$/);
    return m ? `${placeLabel(m[1])} ${m[2] === "hi" ? "high" : "low"} (est.)` : SERIES_LABEL[key] ?? key;
  };
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="mb-1 font-medium">{fmtDay(label)}</p>
      {payload.filter((p) => p.value != null).map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
          <span className="text-muted-foreground">{nameOf(p.dataKey)}</span>
          <span className="ml-auto font-medium tabular-nums">{Math.round(p.value)}°F</span>
        </p>
      ))}
      {caution && <p className="mt-1 border-t pt-1 text-muted-foreground" data-testid="tooltip-caution">{caution}</p>}
    </div>
  );
}

export default function WeatherPage() {
  const [rows, setRows] = useState<WeatherRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { dark } = useDarkMode(); // applies the visitor's saved light/dark choice
  const color = dark ? COLORS.dark : COLORS.light;
  const groupColor = dark ? GROUP_COLORS.dark : GROUP_COLORS.light;
  const codeColors = dark ? CODE_COLORS.dark : CODE_COLORS.light;
  const placeColor = (code: string, group: number) => codeColors[code] ?? groupColor[group];
  const trailColor = dark ? TRAIL_COLORS.dark : TRAIL_COLORS.light;
  const [places, setPlaces] = useState<WeatherPlace[]>([]);
  // Locations are switched on one by one from the checklists under buttons #1–#4.
  const [activeCodes, setActiveCodes] = useState<Set<string>>(new Set());
  // Button #X (was #5 until 2026-12-11): one trail (or none) at a time.
  const [trailId, setTrailId] = useState<string>("none");
  // Period buttons were removed (owner, 2026-11-21 23:01 ET): every location shows all of its months.
  const activeSeasons = useMemo(() => new Set<Season>(SEASONS.map((x) => x.id)), []);
  const [hiLo, setHiLo] = useState<HiLo>("both");
  // Collected days: smooth lines (default) or every daily dot (owner, 2026-11-23).
  const [lineView, setLineView] = useState<"smooth" | "dots">("smooth");
  // Short names: only after the database accepts the Maintenance PIN. Kept in memory, never stored.
  const [names, setNames] = useState<Record<string, string> | null>(null);
  // #X does nothing until the Maintenance PIN has been accepted (owner, 2026-11-23).
  const [trailOpen, setTrailOpen] = useState(false);
  // Cost estimates: fetched with the PIN, memory only, cleared with the names.
  const [costs, setCosts] = useState<CostRow[] | null>(null);
  // Long option titles: fetched with the PIN, memory only (owner, 2026-11-23).
  const [titles, setTitles] = useState<Record<string, string> | null>(null);
  // Reported weather per stop code (owner, 2026-12-03): fetched with the PIN, memory only.
  const [actuals, setActuals] = useState<ActualIndex | null>(null);
  const [reported, setReported] = useState(false);
  // Seasonal caution band for #X ("Companion #X"): fetched with the PIN, memory only; off by default.
  const [caution, setCaution] = useState<CautionData | null>(null);
  const [companion, setCompanion] = useState(false);
  // #X list order (owner, 2026-12-05): as listed, by pollen severity, or by estimated cost.
  const [trailSort, setTrailSort] = useState<TrailSort>("default");
  const trailTitle = (t: { id: string; label: string }) => (titles?.[t.id] ? `${t.label} - ${titles[t.id]}` : t.label);
  const trailAllowed = names !== null;
  const trail = trailAllowed ? TRAILS.find((t) => t.id === trailId) ?? null : null;
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const placeLabel = (code: string) => (names?.[code] ? `${code} · ${names[code]}` : code);

  async function submitPin() {
    setPinBusy(true);
    setPinError(null);
    try {
      const res = STUB
        ? (pin === "0000" ? DEMO_PLACES.map((p) => ({ code: p.code, short_name: `Demo-${p.code}` })) : Promise.reject(new Error("invalid pin")))
        : await supabaseRpc<{ code: string; short_name: string }[]>("weather_place_names", { p_pin: pin });
      const list = await res;
      const costRows = STUB
        ? stubCosts()
        : await supabaseRpc<CostRow[]>("weather_trail_costs", { p_pin: pin }).catch(() => null);
      setCosts(costRows);
      const titleRows = STUB
        ? TRAILS.map((t) => ({ trail_id: t.id, title: `Demo title ${t.id}` }))
        : await supabaseRpc<{ trail_id: string; title: string }[]>("weather_trail_titles", { p_pin: pin }).catch(() => []);
      setTitles(Object.fromEntries(titleRows.map((r) => [r.trail_id, r.title])));
      const actualRows = STUB
        ? stubActuals()
        : await supabaseRpc<ActualRow[]>("weather_place_actuals", { p_pin: pin }).catch(() => []);
      setActuals(indexActuals(actualRows));
      const cautionData = STUB
        ? stubCaution()
        : await supabaseRpc<CautionData>("trail_caution", { p_pin: pin }).catch(() => null);
      setCaution(cautionData);
      setNames(Object.fromEntries(list.map((r) => [r.code, r.short_name])));
      setPinOpen(false);
      setPin("");
    } catch {
      setPinError("That PIN wasn't accepted.");
    } finally {
      setPinBusy(false);
    }
  }

  useEffect(() => {
    if (STUB) { setRows(DEMO_WEATHER); setPlaces(DEMO_PLACES); return; }
    supabaseRpc<WeatherPlace[]>("weather_places_public").then(setPlaces).catch(() => setPlaces([]));
    supabaseRest<WeatherRow[]>("/weather_daily?select=city,observed_on,temp_f,high_f,low_f,weather_code,fetched_at&order=observed_on.asc")
      .then(setRows)
      .catch(() => { setFailed(true); setRows([]); });
  }, []);

  const chart = useMemo(() => buildChart(rows ?? []), [rows]);
  const visible = useMemo(() => visiblePlaces(places, activeCodes, activeSeasons), [places, activeCodes, activeSeasons]);
  const cityNormals = useMemo(() => ({ Orlando: MONTHLY_NORMALS["Orlando, FL"], Panama: MONTHLY_NORMALS["Panama City"] }), []);
  // Reported weather (owner, 2026-12-11): for the #X trail and for any checked location.
  const reportedAvailable = actuals !== null && (trail !== null || visible.length > 0);
  const showReported = reported && reportedAvailable;
  const { points, reportedYears } = useMemo(() => {
    // Trail first (adds its rows), then locations fill every row, then the trail again
    // fills the rows locations added, so no line is broken by the other's rows.
    // With Reported weather on, the trail and the locations get a row for every day.
    const step = showReported ? 1 : 7;
    const base = addTrailToChart(addPlacesToChart(addTrailToChart(chart.points, trail, places, cityNormals, step), visible, step), trail, places, cityNormals, step);
    if (!showReported) return { points: base, reportedYears: new Set<number>() };
    const r = addReportedToChart(base, trail, actuals!);
    const rp = addPlaceReportedToChart(r.points, visible, actuals!);
    return { points: rp.points, reportedYears: new Set(Array.from(r.years).concat(Array.from(rp.years))) };
  }, [chart.points, visible, trail, places, cityNormals, showReported, actuals]);
  const reportedLabel = reportedYears.has(2027)
    ? (reportedYears.has(2026) ? "reported (2027; 2026 same dates where not yet in)" : "reported 2027")
    : "reported 2026 (same dates)";
  const showCaution = companion && trail !== null && caution !== null;
  // Pollen by month for checked locations (owner, 2026-12-11), shown in the table under the chart.
  const showPlaceCaution = companion && caution !== null && visible.length > 0;
  const placeReported = useMemo(() => (showReported ? placeReportedSummary(visible, actuals!) : []), [showReported, visible, actuals]);
  // Phones: no labels on the band (they would overlap); the hover still names the causes.
  const narrowScreen = typeof window !== "undefined" && window.innerWidth < 640;
  const cautionBand = useMemo(() => (showCaution ? cautionRuns(caution!, trail!) : []), [showCaution, caution, trail]);
  const cautionByTrail = useMemo(() => {
    const m = new Map<string, Record<CautionLevel, number>>();
    if (caution) for (const t of TRAILS) m.set(t.id, cautionScore(caution, t));
    return m;
  }, [caution]);
  // Small pollen strip per option in the #X list (shown once the caution data is loaded).
  const miniBands = useMemo(() => {
    const m = new Map<string, ReturnType<typeof cautionRuns>>();
    if (caution) for (const t of TRAILS) m.set(t.id, cautionRuns(caution, t));
    return m;
  }, [caution]);
  // One row in the #X list (grouped or sorted).
  const trailRow = (t: (typeof TRAILS)[number]) => (
    <Label key={t.id} className="flex items-start gap-2 text-xs font-normal leading-snug">
      <RadioGroupItem value={t.id} className="mt-0.5" data-testid={`radio-trail-${t.id}`} />
      <span>
        <span className="font-medium" data-testid={`trail-title-${t.id}`}>{trailTitle(t)}</span>
        {trailSort !== "default" && t.group === "fav" && (
          <span className="ml-1.5 rounded-full bg-muted px-1.5 py-px text-[10px] text-muted-foreground">favorite</span>
        )}
        {costByTrail.get(t.id) && (
          <span className="ml-1.5 text-muted-foreground" data-testid={`trail-cost-${t.id}`}>
            - ≈ {usd(costByTrail.get(t.id)!.total)}
          </span>
        )}
        {companion && cautionByTrail.get(t.id) && (
          <span className="block text-[11px] text-muted-foreground" data-testid={`trail-caution-${t.id}`}>
            Pollen: {scoreText(cautionByTrail.get(t.id)!)}
          </span>
        )}
        {miniBands.get(t.id) && (
          <svg viewBox="0 0 365 6" preserveAspectRatio="none" className="mt-1 block h-1.5 w-40 overflow-hidden rounded-sm" aria-hidden="true" data-testid={`trail-miniband-${t.id}`}>
            {miniBands.get(t.id)!.map((r, k) => {
              const x = (r.from - Date.UTC(2027, 0, 1)) / 86_400_000;
              return <rect key={k} x={x} y={0} width={(r.to - r.from) / 86_400_000 + 1} height={6} fill={CAUTION_COLORS[r.level]} opacity={r.thin ? 0.5 : 1} />;
            })}
          </svg>
        )}
        <span className="block text-muted-foreground">
          {t.stops.map((st, k) => `${k === 0 ? "" : st.displayOnly ? " + " : " → "}${stopLabel(st.code)} ${stopRange(st)}${st.displayOnly ? " (not costed)" : ""}`).join("")}
        </span>
      </span>
    </Label>
  );
  const scoreText = (n: Record<CautionLevel, number>) =>
    [`${n[2]} high`, ...(n[1.5] ? [`${n[1.5]} elevated`] : []), `${n[1]} caution days`].join(" · ");
  const cautionAt = (t: number) => {
    if (!showCaution) return null;
    const c = cautionDay(caution!, trail!, t);
    if (!c) return null;
    const parts = [`Pollen: ${CAUTION_LABEL[c.level]}`];
    if (c.causes.length) parts.push(c.causes.join(", "));
    if (c.indoor.length) parts.push(`indoor: ${c.indoor.join(", ")}`);
    if (c.thin) parts.push("thin data");
    return parts.join(" · ");
  };
  const reportedRows = useMemo(
    () => (showReported && trail ? reportedSummary(trail, actuals!, places, cityNormals) : []),
    [showReported, trail, actuals, places, cityNormals],
  );
  const costByTrail = useMemo(() => {
    const m = new Map<string, TrailCost>();
    if (costs) for (const t of TRAILS) m.set(t.id, trailCost(t, costs));
    return m;
  }, [costs]);
  const sortedTrails = useMemo(
    () => sortTrails(
      TRAILS, trailSort,
      (id) => costByTrail.get(id)?.total ?? null,
      (id) => (cautionByTrail.get(id) ? pollenWeight(cautionByTrail.get(id)!) : null),
    ),
    [trailSort, costByTrail, cautionByTrail],
  );
  const trailCostNow = trail ? costByTrail.get(trail.id) ?? null : null;
  const trailTable = useMemo(() => (trail ? trailRows(trail, places, cityNormals) : []), [trail, places, cityNormals]);
  const stopLabel = (code: string) => (code === "Orlando" || code === "Panama" ? code : placeLabel(code));
  const placeTable = useMemo(() => monthlyRows(visible), [visible]);
  // When every row covers the same months (e.g. the all-year #5 codes), month names go in one header row.
  const placeTableMonths = placeTable.length > 0 && placeTable.every((r) => r.months.map((m) => m.month).join() === placeTable[0].months.map((m) => m.month).join())
    ? placeTable[0].months : null;
  const showHigh = hiLo !== "low";
  const showLow = hiLo !== "high";
  const firstT = points[0]?.t;
  const lastT = points[points.length - 1]?.t;
  // Last index of each unbroken run of a series, for its code label.
  const rowsAny = points as unknown as Record<string, number | undefined>[];
  const segmentEnds = (key: string) => {
    const ends = new Set<number>();
    rowsAny.forEach((r, i) => { if (r[key] != null && rowsAny[i + 1]?.[key] == null) ends.add(i); });
    return ends;
  };
  // Labels that end on the same day are spread apart (≥ ~11px) so codes don't sit on top of each other.
  const labelNudge = useMemo(() => {
    const PX_PER_DEG = 5.2, MIN_GAP_DEG = 2.2;
    const keys: string[] = [];
    for (const c of CITIES) keys.push(hiLo === "low" ? `${KEY[c]}LowEst` : `${KEY[c]}HighEst`);
    for (const { place } of visible) keys.push(placeKey(place.code, hiLo === "low" ? "lo" : "hi"));
    const byIndex = new Map<number, { key: string; v: number }[]>();
    for (const key of keys) {
      const isCity = !key.startsWith("x_");
      rowsAny.forEach((r, i) => {
        const end = isCity ? i === rowsAny.length - 1 : r[key] != null && rowsAny[i + 1]?.[key] == null;
        if (end && r[key] != null) (byIndex.get(i) ?? byIndex.set(i, []).get(i)!).push({ key, v: r[key]! });
      });
    }
    const out = new Map<string, number>();
    byIndex.forEach((labels, i) => {
      labels.sort((a, b) => b.v - a.v); // top to bottom
      let prev = Infinity;
      for (const l of labels) {
        const placed = Math.min(l.v, prev - MIN_GAP_DEG);
        out.set(`${l.key}@${i}`, (l.v - placed) * PX_PER_DEG);
        prev = placed;
      }
    });
    return out;
  }, [rowsAny, visible, hiLo]);
  const nudge = (key: string, i: number) => labelNudge.get(`${key}@${i}`) ?? 0;
  // One tick on the 1st of each month in range.
  const monthTicks: number[] = [];
  if (firstT != null && lastT != null) {
    const d = new Date(firstT);
    for (let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); m <= lastT; ) {
      monthTicks.push(m);
      const md = new Date(m);
      m = Date.UTC(md.getUTCFullYear(), md.getUTCMonth() + 1, 1);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto max-w-5xl px-4 py-8">
        <a href="#/" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-weather-back">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to CZR BHS87
        </a>
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Plan your Reunion Weather</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Daily highs and lows the site collects each morning for Orlando and Panama City, with an estimate
          out to two milestones: <strong className="text-foreground">15 Jan 2027</strong> and{" "}
          <strong className="text-foreground">4 Jul 2027</strong>.
        </p>

        {/* Milestone estimates: the headline numbers, read before the chart. */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2" data-testid="weather-milestones">
          {chart.milestones.map((m) => (
            <Card key={m.date}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{m.label} <span className="font-normal text-muted-foreground">· estimate</span></CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {m.cities.map((c) => (
                  <div key={c.city} className="flex flex-wrap items-baseline gap-x-2 text-sm" data-testid={`milestone-${m.date}-${SHORT[c.city]}`}>
                    <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color[c.city] }} aria-hidden="true" />
                    <span className="w-20 font-medium">{SHORT[c.city]}</span>
                    <span className="whitespace-nowrap tabular-nums">High <strong>{c.high}°F</strong> · Low <strong>{c.low}°F</strong></span>
                    <span className="w-full pl-[1.15rem] text-xs text-muted-foreground tabular-nums sm:ml-auto sm:w-auto sm:pl-0">normal {c.normalHigh}° / {c.normalLow}°</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="mt-6">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="text-base">Daily high &amp; low, °F</CardTitle>
              <Button
                variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => (names ? (setNames(null), setCosts(null), setTitles(null), setActuals(null), setReported(false), setCaution(null), setCompanion(false)) : setPinOpen(true))}
                aria-label={names ? "Hide location names" : "Maintenance: show location names"}
                data-testid="button-weather-pin"
              >
                {names ? <LockOpen className="h-3.5 w-3.5" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
            </div>
            {/* Filters, one row: locations · high/low. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2" data-testid="weather-controls">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Locations">
                {GEO_GROUPS.map((g) => {
                  const codes = places.filter((p) => p.geo_group === g).map((p) => p.code);
                  const onCount = codes.filter((c) => activeCodes.has(c)).length;
                  const allOn = codes.length > 0 && onCount === codes.length;
                  return (
                    <Popover key={g}>
                      <PopoverTrigger asChild>
                        <Button
                          size="sm" variant={onCount ? "default" : "outline"} className="h-8 gap-1.5 rounded-full px-3 text-xs"
                          disabled={!codes.length} data-testid={`button-geo-${g}`}
                        >
                          <span className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-background" style={{ background: groupColor[g] }} aria-hidden="true" />
                          #{g}{onCount > 0 && <span className="opacity-80">· {onCount}</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-48 p-3" data-testid={`popover-geo-${g}`}>
                        <label className="flex items-center gap-2 border-b pb-2 text-xs font-medium">
                          <Checkbox
                            checked={allOn ? true : onCount ? "indeterminate" : false}
                            onCheckedChange={() => setActiveCodes((cur) => {
                              const n = new Set(cur);
                              for (const c of codes) { if (allOn) n.delete(c); else n.add(c); }
                              return n;
                            })}
                            data-testid={`check-geo-${g}-all`}
                          />
                          All in #{g}
                        </label>
                        <div className="space-y-1.5 pt-2">
                          {codes.map((c) => (
                            <label key={c} className="flex items-center gap-2 text-xs">
                              <Checkbox checked={activeCodes.has(c)} onCheckedChange={() => setActiveCodes((cur) => toggle(cur, c))} data-testid={`check-place-${c}`} />
                              {placeLabel(c)}
                            </label>
                          ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                  );
                })}
                <Popover open={trailAllowed && trailOpen} onOpenChange={(o) => setTrailOpen(trailAllowed && o)}>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant={trail ? "default" : "outline"} className="h-8 gap-1.5 rounded-full px-3 text-xs" data-testid="button-trail">
                      <span className="inline-block h-1 w-3 rounded-full ring-1 ring-background" style={{ background: trailColor }} aria-hidden="true" />
                      #X{trail && <span className="opacity-80">· {trail.id}</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" collisionPadding={8} className="max-h-[var(--radix-popover-content-available-height,70vh)] w-80 overflow-y-auto p-3" data-testid="popover-trail">
                    <div className="flex items-center justify-between gap-2 pb-2">
                      <p className="text-xs font-medium">Year trail</p>
                      {(costs || caution) && (
                        <div className="inline-flex rounded-full border p-0.5" role="group" aria-label="Sort options" data-testid="trail-sort">
                          {(["default", "pollen", "cost"] as const).map((v) => {
                            const off = (v === "pollen" && !caution) || (v === "cost" && !costs);
                            return (
                              <button
                                key={v} type="button" disabled={off} aria-pressed={trailSort === v} onClick={() => setTrailSort(v)}
                                className={cn("rounded-full px-2 py-0.5 text-[11px] disabled:opacity-40", trailSort === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                                data-testid={`button-trail-sort-${v}`}
                              >
                                {v === "default" ? "Listed" : v === "pollen" ? "Pollen" : "Cost"}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <RadioGroup value={trailId} onValueChange={setTrailId} className="gap-2">
                      <Label className="flex items-center gap-2 text-xs font-normal">
                        <RadioGroupItem value="none" data-testid="radio-trail-none" /> None
                      </Label>
                      {trailSort === "default"
                        ? TRAIL_GROUPS.map((g) => (
                          <div key={g.id} className="space-y-2">
                            <p className="pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.label}</p>
                            {TRAILS.filter((t) => t.group === g.id).map(trailRow)}
                          </div>
                        ))
                        : (
                          <div className="space-y-2">
                            <p className="pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                              {trailSort === "pollen" ? "Lowest pollen first" : "Lowest cost first"}
                            </p>
                            {sortedTrails.map(trailRow)}
                          </div>
                        )}
                    </RadioGroup>
                  </PopoverContent>
                </Popover>
                {caution && (trail || visible.length > 0) && (
                  <Button
                    size="sm" variant={companion ? "default" : "outline"} className="h-8 gap-1.5 rounded-full px-3 text-xs"
                    aria-pressed={companion} onClick={() => setCompanion((v) => !v)} data-testid="button-companion"
                  >
                    <span className="inline-flex h-1.5 w-4 overflow-hidden rounded-full ring-1 ring-background" aria-hidden="true">
                      <span className="h-full w-1/3" style={{ background: CAUTION_COLORS[0] }} />
                      <span className="h-full w-1/3" style={{ background: CAUTION_COLORS[1] }} />
                      <span className="h-full w-1/3" style={{ background: CAUTION_COLORS[2] }} />
                    </span>
                    Companion #X
                  </Button>
                )}
              </div>
              {/* Reported weather sits right beside High & low (owner, 2026-12-11). */}
              <div className="flex flex-wrap items-center gap-1.5">
              {reportedAvailable && (
                <Button
                  size="sm" variant={reported ? "default" : "outline"} className="h-8 gap-1.5 rounded-full px-3 text-xs"
                  aria-pressed={reported} onClick={() => setReported((v) => !v)} data-testid="button-reported-weather"
                >
                  <span className="inline-block h-0.5 w-3 rounded-full ring-1 ring-background" style={{ background: trail ? trailColor : "hsl(var(--foreground))" }} aria-hidden="true" />
                  Reported weather
                </Button>
              )}
              <div className="inline-flex rounded-full border p-0.5" role="group" aria-label="Show highs, lows or both">
                {(["both", "high", "low"] as HiLo[]).map((v) => (
                  <button
                    key={v} type="button" aria-pressed={hiLo === v} onClick={() => setHiLo(v)}
                    className={cn("rounded-full px-3 py-1 text-xs capitalize", hiLo === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                    data-testid={`button-hilo-${v}`}
                  >
                    {v === "both" ? "High & low" : v}
                  </button>
                ))}
              </div>
              </div>
              <div className="inline-flex rounded-full border p-0.5" role="group" aria-label="Show collected days as smooth lines or daily dots">
                {(["smooth", "dots"] as const).map((v) => (
                  <button
                    key={v} type="button" aria-pressed={lineView === v} onClick={() => setLineView(v)}
                    className={cn("rounded-full px-3 py-1 text-xs", lineView === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                    data-testid={`button-lineview-${v}`}
                  >
                    {v === "smooth" ? "Smooth lines" : "Daily dots"}
                  </button>
                ))}
              </div>
            </div>
            {/* Legend: identity never rests on colour alone (city names + line style). */}
            <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-xs text-muted-foreground" data-testid="weather-legend">
              {CITIES.map((c) => (
                <span key={c} className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-5" style={{ background: color[c] }} aria-hidden="true" />
                  {SHORT[c]}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-5 border-t-2 border-foreground/70" aria-hidden="true" /> collected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-5 border-t-2 border-dashed border-foreground/70" aria-hidden="true" /> estimate
              </span>
              {visible.map(({ place }) => (
                <span key={place.code} className="flex items-center gap-1.5" data-testid={`legend-place-${place.code}`}>
                  <span className="inline-block h-0.5 w-4" style={{ background: placeColor(place.code, place.geo_group) }} aria-hidden="true" />
                  {placeLabel(place.code)}
                </span>
              ))}
              {trail && (
                <span className="flex items-center gap-1.5" data-testid="legend-trail">
                  <span className="inline-block h-1 w-5 rounded-full opacity-60" style={{ background: trailColor }} aria-hidden="true" />
                  {trailTitle(trail)}
                </span>
              )}
              {(showCaution || showPlaceCaution) && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="legend-caution">
                  <span className="text-foreground">{showCaution ? "Pollen band:" : "Pollen (table):"}</span>
                  {CAUTION_LEVELS.map((l) => (
                    <span key={l} className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-sm" style={{ background: CAUTION_COLORS[l] }} aria-hidden="true" />
                      {CAUTION_LABEL[l]}
                    </span>
                  ))}
                </span>
              )}
              {showReported && (
                <span className="flex items-center gap-1.5" data-testid="legend-reported">
                  <span className="inline-block h-0.5 w-5" style={{ background: trail ? trailColor : "hsl(var(--foreground))" }} aria-hidden="true" />
                  {reportedLabel}{visible.length > 0 && " · thin solid line in each location's colour"}
                </span>
              )}
              {visible.length > 0 && showLow && (
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-5 border-t-2 border-dotted border-foreground/70" aria-hidden="true" /> location low
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {rows == null ? (
              <p className="py-16 text-center text-sm text-muted-foreground">Loading weather…</p>
            ) : (
              <div className="h-[380px] w-full sm:h-[440px]" data-testid="weather-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={points} margin={{ top: 28, right: 72, bottom: 4, left: -8 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                    <XAxis
                      dataKey="t" type="number" scale="time" domain={[firstT ?? "auto", lastT ?? "auto"]}
                      ticks={monthTicks} tickFormatter={fmtAxis} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} minTickGap={24}
                    />
                    <YAxis
                      domain={[30, 100]} ticks={[30, 40, 50, 60, 70, 80, 90, 100]} unit="°"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} width={44}
                    />
                    <Tooltip content={<ChartTooltip placeLabel={placeLabel} trailStop={(i) => (trail ? stopLabel(trail.stops[i].code) : "")} cautionAt={cautionAt} />} cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }} />
                    {chart.milestones.map((m) => (
                      <ReferenceLine
                        key={m.date} x={m.t} stroke="hsl(var(--foreground))" strokeOpacity={0.5} strokeDasharray="4 4"
                        label={{ value: m.label, position: "top", fontSize: 11, fill: "hsl(var(--foreground))" }}
                      />
                    ))}
                    {CITIES.flatMap((c) => {
                      const k = KEY[c];
                      const common = { stroke: color[c], strokeWidth: 2, isAnimationActive: false, connectNulls: true } as const;
                      const labelKey = hiLo === "low" ? `${k}LowEst` : `${k}HighEst`;
                      const endLabel = (props: { x: number; y: number; index: number }) =>
                        props.index === points.length - 1
                          ? <text key="lbl" x={props.x + 6} y={props.y + nudge(labelKey, props.index)} dy={4} fontSize={11} fill="hsl(var(--foreground))">{SHORT[c]}</text>
                          : <g key={props.index} />;
                      // Collected days: smooth curve without markers (default) or straight segments with every daily dot.
                      const collected = lineView === "smooth"
                        ? ({ type: "monotone", dot: false } as const)
                        : ({ type: "linear", dot: { r: 4, strokeWidth: 2, fill: "hsl(var(--card))" } } as const);
                      return [
                        showHigh && <Line key={`${k}High`} dataKey={`${k}High`} {...common} {...collected} activeDot={{ r: 5 }} />,
                        showLow && <Line key={`${k}Low`} dataKey={`${k}Low`} {...common} {...collected} activeDot={{ r: 5 }} />,
                        showHigh && <Line key={`${k}HighEst`} dataKey={`${k}HighEst`} {...common} strokeDasharray="6 4" strokeOpacity={0.85} dot={false} activeDot={{ r: 4 }} label={endLabel} />,
                        showLow && <Line key={`${k}LowEst`} dataKey={`${k}LowEst`} {...common} strokeDasharray="6 4" strokeOpacity={0.85} dot={false} activeDot={{ r: 4 }} label={hiLo === "low" ? endLabel : undefined} />,
                      ].filter(Boolean);
                    })}
                    {/* Planning locations: thin lines over their own months, labelled with their code. */}
                    {visible.flatMap(({ place }) => {
                      const c = placeColor(place.code, place.geo_group);
                      const which: ("hi" | "lo")[] = [...(showHigh ? ["hi" as const] : []), ...(showLow ? ["lo" as const] : [])];
                      return which.flatMap((w) => {
                        const key = placeKey(place.code, w);
                        const ends = segmentEnds(key);
                        const labelHere = w === "hi" || !showHigh;
                        // With Reported weather on, the estimate steps back (wider, fainter) and the reported days draw thin and solid.
                        const rk = placeReportedKey(place.code, w);
                        const rep = showReported && (
                          <Line
                            key={rk} dataKey={rk} stroke={c} strokeWidth={1.25}
                            type={lineView === "smooth" ? "monotone" : "linear"}
                            dot={lineView === "dots" ? { r: 2, strokeWidth: 0, fill: c } : false}
                            activeDot={{ r: 3 }} isAnimationActive={false} connectNulls={false}
                          />
                        );
                        return [
                          <Line
                            key={key} dataKey={key} stroke={c} strokeWidth={showReported ? 4 : 1.5} strokeOpacity={showReported ? 0.35 : 1}
                            strokeLinecap="round" strokeDasharray={w === "lo" ? (showReported ? "1 6" : "2 3") : undefined}
                            dot={false} activeDot={{ r: 3.5 }} isAnimationActive={false} connectNulls={false}
                            label={(props: { x: number; y: number; index: number }) =>
                              labelHere && ends.has(props.index)
                                ? <text key={`l${props.index}`} x={props.x + 4} y={props.y + nudge(key, props.index)} dy={4} fontSize={10} fill="hsl(var(--foreground))">{placeLabel(place.code)}</text>
                                : <g key={props.index} />}
                          />,
                          rep,
                        ].filter(Boolean);
                      });
                    })}
                    {/* Button #5 trail: one thick violet run per stop, labelled at its start. */}
                    {trail && trail.stops.flatMap((st, i) => {
                      const which: ("hi" | "lo")[] = [...(showHigh ? ["hi" as const] : []), ...(showLow ? ["lo" as const] : [])];
                      return which.map((w) => {
                        const key = trailKey(i, w);
                        const firstIdx = (points as unknown as Record<string, number | undefined>[]).findIndex((r) => r[key] != null);
                        const labelHere = w === "hi" || !showHigh;
                        return (
                          <Line
                            key={key} dataKey={key} stroke={trailColor} strokeWidth={w === "hi" ? 5 : 3} strokeOpacity={w === "hi" ? 0.55 : 0.45}
                            strokeLinecap="round" strokeDasharray={w === "lo" ? "1 6" : undefined}
                            dot={false} activeDot={{ r: 4 }} isAnimationActive={false} connectNulls={false}
                            label={(props: { x: number; y: number; index: number }) =>
                              labelHere && props.index === firstIdx
                                ? <text key={`tl${i}`} x={props.x} y={props.y - 10} fontSize={10} fontWeight={600} fill={trailColor}>{stopLabel(st.code)}</text>
                                : <g key={props.index} />}
                          />
                        );
                      });
                    })}
                    {/* Reported weather: thin solid line (or daily dots) per stop, over the trail's estimate. */}
                    {showReported && trail && trail.stops.flatMap((st, i) => {
                      const which: ("hi" | "lo")[] = [...(showHigh ? ["hi" as const] : []), ...(showLow ? ["lo" as const] : [])];
                      return which.map((w) => (
                        <Line
                          key={reportedKey(i, w)} dataKey={reportedKey(i, w)} stroke={trailColor} strokeWidth={1.5}
                          type={lineView === "smooth" ? "monotone" : "linear"}
                          dot={lineView === "dots" ? { r: 2.5, strokeWidth: 0, fill: trailColor } : false}
                          activeDot={{ r: 3.5 }} isAnimationActive={false} connectNulls={false}
                        />
                      ));
                    })}
                    {/* Caution band: a thin strip along the bottom, one block per run of equal level. */}
                    {cautionBand.map((r, i) => (
                      <ReferenceArea
                        key={`cb${i}`} x1={r.from} x2={r.to + 86_400_000} y1={30} y2={32.5} ifOverflow="hidden"
                        fill={CAUTION_COLORS[r.level]} fillOpacity={r.thin ? 0.45 : 0.9} stroke="none"
                        label={!narrowScreen && r.level >= 1 && r.causes.length && r.to - r.from >= 20 * 86_400_000
                          ? { value: r.causes.join(", "), position: "insideTop", dy: -12, fontSize: 9, fill: "hsl(var(--foreground))" }
                          : undefined}
                      />
                    ))}
                    {/* Milestone markers: one ring per city high/low, sitting on the estimate line. */}
                    {chart.milestones.flatMap((m) => m.cities.flatMap((c) => [
                      showHigh && <ReferenceDot key={`${m.date}-${c.city}-h`} x={m.t} y={c.high} r={6} fill={color[c.city]} stroke="hsl(var(--card))" strokeWidth={2} />,
                      showLow && <ReferenceDot key={`${m.date}-${c.city}-l`} x={m.t} y={c.low} r={6} fill={color[c.city]} stroke="hsl(var(--card))" strokeWidth={2} />,
                    ].filter(Boolean)))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {failed && <p className="mt-2 text-xs text-muted-foreground">Couldn't load the collected readings just now; showing the estimate only.</p>}
            {(showCaution || showPlaceCaution) && (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="caution-text">
                <span className="font-medium text-foreground">{CAUTION_TEXT}</span>{" "}
                {trail && cautionByTrail.get(trail.id) && <>This option: {scoreText(cautionByTrail.get(trail.id)!)}. </>}
                Indoor allergens (dust mites, roaches, pets) depend on the lodging; ask for a pet-free unit with air conditioning at humid stops.
                Faded blocks: little local pollen data.
              </p>
            )}
            {trail && (
              <div className="mt-4 overflow-x-auto" data-testid="weather-trail-table">
                <table className="w-full text-xs tabular-nums">
                  <caption className="pb-1 text-left text-muted-foreground">
                    {trailTitle(trail)}: average high / low, °F, at each stop
                    {trailCostNow && " · estimated cost for 2 (travel in, lodging)"}
                  </caption>
                  {trailCostNow && (
                    <thead>
                      <tr className="text-left text-[11px] text-muted-foreground">
                        <th className="py-1 pr-3 font-normal">Stop</th>
                        <th className="py-1 pr-3 font-normal">Dates</th>
                        <th className="py-1 font-normal">°F</th>
                        <th className="py-1 pl-3 text-right font-normal">Travel in</th>
                        <th className="py-1 pl-3 text-right font-normal">Lodging</th>
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {trailTable.map((r, i) => (
                      <tr key={i} className="border-t">
                        <th scope="row" className="whitespace-nowrap py-1 pr-3 text-left font-medium">
                          <span className="mr-1.5 inline-block h-1 w-3 rounded-full align-middle" style={{ background: trailColor }} aria-hidden="true" />
                          {stopLabel(r.code)}
                        </th>
                        <td className="whitespace-nowrap py-1 pr-3 text-muted-foreground">{r.range}</td>
                        <td className="whitespace-nowrap py-1">
                          {r.high == null ? "—" : hiLo === "low" ? `${r.low}°` : hiLo === "high" ? `${r.high}°` : `${r.high}° / ${r.low}°`}
                        </td>
                        {trailCostNow && (
                          <>
                            <td className="whitespace-nowrap py-1 pl-3 text-right text-muted-foreground">
                              {i === 0 ? "" : trailCostNow.stops[i].travelIn == null ? "?" : usd(trailCostNow.stops[i].travelIn!)}
                            </td>
                            <td className="whitespace-nowrap py-1 pl-3 text-right text-muted-foreground">
                              {trailCostNow.stops[i].lodging ? usd(trailCostNow.stops[i].lodging) : "$0"}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                    {trailCostNow && (
                      <tr className="border-t font-medium" data-testid="trail-cost-total">
                        <th scope="row" className="py-1 pr-3 text-left">Estimated total</th>
                        <td className="py-1 pr-3" colSpan={2}>{usd(trailCostNow.total)}</td>
                        <td className="whitespace-nowrap py-1 pl-3 text-right">{usd(trailCostNow.travel)}</td>
                        <td className="whitespace-nowrap py-1 pl-3 text-right">{usd(trailCostNow.lodging)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {showReported && (
                  <p className="mt-2 text-xs text-muted-foreground" data-testid="reported-summary">
                    <span className="font-medium text-foreground">Reported vs estimate</span> ({reportedLabel}, average per day):{" "}
                    {reportedRows.map((r, i) => (
                      <span key={i} className="whitespace-nowrap">
                        {i > 0 && " · "}
                        {stopLabel(r.code)}{" "}
                        {r.days === 0
                          ? "no reports yet"
                          : `${showHigh && r.diffHigh != null ? `highs ${signed(r.diffHigh)}` : ""}${showHigh && showLow ? ", " : ""}${showLow && r.diffLow != null ? `lows ${signed(r.diffLow)}` : ""} (${r.days} days)`}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}
            {placeTable.length > 0 && (
              <div className="mt-4" data-testid="weather-place-table">
                <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <caption className="pb-1 text-left text-muted-foreground">
                    Estimated average high / low, °F, for each location’s months
                    {showPlaceCaution && " · bar under each month: pollen level"}
                  </caption>
                  {placeTableMonths && (
                    <thead>
                      <tr className="text-left text-[11px] text-muted-foreground">
                        <th className="py-1 pr-3 font-normal"><span className="sr-only">Location</span></th>
                        {placeTableMonths.map((m) => <th key={m.month} className="py-1 pr-2 font-normal">{m.label}</th>)}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {placeTable.map((r) => (
                      <tr key={r.code} className="border-t">
                        <th scope="row" className="whitespace-nowrap py-1 pr-3 text-left font-medium">
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: placeColor(r.code, r.group) }} aria-hidden="true" />
                          {placeLabel(r.code)}
                        </th>
                        {r.months.map((m) => {
                          const pc = showPlaceCaution ? cautionMonth(caution!, r.code, m.month) : null;
                          const pcText = pc ? `Pollen: ${CAUTION_LABEL[pc.level]}${pc.causes.length ? ` (${pc.causes.join(", ")})` : ""}` : undefined;
                          return (
                            <td key={m.label} className={cn("whitespace-nowrap py-1 align-top", placeTableMonths ? "pr-2" : "pr-3")} data-testid={`place-month-${r.code}-${m.month}`}>
                              {!placeTableMonths && <><span className="text-muted-foreground">{m.label}</span>{" "}</>}
                              {hiLo === "low" ? `${m.low}°` : hiLo === "high" ? `${m.high}°` : placeTableMonths ? `${m.high}/${m.low}°` : `${m.high}° / ${m.low}°`}
                              {pc && (
                                <span className="mt-0.5 block" title={pcText}>
                                  <span className="block h-1 w-full rounded-sm" style={{ background: CAUTION_COLORS[pc.level] }} aria-hidden="true" />
                                  <span className="sr-only">{pcText}</span>
                                  {pc.level >= 1 && <span className="block text-[10px] text-muted-foreground">{CAUTION_LABEL[pc.level]}</span>}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {showReported && placeReported.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground" data-testid="place-reported-summary">
                    <span className="font-medium text-foreground">Reported vs estimate</span> ({reportedLabel}, average per day):{" "}
                    {placeReported.map((r, i) => (
                      <span key={r.code} className="whitespace-nowrap">
                        {i > 0 && " · "}
                        {placeLabel(r.code)}{" "}
                        {r.days === 0
                          ? "no reports yet"
                          : `${showHigh && r.diffHigh != null ? `highs ${signed(r.diffHigh)}` : ""}${showHigh && showLow ? ", " : ""}${showLow && r.diffLow != null ? `lows ${signed(r.diffLow)}` : ""} (${r.days} days)`}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="mt-6 space-y-2 text-sm text-muted-foreground" data-testid="weather-method">
          <p className="font-medium text-foreground">How the estimate works</p>
          <p>
            Each estimate starts from the
            long-term normal for that day of the year and is nudged by how far the site's own readings have recently run
            above or below normal. With few days collected the nudge is small; it grows as readings build up
            (weight = days ÷ (days + {PRIOR_DAYS})). The estimate refreshes every morning with the new reading.
          </p>
          <p className="text-xs">
            Normals: Orlando — NWS Melbourne, Orlando Intl 1991–2020. Panama City — WeatherSpark long-term averages.
            Readings: Open-Meteo, collected daily at about 6:25 am local. For planning only, not a forecast.
          </p>
        </div>

        {/* Table view of the collected readings (the chart's accessible twin). */}
        <details className="mt-6 rounded-lg border p-4" data-testid="weather-table">
          <summary className="cursor-pointer text-sm font-medium">Collected readings (table)</summary>
          <table className="mt-3 w-full text-sm tabular-nums">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1 font-medium">Date</th>{CITIES.map((c) => <th key={c} className="py-1 font-medium">{SHORT[c]} high / low</th>)}</tr>
            </thead>
            <tbody>
              {chart.points.filter((p: ChartPoint) => p.oHigh != null || p.pHigh != null).reverse().map((p) => (
                <tr key={p.t} className="border-t">
                  <td className="py-1">{dayIso(p.t)}</td>
                  <td className="py-1">{p.oHigh != null ? `${Math.round(p.oHigh)}° / ${Math.round(p.oLow ?? NaN)}°` : "—"}</td>
                  <td className="py-1">{p.pHigh != null ? `${Math.round(p.pHigh)}° / ${Math.round(p.pLow ?? NaN)}°` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        <Dialog open={pinOpen} onOpenChange={(o) => { setPinOpen(o); if (!o) { setPin(""); setPinError(null); } }}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle>Maintenance</DialogTitle>
              <DialogDescription>Enter the Maintenance PIN to manage chart.</DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); void submitPin(); }} className="space-y-2">
              <Input type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} aria-label="Maintenance PIN" data-testid="input-weather-pin" />
              {pinError && <p className="text-xs text-destructive">{pinError}</p>}
              <DialogFooter>
                <Button type="submit" size="sm" disabled={!pin || pinBusy} data-testid="button-weather-pin-submit">Enter</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
