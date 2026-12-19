/** Past reunions shown over the 1987 yearbook, and on their own pages (owner, 2026-12-18). */
type Box = [number, number, number, number];

export interface ReunionPerson {
  name: string;
  /** Yearbook page and portrait box; null for a classmate with no senior portrait (shown on Missing Photos). */
  page: number | null;
  yb_box: Box | null;
  /** Where the newer photo sits, in % of the page: the printed portrait's measured edges. */
  box: Box | null;
  /** Newer photo; null = none sent, so their 1987 portrait is used. */
  src: string | null;
  rip: boolean;
}
export type PlacedPerson = ReunionPerson & { page: number; yb_box: Box };

export interface PastReunion {
  code: string;
  label: string;
  year: number;
  /** Stamp on the portraits, its line in the Reunion Watermarks list, and its colour. */
  stamp: string;
  choice: string;
  color: string;
  border: string;
  /** Who the list covers: shown in the menu and on the reunion's page. */
  who: (n: number) => string;
  /** Opens with the 2027 stamps off (owner, 2026-12-18); their buttons still work. */
  hide2027?: boolean;
  /** What a frosted portrait means. */
  frost: string;
  credit: { text: string; title: string; by: string; url: string };
}

/** Newest first. Add later reunions here; their people go in yearbook_reunion_photos under the same code. */
export const PAST_REUNIONS: PastReunion[] = [
  {
    // "photo" on purpose: for the 30th we know who sent a photo, not who was there.
    code: "r2017", label: "30th Reunion", year: 2017, stamp: "30th yr photo", choice: "30th \u2013 Jul 2017", color: "#ffb86b", border: "#d98a35",
    who: (n) => `${n} classmates sent a newer photo`,
    hide2027: true,
    frost: "Frosted: no photo sent for the 30th.",
    credit: { text: "30th Reunion photos from the video", title: "BHS 30th Class of 1987 Reunion HD", by: "Derek Smith", url: "https://www.youtube.com/watch?v=s5gXAHalAzc" },
  },
  {
    code: "r2012", label: "25th Reunion", year: 2012, stamp: "25th Reunion", choice: "25th \u2013 Jul 2012", color: "#e6ebf2", border: "#9aa5b4",
    who: (n) => `${n} classmates on the reunion list`,
    hide2027: true,
    frost: "Frosted: not on the 25th list.",
    credit: { text: "25th Reunion photos from the video", title: "BHS Balboa High School Panama Class of 87 25 Year Reunion", by: "Derek Smith", url: "https://www.youtube.com/watch?v=URzsxYZC_ug" },
  },
];
export const reunionByCode = (code: string | null) => PAST_REUNIONS.find((r) => r.code === code) ?? null;

/** Reunion page link: #/?tab=reunions&r=2012. Defaults to the newest. */
export function reunionCodeFromHash(hash: string): string {
  const y = new URLSearchParams(hash.split("?")[1] ?? "").get("r");
  return reunionByCode(`r${y}`)?.code ?? PAST_REUNIONS[0].code;
}

export const portraitKey = (page: number, box: readonly number[]) => `${page}-${box[0]}-${box[1]}`;

export function peopleByPage(people: ReunionPerson[]): Map<number, PlacedPerson[]> {
  const m = new Map<number, PlacedPerson[]>();
  for (const p of people) if (p.page !== null && p.yb_box) m.set(p.page, [...(m.get(p.page) ?? []), p as PlacedPerson]);
  return m;
}

/**
 * RIP on a portrait. In a past reunion's view, a classmate on that reunion's list was with us then, so the RIP
 * waits for a hover or tap (owner, 2026-12-18). Everywhere else it shows straight away.
 */
export function ripMode(isRip: boolean, onList: boolean, reunionOn: boolean): "none" | "shown" | "reveal" {
  if (!isRip) return "none";
  return reunionOn && onList ? "reveal" : "shown";
}

/** Yearbook page scans are 980 × 1268. */
const PAGE_RATIO = 980 / 1268;
/** CSS that shows just one portrait out of a page scan, filling its frame. */
export function portraitCrop(src: string, box: Box) {
  const [l, t, w, h] = box;
  return {
    backgroundImage: `url("${src}")`, backgroundRepeat: "no-repeat",
    backgroundSize: `${(10000 / w).toFixed(2)}% ${(10000 / h).toFixed(2)}%`,
    backgroundPosition: `${((l / (100 - w)) * 100).toFixed(2)}% ${((t / (100 - h)) * 100).toFixed(2)}%`,
    aspectRatio: String(((w / h) * PAGE_RATIO).toFixed(4)),
  };
}
const key = (n: string) => n.trim().toLowerCase();
/**
 * Missing Photos: classmates on a reunion's list with no senior portrait get that reunion's stamp, and their
 * reunion photo when the page has none. Anyone not on the page yet is added.
 */
export function withReunionPeople<T extends { id: string; display_name: string; url: string | null }>(
  rows: T[], lists: { stamp: string; color: string; people: ReunionPerson[] }[], make: (id: string, name: string, url: string | null) => T,
): (T & { reunionStamps: { text: string; color: string }[] })[] {
  const out = rows.map((r) => ({ ...r, reunionStamps: [] as { text: string; color: string }[] }));
  for (const l of lists) for (const p of l.people) {
    if (p.page !== null) continue;
    let row = out.find((r) => key(r.display_name) === key(p.name));
    if (!row) { row = { ...make(`reunion-${key(p.name)}`, p.name, p.src), reunionStamps: [] }; out.push(row); }
    if (!row.url) row.url = p.src;
    row.reunionStamps.push({ text: l.stamp, color: l.color });
  }
  return out.sort((a, b) => a.display_name.localeCompare(b.display_name));
}
