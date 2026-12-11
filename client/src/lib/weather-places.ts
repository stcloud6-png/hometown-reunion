/**
 * Extra "planning" locations on the Weather chart (owner, 2026-11-21).
 *
 * The locations themselves live only in the database (private.weather_places).
 * The public function weather_places_public() returns codes, button group,
 * periods and monthly normals, never names. Short names come back only from
 * weather_place_names(pin) after the database checks the Maintenance PIN.
 * Nothing in this file (or anywhere in this public repo) names a location.
 */
import { dayIso, interpolateMonthly, toDay, type ChartPoint } from "@/lib/weather-estimate";

export type Season = "spring" | "summer" | "fall";

export interface WeatherPlace {
  code: string;
  geo_group: number; // 1..4
  seasons: Season[];
  normals: [number, number][]; // 12 x [high °F, low °F], Jan..Dec
  sort_order: number;
}

export const SEASONS: { id: Season; label: string; months: string; start: string; end: string }[] = [
  { id: "spring", label: "Spring", months: "Feb–Apr", start: "2027-02-01", end: "2027-04-30" },
  { id: "summer", label: "Summer", months: "May–Sep", start: "2027-05-01", end: "2027-09-30" },
  { id: "fall", label: "Fall", months: "Sep–Nov", start: "2027-09-01", end: "2027-11-30" },
];

export const GEO_GROUPS = [1, 2, 3, 4, 5] as const; // #5: all-year group (owner, 2026-12-11)

export type HiLo = "both" | "high" | "low";

const DAY_MS = 86_400_000;
export const placeKey = (code: string, which: "hi" | "lo") => `x_${code}_${which}`;

/**
 * Owner-set months for some codes (2026-11-21 and 2026-11-22), as 2027 "MM-DD" ranges.
 * Codes not listed here use the months of their periods (spring/summer/fall).
 */
export const MONTH_WINDOWS: Record<string, [string, string][]> = {
  I: [["06-01", "09-30"]],
  Se: [["01-01", "05-14"], ["10-02", "12-31"]], // none 15 May – 1 Oct (22:36 ET)
  Ma: [["01-01", "05-14"], ["10-02", "12-31"]], // same months as Se (2026-12-03)
  // Option N stops (owner, 2026-12-05): one month each.
  Sc: [["06-01", "06-30"]],
  En: [["07-01", "08-02"]],
  Ta: [["08-03", "08-31"]],
  Ri: [["09-01", "09-30"]],
  Gd: [["10-01", "10-30"]],
  Ca: [["02-01", "05-01"]], // Q (owner, 2026-12-06)
  De: [["12-01", "12-31"]], // H (owner, 2026-12-06)
  Bi: [["09-17", "10-15"]], // R (owner, 2026-12-06)
  Vi: [["02-13", "04-01"]], // AA (owner, 2026-12-11)
  St: [["09-17", "10-15"]], // R overlay
  Po1: [["01-01", "12-31"]],
  Bu: [["03-15", "06-19"], ["08-25", "11-07"]], // 15 Mar – 7 Nov, none 20 Jun – 24 Aug (11-22)
  Qu: [["01-01", "12-31"]],
  Pu: [["03-15", "05-20"], ["10-01", "11-07"]], // 15 Mar – 7 Nov, none 21 May – 30 Sep (11-22)
  Sa: [["03-15", "06-01"], ["09-01", "11-07"]], // 15 Mar – 7 Nov, none 2 Jun – 31 Aug (11-22)
  Al: [["02-01", "05-14"], ["09-02", "11-30"]], // none 15 May – 1 Sep (22:36 ET)
  O: [["02-01", "07-01"], ["09-01", "10-27"]], // to 1 Jul; fall ends 27 Oct (11-22)
  N1: [["05-21", "09-30"]], // starts 21 May (22:36 ET)
  // #5 (owner, 2026-12-11): four codes shown over the whole year.
  Ti: [["01-01", "12-31"]],
  Du: [["01-01", "12-31"]],
  Vl: [["01-01", "12-31"]],
  Sr: [["01-01", "12-31"]],
};

const mergeWindows = (raw: [number, number][]) => {
  const sorted = [...raw].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const w of sorted) {
    const last = merged[merged.length - 1];
    if (last && w[0] <= last[1] + DAY_MS) last[1] = Math.max(last[1], w[1]);
    else merged.push([...w] as [number, number]);
  }
  return merged;
};

/** All the [start, end] days a place is drawn over, whatever periods are selected. */
export function placeWindows(place: WeatherPlace): [number, number][] {
  const custom = MONTH_WINDOWS[place.code];
  if (custom) return mergeWindows(custom.map(([a, b]) => [toDay(`2027-${a}`), toDay(`2027-${b}`)]));
  return mergeWindows(SEASONS.filter((s) => place.seasons.includes(s.id)).map((s) => [toDay(s.start), toDay(s.end)]));
}

/**
 * A place shows (over all of its months) when any of its months fall in a
 * selected period; otherwise it's hidden.
 */
export function windowsFor(place: WeatherPlace, activeSeasons: Set<Season>): [number, number][] {
  const own = placeWindows(place);
  const selected = SEASONS.filter((s) => activeSeasons.has(s.id)).map((s) => [toDay(s.start), toDay(s.end)]);
  const overlaps = own.some(([a, b]) => selected.some(([c, d]) => a <= d && c <= b));
  return overlaps ? own : [];
}

/** Places switched on individually (checkboxes under buttons #1–#5). */
export function visiblePlaces(places: WeatherPlace[], activeCodes: Set<string>, activeSeasons: Set<Season>) {
  return places
    .filter((p) => activeCodes.has(p.code))
    .map((p) => ({ place: p, windows: windowsFor(p, activeSeasons) }))
    .filter((v) => v.windows.length > 0);
}

/**
 * Adds each visible place's estimated high/low onto the chart rows, only inside
 * its windows. Every place gets a value on every row inside its window (window
 * edges and a weekly grid), so its line never breaks mid-window and does break
 * between two separate windows.
 */
export function addPlacesToChart(points: ChartPoint[], visible: ReturnType<typeof visiblePlaces>, step = 7): ChartPoint[] {
  if (!visible.length) return points;
  const rows = new Map<number, Record<string, number>>();
  for (const p of points) rows.set(p.t, { ...(p as unknown as Record<string, number>) });
  const ensure = (t: number) => rows.get(t) ?? (rows.set(t, { t }), rows.get(t)!);
  // Grid: every window edge, plus weekly steps inside each window.
  for (const { windows } of visible) {
    for (const [a, b] of windows) {
      for (let t = a; t < b; t += step * DAY_MS) ensure(t);
      ensure(b);
    }
  }
  const all = Array.from(rows.values());
  for (const { place, windows } of visible) {
    for (const row of all) {
      if (!windows.some(([a, b]) => row.t >= a && row.t <= b)) continue;
      const v = interpolateMonthly(place.normals, dayIso(row.t));
      row[placeKey(place.code, "hi")] = Math.round(v.high * 10) / 10;
      row[placeKey(place.code, "lo")] = Math.round(v.low * 10) / 10;
    }
  }
  return all.sort((a, b) => a.t - b.t) as unknown as ChartPoint[];
}

/** Monthly figures shown in the table under the chart: the months of each selected period. */
export function monthlyRows(visible: ReturnType<typeof visiblePlaces>) {
  return visible.map(({ place, windows }) => {
    const months: { month: number; label: string; high: number; low: number }[] = [];
    const seen = new Set<number>();
    for (const [a, b] of windows) {
      const lastM = new Date(b).getUTCDate() === 1 ? new Date(b).getUTCMonth() - 1 : new Date(b).getUTCMonth();
      for (let m = new Date(a).getUTCMonth(); m <= lastM; m++) {
        if (seen.has(m)) continue;
        seen.add(m);
        months.push({
          month: m + 1,
          label: new Date(Date.UTC(2027, m, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
          high: place.normals[m][0],
          low: place.normals[m][1],
        });
      }
    }
    return { code: place.code, group: place.geo_group, months };
  });
}

/** Stub-mode stand-ins (made-up numbers, codes only) so the page works offline. */
export const DEMO_PLACES: WeatherPlace[] = [
  ["B", 1, ["spring"]], ["E", 1, ["spring"]],
  ["I", 2, ["summer"]], ["Al", 2, ["fall"]], ["Se", 2, ["spring"]], ["Po1", 2, ["spring"]], ["Po2", 2, ["summer", "fall"]], ["Ma", 2, ["spring"]],
  ["Sc", 2, ["summer"]], ["En", 2, ["summer"]], ["Ta", 2, ["summer"]], ["Ri", 2, ["fall"]], ["Gd", 2, ["fall"]],
  ["Ca", 2, ["spring"]], ["De", 2, ["fall"]],
  ["Bi", 2, ["fall"]], ["St", 2, ["fall"]],
  ["O", 3, ["spring", "fall"]], ["N1", 3, ["summer"]], ["N2", 3, ["fall"]],
  ["Qu", 4, ["summer"]], ["Pu", 4, ["summer"]], ["Sa", 4, ["summer"]], ["Bu", 4, ["summer"]], ["Vi", 4, ["spring"]],
  ["Ti", 5, ["spring", "summer", "fall"]], ["Du", 5, ["spring", "summer", "fall"]], ["Vl", 5, ["spring", "summer", "fall"]], ["Sr", 5, ["spring", "summer", "fall"]],
].map(([code, g, seasons], i) => ({
  code: code as string,
  geo_group: g as number,
  seasons: seasons as Season[],
  sort_order: i + 1,
  normals: Array.from({ length: 12 }, (_, m) => {
    const swing = Math.cos(((m - 6) / 12) * 2 * Math.PI) * (g === 4 ? -10 : 10);
    const base = 60 + i * 1.5;
    return [Math.round(base + swing + 10), Math.round(base + swing - 5)] as [number, number];
  }),
}));

/* ------------------------------------------------------------------------ */
/* Button #5: year-long "trails" (owner, 2026-11-22 23:49). Codes only; the */
/* reunion cities use their public names.                                  */
/* ------------------------------------------------------------------------ */

export type TrailStopCode = string; // a location code, or "Orlando" / "Panama"
export interface TrailStop {
  code: TrailStopCode; from: string; to: string; // 2027 "MM-DD"
  /** Shown on the chart and in the list, but no travel or lodging cost (owner, 2026-12-06). */
  displayOnly?: boolean;
}
export interface Trail { id: string; label: string; group: "fav" | "more"; stops: TrailStop[] }

export const TRAIL_GROUPS: { id: Trail["group"]; label: string }[] = [
  { id: "fav", label: "Favorites" },
  { id: "more", label: "Worth considering" },
];

export const TRAILS: Trail[] = [
  // Owner's favourites first, then the others; lettered AA, A–H, J–N, P–R in display order (I and O are location codes) (2026-11-23; no "I",
  // to avoid confusion with location code I). Titles come from weather_trail_titles(pin).
  // AA (owner, 2026-12-11): a favourite placed before A. Leave Orlando 6 Feb (before its tree peak); E a one-week stopover (owner: two weeks
  // at most), Vi for the mild coastal weeks, then Sa in its cool, low-pollen months; back in Orlando after 15 Apr, out again by 15 Jun; O then N1 (warmest, lowest
  // pollen order); back after 15 Sep; 90 Schengen days on the mainland ending with 14 days at De; home 10–20 Dec.
  {
    id: "AA", label: "Option AA", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-06" },
      { code: "E", from: "02-06", to: "02-13" },
      { code: "Vi", from: "02-13", to: "04-01" },
      { code: "Sa", from: "04-01", to: "05-17" },
      { code: "Orlando", from: "05-17", to: "06-10" },
      { code: "O", from: "06-10", to: "06-30" },
      { code: "N1", from: "07-01", to: "09-16" },
      { code: "Orlando", from: "09-16", to: "09-20" },
      { code: "Bi", from: "09-20", to: "10-18" },
      { code: "Se", from: "10-18", to: "11-15" },
      { code: "Po1", from: "11-15", to: "12-04" },
      { code: "De", from: "12-04", to: "12-18" },
      { code: "Orlando", from: "12-18", to: "12-31" },
    ],
  },
  // A (owner, 2026-12-06): O 30 Aug – 26 Sep and Orlando from 26 Sep replace Bu + Sa (fewer high pollen days).
  {
    id: "A", label: "Option A", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-15" },
      { code: "Orlando", from: "04-15", to: "06-01" },
      { code: "Qu", from: "06-01", to: "08-29" },
      { code: "O", from: "08-30", to: "09-26" },
      { code: "Orlando", from: "09-26", to: "12-31" },
    ],
  },
  {
    id: "B", label: "Option B", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-15" },
      { code: "Orlando", from: "04-15", to: "06-01" },
      { code: "I", from: "06-01", to: "08-29" },
      { code: "Po1", from: "08-30", to: "11-27" },
      { code: "Po2", from: "08-30", to: "11-27" },
      { code: "Orlando", from: "11-28", to: "12-31" },
    ],
  },
  {
    id: "C", label: "Option C", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-04" },
      { code: "Bu", from: "04-05", to: "06-12" },
      { code: "Qu", from: "06-13", to: "09-10" },
      { code: "Sa", from: "09-11", to: "11-07" },
      { code: "Orlando", from: "11-08", to: "12-31" },
    ],
  },
  {
    id: "D", label: "Option D", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-15" },
      { code: "Orlando", from: "04-15", to: "05-15" },
      { code: "O", from: "05-16", to: "07-04" },
      { code: "I", from: "07-05", to: "10-02" },
      { code: "Po1", from: "10-03", to: "11-27" },
      { code: "Po2", from: "10-03", to: "11-27" },
      { code: "Orlando", from: "11-28", to: "12-31" },
    ],
  },
  {
    id: "E", label: "Option E", group: "fav",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-05" },
      { code: "Bu", from: "04-06", to: "06-08" },
      { code: "I", from: "06-09", to: "09-06" },
      { code: "Po1", from: "09-07", to: "10-29" },
      { code: "Po2", from: "09-07", to: "10-29" },
      { code: "Orlando", from: "10-30", to: "12-31" },
    ],
  },
  {
    id: "F", label: "Option F", group: "fav", // moved up to Favorites (owner, 2026-12-05)
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "04-15" },
      { code: "Orlando", from: "04-15", to: "06-01" },
      { code: "O", from: "06-01", to: "07-01" },
      { code: "N1", from: "07-02", to: "08-31" },
      { code: "O", from: "09-01", to: "10-27" },
      { code: "N2", from: "10-28", to: "11-14" },
      { code: "Orlando", from: "11-15", to: "12-31" },
    ],
  },
  // G (owner, 2026-12-06): Se only in February; Bu Mar–May; I from 1 Jun (fewer high pollen days).
  {
    id: "G", label: "Option G", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "Se", from: "02-01", to: "03-01" },
      { code: "Bu", from: "03-01", to: "05-31" },
      { code: "I", from: "06-01", to: "07-30" },
      { code: "Po1", from: "07-31", to: "10-28" },
      { code: "Po2", from: "07-31", to: "10-28" },
      { code: "Orlando", from: "10-29", to: "12-31" },
    ],
  },
  // H (owner, 2026-12-06): Se only in February; B Mar–May; Po2 1 Jun – 29 Aug (90 Schengen days); Al; De in December.
  {
    id: "H", label: "Option H", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "Se", from: "02-01", to: "03-01" },
      { code: "B", from: "03-01", to: "05-31" },
      { code: "Po2", from: "06-01", to: "08-29" },
      { code: "Al", from: "08-30", to: "11-30" },
      { code: "De", from: "12-01", to: "12-31" },
    ],
  },
  // J (owner, 2026-12-06): Ca 15 Mar – 14 May in place of Se.
  {
    id: "J", label: "Option J", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "03-14" },
      { code: "Ca", from: "03-15", to: "05-14" },
      { code: "Po2", from: "05-15", to: "05-31" },
      { code: "I", from: "06-01", to: "08-29" },
      { code: "Al", from: "09-02", to: "10-31" },
      { code: "Orlando", from: "11-01", to: "12-31" },
    ],
  },
  // K, L, M (owner, 2026-12-03): G, H and J with the spring stop Se replaced by Ma; same dates.
  {
    id: "K", label: "Option K", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "Ma", from: "02-01", to: "05-01" },
      { code: "Orlando", from: "05-02", to: "05-31" },
      { code: "I", from: "06-01", to: "07-30" },
      { code: "Po1", from: "07-31", to: "10-28" },
      { code: "Po2", from: "07-31", to: "10-28" },
      { code: "Orlando", from: "10-29", to: "12-31" },
    ],
  },
  {
    id: "L", label: "Option L", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "Ma", from: "02-01", to: "05-01" },
      { code: "Orlando", from: "05-02", to: "05-31" },
      { code: "I", from: "06-01", to: "07-30" },
      { code: "Po2", from: "08-01", to: "08-31" },
      { code: "Al", from: "09-02", to: "11-30" },
      { code: "Orlando", from: "12-01", to: "12-31" },
    ],
  },
  {
    id: "M", label: "Option M", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "B", from: "02-01", to: "03-14" },
      { code: "Ma", from: "03-15", to: "05-14" },
      { code: "Po2", from: "05-15", to: "05-31" },
      { code: "I", from: "06-01", to: "08-29" },
      { code: "Al", from: "09-02", to: "10-31" },
      { code: "Orlando", from: "11-01", to: "12-31" },
    ],
  },
  // N (owner, 2026-12-06, overhaul): based on the new Q. B and Ma side by side 5 Feb – 5 Apr
  // (only Ma is costed), Bu, Orlando, O, Ta, Gd, Po2, N2, Orlando. Schengen: Ma 60 days; Ta–Po2 87.
  {
    id: "N", label: "Option N", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-05" },
      { code: "Ma", from: "02-05", to: "04-05" },
      { code: "B", from: "02-05", to: "04-05", displayOnly: true },
      { code: "Bu", from: "04-05", to: "05-15" },
      { code: "Orlando", from: "05-15", to: "06-15" },
      { code: "O", from: "06-15", to: "08-03" },
      { code: "Ta", from: "08-03", to: "08-31" },
      { code: "Gd", from: "08-31", to: "09-29" },
      { code: "Po2", from: "09-29", to: "10-28" },
      { code: "N2", from: "10-28", to: "11-14" },
      { code: "Orlando", from: "11-14", to: "12-31" },
    ],
  },
  // P (owner, 2026-12-06): Orlando to 6 Feb, B, Po1 3 Mar – 1 Apr, Ma 1 Apr – 1 May, Po2 1–31 May
  // (Schengen 3 Mar – 31 May = exactly 90 days), I in June, Sc July, En to 29 Aug, then Ta, Ri, Gd
  // from 30 Aug (the first day the rolling 90/180 rule allows after 31 May), Orlando from 31 Oct.
  // Letter O is skipped because O is a location code.
  {
    id: "P", label: "Option P", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-06" },
      { code: "B", from: "02-06", to: "03-02" },
      { code: "Po1", from: "03-03", to: "04-01" },
      { code: "Ma", from: "04-01", to: "05-01" },
      { code: "Po2", from: "05-01", to: "05-31" },
      { code: "I", from: "06-01", to: "06-30" },
      { code: "Sc", from: "07-01", to: "07-31" },
      { code: "En", from: "08-01", to: "08-29" },
      { code: "Ta", from: "08-30", to: "09-19" },
      { code: "Ri", from: "09-20", to: "10-10" },
      { code: "Gd", from: "10-11", to: "10-30" },
      { code: "Orlando", from: "10-31", to: "12-31" },
    ],
  },
  // Q (owner, 2026-12-06): Ca in place of the Baltic spring (Schengen 1 Feb – 1 May = 90 days),
  // Orlando in May, Bu to 1 Aug, O in August, Po1 + Po2 1 Sep – 28 Oct, N2, Orlando.
  {
    id: "Q", label: "Option Q", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-01" },
      { code: "Ca", from: "02-01", to: "05-01" },
      { code: "Orlando", from: "05-02", to: "05-31" },
      { code: "Bu", from: "06-01", to: "08-01" },
      { code: "O", from: "08-01", to: "09-01" },
      { code: "Po1", from: "09-01", to: "10-28" },
      { code: "Po2", from: "09-01", to: "10-28" },
      { code: "N2", from: "10-28", to: "11-14" },
      { code: "Orlando", from: "11-14", to: "12-31" },
    ],
  },
  // R (owner, 2026-12-06): like N. Orlando, B 7 Feb – 15 Apr, Orlando, O 15 Jun – 17 Sep, Bi, Po1 + Po2,
  // De, Orlando from 15 Dec. Overlays (shown, not costed): Ma 15 Mar – 15 May, St beside Bi.
  // Bi starts 17 Sep so Bi → De is exactly 90 Schengen days.
  {
    id: "R", label: "Option R", group: "more",
    stops: [
      { code: "Orlando", from: "01-01", to: "02-07" },
      { code: "B", from: "02-07", to: "04-15" },
      { code: "Ma", from: "03-15", to: "05-15", displayOnly: true },
      { code: "Orlando", from: "04-15", to: "06-15" },
      { code: "O", from: "06-15", to: "09-17" },
      { code: "Bi", from: "09-17", to: "10-15" },
      { code: "St", from: "09-17", to: "10-15", displayOnly: true },
      { code: "Po1", from: "10-15", to: "11-15" },
      { code: "Po2", from: "10-15", to: "11-15" },
      { code: "De", from: "11-15", to: "12-15" },
      { code: "Orlando", from: "12-15", to: "12-31" },
    ],
  },
];

export const trailKey = (i: number, which: "hi" | "lo") => `t_${i}_${which}`;
const fmtMD = (md: string) => new Date(Date.UTC(2027, +md.slice(0, 2) - 1, +md.slice(3, 5))).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const stopRange = (s: TrailStop) => `${fmtMD(s.from)} – ${fmtMD(s.to)}`;

/** The [high, low] table for a trail stop: a location's normals, or a reunion city's. */
export function stopNormals(code: TrailStopCode, places: WeatherPlace[], cityNormals: Record<string, [number, number][]>) {
  return cityNormals[code] ?? places.find((p) => p.code === code)?.normals ?? null;
}

/** Adds one high/low series per trail stop, drawn only over that stop's days. */
export function addTrailToChart(
  points: ChartPoint[], trail: Trail | null, places: WeatherPlace[], cityNormals: Record<string, [number, number][]>,
  stepDays = 7,
): ChartPoint[] {
  if (!trail) return points;
  const rows = new Map<number, Record<string, number>>();
  for (const p of points) rows.set(p.t, { ...(p as unknown as Record<string, number>) });
  const ensure = (t: number) => rows.get(t) ?? (rows.set(t, { t }), rows.get(t)!);
  const spans = trail.stops.map((s) => [toDay(`2027-${s.from}`), toDay(`2027-${s.to}`)] as [number, number]);
  for (const [a, b] of spans) { for (let t = a; t < b; t += stepDays * DAY_MS) ensure(t); ensure(b); }
  const all = Array.from(rows.values());
  trail.stops.forEach((s, i) => {
    const table = stopNormals(s.code, places, cityNormals);
    if (!table) return;
    const [a, b] = spans[i];
    for (const row of all) {
      if (row.t < a || row.t > b) continue;
      const v = interpolateMonthly(table, dayIso(row.t));
      row[trailKey(i, "hi")] = Math.round(v.high * 10) / 10;
      row[trailKey(i, "lo")] = Math.round(v.low * 10) / 10;
    }
  });
  return all.sort((x, y) => x.t - y.t) as unknown as ChartPoint[];
}

/** Average high/low over each stop's days, for the table under the chart. */
export function trailRows(trail: Trail, places: WeatherPlace[], cityNormals: Record<string, [number, number][]>) {
  return trail.stops.map((s) => {
    const table = stopNormals(s.code, places, cityNormals);
    let hi = 0, lo = 0, n = 0;
    if (table) {
      for (let t = toDay(`2027-${s.from}`); t <= toDay(`2027-${s.to}`); t += DAY_MS) {
        const v = interpolateMonthly(table, dayIso(t));
        hi += v.high; lo += v.low; n++;
      }
    }
    return { code: s.code, range: stopRange(s), high: n ? Math.round(hi / n) : null, low: n ? Math.round(lo / n) : null };
  });
}

/* ------------------------------------------------------------------------ */
/* Trail cost estimates (owner, 2026-11-23). The numbers come only from      */
/* weather_trail_costs(pin) after the Maintenance PIN; nothing is stored     */
/* here. Orlando lodging is $0.                                              */
/* ------------------------------------------------------------------------ */

export interface CostRow { kind: "lodging" | "fare"; code_a: string; code_b: string | null; usd: number }
export const TRAVELERS = 2;
const HOME = "Orlando";

export interface TrailCost {
  travel: number;
  lodging: number;
  total: number;
  /** Per stop: lodging over its days, and the fare(s) to get there (all travelers). */
  stops: { lodging: number; travelIn: number | null }[];
  /** Legs with no fare in the table (counted as $0 in the totals). */
  missing: string[];
}

function trailCostCounted(trail: Trail, rows: CostRow[]): TrailCost {
  const rent = new Map<string, number>();
  const fares = new Map<string, number>();
  for (const r of rows) {
    if (r.kind === "lodging") rent.set(r.code_a, r.usd);
    else if (r.code_b) { fares.set(`${r.code_a}|${r.code_b}`, r.usd); fares.set(`${r.code_b}|${r.code_a}`, r.usd); }
  }
  const missing: string[] = [];
  const fare = (a: string, b: string) => {
    if (a === b) return 0;
    const f = fares.get(`${a}|${b}`);
    if (f == null) { missing.push(`${a}→${b}`); return null; }
    return f * TRAVELERS;
  };

  // Lodging: one unit at a time. On a day covered by several stops (parallel stops,
  // or a hand-over day), the day's rent is the average of those stops' daily rents.
  const spans = trail.stops.map((s) => [toDay(`2027-${s.from}`), toDay(`2027-${s.to}`)] as [number, number]);
  const lodging = trail.stops.map(() => 0);
  const first = Math.min(...spans.map((s) => s[0])), last = Math.max(...spans.map((s) => s[1]));
  for (let t = first; t <= last; t += DAY_MS) {
    const active = spans.map((sp, i) => (t >= sp[0] && t <= sp[1] ? i : -1)).filter((i) => i >= 0);
    if (!active.length) continue;
    for (const i of active) {
      const code = trail.stops[i].code;
      const perDay = code === HOME ? 0 : (rent.get(code) ?? 0) * 12 / 365;
      lodging[i] += perDay / active.length;
    }
  }

  // Travel: one leg into each stop from the stop before it (list order).
  const travelIn: (number | null)[] = trail.stops.map((s, i) => (i === 0 ? 0 : fare(trail.stops[i - 1].code, s.code)));
  const travel = travelIn.reduce<number>((a, b) => a + (b ?? 0), 0);
  const lodgingTotal = lodging.reduce((a, b) => a + b, 0);
  return {
    travel: Math.round(travel),
    lodging: Math.round(lodgingTotal),
    total: Math.round(travel + lodgingTotal),
    stops: trail.stops.map((_, i) => ({ lodging: Math.round(lodging[i]), travelIn: travelIn[i] })),
    missing,
  };
}

export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/* ------------------------------------------------------------------------ */
/* Reported weather (owner, 2026-12-03): actual daily high/low per stop code */
/* from weather_place_actuals(pin). For a 2027 day not yet reported, the     */
/* same calendar day one year earlier is used, and the label says so.        */
/* ------------------------------------------------------------------------ */

export interface ActualRow { code: string; observed_on: string; high_f: number | string | null; low_f: number | string | null }
export type ActualIndex = Map<string, [number, number]>; // `${code}|YYYY-MM-DD` -> [high, low]
export const reportedKey = (i: number, which: "hi" | "lo") => `r_${i}_${which}`;

export function indexActuals(rows: ActualRow[]): ActualIndex {
  const m: ActualIndex = new Map();
  for (const r of rows) {
    if (r.high_f == null || r.low_f == null) continue;
    m.set(`${r.code}|${r.observed_on}`, [Number(r.high_f), Number(r.low_f)]);
  }
  return m;
}

const minusYear = (iso: string) => `${+iso.slice(0, 4) - 1}${iso.slice(4)}`;

/** The reported [high, low] for a stop day, preferring the day itself, else the same date a year earlier. */
export function reportedFor(idx: ActualIndex, code: string, iso: string): { v: [number, number]; year: number } | null {
  const own = idx.get(`${code}|${iso}`);
  if (own) return { v: own, year: +iso.slice(0, 4) };
  const prev = idx.get(`${code}|${minusYear(iso)}`);
  return prev ? { v: prev, year: +iso.slice(0, 4) - 1 } : null;
}

/** Adds one reported high/low series per trail stop (daily), and says which years were used. */
export function addReportedToChart(points: ChartPoint[], trail: Trail | null, idx: ActualIndex) {
  const years = new Set<number>();
  if (!trail) return { points, years };
  const rows = points as unknown as Record<string, number>[];
  trail.stops.forEach((s, i) => {
    const a = toDay(`2027-${s.from}`), b = toDay(`2027-${s.to}`);
    for (const row of rows) {
      if (row.t < a || row.t > b) continue;
      const r = reportedFor(idx, s.code, dayIso(row.t));
      if (!r) continue;
      row[reportedKey(i, "hi")] = r.v[0];
      row[reportedKey(i, "lo")] = r.v[1];
      years.add(r.year);
    }
  });
  return { points, years };
}

/** Per stop: how far the reported days ran above (+) or below (−) the estimate, on average. */
export function reportedSummary(trail: Trail, idx: ActualIndex, places: WeatherPlace[], cityNormals: Record<string, [number, number][]>) {
  return trail.stops.map((s) => {
    const table = stopNormals(s.code, places, cityNormals);
    let dh = 0, dl = 0, hi = 0, lo = 0, n = 0;
    for (let t = toDay(`2027-${s.from}`); t <= toDay(`2027-${s.to}`); t += DAY_MS) {
      const r = reportedFor(idx, s.code, dayIso(t));
      if (!r) continue;
      hi += r.v[0]; lo += r.v[1]; n++;
      if (table) { const e = interpolateMonthly(table, dayIso(t)); dh += r.v[0] - e.high; dl += r.v[1] - e.low; }
    }
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return n
      ? { code: s.code, days: n, high: Math.round(hi / n), low: Math.round(lo / n), diffHigh: table ? r1(dh / n) : null, diffLow: table ? r1(dl / n) : null }
      : { code: s.code, days: 0, high: null, low: null, diffHigh: null, diffLow: null };
  });
}

/** Reported series per checked location (owner, 2026-12-11): one key pair per code. */
export const placeReportedKey = (code: string, which: "hi" | "lo") => `rp_${code}_${which}`;

/** Adds each visible location's reported high/low (that day, else the same date a year earlier) inside its windows. */
export function addPlaceReportedToChart(points: ChartPoint[], visible: ReturnType<typeof visiblePlaces>, idx: ActualIndex) {
  const years = new Set<number>();
  const rows = points as unknown as Record<string, number>[];
  for (const { place, windows } of visible) {
    for (const row of rows) {
      if (!windows.some(([a, b]) => row.t >= a && row.t <= b)) continue;
      const r = reportedFor(idx, place.code, dayIso(row.t));
      if (!r) continue;
      row[placeReportedKey(place.code, "hi")] = r.v[0];
      row[placeReportedKey(place.code, "lo")] = r.v[1];
      years.add(r.year);
    }
  }
  return { points, years };
}

/** Per checked location: reported days and how far they ran above (+) or below (−) the estimate. */
export function placeReportedSummary(visible: ReturnType<typeof visiblePlaces>, idx: ActualIndex) {
  return visible.map(({ place, windows }) => {
    let dh = 0, dl = 0, n = 0;
    for (const [a, b] of windows) {
      for (let t = a; t <= b; t += DAY_MS) {
        const r = reportedFor(idx, place.code, dayIso(t));
        if (!r) continue;
        const e = interpolateMonthly(place.normals, dayIso(t));
        dh += r.v[0] - e.high; dl += r.v[1] - e.low; n++;
      }
    }
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return { code: place.code, days: n, diffHigh: n ? r1(dh / n) : null, diffLow: n ? r1(dl / n) : null };
  });
}

export const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(1)}°`;

/* ------------------------------------------------------------------------ */
/* Seasonal caution band for #X ("Companion #X", owner 2026-12-03/12-11).   */
/* per stop code and month (or a code's own date windows) come only from    */
/* trail_caution(pin). Generic place/season caution; nothing about anyone.  */
/* ------------------------------------------------------------------------ */

export type CautionLevel = 0 | 0.5 | 1 | 1.5 | 2;
export interface CautionData {
  months: { code: string; month: number; level: number; causes: string[] }[];
  dates: { code: string; from: string; to: string; level: number; causes: string[] }[];
  places: { code: string; indoor: string[]; thin: boolean }[];
}
export const CAUTION_LABEL: Record<CautionLevel, string> = { 0: "Low", 0.5: "Mild", 1: "Caution", 1.5: "Elevated", 2: "High" };
export const CAUTION_LEVELS: CautionLevel[] = [0, 0.5, 1, 1.5, 2];

export interface CautionDay { level: CautionLevel; causes: string[]; codes: string[]; indoor: string[]; thin: boolean }

/** Level for one stop code on a 2027 "YYYY-MM-DD" day: its own date windows first, else its month. */
export function cautionFor(data: CautionData, code: string, iso: string): { level: CautionLevel; causes: string[] } | null {
  const md = iso.slice(5);
  const win = data.dates.find((d) => d.code === code && d.from <= md && md <= d.to);
  if (win) return { level: win.level as CautionLevel, causes: win.causes };
  const m = data.months.find((r) => r.code === code && r.month === +iso.slice(5, 7));
  return m ? { level: m.level as CautionLevel, causes: m.causes } : null;
}

/** The trail's caution for a day: the highest level among the stops that day (causes from those stops). */
export function cautionDay(data: CautionData, trail: Trail, t: number): CautionDay | null {
  const iso = dayIso(t);
  const md = iso.slice(5);
  const active = trail.stops.filter((s) => s.from <= md && md <= s.to);
  let best: CautionDay | null = null;
  for (const s of active) {
    const c = cautionFor(data, s.code, iso);
    if (!c) continue;
    const place = data.places.find((p) => p.code === s.code);
    if (!best || c.level > best.level) best = { level: c.level, causes: [...c.causes], codes: [s.code], indoor: [...(place?.indoor ?? [])], thin: !!place?.thin };
    else if (c.level === best.level) {
      best.codes.push(s.code);
      for (const x of c.causes) if (!best.causes.includes(x)) best.causes.push(x);
      for (const x of place?.indoor ?? []) if (!best.indoor.includes(x)) best.indoor.push(x);
      best.thin = best.thin || !!place?.thin;
    }
  }
  return best;
}

/** Runs of equal level (and causes) across the year, for the band under the chart. */
export function cautionRuns(data: CautionData, trail: Trail) {
  const runs: { from: number; to: number; level: CautionLevel; causes: string[]; thin: boolean }[] = [];
  for (let t = toDay("2027-01-01"); t <= toDay("2027-12-31"); t += DAY_MS) {
    const c = cautionDay(data, trail, t);
    if (!c) continue;
    const last = runs[runs.length - 1];
    const same = last && last.to === t - DAY_MS && last.level === c.level && last.causes.join() === c.causes.join() && last.thin === c.thin;
    if (same) last.to = t;
    else runs.push({ from: t, to: t, level: c.level, causes: c.causes, thin: c.thin });
  }
  return runs;
}

/** A code's level for a month (1–12): the highest level on any day of that month, with its causes. */
export function cautionMonth(data: CautionData, code: string, month: number): { level: CautionLevel; causes: string[] } | null {
  let best: { level: CautionLevel; causes: string[] } | null = null;
  for (let t = toDay(`2027-${String(month).padStart(2, "0")}-01`); new Date(t).getUTCMonth() === month - 1; t += DAY_MS) {
    const c = cautionFor(data, code, dayIso(t));
    if (!c) continue;
    if (!best || c.level > best.level) best = { level: c.level, causes: [...c.causes] };
    else if (c.level === best.level) for (const x of c.causes) if (!best.causes.includes(x)) best.causes.push(x);
  }
  return best;
}

/** Days per level over the year, for the option list. */
export function cautionScore(data: CautionData, trail: Trail) {
  const n: Record<CautionLevel, number> = { 0: 0, 0.5: 0, 1: 0, 1.5: 0, 2: 0 };
  for (let t = toDay("2027-01-01"); t <= toDay("2027-12-31"); t += DAY_MS) {
    const c = cautionDay(data, trail, t);
    if (c) n[c.level]++;
  }
  return n;
}

/* ------------------------------------------------------------------------ */
/* #5 list sorting (owner, 2026-12-05): by pollen severity or by cost.      */
/* ------------------------------------------------------------------------ */
export type TrailSort = "default" | "pollen" | "cost";
/** One number per option for sorting: high days weigh 3, elevated 2, caution 1, mild 0.25. */
export const pollenWeight = (n: Record<CautionLevel, number>) => n[2] * 3 + n[1.5] * 2 + n[1] + n[0.5] * 0.25;

export function sortTrails(
  trails: Trail[], mode: TrailSort,
  cost: (id: string) => number | null, pollen: (id: string) => number | null,
): Trail[] {
  if (mode === "default") return trails;
  const key = mode === "cost" ? cost : pollen;
  return trails
    .map((t, i) => ({ t, i, k: key(t.id) }))
    .sort((a, b) => (a.k ?? Infinity) - (b.k ?? Infinity) || a.i - b.i)
    .map((x) => x.t);
}

/** Cost of a trail. Display-only stops are left out (no fare in or out, no lodging) and get $0 rows. */
export function trailCost(trail: Trail, rows: CostRow[]): TrailCost {
  const keep = trail.stops.map((s, i) => (s.displayOnly ? -1 : i)).filter((i) => i >= 0);
  const c = trailCostCounted({ ...trail, stops: keep.map((i) => trail.stops[i]) }, rows);
  const stops = trail.stops.map(() => ({ lodging: 0, travelIn: 0 as number | null }));
  keep.forEach((orig, k) => { stops[orig] = c.stops[k]; });
  return { ...c, stops };
}
