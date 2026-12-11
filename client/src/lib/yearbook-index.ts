/**
 * Dictionary-style thumb index for the senior portraits (owner, 2026-12-11).
 * The portraits run alphabetically by last name on viewer pages 9–32 (page 33 holds four late additions).
 * Worked out once from the yearbook name list (read-only, 2026-12-11): only letters and page numbers here, no names.
 */

/** First page where a last name starts with each letter; null = no classmate with that letter. */
export const LETTER_FIRST_PAGE: Record<string, number | null> = {
  A: 9, B: 10, C: 12, D: 14, E: 15, F: 15, G: 16, H: 17, I: 19, J: 19, K: 20, L: 21, M: 22,
  N: 24, O: 24, P: 25, Q: 26, R: 26, S: 27, T: 30, U: null, V: 31, W: 31, X: null, Y: 32, Z: null,
};
export const LEFT_LETTERS = "ABCDEFGHIJKLM".split("");
export const RIGHT_LETTERS = "NOPQRSTUVWXYZ".split("");

/** Guide letters per page, like a dictionary's guide words: first two letters of the first and last last name. */
export const PAGE_GUIDE: Record<number, [string, string]> = {
  9: ["AC", "AN"], 10: ["AN", "BA"], 11: ["BE", "BR"], 12: ["BR", "CL"], 13: ["CL", "CR"], 14: ["CU", "DU"],
  15: ["DU", "FA"], 16: ["FA", "GE"], 17: ["GI", "HA"], 18: ["HA", "HO"], 19: ["HO", "JO"], 20: ["JO", "KO"],
  21: ["KR", "LO"], 22: ["LO", "MC"], 23: ["MC", "MO"], 24: ["MO", "OR"], 25: ["OS", "PI"], 26: ["PL", "RI"],
  27: ["RI", "SA"], 28: ["SA", "SM"], 29: ["SM", "ST"], 30: ["ST", "TE"], 31: ["TH", "WE"], 32: ["WH", "YE"],
};

/**
 * Viewer page numbers on screen. `index` is the flipbook's current page index (0-based).
 * Single-page view: that page. Two-page spreads (cover shown alone): the left page has an odd index.
 */
export function visiblePages(index: number, singlePage: boolean, total: number): number[] {
  if (singlePage || index <= 0) return [index + 1];
  const left = index % 2 === 1 ? index : index - 1;
  return [left + 1, left + 2].filter((p) => p >= 1 && p <= total);
}

/** Guide letters for what's on screen: left = first name on the left-most page, right = last name on the right-most page. */
export function guideFor(pages: number[]): { left: string; right: string } | null {
  const g = pages.map((p) => PAGE_GUIDE[p]).filter((x): x is [string, string] => !!x);
  if (g.length === 0) return null;
  return { left: g[0][0], right: g[g.length - 1][1] };
}

/** Letters whose names are on screen (to light up their tabs). */
export function lettersOnScreen(pages: number[]): Set<string> {
  const s = new Set<string>();
  for (const p of pages) {
    const g = PAGE_GUIDE[p];
    if (!g) continue;
    const a = g[0].charCodeAt(0), b = g[1].charCodeAt(0);
    for (let c = a; c <= b; c++) {
      const L = String.fromCharCode(c);
      const first = LETTER_FIRST_PAGE[L];
      if (first != null && first <= p) s.add(L);
    }
  }
  return s;
}
