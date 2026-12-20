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
  /** Stamp for someone who was there but sent no newer photo, when `stamp` is about the photo (the 30th). */
  stampNoPhoto?: string;
  /** Count only the newer photos in `who`, not everyone on the list. */
  countPhotos?: boolean;
  /** Who the list covers: shown in the menu and on the reunion's page. */
  who: (n: number) => string;
  /** Opens with the 2027 stamps off (owner, 2026-12-18); their buttons still work. */
  hide2027?: boolean;
  /** What a frosted portrait means. */
  frost: string;
  /** Where the photos came from; the 35th's came straight from the owner. */
  credit?: ReunionCredit;
}
export interface ReunionCredit { text: string; title: string; by: string; url: string }

/** Newest first. Add later reunions here; their people go in yearbook_reunion_photos under the same code. */
export const PAST_REUNIONS: PastReunion[] = [
  {
    // Photos cut from the class photo. "named in" on purpose: one face is still unidentified, and not everyone there may be in it.
    code: "r2022", label: "35th Reunion", year: 2022, stamp: "35th Reunion", choice: "35th \u2013 2022", color: "#ff9ecb", border: "#d1608f",
    who: (n) => `${n} classmates named in the class photo`,
    hide2027: true,
    frost: "Frosted: not named in the 35th class photo.",
  },
  {
    // "photo" on purpose: the photos were gathered whether or not someone was attending (owner, 2026-12-19), so this is not attendance.
    code: "r2017", label: "30th Reunion", year: 2017, stamp: "30th yr photo", choice: "30th \u2013 Jul 2017", color: "#ffb86b", border: "#d98a35",
    who: (n) => `Updated ${n} classmate photos`,
    // Classmates named in the class photo with no updated photo are on the list too (owner, 2026-12-19).
    stampNoPhoto: "30th Reunion", countPhotos: true,
    hide2027: true,
    frost: "Frosted: no updated photo for the 30th.",
    credit: { text: "30th Reunion photos from the video", title: "BHS 30th Class of 1987 Reunion HD", by: "Derek Smith", url: "https://www.youtube.com/watch?v=s5gXAHalAzc" },
  },
  {
    code: "r2012", label: "25th Reunion", year: 2012, stamp: "25th Reunion", choice: "25th \u2013 Jul 2012", color: "#e6ebf2", border: "#9aa5b4",
    who: (n) => `${n} classmates on the reunion list`,
    hide2027: true,
    frost: "Frosted: not on the 25th list.",
    credit: { text: "25th Reunion photos from the video", title: "BHS Balboa High School Panama Class of 87 25 Year Reunion", by: "Derek Smith", url: "https://www.youtube.com/watch?v=URzsxYZC_ug" },
  },
  {
    // The 1987 portraits stay, except the ten in the small group photo.
    code: "r2007", label: "20th Reunion", year: 2007, stamp: "20th Reunion", choice: "20th \u2013 2007", color: "#b7f07a", border: "#6fae2e",
    who: (n) => `${n} classmates we know were there`,
    hide2027: true,
    frost: "Frosted: not on our 20th list yet (some faces in the class photo are still unidentified).",
    credit: { text: "20th Reunion class photo from the video", title: "BHS 30th Class of 1987 Reunion HD", by: "Derek Smith", url: "https://www.youtube.com/watch?v=s5gXAHalAzc" },
  },
];
/** Opens first when a link names no year. */
export const DEFAULT_REUNION_PAGE = "r2017";
/** The two reunion videos, linked at the bottom of the Reunions menu (owner, 2026-12-19). */
export const REUNION_VIDEOS = ["r2017", "r2012"].flatMap((code) => {
  const r = PAST_REUNIONS.find((x) => x.code === code);
  return r?.credit ? [{ code, label: `${r.label} (${r.year})`, url: r.credit.url }] : [];
});
/** Button on the portrait pages of a reunion's view: straight to its class photo and people. */
export const reunionLinkLabel = (r: { label: string }) => `${r.label}: class photo & everyone on one page`;
export const reunionByCode = (code: string | null) => PAST_REUNIONS.find((r) => r.code === code) ?? null;

/** Class photo per reunion, newest first (owner, 2026-12-18). Files live in the "reunion-photos" storage, not in this repo. */
export interface GroupPhoto {
  code: string;
  label: string;
  year: number;
  path: string;
  width: number;
  height: number;
  alt: string;
  /** Other photos from the same reunion, shown below the class photo. */
  more?: { path: string; width: number; height: number; alt: string; caption: string }[];
  /** Taken from Derek's 30th Reunion video. */
  fromVideo?: boolean;
}
export const GROUP_PHOTOS: GroupPhoto[] = [
  { code: "r2022", label: "35th Reunion", year: 2022, path: "groups/2022-7ee9731d1320c72b.jpg", width: 1600, height: 804, alt: "Classmates at the 35th Reunion" },
  { code: "r2017", label: "30th Reunion", year: 2017, path: "groups/2017-63c0b548c083f6cb.jpg", width: 1600, height: 1035, alt: "Classmates at the 30th Reunion, seen from above" },
  { code: "r2012", label: "25th Reunion", year: 2012, path: "groups/2012-db91fb2921cbfcad.jpg", width: 1600, height: 688, alt: "Classmates at the 25th Reunion" },
  { code: "r2007", label: "20th Reunion", year: 2007, path: "groups/2007-5390b4402abd0ccf.jpg", width: 1056, height: 668, alt: "Classmates at the 20th Reunion", fromVideo: true,
    more: [{ path: "groups/2007-56ce3efc62deb478.jpg", width: 1600, height: 1052, alt: "A small group of classmates at the 20th Reunion", caption: "A small group at the 20th" }] },
  { code: "r1997", label: "10th Reunion", year: 1997, path: "groups/1997-545486eb6a8ab2b3.jpg", width: 1056, height: 694, alt: "Classmates at the 10th Reunion, seen from above", fromVideo: true },
  { code: "r1987", label: "Senior year", year: 1987, path: "groups/1987-320d9664a4d929e1.jpg", width: 1600, height: 959, alt: "The Class of 1987 together on the steps, senior year" },
];
export const groupPhotoByCode = (code: string) => GROUP_PHOTOS.find((g) => g.code === code) ?? null;

/** Reunion page link: #/?tab=reunions&r=2012. Any year with a class photo or a list of people; otherwise the 30th. */
export function reunionCodeFromHash(hash: string): string {
  const y = new URLSearchParams(hash.split("?")[1] ?? "").get("r");
  return reunionByCode(`r${y}`)?.code ?? groupPhotoByCode(`r${y}`)?.code ?? DEFAULT_REUNION_PAGE;
}

/** Footnote on a reunion's page: its own credit, or the 30th video for a class photo taken from it. */
export function pageCredit(g: GroupPhoto): ReunionCredit | null {
  const own = reunionByCode(g.code)?.credit;
  if (own) return own;
  const video = reunionByCode("r2017")?.credit;
  return g.fromVideo && video ? { ...video, text: "Class photo from the video" } : null;
}

/** "Updated 150 classmate photos", "40 classmates we know were there"… */
export const whoLine = (r: PastReunion, people: ReunionPerson[]) => r.who(r.countPhotos ? people.filter((p) => p.src).length : people.length);
/** The stamp for one person on a reunion's list. */
export const stampText = (r: { stamp: string; stampNoPhoto?: string }, p: ReunionPerson) => (p.src ? r.stamp : r.stampNoPhoto ?? r.stamp);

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

/** Someone with no senior portrait and no photo for this reunion: their picture from Missing Photos, by name (there it can be one from another reunion). */
export function missingPhotoUrl(p: ReunionPerson, missing: { display_name: string; url: string | null }[] | null | undefined): string | null {
  if (p.src || p.page !== null) return null;
  const n = p.name.trim().toLowerCase();
  return missing?.find((m) => m.display_name.trim().toLowerCase() === n)?.url ?? null;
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
  rows: T[], lists: { stamp: string; stampNoPhoto?: string; color: string; people: ReunionPerson[] }[], make: (id: string, name: string, url: string | null) => T,
): (T & { reunionStamps: { text: string; color: string }[] })[] {
  const out = rows.map((r) => ({ ...r, reunionStamps: [] as { text: string; color: string }[] }));
  for (const l of lists) for (const p of l.people) {
    if (p.page !== null) continue;
    let row = out.find((r) => key(r.display_name) === key(p.name));
    if (!row) { row = { ...make(`reunion-${key(p.name)}`, p.name, p.src), reunionStamps: [] }; out.push(row); }
    if (!row.url) row.url = p.src;
    row.reunionStamps.push({ text: stampText(l, p), color: l.color });
  }
  return out.sort((a, b) => a.display_name.localeCompare(b.display_name));
}
