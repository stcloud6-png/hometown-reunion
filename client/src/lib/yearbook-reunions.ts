/** Past reunions whose submitted photos can be shown over the 1987 portraits (owner, 2026-12-18). */
export interface YearbookReunionPhoto {
  page: number;
  /** The portrait's box in yearbook_names: matches the stamps, frames and Contact buttons. */
  yb_box: [number, number, number, number];
  /** Where the photo sits, in % of the page: the printed portrait's measured edges. */
  box: [number, number, number, number];
  /** Full image address. */
  src: string;
}

export interface PastReunion {
  code: string;
  /** Menu text and header text. */
  label: string;
  year: number;
  /** Stamp on each submitted photo. It says "photo" on purpose: sending one doesn't prove the classmate was there. */
  stamp: string;
  credit: { text: string; title: string; by: string; url: string };
}

/** Add later reunions here; their photos go in yearbook_reunion_photos under the same code. */
export const PAST_REUNIONS: PastReunion[] = [
  {
    code: "r2017", label: "30th Reunion", year: 2017, stamp: "30th yr photo",
    credit: {
      text: "30th Reunion photos from the video", title: "BHS 30th Class of 1987 Reunion HD",
      by: "Derek Smith and Ralph Furlong", url: "https://www.youtube.com/watch?v=s5gXAHalAzc",
    },
  },
];

export const portraitKey = (page: number, box: readonly number[]) => `${page}-${box[0]}-${box[1]}`;

export function photosByPage(photos: YearbookReunionPhoto[]): Map<number, YearbookReunionPhoto[]> {
  const m = new Map<number, YearbookReunionPhoto[]>();
  for (const p of photos) m.set(p.page, [...(m.get(p.page) ?? []), p]);
  return m;
}

/**
 * RIP on a portrait. In a past reunion's view, a classmate who sent a photo was alive then, so the RIP waits
 * for a hover or tap (owner, 2026-12-18). Everywhere else it shows straight away.
 */
export function ripMode(isRip: boolean, hasReunionPhoto: boolean, reunionOn: boolean): "none" | "shown" | "reveal" {
  if (!isRip) return "none";
  return reunionOn && hasReunionPhoto ? "reveal" : "shown";
}
