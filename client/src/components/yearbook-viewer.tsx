import { useEffect, useMemo, useRef, useState, forwardRef } from "react";
import HTMLFlipBook from "react-pageflip";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, BookOpen, Check, ChevronDown, ExternalLink, History, PlayCircle, Search, SlidersHorizontal, Stamp, Users, ZoomIn } from "lucide-react";
import { YearbookMagnifier } from "@/components/yearbook-magnifier";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MissingPhotosDialog, watermarkText } from "@/components/missing-photos";
import { MemorialDialog } from "@/components/memorial";
import { cn } from "@/lib/utils";
import { LEFT_LETTERS, LETTER_FIRST_PAGE, RIGHT_LETTERS, guideFor, lettersOnScreen, visiblePages } from "@/lib/yearbook-index";
import { ReunionPageDialog } from "@/components/reunion-page";
import { reunionLinkLabel, stampText, whoLine, withReunionPeople, DEFAULT_REUNION_PAGE, GROUP_PHOTOS, PAST_REUNIONS, REUNION_VIDEOS, peopleByPage, portraitKey, reunionByCode, ripMode, type PlacedPerson, type ReunionPerson } from "@/lib/yearbook-reunions";
import type { MissingPhoto, MyMissingPhoto, YearbookOverlay, YearbookSearchHit } from "@/lib/use-reunion-data";

/** Border colour per category (Honor Graduates + teams from the sports pages). */
/** Fixed colours (owner, 2026-11-19). */
export const BORDER_COLORS: Record<string, string> = {
  Title: "#8e24aa",                      // purple
  Honor: "#f2c200",                      // yellow
  "Biological Honor Society": "#1b5e20", // dark green
  "Computer Club": "#111111",            // black
  "Other Sports": "#0aa3a3",             // teal: Tennis, Swimming, Track
};
/** Team sports (Football, Basketball, Cheerleading, Baseball) take the team's colour. */
export const TEAM_COLORS: Record<string, string> = {
  Cougars: "#7b4a2a",  // brown
  Red: "#d32f2f",      // red ("Red Machine")
  Devils: "#22c55e",   // bright green
  Bulldogs: "#7cc4ff", // light blue
};
const TEAM_SPORTS = ["Football", "Cheerleading", "Basketball", "Baseball"];
const OTHER_SPORTS = ["Tennis", "Swimming", "Track"];
/** Button order in the chip row. */
/** Buttons switched on when the yearbook opens. */
const DEFAULT_CATS = ["Title", "Honor", "Football", "Cheerleading"];
/** The Jan 27 watermarks start switched on until 1 Feb 2027, 00:00 Eastern (owner, 2026-11-19). */
const WATERMARKS_ON_UNTIL = Date.parse("2027-02-01T00:00:00-05:00");
/** Jul 2027 stamps (2026-11-29): off when the yearbook opens; Jan + Jul both on = "Both". */
const JUL_COLOR = "#7fe3ff";
const BUTTONS = ["Title", "Honor", "Football", "Cheerleading", "Basketball", "Baseball", "Other Sports", "Biological Honor Society", "Computer Club"];
/** Which button a frame kind belongs to. */
const buttonFor = (kind: string) => (OTHER_SPORTS.includes(kind) ? "Other Sports" : kind);
function colorFor(kind: string, detail: string | null): string {
  if (TEAM_SPORTS.includes(kind)) return (detail && TEAM_COLORS[detail]) || "#666";
  return BORDER_COLORS[buttonFor(kind)] ?? "#666";
}
/** Dark text on light colours (yellow, light blue, bright green), white text otherwise. */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111" : "#fff";
}
const CLUBS = ["Computer Club", "Biological Honor Society"];
/** Box id used to highlight a search result on its page. */
const boxId = (page: number, box: number[]) => `${page}-${box[0]}-${box[1]}`;

/** In-memoriam category (owner, 2026-11-21): shown like the watermark, with its own button. */
const RIP = "RIP";
const CATEGORY_LABEL: Record<string, string> = { Honor: "Honor Graduates", Title: "Class Title Winners" };
/** Short chip text for the compact button row. */
const SHORT_LABEL: Record<string, string> = { Title: "Titles", Honor: "Honor Grads", Cheerleading: "Cheer", "Biological Honor Society": "Bio Honor Soc.", "Computer Club": "Computer", "Other Sports": "Other Sports" };
const slug = (c: string) => c.toLowerCase().replace(/[^a-z]+/g, "-");

/**
 * A category string from the database is "Sport" or "Sport:Team" (e.g. "Football:Cougars"),
 * or "Title:Most Likely To Succeed". The button groups by the part before the colon.
 */
function parseCat(raw: string): { kind: string; detail: string | null } {
  const i = raw.indexOf(":");
  return i < 0 ? { kind: raw, detail: null } : { kind: raw.slice(0, i), detail: raw.slice(i + 1) };
}

/** Label written on the frame line. */
function frameLabel(kind: string, detail: string | null): string {
  if (kind === "Honor") return "HONOR GRAD";
  if (kind === "Title") return detail ?? "Class Title";
  if (kind === "Biological Honor Society") return "Bio Honor Society";
  // Football and cheerleading stand out in capitals (owner, 2026-11-19).
  if (kind === "Football" || kind === "Cheerleading") {
    const k = kind === "Cheerleading" ? "CHEER" : "FOOTBALL"; // short word = bigger letters
    return detail ? `${k} · ${detail.toUpperCase()}` : k;
  }
  return detail ? `${kind} · ${detail}` : kind;
}

/** When several frames are on, the label that shows is: class titles first, then teams, then Honor. */
/** Outside-in order of the nested frames. */
const RING_ORDER = (kind: string) =>
  ({ Honor: 0, Title: 1, Football: 2, Cheerleading: 2, "Computer Club": 3, "Biological Honor Society": 4 } as Record<string, number>)[kind] ?? 5;

/** Show/hide rules for every frame kind, generated so a new category only needs a colour above. */
const FRAME_CSS = BUTTONS
  .map((k) => `.yearbook-stage.show-${slug(k)} .yb-ring-${slug(k)}{display:block}`)
  .join("\n");

const TOTAL_PAGES = 173;

interface YearbookViewerProps {
  /** Open the Missing photos pop-up straight away (direct link bhs87.com/missing-photos). */
  initialMissingOpen?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Public overlay data (watermarks + borders). Optional so the viewer still works without it. */
  fetchOverlays?: () => Promise<YearbookOverlay[]>;
  /** Everyone on a past reunion's list, shown over the 1987 portraits and on its own page (public). */
  fetchReunionPeople?: (code: string) => Promise<ReunionPerson[]>;
  /** Open this reunion's page straight away (bhs87.com/#/?tab=reunions&r=2012). */
  initialReunionPage?: string | null;
  /** Approved photos of classmates with no senior portrait (pop-up). */
  fetchMissingPhotos?: () => Promise<MissingPhoto[]>;
  /** Signed-in classmate with no senior portrait: their upload box on the Missing Photos page. */
  myMissingPhoto?: MyMissingPhoto | null;
  onUploadMissingPhoto?: (file: File) => Promise<void>;
  /** Name search (part of a name) → portrait page + position. */
  searchYearbook?: (q: string) => Promise<YearbookSearchHit[]>;
  /** Bump to load the stamps again (e.g. after an organizer change). */
  reloadKey?: number;
  /** Class Directory (signed-in only): portrait boxes that have contact details, and what to do on tap. */
  contacts?: { page: number; box: [number, number, number, number]; roster_id: string }[];
  onContact?: (rosterId: string) => void;
  /** In Memory page (2026-12-09): signed-in token for organizer edits; null for visitors. */
  memorialOpts?: { stub: boolean; accessToken: string | null };
  /** Open the In Memory page straight away (bhs87.com/#/?tab=in-memory, organizer sign-in prompt). */
  initialMemorialOpen?: boolean;
  /** Open one classmate's memorial page straight away (bhs87.com/#/?tab=in-memory&person=…). */
  initialMemorialKey?: string | null;
}

/**
 * Phone layout: one page at a time and controls in a pop-up. True for narrow screens and for
 * phones turned sideways (touch screen with little height), where two-page spreads don't fit.
 */
const PHONE_QUERY = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)";
function usePhoneLayout(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mql = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return phone;
}

/** The last senior portrait in the book (Lori Nickisher, viewer page 33): the Missing Photos link sits just after it. */
const MISSING_LINK_PAGE = 33;
/** Right edges line up with that portrait, so the buttons never run off the page (owner, 2026-12-19). */
const MISSING_LINK_BOX = { right: 100 - (74.8 + 17.14), top: 12.46 + 18.53 + 4.6 };
/** "In Memory of →" sits just below "Missing photos →" on the same page (owner, 2026-12-09). */
const MEMORIAL_LINK_TOP = MISSING_LINK_BOX.top + 6;
/** Past reunion views (owner, 2026-12-19): a link to that reunion's page, in the blank space under the portraits, on every
 *  senior portrait page. On page 33 that is just below the "Senior Editor: Stacy Collins…" caption. */
const FIRST_PORTRAIT_PAGE = 9;
const REUNION_LINK_TOP = 90;
/** The book opens at 90% of the space so the whole page fits (owner, 2026-12-09); 100% is one tap away. */
const ZOOMS = [80, 90, 100] as const;
/** Phones (owner, 2026-12-11): 100% already fills the width, so the steps go up: 100 / 110 / 120%, opening at 110% (owner chose 110 after seeing 100/110/120).
 *  Above 100% the page is wider than the screen; slide the page sideways to see its edges. */
const PHONE_ZOOMS = [100, 110, 120] as const;
const PHONE_ZOOM_DEFAULT = 110;

/** A single flip-able page — react-pageflip clones this as a forwardRef so the
 * page element itself is what gets the flip transform applied. */
const Page = forwardRef<HTMLDivElement, { pageNumber: number; overlays?: YearbookOverlay[]; people?: PlacedPerson[]; reunionOn?: boolean; reunionLink?: string | null; stamps?: { code: string; text: string; color: string; keys: Set<string>; current: boolean }[]; onMissingPhotos?: () => void; onMemorial?: () => void; contacts?: { box: [number, number, number, number]; roster_id: string }[]; onContact?: (rosterId: string) => void }>(({ pageNumber, overlays, people, reunionOn = false, reunionLink, stamps, onMissingPhotos, onMemorial, contacts, onContact }, ref) => {
  const onList = new Set((people ?? []).map((p) => portraitKey(p.page, p.yb_box)));
  const ripKeys = new Set((overlays ?? []).filter((o) => o.categories.includes(RIP)).map((o) => portraitKey(o.page, o.box)));
  return (
    <div className="yearbook-page flex items-center justify-center bg-[#f4ecd8]" ref={ref}>
      {/* Same aspect as the scans, so overlay boxes (in % of the page) line up. */}
      <div className="relative aspect-[980/1268] h-full max-w-full">
        <img
          src={`${import.meta.env.BASE_URL}yearbook/page-${String(pageNumber).padStart(3, "0")}.jpg`}
          alt={`Yearbook page ${pageNumber}`}
          loading="lazy"
          className="h-full w-full select-none object-contain"
          draggable={false}
          data-yb-scan=""
        />
        {/* Past reunion view: the photo each classmate sent in lies over the 1987 portrait; everyone else keeps theirs. */}
        {reunionOn && people?.map((p) => p.src && p.box && (
          <img key={p.src} src={p.src} alt="" loading="lazy" draggable={false} data-yb-reunion="" data-testid="yearbook-reunion-photo"
            className="absolute select-none object-cover"
            style={{ left: `${p.box[0]}%`, top: `${p.box[1]}%`, width: `${p.box[2]}%`, height: `${p.box[3]}%` }} />
        ))}
        {overlays?.map((o, i) => {
          // Frames nest from the outside in (owner, 2026-11-19): yellow Honor outermost, then purple title,
          // football/cheer team colour, Computer Club, Bio Honor Society, then the other sports.
          const isRip = o.categories.includes(RIP);
          const key = portraitKey(o.page, o.box);
          const listed = onList.has(key);
          const rip = ripMode(isRip, listed, reunionOn);
          const frames = [...(o.honor ? ["Honor"] : []), ...o.categories.filter((c) => c !== RIP)]
            .map((raw) => parseCat(raw))
            .sort((x, y) => RING_ORDER(x.kind) - RING_ORDER(y.kind));
          const labelStyle = (f: { kind: string; detail: string | null }) => ({
            backgroundColor: colorFor(f.kind, f.detail),
            color: textOn(colorFor(f.kind, f.detail)),
            fontSize: `max(5px, min(6.2cqw, ${(112 / Math.max(1, frameLabel(f.kind, f.detail).length)).toFixed(2)}cqw))`,
          });
          const label = (f: { kind: string; detail: string | null }, key: string) => (
            <span key={key} className={`yb-ring yb-ring-${slug(buttonFor(f.kind))} yb-label`}
              style={f.kind === "Cheerleading" ? { ...labelStyle(f), fontWeight: 800, letterSpacing: "0.02em" } : labelStyle(f)} data-testid="yearbook-frame-label">
              {frameLabel(f.kind, f.detail)}
            </span>
          );
          // Where each label goes (owner layout, 2026-11-19):
          //  top edge, top→down: class title, Biological Honor Society, Computer Club;
          //  right edge: Honor Graduate; bottom edge, bottom→up: football/cheerleading, then any other sport,
          //  then the Jan 2027 watermark one row above them. Every switched-on label stays visible.
          const title = frames.filter((f) => f.kind === "Title");
          const clubs = ["Biological Honor Society", "Computer Club"].flatMap((k) => frames.filter((f) => f.kind === k));
          const honor = frames.filter((f) => f.kind === "Honor");
          const fbCheer = frames.filter((f) => f.kind === "Football" || f.kind === "Cheerleading");
          const otherSports = frames.filter((f) => !["Title", "Honor", "Football", "Cheerleading", ...CLUBS].includes(f.kind));
          return (
            <div key={i} data-ybbox={boxId(o.page, o.box)} className="pointer-events-none absolute" style={{ left: `${o.box[0]}%`, top: `${o.box[1]}%`, width: `${o.box[2]}%`, height: `${o.box[3]}%`, containerType: "inline-size" }}>
              {/* Past reunion view: anyone not on that reunion's list is frosted. */}
              {reunionOn && !listed && <div className="yb-frost absolute -inset-x-[1.5%] -inset-y-[1%]" data-testid="yearbook-frost" />}
              {/* One frame per category, inside the photo edge; each shows only while its own button is on. */}
              {frames.map((f, k) => (
                <div key={`r-${k}`} className={`yb-ring yb-ring-${slug(buttonFor(f.kind))} absolute rounded-[1px] border-[3px]`}
                  style={{ inset: `${3 * k}px`, borderColor: colorFor(f.kind, f.detail) }} />
              ))}
              <div className="absolute inset-x-[5%] top-0 flex -translate-y-[35%] flex-col items-stretch gap-[1.5cqw]">
                {[...title, ...clubs].map((f, k) => label(f, `t-${k}`))}
              </div>
              {honor.length > 0 && (
                <span className="yb-ring yb-ring-honor yb-label yb-label-side absolute right-0 top-1/2 translate-x-[30%] -translate-y-1/2"
                  style={{ ...labelStyle(honor[0]), fontSize: "max(5.5px, 5.6cqw)", fontWeight: 800 }} data-testid="yearbook-honor-label">
                  HONOR GRAD
                </span>
              )}
              {/* Bottom stack sits inside the photo so it never covers the classmate's printed name. */}
              <div className="absolute inset-x-[5%] bottom-[3%] flex flex-col-reverse items-stretch gap-[1.5cqw]">
                {/* Two rows are always kept free under the watermark for team labels. */}
                <div className="flex min-h-[17cqw] flex-col-reverse items-stretch gap-[1.5cqw]">
                  {[...fbCheer, ...otherSports].map((f, k) => label(f, `b-${k}`))}
                </div>
                {/* In memoriam: shown in the watermark's place, with its own RIP button (on by default). */}
                {rip === "shown" && (
                  <div className="yb-rip items-center justify-center" data-testid="yearbook-rip-band">
                    <span className="rip-text whitespace-nowrap leading-none"
                      style={{ fontSize: "16cqw" }} data-testid="yearbook-rip">
                      RIP
                    </span>
                  </div>
                )}
                {o.watermark && !isRip && (
                  <div className="yb-wm items-center justify-center" data-testid="yearbook-watermark-band">
                    <span
                      className="whitespace-nowrap font-sans font-bold leading-none text-[#ffd400] [text-shadow:0_0_2px_rgba(0,0,0,.9),0_1px_2px_rgba(0,0,0,.9)]"
                      style={{ fontSize: o.watermark === "2026" ? "9.5cqw" : "8.5cqw" }}
                      data-testid="yearbook-watermark"
                    >
                      {/* Neutral wording on purpose: nothing here says anything about payment.
                          With Jul 2027 also on, "2027 – Soon" gets its month so the two stamps can't be confused. */}
                      <span className="wm-short">{watermarkText(o.watermark)}</span>
                      <span className="wm-long">{o.watermark === "2026" ? "Jan 2027" : `Jan ${watermarkText(o.watermark)}`}</span>
                    </span>
                  </div>
                )}
                {/* Jul 2027 sits one row above Jan 2027 when both are on. */}
                {o.stamps?.jul2027 && !isRip && (
                  <div className="yb-wm-jul items-center justify-center" data-testid="yearbook-watermark-jul-band">
                    <span
                      className="whitespace-nowrap font-sans font-bold leading-none [text-shadow:0_0_2px_rgba(0,0,0,.9),0_1px_2px_rgba(0,0,0,.9)]"
                      style={{ color: JUL_COLOR, fontSize: o.stamps.jul2027 === "Jul 2027" ? "9.5cqw" : "8.5cqw" }}
                      data-testid="yearbook-watermark-jul"
                    >
                      {o.stamps.jul2027}
                    </span>
                  </div>
                )}
                {/* Past reunions. In Memory classmates have the stamp in that reunion's own view: they were with us then. */}
                {stamps?.filter((t) => t.keys.has(key) && (t.current || !isRip)).map((t) => (
                  <div key={t.code} className="yb-wm-past items-center justify-center" data-testid={`yearbook-watermark-${t.code}`}>
                    <span className="whitespace-nowrap font-sans font-bold leading-none [text-shadow:0_0_2px_rgba(0,0,0,.95),0_1px_2px_rgba(0,0,0,.95)]" style={{ color: t.color, fontSize: "9cqw" }}>{t.text}</span>
                  </div>
                ))}
              </div>
              {rip === "reveal" && (
                // The tap is handled on the stage: on phones the flipbook shows a copy of the page, which loses its own handlers.
                <button type="button" className="yb-rip-reveal absolute inset-0 z-10 flex items-center justify-center" data-ybrip={key}
                  aria-label="In memoriam" data-testid="yearbook-rip-reveal">
                  <span className="rip-text whitespace-nowrap leading-none" style={{ fontSize: "26cqw" }}>RIP</span>
                </button>
              )}
            </div>
          );
        })}
        {/* Class Directory (signed-in classmates): a small Contact button on each portrait that has details. */}
        {/* Never on a classmate we have lost (owner, 2026-12-18). */}
        {onContact && contacts?.filter((c) => !ripKeys.has(portraitKey(pageNumber, c.box))).map((c) => (
          <button
            key={c.roster_id}
            type="button"
            className="absolute z-10 flex items-center justify-center rounded-full border border-white/80 bg-[#2d5242]/90 text-white shadow hover:bg-[#2d5242]"
            style={{ left: `calc(${c.box[0]}% + 2px)`, top: `calc(${c.box[1]}% + 2px)`, width: "clamp(14px, 2.4vh, 22px)", height: "clamp(14px, 2.4vh, 22px)" }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onContact(c.roster_id); }}
            title="Contact (Class Directory)"
            aria-label="Contact details"
            data-testid="yearbook-contact"
          >
            <Users className="h-[60%] w-[60%]" />
          </button>
        ))}
        {pageNumber === MISSING_LINK_PAGE && onMissingPhotos && (
          <button
            type="button"
            className="absolute z-10 flex items-center justify-center whitespace-nowrap rounded-sm border border-[#8a6d3b] bg-[#fff8e6]/95 px-[1.2%] py-[0.5%] font-serif text-[clamp(8px,1.6vh,13px)] font-semibold text-[#5b4320] shadow hover:bg-white"
            style={{ right: `${MISSING_LINK_BOX.right}%`, top: `${MISSING_LINK_BOX.top}%` }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onMissingPhotos(); }}
            data-testid="link-missing-photos-page"
          >
            Missing photos &rarr;
          </button>
        )}
        {pageNumber === MISSING_LINK_PAGE && onMemorial && (
          <button
            type="button"
            className="absolute z-10 flex items-center justify-center whitespace-nowrap rounded-sm border border-[#4b4b4b] bg-[#f1ede4]/95 px-[1.2%] py-[0.5%] font-serif text-[clamp(8px,1.6vh,13px)] font-semibold text-[#2f2f2f] shadow hover:bg-white"
            style={{ right: `${MISSING_LINK_BOX.right}%`, top: `${MEMORIAL_LINK_TOP}%` }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onMemorial(); }}
            data-testid="link-memorial-page"
          >
            In Memory of &rarr;
          </button>
        )}
        {reunionLink && pageNumber >= FIRST_PORTRAIT_PAGE && pageNumber <= MISSING_LINK_PAGE && (
          // The tap is handled on the stage, like the RIP reveal: a copied page on phones has no handlers of its own.
          <button
            type="button"
            className="absolute left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-sm border border-[#2d5242] bg-[#f3f8ee]/95 px-[1.6%] py-[0.8%] font-serif text-[clamp(8px,1.6vh,13px)] font-semibold text-[#24463a] shadow hover:bg-white"
            style={{ top: `${REUNION_LINK_TOP}%` }}
            data-yb-reunion-link=""
            data-testid="link-reunion-page"
          >
            {reunionLink} &rarr;
          </button>
        )}
      </div>
    </div>
  );
});
Page.displayName = "Page";

/**
 * Phone A–Z slider (owner, 2026-12-11): one thin row of letters under the book. Drag along it and a bubble shows the
 * letter and its page; let go (or tap) to jump to the first last name with that letter. Letters on screen are gold.
 */
function LetterScrubber({ lit, onPick }: { lit: Set<string>; onPick: (l: string) => void }) {
  const LETTERS = [...LEFT_LETTERS, ...RIGHT_LETTERS];
  const bar = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const letterAt = (x: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (!r) return null;
    const i = Math.min(LETTERS.length - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * LETTERS.length)));
    return LETTERS[i];
  };
  const finish = () => {
    if (active && LETTER_FIRST_PAGE[active] != null) onPick(active);
    setActive(null);
  };
  const page = active ? LETTER_FIRST_PAGE[active] : null;
  const idx = active ? LETTERS.indexOf(active) : -1;
  return (
    <div className="relative select-none px-1 pb-0.5" data-testid="yearbook-scrubber">
      {active && (
        <div className="yb-scrub-bubble pointer-events-none absolute bottom-full z-50 mb-1 -translate-x-1/2" style={{ left: `${((idx + 0.5) / LETTERS.length) * 100}%` }} data-testid="yearbook-scrubber-bubble">
          <span className="block text-center text-2xl font-bold leading-none">{active}</span>
          <span className="block whitespace-nowrap text-center text-[10px] leading-tight">{page == null ? "no names" : `page ${page}`}</span>
        </div>
      )}
      <div ref={bar} role="slider" aria-label="Jump to last names starting with a letter" aria-valuemin={0} aria-valuemax={25}
        aria-valuenow={active ? idx : 0} aria-valuetext={active ?? "A"} tabIndex={0}
        className="yb-scrub flex touch-none items-stretch justify-between rounded-md"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setActive(letterAt(e.clientX)); }}
        onPointerMove={(e) => { if (active) setActive(letterAt(e.clientX)); }}
        onPointerUp={finish}
        onPointerCancel={() => setActive(null)}
        onKeyDown={(e) => { const k = e.key.toUpperCase(); if (/^[A-Z]$/.test(k) && LETTER_FIRST_PAGE[k] != null) onPick(k); }}>
        {LETTERS.map((l) => (
          <span key={l} className={cn("yb-scrub-l", LETTER_FIRST_PAGE[l] == null && "yb-scrub-off", lit.has(l) && "yb-scrub-on", active === l && "yb-scrub-active")}
            data-testid={`yearbook-scrub-${l}`}>{l}</span>
        ))}
      </div>
    </div>
  );
}

/**
 * Full "Panama Eighty-Seven" Balboa yearbook, rendered as a real page-turning
 * flipbook (react-pageflip) over the 163 pre-rendered page images in
 * /public/yearbook/. Opened from the Yearbook logo in the sticky header.
 */
export default function YearbookViewer({ open, onOpenChange, fetchOverlays, fetchReunionPeople, initialReunionPage = null, fetchMissingPhotos, myMissingPhoto, onUploadMissingPhoto, searchYearbook, initialMissingOpen = false, reloadKey = 0, contacts, onContact, memorialOpts, initialMemorialOpen = false, initialMemorialKey = null }: YearbookViewerProps) {
  const [memorialOpen, setMemorialOpen] = useState(initialMemorialOpen);
  useEffect(() => { if (initialMemorialOpen) setMemorialOpen(true); }, [initialMemorialOpen]);
  const [zoom, setZoom] = useState<number>(90);
  // Magnifier (owner, 2026-12-11): off by default; 2.5× or 3.5×.
  const [magnify, setMagnify] = useState(false);
  const [magZoom, setMagZoom] = useState(2.5);
  const contactsByPage = useMemo(() => {
    const m = new Map<number, { box: [number, number, number, number]; roster_id: string }[]>();
    for (const c of contacts ?? []) m.set(c.page, [...(m.get(c.page) ?? []), c]);
    return m;
  }, [contacts]);
  const [missingOpen, setMissingOpen] = useState(initialMissingOpen);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [peopleMenuOpen, setPeopleMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [hits, setHits] = useState<YearbookSearchHit[] | null>(null);
  const [missingNames, setMissingNames] = useState<MissingPhoto[] | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const isPhone = usePhoneLayout();
  // Phones open at 120% (owner, 2026-12-11); other screens at 90%.
  useEffect(() => { setZoom(isPhone ? PHONE_ZOOM_DEFAULT : 90); }, [isPhone]);
  const flipBookRef = useRef<any>(null);
  const [currentPage, setCurrentPage] = useState(0);
  // Portrait = one page at a time (phones, narrow windows); landscape = two-page spreads.
  const [singlePage, setSinglePage] = useState(isPhone);
  useEffect(() => setSinglePage(isPhone), [isPhone]);
  const onScreen = useMemo(() => visiblePages(currentPage, singlePage, TOTAL_PAGES), [currentPage, singlePage]);
  const guide = useMemo(() => guideFor(onScreen), [onScreen]);
  const litLetters = useMemo(() => lettersOnScreen(onScreen), [onScreen]);
  // Thumb tabs hug the book's outer edges (never over the pages): measure where the book sits in the stage.
  const stageRef = useRef<HTMLDivElement>(null);
  const [overlaysReady, setOverlaysReady] = useState(false);
  const [stageW, setStageW] = useState(0);
  useEffect(() => {
    const st = stageRef.current;
    if (!open || !st) return;
    const ro = new ResizeObserver(() => setStageW(st.clientWidth));
    ro.observe(st); setStageW(st.clientWidth);
    return () => ro.disconnect();
  }, [open, overlaysReady]);
  // Above 100% on a phone, start with the page centred; the classmate slides sideways to see the edges.
  useEffect(() => {
    const st = stageRef.current;
    if (!isPhone || !st) return;
    const t = window.setTimeout(() => { st.scrollLeft = (st.scrollWidth - st.clientWidth) / 2; }, 80);
    return () => window.clearTimeout(t);
  }, [isPhone, zoom, stageW, overlaysReady]);
  // left/right: gap between the stage's visible edges and the book (desktop tabs). gl/gr/gt: where the phone's corner
  // guide letters go, in the stage's scrolled coordinates, clamped to the part of the book that's on screen.
  const [bookEdges, setBookEdges] = useState<{ left: number; right: number; top: number; gl: number; gr: number; gt: number } | null>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;
    const measure = () => {
      const book = stage.querySelector(".yearbook-flipbook") as HTMLElement | null;
      if (!book) return;
      const s = stage.getBoundingClientRect(), b = book.getBoundingClientRect();
      if (b.width < 50) return;
      const visL = Math.max(b.left, s.left), visR = Math.min(b.right, s.right), visT = Math.max(b.top, s.top);
      setBookEdges({
        left: Math.round(b.left - s.left), right: Math.round(s.right - b.right), top: Math.round(b.top - s.top),
        gl: Math.round(visL - s.left + stage.scrollLeft), gr: Math.round(visR - s.left + stage.scrollLeft), gt: Math.round(visT - s.top + stage.scrollTop),
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    stage.addEventListener("scroll", measure, { passive: true });
    const t = window.setInterval(measure, 500); // the flipbook sizes itself after mount; cheap, and stops when closed
    measure();
    return () => { ro.disconnect(); window.clearInterval(t); stage.removeEventListener("scroll", measure); };
  }, [open, zoom, isPhone, overlaysReady]);
  function goToLetter(l: string) {
    const p = LETTER_FIRST_PAGE[l];
    if (p == null) return;
    flipBookRef.current?.pageFlip()?.turnToPage(p - 1);
    setCurrentPage(p - 1);
  }
  // Page to open on when the book is rebuilt for a new layout or book size (phone turned sideways, zoom button); keeps your page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const startPage = useMemo(() => currentPage, [isPhone, zoom]);
  const [jumpValue, setJumpValue] = useState("");
  const [overlays, setOverlays] = useState<YearbookOverlay[] | null>(fetchOverlays ? null : []);
  const [showWatermarks, setShowWatermarks] = useState(() => Date.now() < WATERMARKS_ON_UNTIL);
  const [showJul, setShowJul] = useState(false);
  const [showRip, setShowRip] = useState(true); // on when the yearbook opens (owner, 2026-11-21)
  const [overlayError, setOverlayError] = useState(false);
  // Past reunions (owner, 2026-12-18): null = the original 1987 yearbook.
  const [reunionCode, setReunionCode] = useState<string | null>(null);
  const [reunionMenuOpen, setReunionMenuOpen] = useState(false);
  const [yearMenuOpen, setYearMenuOpen] = useState(false);
  const [pastStamps, setPastStamps] = useState<string[]>([]);
  const [reunionLists, setReunionLists] = useState<Record<string, ReunionPerson[]>>({});
  const [reunionError, setReunionError] = useState(false);
  const [pageCode, setPageCode] = useState(initialReunionPage ?? DEFAULT_REUNION_PAGE);
  const [pageOpen, setPageOpen] = useState(false);
  // On a direct link, and when the sign-in list opens a class photo.
  useEffect(() => { if (open && initialReunionPage) { setPageCode(initialReunionPage); setPageOpen(true); } }, [initialReunionPage]); // eslint-disable-line react-hooks/exhaustive-deps
  const reunion = reunionByCode(reunionCode);
  // Only the lists load here; the photos themselves load page by page, once a reunion is picked.
  useEffect(() => {
    if (!open || !fetchReunionPeople) return;
    let cancelled = false;
    setReunionError(false);
    for (const r of PAST_REUNIONS) {
      if (reunionLists[r.code]) continue;
      fetchReunionPeople(r.code)
        .then((people) => { if (!cancelled) setReunionLists((cur) => ({ ...cur, [r.code]: people })); })
        .catch(() => { if (!cancelled) setReunionError(true); });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fetchReunionPeople]);
  const loadedReunions = useMemo(() => PAST_REUNIONS.filter((r) => (reunionLists[r.code]?.length ?? 0) > 0), [reunionLists]);
  const reunionPeople = useMemo(() => peopleByPage(reunionCode ? reunionLists[reunionCode] ?? [] : []), [reunionLists, reunionCode]);
  // One set per wording: the 30th's stamp differs for someone with no updated photo.
  const stampSets = useMemo(() => loadedReunions.filter((r) => pastStamps.includes(r.code)).flatMap((r) => (r.stampNoPhoto ? [r.stamp, r.stampNoPhoto] : [r.stamp]).map((text) => ({
    code: r.code, text, color: r.color, current: r.code === reunionCode,
    keys: new Set(reunionLists[r.code].flatMap((p) => (p.page !== null && p.yb_box && stampText(r, p) === text ? [portraitKey(p.page, p.yb_box)] : []))),
  }))), [loadedReunions, pastStamps, reunionLists, reunionCode]);
  const missingLists = useMemo(() => loadedReunions.map((r) => ({ stamp: r.stamp, stampNoPhoto: r.stampNoPhoto, color: r.color, people: reunionLists[r.code] })), [loadedReunions, reunionLists]);
  // Same pictures as the Missing Photos pop-up: someone with none of their own there has their reunion photo.
  const missingPictures = useMemo(() => missingNames && withReunionPeople(missingNames, missingLists,
    (id, display_name, url): MissingPhoto => ({ id, display_name, url, titles: [], watermark: null })), [missingNames, missingLists]);
  const [ripTapped, setRipTapped] = useState<string | null>(null);
  // The 2027 stamps as they were before a reunion view switched them off; put back on leaving it.
  const saved2027 = useRef<{ jan: boolean; jul: boolean } | null>(null);
  function pickReunion(code: string | null) {
    const hide = !!reunionByCode(code)?.hide2027;
    if (hide && !saved2027.current) {
      saved2027.current = { jan: showWatermarks, jul: showJul };
      setShowWatermarks(false); setShowJul(false);
    } else if (!hide && saved2027.current) {
      setShowWatermarks(saved2027.current.jan); setShowJul(saved2027.current.jul);
      saved2027.current = null;
    }
    setReunionCode(code);
    setPastStamps(code ? [code] : []); // the stamp comes on with the reunion and goes off with it; the chips still work
    setReunionMenuOpen(false);
  }
  // Honor Graduates frames are on when the yearbook opens; every team is its own button, off until clicked.
  // On by default (owner, 2026-11-19): Titles, Honor Grads, Football, Cheer.
  const [activeCats, setActiveCats] = useState<string[]>(DEFAULT_CATS);
  const toggleCat = (c: string) => setActiveCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  // Load overlay data once, the first time the yearbook opens. The flipbook waits for it
  // (or for a failure) so pages render with their overlays from the start.
  // A slow or dropped phone connection used to leave the book without watermarks until it was reopened:
  // now a failed load is retried twice, and again the next time the yearbook opens.
  useEffect(() => {
    if (!open || !fetchOverlays || (overlays !== null && !overlayError)) return;
    let cancelled = false;
    const attempt = async () => {
      for (let i = 0; i < 3; i++) {
        try {
          const rows = await fetchOverlays();
          if (!cancelled) { setOverlays(rows ?? []); setOverlayError(false); }
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
          if (cancelled) return;
        }
      }
      if (!cancelled) { setOverlays((prev) => prev ?? []); setOverlayError(true); }
    };
    void attempt();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fetchOverlays]);

  // An organizer change: load the stamps again the next time the yearbook opens.
  const firstReload = useRef(true);
  useEffect(() => {
    if (firstReload.current) { firstReload.current = false; return; }
    if (fetchOverlays) setOverlayError(true);
  }, [reloadKey, fetchOverlays]);

  useEffect(() => setOverlaysReady(overlays !== null), [overlays]);
  const byPage = useMemo(() => {
    const m = new Map<number, YearbookOverlay[]>();
    for (const o of overlays ?? []) m.set(o.page, [...(m.get(o.page) ?? []), o]);
    return m;
  }, [overlays]);
  const hasRip = useMemo(() => (overlays ?? []).some((o) => o.categories.includes(RIP)), [overlays]);
  const legend = useMemo(() => {
    const seen = new Set<string>();
    for (const o of overlays ?? []) { if (o.honor) seen.add("Honor"); o.categories.forEach((c) => seen.add(buttonFor(parseCat(c).kind))); }
    return BUTTONS.filter((k) => seen.has(k));
  }, [overlays]);

  const pages = useMemo(() => Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1), []);

  function goPrev() {
    flipBookRef.current?.pageFlip()?.flipPrev();
  }
  function goNext() {
    flipBookRef.current?.pageFlip()?.flipNext();
  }
  // Search as you type (part of a name). Portraits come from the yearbook; classmates without a
  // senior portrait come from the Missing photos page.
  useEffect(() => {
    if (!searchOpen || !searchYearbook) return;
    const term = searchText.trim();
    if (term.length < 2) { setHits(null); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      searchYearbook(term).then((r) => { if (!cancelled) setHits(r); }).catch(() => { if (!cancelled) setHits([]); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [searchText, searchOpen, searchYearbook]);
  // A reunion page needs Missing Photos only when someone on it has no portrait and no reunion photo.
  const pageNeedsMissing = pageOpen && !!reunionLists[pageCode]?.some((p) => !p.src && p.page === null);
  useEffect(() => {
    if (!(searchOpen || pageNeedsMissing) || missingNames !== null || !fetchMissingPhotos) return;
    fetchMissingPhotos().then(setMissingNames).catch(() => setMissingNames([]));
  }, [searchOpen, pageNeedsMissing, missingNames, fetchMissingPhotos]);
  const missingHits = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    if (term.length < 2) return [];
    return (missingNames ?? []).filter((m) => m.display_name.toLowerCase().includes(term)).slice(0, 8);
  }, [searchText, missingNames]);

  function goToHit(h: YearbookSearchHit) {
    flipBookRef.current?.pageFlip()?.turnToPage(h.page - 1);
    setCurrentPage(h.page - 1);
    setHighlight(boxId(h.page, h.box));
    setSearchOpen(false);
    setControlsOpen(false);
    window.setTimeout(() => setHighlight((cur) => (cur === boxId(h.page, h.box) ? null : cur)), 8000);
  }

  function jumpToPage() {
    const n = parseInt(jumpValue, 10);
    if (Number.isFinite(n) && n >= 1 && n <= TOTAL_PAGES) {
      // turnToPage() jumps straight to the target page (no animation) — flip()
      // only performs a single adjacent-page turn, so it can't be used for
      // long-distance jumps like this.
      flipBookRef.current?.pageFlip()?.turnToPage(n - 1);
      setCurrentPage(n - 1);
      setControlsOpen(false);
    }
    setJumpValue("");
  }

  // Page controls and filter chips: shown in place on wider screens, and inside a pop-up on phones
  // (where the browser's own bars can hide anything at the top or bottom edge).
  const navControls = (
    <>
      <Button variant="outline" size="icon" className="h-7 w-7" onClick={goPrev} aria-label="Previous page" data-testid="button-yearbook-prev">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="text-xs tabular-nums text-muted-foreground" data-testid="text-yearbook-page-count">
        {currentPage + 1} / {TOTAL_PAGES}
      </span>
      <Button variant="outline" size="icon" className="h-7 w-7" onClick={goNext} aria-label="Next page" data-testid="button-yearbook-next">
        <ChevronRight className="h-4 w-4" />
      </Button>
      <Input
        type="number"
        min={1}
        max={TOTAL_PAGES}
        placeholder="Page"
        value={jumpValue}
        onChange={(e) => setJumpValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && jumpToPage()}
        className="h-7 w-16 px-2 text-xs"
        data-testid="input-yearbook-jump"
      />
      <Button size="sm" className="h-7 px-2 text-xs" onClick={jumpToPage} data-testid="button-yearbook-jump">Go</Button>
      <Button variant="outline" size="sm" className="h-7 px-2 text-xs tabular-nums" title="Book size (tap to change)"
        onClick={() => setZoom((z) => { const list: readonly number[] = isPhone ? PHONE_ZOOMS : ZOOMS; return list[(list.indexOf(z) + 1) % list.length]; })} data-testid="button-yearbook-zoom">
        {zoom}%
      </Button>
    </>
  );
  // Every reunion with a watermark, newest first.
  const years = [
    { code: "jan2027", label: "40th \u2013 Jan 2027", color: "#ffd400", border: "#c9a800", on: showWatermarks, toggle: () => setShowWatermarks((v) => !v) },
    { code: "jul2027", label: "40th \u2013 Jul 2027", color: JUL_COLOR, border: "#3bb8dc", on: showJul, toggle: () => setShowJul((v) => !v) },
    ...loadedReunions.map((r) => ({
      code: r.code, label: r.choice, color: r.color, border: r.border, on: pastStamps.includes(r.code),
      toggle: () => setPastStamps((cur) => (cur.includes(r.code) ? cur.filter((c) => c !== r.code) : [...cur, r.code])),
    })),
  ];
  const yearsOn = years.filter((y) => y.on);
  const chipControls = (
    <>
            {/* One button for every reunion's watermark (owner, 2026-12-18); any mix can be on. */}
            <Popover open={yearMenuOpen} onOpenChange={setYearMenuOpen}>
              <PopoverTrigger asChild>
                <button type="button" className={cn("yb-chip", yearsOn.length > 0 && "yb-chip-on")} title="Choose which reunion watermarks to show"
                  aria-label={`Reunion Watermarks: ${yearsOn.length ? yearsOn.map((y) => y.label).join(", ") : "none on"}`} data-testid="button-yearbook-reunion-year">
                  <Stamp className="h-3 w-3" /> Reunion Watermarks
                  {yearsOn.map((y) => <span key={y.code} className="h-2 w-2 shrink-0 rounded-full border" style={{ backgroundColor: y.color, borderColor: y.border }} aria-hidden="true" />)}
                  <ChevronDown className="h-3 w-3" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" side={isPhone ? "bottom" : "top"} sideOffset={6} className="w-52 p-1.5" data-testid="popover-yearbook-reunion-year">
                <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Show watermarks for</p>
                {years.map((y) => (
                  <button key={y.code} type="button" role="checkbox" aria-checked={y.on} onClick={y.toggle}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted" data-testid={`reunion-year-${y.code}`}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border" style={y.on ? { backgroundColor: y.color, borderColor: y.border, color: "#222" } : undefined}>
                      {y.on && <Check className="h-3 w-3" />}
                    </span>
                    {y.label}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
            {hasRip && (
              <button type="button" aria-pressed={showRip} onClick={() => setShowRip((v) => !v)} title="In memoriam"
                className={cn("yb-chip", showRip && "yb-chip-on")} style={showRip ? { backgroundColor: "#3f3f46", borderColor: "#27272a", color: "#fff" } : undefined}
                data-testid="button-yearbook-rip">
                RIP
              </button>
            )}
            <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
            {legend.map((c) => {
              const on = activeCats.includes(c);
              return (
                <button key={c} type="button" aria-pressed={on} onClick={() => toggleCat(c)}
                  className={cn("yb-chip", on && "yb-chip-on")}
                  style={on ? { borderColor: BORDER_COLORS[c] ?? "#555", backgroundColor: `${BORDER_COLORS[c] ?? "#777777"}22` } : undefined}
                  data-testid={`button-yearbook-cat-${slug(c)}`}>
                  {TEAM_SPORTS.includes(c) ? (
                    <span className="inline-flex shrink-0 overflow-hidden rounded-[2px]" aria-hidden="true">
                      {Object.values(TEAM_COLORS).map((tc) => <span key={tc} className="h-2 w-[3px]" style={{ backgroundColor: tc }} />)}
                    </span>
                  ) : (
                    <span className="inline-block h-2 w-2 shrink-0 rounded-[2px] border-[1.5px]" style={{ borderColor: BORDER_COLORS[c], backgroundColor: on ? BORDER_COLORS[c] : "transparent" }} />
                  )}
                  {SHORT_LABEL[c] ?? CATEGORY_LABEL[c] ?? c}
                </button>
              );
            })}
    </>
  );
  const hasChips = (overlays?.length ?? 0) > 0;

  const searchBox = searchYearbook && (
    <Popover open={searchOpen} onOpenChange={(v) => { setSearchOpen(v); if (!v) { setSearchText(""); setHits(null); } }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="h-8 w-8 sm:h-7 sm:w-7" aria-label="Find a classmate" data-testid="button-yearbook-search">
              <Search className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Find a classmate</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={6} className="w-[min(92vw,320px)] space-y-2 p-3" data-testid="popover-yearbook-search">
        <Input autoFocus value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Type part of a name…"
          className="h-8 text-sm" data-testid="input-yearbook-search" />
        {searchText.trim().length < 2 ? (
          <p className="text-xs text-muted-foreground">Yearbook name or today&rsquo;s name, e.g. &ldquo;Hutt&rdquo; or &ldquo;Cummins&rdquo;.</p>
        ) : hits === null ? (
          <p className="text-xs text-muted-foreground">Searching…</p>
        ) : hits.length === 0 && missingHits.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="text-yearbook-search-none">No one found by that name.</p>
        ) : (
          <ul className="max-h-64 divide-y overflow-y-auto" data-testid="list-yearbook-search">
            {hits.map((h) => (
              <li key={`${h.name}-${h.page}`}>
                <button type="button" onClick={() => goToHit(h)} className="flex w-full items-baseline justify-between gap-2 py-1.5 text-left text-sm hover:bg-muted"
                  data-testid="yearbook-search-hit">
                  <span>{h.name}{h.known_as && <span className="text-xs text-muted-foreground"> &middot; now {h.known_as}</span>}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">p. {h.page}</span>
                </button>
              </li>
            ))}
            {missingHits.map((m) => (
              <li key={`m-${m.id}`}>
                <button type="button" onClick={() => { setSearchOpen(false); setMissingOpen(true); }}
                  className="flex w-full items-baseline justify-between gap-2 py-1.5 text-left text-sm hover:bg-muted" data-testid="yearbook-search-missing">
                  <span>{m.display_name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">Missing photos</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );

  const openPeople = (open: (v: boolean) => void) => () => { setPeopleMenuOpen(false); setControlsOpen(false); open(true); };
  const peopleLinks = [
    ...(memorialOpts ? [{ id: "memorial", label: "In Memory of", icon: <span aria-hidden="true">&#10013;</span>, open: openPeople(setMemorialOpen) }] : []),
    ...(fetchMissingPhotos ? [{ id: "missing-photos", label: "Missing Photos", icon: <Users className="h-3 w-3" />, open: openPeople(setMissingOpen) }] : []),
  ];

  // Past reunions: switch between the original yearbook and the photos sent in for a reunion.
  // Phones: beside the title, so the controls keep to their own row.
  const reunionBox = loadedReunions.length > 0 && (
    <Popover open={reunionMenuOpen} onOpenChange={setReunionMenuOpen}>
      <PopoverTrigger asChild>
        <Button variant={reunion ? "default" : "outline"} size="sm" className="h-7 gap-1 px-2 text-[11px] font-medium" data-testid="button-yearbook-reunions">
          <History className="h-3 w-3" /> {reunion ? reunion.label : "Reunions"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-60 p-1.5" data-testid="popover-yearbook-reunions">
        {[{ code: null as string | null, label: "Original 1987 yearbook", sub: "Senior class of 1987" },
          ...loadedReunions.map((r) => ({ code: r.code as string | null, label: `${r.label} (${r.year})`, sub: whoLine(r, reunionLists[r.code]) }))].map((r) => (
          <button key={r.code ?? "1987"} type="button" aria-pressed={reunionCode === r.code} onClick={() => pickReunion(r.code)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted" data-testid={`yearbook-reunion-${r.code ?? "1987"}`}>
            <Check className={cn("h-4 w-4 shrink-0", reunionCode !== r.code && "invisible")} />
            <span><span className="block text-sm">{r.label}</span><span className="block text-xs text-muted-foreground">{r.sub}</span></span>
          </button>
        ))}
        <p className="mt-1 border-t px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Class photos and everyone on one page</p>
        <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
          {GROUP_PHOTOS.map((r) => (
            <Button key={r.code} size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { setReunionMenuOpen(false); setPageCode(r.code); setPageOpen(true); }} data-testid={`button-reunion-page-${r.code}`}>{r.year === 1987 ? "1987" : r.label.replace(" Reunion", "")}</Button>
          ))}
        </div>
        <p className="mt-1 border-t px-2 pb-0.5 pt-2 text-xs font-medium text-muted-foreground">Reunion videos on YouTube</p>
        {REUNION_VIDEOS.map((v) => (
          <a key={v.code} href={v.url} target="_blank" rel="noopener noreferrer" onClick={() => setReunionMenuOpen(false)}
            className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted" data-testid={`link-reunion-video-${v.code}`}>
            <PlayCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {v.label} <ExternalLink className="ml-auto h-3 w-3 text-muted-foreground" aria-hidden="true" />
          </a>
        ))}
      </PopoverContent>
    </Popover>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="dialog-yearbook-viewer"
        className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-5xl flex-col gap-1.5 overflow-hidden p-2.5 supports-[height:100dvh]:h-[96dvh] supports-[height:100dvh]:max-h-[96dvh] sm:p-3"
      >
        {/* One slim bar: title + page controls, so the yearbook gets the height. */}
        <TooltipProvider delayDuration={250}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pr-11 sm:pr-8">
          <DialogTitle className="mr-auto flex items-center gap-1.5 text-sm font-semibold">
            <BookOpen className="h-4 w-4" /> BHS &rsquo;87 Yearbook
          </DialogTitle>
          {isPhone && reunionBox}
          {/* In Memory of / Missing Photos (owner, 2026-12-11): small buttons in the header, just before the page controls. */}
          {!isPhone && (memorialOpts || fetchMissingPhotos) && (
            <div className="flex items-center gap-1" data-testid="yearbook-people-buttons">
              {peopleLinks.map((l) => (
                <Button key={l.id} variant="outline" size="sm" className="h-7 gap-1 px-2 text-[11px] font-medium" onClick={l.open} data-testid={`button-yearbook-${l.id}`}>
                  {l.icon} {l.label}
                </Button>
              ))}
            </div>
          )}
          {/* Phones (owner, 2026-12-19): both sit under one icon button, to save space. */}
          {isPhone && peopleLinks.length > 0 && (
            <Popover open={peopleMenuOpen} onOpenChange={setPeopleMenuOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 gap-0.5 px-1.5" aria-label="Classmates: In Memory of, Missing Photos" data-testid="button-yearbook-people">
                  <Users className="h-4 w-4" /> <ChevronDown className="h-3 w-3" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={6} className="w-48 p-1.5" data-testid="popover-yearbook-people">
                {peopleLinks.map((l) => (
                  <button key={l.id} type="button" onClick={l.open} className="flex min-h-[44px] w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-muted" data-testid={`button-yearbook-${l.id}`}>
                    <span className="flex w-4 justify-center">{l.icon}</span> {l.label}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {!isPhone && reunionBox}
          {!isPhone && <div className="flex items-center gap-x-2">{navControls}</div>}
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant={magnify ? "default" : "outline"} size="icon" className="h-8 w-8 sm:h-7 sm:w-7" aria-pressed={magnify}
                  aria-label={magnify ? "Magnify is on (tap to turn it off)" : "Magnify: enlarge the small print"}
                  onClick={() => setMagnify((v) => !v)} data-testid="button-yearbook-magnify">
                  <ZoomIn className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{magnify ? "Magnify is on (tap to turn it off)" : "Magnify: enlarge the small print"}</TooltipContent>
            </Tooltip>
            {magnify && (
              <Button variant="outline" size="sm" className="h-8 px-2 text-xs tabular-nums sm:h-7" onClick={() => setMagZoom((z) => (z === 2.5 ? 3.5 : 2.5))}
                title="How much to enlarge" data-testid="button-yearbook-magnify-level">
                {magZoom}×
              </Button>
            )}
          </div>
          {searchBox}
          {/* Phone: previous / next always at hand (swiping isn't always reliable); the rest sits in a pop-up. */}
          {isPhone && (
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={goPrev} aria-label="Previous page" data-testid="button-yearbook-prev-mobile">
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <span className="min-w-[3.5rem] text-center text-xs tabular-nums text-muted-foreground" data-testid="text-yearbook-page-count-mobile">{currentPage + 1} / {TOTAL_PAGES}</span>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={goNext} aria-label="Next page" data-testid="button-yearbook-next-mobile">
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
          )}
          {isPhone && <Popover open={controlsOpen} onOpenChange={setControlsOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" data-testid="button-yearbook-controls">
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={6} className="w-[min(92vw,360px)] space-y-3 p-3" data-testid="popover-yearbook-controls">
              <div className="flex flex-wrap items-center gap-2">{navControls}</div>
              {hasChips && <div className="flex flex-wrap items-center gap-1.5 border-t pt-3" data-testid="yearbook-overlay-buttons-mobile">{chipControls}</div>}
            </PopoverContent>
          </Popover>}
        </div>
        </TooltipProvider>

        <div
          ref={stageRef}
          onClick={(e) => {
            if (reunion && (e.target as HTMLElement).closest?.("[data-yb-reunion-link]")) { setPageCode(reunion.code); setPageOpen(true); return; }
            const k = (e.target as HTMLElement).closest?.("[data-ybrip]")?.getAttribute("data-ybrip") ?? null;
            setRipTapped((cur) => (k === cur ? null : k));
          }}
          className={cn("yearbook-stage relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-muted/40 py-1", isPhone ? "items-start justify-start overflow-auto px-0" : "px-[5.1rem]", showWatermarks && "show-wm", showJul && "show-wm-jul", showRip && "show-rip", activeCats.map((c) => `show-${slug(c)}`))}
          data-testid="yearbook-stage"
        >
          <style>{FRAME_CSS}</style>
          {magnify && overlays !== null && (
            <>
              <YearbookMagnifier zoom={magZoom} onDone={() => setMagnify(false)} />
              <p className="pointer-events-none absolute inset-x-0 top-1 z-30 mx-auto w-fit rounded-full bg-black/65 px-3 py-1 text-center text-[11px] text-white" data-testid="yearbook-magnify-hint">
                {isPhone ? "Drag your finger over the page to enlarge it" : "Move the mouse over the page to enlarge it"} · tap the magnifier button again to turn pages
              </p>
            </>
          )}
          {/* Large previous / next buttons at the sides (owner, 2026-12-09), in addition to the ones in the top bar.
              Just above each arrow: the dictionary-style guide letters for the names on screen (owner, 2026-12-11). */}
          {/* Phone (owner, 2026-12-11): no side arrows or tab columns, so the page gets the full width.
              The guide letters sit small in the page's top corners; letters are on the A–Z slider below the book. */}
          {overlays !== null && isPhone && guide && bookEdges && (
            <>
              <span className="yb-guide yb-guide-corner absolute z-30" style={{ left: bookEdges.gl + 4, top: bookEdges.gt + 4 }} data-testid="yearbook-guide-left">{guide.left}</span>
              <span className="yb-guide yb-guide-corner absolute z-30 -translate-x-full" style={{ left: bookEdges.gr - 4, top: bookEdges.gt + 4 }} data-testid="yearbook-guide-right">{guide.right}</span>
            </>
          )}
          {overlays !== null && !isPhone && (
            <>
              <div className="absolute left-1 top-1/2 z-40 -translate-y-1/2">
                {guide && (
                  <span className="yb-guide absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2" title="First last name on this page" data-testid="yearbook-guide-left">{guide.left}</span>
                )}
                <button type="button" onClick={goPrev} aria-label="Previous page" data-testid="button-yearbook-prev-side"
                  className="flex h-28 w-7 items-center justify-center rounded-md bg-black/10 text-foreground/70 transition hover:bg-black/25 hover:text-foreground sm:h-40 sm:w-12">
                  <ChevronLeft className="h-7 w-7 sm:h-9 sm:w-9" />
                </button>
              </div>
              <div className="absolute right-1 top-1/2 z-40 -translate-y-1/2">
                {guide && (
                  <span className="yb-guide absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2" title="Last last name on this page" data-testid="yearbook-guide-right">{guide.right}</span>
                )}
                <button type="button" onClick={goNext} aria-label="Next page" data-testid="button-yearbook-next-side"
                  className="flex h-28 w-7 items-center justify-center rounded-md bg-black/10 text-foreground/70 transition hover:bg-black/25 hover:text-foreground sm:h-40 sm:w-12">
                  <ChevronRight className="h-7 w-7 sm:h-9 sm:w-9" />
                </button>
              </div>
              {/* Thumb index, like an old dictionary: A–M down the left edge, N–Z down the right.
                  Each tab opens the first senior portrait page for last names starting with that letter. */}
              {([["left", LEFT_LETTERS], ["right", RIGHT_LETTERS]] as const).map(([side, letters]) => (
                <nav key={side} aria-label={side === "left" ? "Last names A to M" : "Last names N to Z"} data-testid={`yearbook-thumb-${side}`}
                  className={cn("yb-thumbs absolute top-1/2 z-30 flex -translate-y-1/2 flex-col", side === "left" ? "yb-thumbs-l" : "yb-thumbs-r")}
                  style={bookEdges ? { [side]: `max(var(--yb-arrow-end), calc(${side === "left" ? bookEdges.left : bookEdges.right}px - var(--yb-tab-w) - 1px))` } : undefined}>
                  {letters.map((l) => {
                    const page = LETTER_FIRST_PAGE[l];
                    return (
                      <button key={l} type="button" disabled={page == null} onClick={() => goToLetter(l)}
                        className={cn("yb-thumb", side === "left" ? "yb-thumb-l" : "yb-thumb-r", litLetters.has(l) && "yb-thumb-on")}
                        title={page == null ? `No last names starting with ${l}` : `Last names starting with ${l} (page ${page})`}
                        aria-label={page == null ? `${l}: no classmates` : `Go to last names starting with ${l}`}
                        aria-current={litLetters.has(l) ? "true" : undefined}
                        data-testid={`yearbook-thumb-${l}`}>
                        {l}
                      </button>
                    );
                  })}
                </nav>
              ))}
            </>
          )}
          {ripTapped && <style>{`[data-ybrip="${ripTapped}"] .rip-text{opacity:1!important}`}</style>}
          {highlight && (
            <style>{`[data-ybbox="${highlight}"]{outline:4px solid #ff1744;outline-offset:3px;border-radius:3px;z-index:6;animation:yb-found 1s ease-in-out 6}
@keyframes yb-found{0%,100%{outline-color:#ff1744}50%{outline-color:#ffd400}}`}</style>
          )}
          {overlays === null ? (
            <p className="py-24 text-sm text-muted-foreground">Opening the yearbook…</p>
          ) : (
          // Phones: the book's box is kept narrower than two pages, so the flipbook always shows
          // one page at a time (and turns one page per tap/swipe), even with the phone sideways.
          <div className={cn("mx-auto flex items-center justify-center")} data-testid="yearbook-zoom-box"
            style={isPhone
              ? { width: stageW ? Math.round(stageW * zoom / 100) : `${zoom}%`, height: stageW ? Math.round(stageW * zoom / 100 / 0.774) : "100%", flexShrink: 0, margin: "auto" }
              : { height: `${zoom}%`, width: `${zoom}%` }}>
          <HTMLFlipBook
            key={`${isPhone ? "yearbook-flipbook-phone" : "yearbook-flipbook"}-${zoom}`}
            ref={flipBookRef}
            width={380}
            height={491}
            size="stretch"
            minWidth={240}
            maxWidth={560}
            minHeight={310}
            maxHeight={724}
            showCover={true}
            usePortrait={true}
            drawShadow={true}
            flippingTime={600}
            maxShadowOpacity={0.5}
            mobileScrollSupport={true}
            clickEventForward={true}
            useMouseEvents={true}
            swipeDistance={20}
            showPageCorners={true}
            disableFlipByClick={false}
            startPage={startPage}
            startZIndex={0}
            autoSize={true}
            className="yearbook-flipbook"
            style={{}}
            onFlip={(e: any) => setCurrentPage(e.data)}
            onChangeOrientation={(e: any) => setSinglePage(e.data === "portrait")}
            onInit={(e: any) => { if (e?.data?.mode) setSinglePage(e.data.mode === "portrait"); }}
          >
            {pages.map((p) => (
              <Page key={p} pageNumber={p} overlays={byPage.get(p)} people={reunionPeople.get(p)} reunionOn={reunion !== null} reunionLink={reunion ? reunionLinkLabel(reunion) : null} stamps={stampSets} onMissingPhotos={fetchMissingPhotos ? () => setMissingOpen(true) : undefined} onMemorial={memorialOpts ? () => setMemorialOpen(true) : undefined} contacts={contactsByPage.get(p)} onContact={onContact} />
            ))}
          </HTMLFlipBook>
          </div>
          )}
        </div>

        {reunion && (
          <p className="text-center text-[11px] leading-snug text-muted-foreground" data-testid="yearbook-reunion-credit">
            {reunion.frost}{reunion.credit && <> {reunion.credit.text} &ldquo;<a href={reunion.credit.url} target="_blank" rel="noopener noreferrer" className="underline">{reunion.credit.title}</a>&rdquo; by {reunion.credit.by}.</>}
          </p>
        )}
        {isPhone && overlays !== null && <LetterScrubber lit={litLetters} onPick={goToLetter} />}
        {hasChips && !isPhone && (
          // One compact row of small chips, so the flipbook keeps its full size (phones use the pop-up instead).
          <div className="flex flex-wrap items-center gap-1" data-testid="yearbook-overlay-buttons">
            {chipControls}
          </div>
        )}
      </DialogContent>
      <MissingPhotosDialog open={missingOpen} onOpenChange={setMissingOpen} fetchPhotos={fetchMissingPhotos} showWatermarks={showWatermarks} showTitles={activeCats.includes("Title")} orgOpts={memorialOpts} reunionLists={missingLists} mine={myMissingPhoto} onUploadMine={onUploadMissingPhoto} />
      <ReunionPageDialog open={pageOpen} onOpenChange={setPageOpen} code={pageCode} onCode={setPageCode} lists={reunionLists} error={reunionError} tagOpts={memorialOpts} missing={missingPictures}
        onOpenYearbook={(c) => { setPageOpen(false); pickReunion(c); }} />
      {memorialOpts && <MemorialDialog open={memorialOpen} onOpenChange={setMemorialOpen} opts={memorialOpts} initialKey={initialMemorialKey} />}
    </Dialog>
  );
}
