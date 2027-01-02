/**
 * "My week" (owner, 2027-01-01): turns a classmate's dates and picks into a day-by-day guide with time to get ready, get there and get back.
 * Meeting points, buses and dress notes: canalzonereunion.com/preview-of-activities-2027, read 2027-01-01 (times there "are subject to change").
 * Event times come from the daily MiEvento check when there is one. Drive times are our own cautious estimates, not live traffic.
 * Where someone stays is kept on their own device only, as a hotel or a part of town; never an address, never sent to the database.
 * The class photo's time and place come from the signed-in details; they are never written here (public code).
 */
import { CLASS_PHOTO_KEY, NAPOLI_KEY, YACHT_KEY, effectiveAnswers, effectiveYacht, pickedEvents, type ClassEvent } from "@/lib/class-events";
import { VENUE_NAME, addDays, canonicalSlots, labelForTag, PERIODS, PERIOD_LABEL, type Activity, type EventPlan, type Person } from "@/lib/reunion";
import type { PhotoDetails } from "@/lib/photo-shoot";
import { parseTimeRange } from "@/lib/ticket-watch";

export type Zone = "amador" | "balboa" | "albrook" | "clayton" | "casco" | "city" | "costa" | "gamboa";
export type Hotel = "radisson" | "marriott" | "holiday";
export type Ride = "uber" | "car" | "unsure";
export interface Stay { hotel: Hotel | null; zone: Zone | null; ride: Ride }
export interface OwnItem { id: string; date: string; start: number; end: number; title: string }

export const HOTELS: Record<Hotel, { name: string; short: string; zone: Zone }> = {
  radisson: { name: "Radisson Canal, Amador", short: "Radisson", zone: "amador" },
  marriott: { name: "Marriott, Albrook", short: "Marriott", zone: "albrook" },
  holiday: { name: "Holiday Inn, Clayton", short: "Holiday Inn", zone: "clayton" },
};
export const ZONES: { id: Zone; label: string }[] = [
  { id: "city", label: "Downtown: Avenida Balboa, Bella Vista, Obarrio, Punta Pacífica" },
  { id: "casco", label: "Casco Viejo" }, { id: "amador", label: "Amador Causeway" }, { id: "balboa", label: "Balboa or Ancón" },
  { id: "albrook", label: "Albrook" }, { id: "clayton", label: "Clayton" }, { id: "costa", label: "Costa del Este" }, { id: "gamboa", label: "Gamboa" },
];

// Minutes by car in normal daytime traffic, on the cautious side.
const ORDER: Zone[] = ["amador", "balboa", "albrook", "clayton", "casco", "city", "costa", "gamboa"];
const DRIVE = [
  [10, 15, 20, 30, 20, 30, 45, 45],
  [15, 10, 15, 20, 15, 25, 40, 40],
  [20, 15, 10, 15, 20, 25, 35, 35],
  [30, 20, 15, 10, 30, 30, 40, 25],
  [20, 15, 20, 30, 10, 20, 35, 45],
  [30, 25, 25, 30, 20, 15, 25, 50],
  [45, 40, 35, 40, 35, 25, 10, 55],
  [45, 40, 35, 25, 45, 50, 55, 10],
];
const up5 = (m: number) => Math.ceil(m / 5) * 5;
const weekday = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`).getUTCDay(); return d > 0 && d < 6; };
/** Door to door in hours: the drive (half as long again in weekday rush hours) plus waiting for a ride or parking. */
export function travelHours(from: Zone, to: Zone, iso: string, at: number, ride: Ride): number {
  let m = DRIVE[ORDER.indexOf(from)][ORDER.indexOf(to)];
  if (from !== to && weekday(iso) && ((at >= 6.5 && at < 9) || (at >= 16 && at < 19))) m = up5(m * 1.5);
  return (m + (ride === "unsure" ? 15 : 10)) / 60;
}

type Prep = "day" | "active" | "dressy";
const PREP: Record<Prep, number> = { day: 0.75, active: 0.75, dressy: 1.25 };
interface Logistics {
  zone: Zone; place: string; prep: Prep; bring?: string;
  /** Be there this many minutes before the start (default 15). */
  early?: number;
  /** Hotel buses in pick-up order; `first` is the published time at the first stop. */
  bus?: { stops: Hotel[]; first: number; sameTime?: boolean; unsure?: boolean };
  /** Held at, or meets in the lobby of, this hotel. */
  at?: Hotel;
  start?: number; end?: number; note?: string; soft?: boolean;
}
const WALK = "closed-toe shoes, hat, sunscreen, water";
const TRANSIT: Logistics = { zone: "amador", place: "Flamenco Marina, Amador", prep: "day", early: 30, bring: "closed-toe shoes, hat, sunscreen, camera", note: "Hotel pick-up isn't confirmed yet, so this plans your own ride to the marina." };
const PRADO: Logistics = { zone: "balboa", place: "UpMarket Café, Balboa (by the old post office)", prep: "day", bring: WALK };
const LOCKS = { zone: "clayton" as Zone, place: "Miraflores Visitor Center", prep: "day" as Prep, bring: "fully closed shoes (required), hat, sunglasses" };
const TRAIN: Logistics = { zone: "albrook", place: "Panama Canal Railway station, Corozal", prep: "day", early: 30, end: 11, bring: "closed shoes, light jacket, camera" };
export const LOGISTICS: Record<string, Logistics> = {
  "transit-17": TRANSIT, "transit-22": TRANSIT,
  "gold-coast-18": { zone: "amador", place: "Colón, Agua Clara Locks, Fort San Lorenzo", prep: "day", bus: { stops: ["radisson", "marriott", "holiday"], first: 8 }, bring: `${WALK}, cash for entry fees` },
  "chichipati-18": { zone: "balboa", place: "Diablo Spinning Club", prep: "active", early: 20, bring: "long sleeves, wide hat, sunblock; eat breakfast first" },
  "move-ancon-18": { zone: "balboa", place: "Quarry Heights guard gate, Ancón", prep: "active", early: 10, start: 9, bring: WALK, note: "Or meet in the Radisson lobby at 8:30 AM." },
  "gatun-fishing-19": { zone: "gamboa", place: "Gamboa pier", prep: "active", bus: { stops: ["radisson", "marriott"], first: 6 }, end: 15, bring: "long sleeves, wide hat, sunblock, bug spray" },
  "gatun-cruise-19": { zone: "amador", place: "Leaves from the Radisson", prep: "day", bus: { stops: ["radisson"], first: 8, unsure: true }, bring: "closed shoes, hat, sunscreen, camera" },
  "prado-19": PRADO, "prado-20": PRADO,
  "carimanola-19": { zone: "balboa", place: "Balboa Union Church", prep: "day", bring: "apron, closed-toe shoes, cash", note: "A group leaves the Radisson at 11:15 AM." },
  "reprosa-19": { zone: "costa", place: "Reprosa workshop, Costa del Este", prep: "day", bus: { stops: ["radisson"], first: 12.5 }, bring: "comfortable shoes, no flip-flops" },
  "reprosa-21": { zone: "costa", place: "Reprosa workshop, Costa del Este", prep: "day", bus: { stops: ["radisson"], first: 8.5 }, bring: "comfortable shoes, no flip-flops" },
  "coffee-house-19": { zone: "balboa", place: "Theatre Guild of Ancon", prep: "day", start: 19, end: 20.75, bring: "cash for the bar" },
  "summit-20": { zone: "clayton", place: "Summit Gardens", prep: "day", bus: { stops: ["radisson", "marriott", "holiday"], first: 8 }, bring: `${WALK}, bug spray` },
  "sprague-20": { zone: "balboa", place: "Canal Administration Building and art stops", prep: "day", bus: { stops: ["radisson"], first: 10.5 }, bring: "comfortable shoes, water" },
  "miraflores-20": { ...LOCKS, bus: { stops: ["radisson", "marriott", "holiday"], first: 11 } },
  "locks-21": { ...LOCKS, bus: { stops: ["radisson", "marriott", "holiday"], first: 12.5 } },
  "chiva-20": { zone: "amador", place: "Canal House, Amador (a walk from the Radisson)", prep: "day", bring: "casual clothes, camera" },
  "vip-bay-cruise-20": { zone: "amador", place: "Canal House pier, Amador (to be confirmed)", prep: "day", early: 30, bring: "no flip-flops, camera" },
  "golf-21": { zone: "gamboa", place: "Tucan golf club", prep: "active", bus: { stops: ["radisson", "marriott", "holiday"], first: 6, sameTime: true }, end: 16, bring: "clubs, golf shirt, hat, sunscreen", note: "Shotgun start at 8 AM; the bus is back around 4 PM." },
  "museums-21": { zone: "casco", place: "BioMuseo, Canal Museum, Mola Museum", prep: "day", bus: { stops: ["marriott", "radisson"], first: 12 }, bring: "walking shoes, sunblock" },
  "chicken-21": { zone: "albrook", place: "Marriott, Albrook", prep: "dressy", at: "marriott", bring: "smart dress, no flip-flops" },
  "railway-22": TRAIN, "dome-car-22": TRAIN,
  "pin-ding-22": { zone: "balboa", place: "Mi Pueblito, Ancón", prep: "dressy", bring: "a touch of Panama; eat first, there's no food", note: "Limited parking: share a ride." },
  "jamboree-23": { zone: "amador", place: "Radisson pool, Amador", prep: "active", at: "radisson", early: 0, bring: "swimsuit, towel, hat, sunscreen" },
  "move-causeway-23": { zone: "amador", place: "Radisson lobby, Amador", prep: "active", at: "radisson", early: 5, bring: WALK, note: "Canceled if it rains." },
  "mega-cruise-23": { zone: "amador", place: "Amador Causeway", prep: "dressy", early: 45, bus: { stops: ["marriott", "radisson"], first: 18.5, unsure: true }, bring: "closed-toe shoes, no flip-flops; get your wristband first" },
  "taboga-24": { zone: "amador", place: "Marina Flamenco, Amador (next to the duty-free shop)", prep: "active", early: 40, bring: "hat, sunscreen, comfortable shoes" },
  [NAPOLI_KEY]: { zone: "city", place: "Restaurante Napoli", prep: "day", early: 10, start: 11.5, end: 13.5, note: "Two hours is our guess for lunch." },
  // No start time has been announced on the site yet.
  [YACHT_KEY]: { zone: "city", place: `${VENUE_NAME}, Avenida Balboa`, prep: "dressy", early: 15, start: 19, end: 24, soft: true, note: "There's a gate at the marina: look up what to say at bhs87.com before you go." },
};

/** Part of town from a place description (used for the class photo, whose place is only known after sign-in). */
export function zoneFromText(text: string): Zone | null {
  const t = text.toLowerCase();
  const hit: [RegExp, Zone][] = [[/amador|causeway|flamenco/, "amador"], [/albrook|corozal/, "albrook"], [/clayton|miraflores/, "clayton"], [/casco/, "casco"],
    [/costa del este/, "costa"], [/gamboa/, "gamboa"], [/avenida balboa|obarrio|bella vista|downtown/, "city"], [/balboa|anc[oó]n/, "balboa"]];
  return hit.find(([re]) => re.test(t))?.[1] ?? null;
}

export type BlockKind = "event" | "class" | "ready" | "travel" | "own";
export interface Block { kind: BlockKind; start: number; end: number; title: string; sub?: string; key?: string; about?: boolean }
export interface PlannedEvent { key: string; title: string; start: number; end: number; about: boolean; place: string; leaveBy: number; how: string; bring?: string; notes: string[] }
export interface DayPlan { iso: string; label: string; blocks: Block[]; events: PlannedEvent[]; loose: string[]; warnings: string[] }

/** 13.5 -> "1:30 PM"; 24.5 -> "12:30 AM". */
export function clock(h: number): string {
  const t = Math.round(h * 60), hh = Math.floor(t / 60) % 24, mm = t % 60;
  return `${hh % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh < 12 ? "AM" : "PM"}`;
}
/** Earlier, to the nearest five minutes. */
const down5 = (h: number) => Math.floor(Math.round(h * 60) / 5) * 5 / 60;
export function dayLabel(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

interface Stop { key: string; title: string; cls: boolean; iso: string; start: number; end: number; about: boolean; l: Logistics; notes: string[] }
interface Base { zone: Zone; hotel: Hotel | null; ride: Ride; extra: number }

/** When to be where, and how, starting from a part of town (and a hotel, if they're at one). */
function reach(s: Stop, from: Zone, hotel: Hotel | null, ride: Ride, extra: number): { leave: number; arrive: number; how: string; bus?: number } {
  const { l } = s;
  if (l.at && hotel === l.at) { const a = s.start - 5 / 60; return { leave: a, arrive: a, how: "It's at your hotel" }; }
  if (l.bus) {
    const { stops, first, sameTime, unsure } = l.bus;
    const busAt = (h: Hotel) => first + (sameTime ? 0 : stops.indexOf(h) * 0.25);
    const about = (h: Hotel) => (unsure || (!sameTime && stops.indexOf(h) > 0) ? "about " : "");
    if (hotel && stops.includes(hotel)) { const a = busAt(hotel) - 0.25; return { leave: a, arrive: a, bus: busAt(hotel), how: `In the lobby by ${clock(a)}; bus leaves ${about(hotel)}${clock(busAt(hotel))}` }; }
    const near = [...stops].sort((a, b) => travelHours(from, HOTELS[a].zone, s.iso, 12, ride) - travelHours(from, HOTELS[b].zone, s.iso, 12, ride))[0];
    const a = busAt(near) - 20 / 60;
    return { leave: down5(a - travelHours(from, HOTELS[near].zone, s.iso, a - 0.5, ride) - extra), arrive: a, bus: busAt(near), how: `Get to the ${HOTELS[near].short} by ${clock(a)}; bus leaves ${about(near)}${clock(busAt(near))}` };
  }
  const a = s.start - (l.early ?? 15) / 60;
  return { leave: down5(a - travelHours(from, l.zone, s.iso, a - 0.5, ride) - extra), arrive: a, how: `${ride === "car" ? "Drive" : "Ride"} to ${l.place}; be there by ${clock(a)}` };
}
/** Where the event leaves you, and when you'd be back. */
function back(s: Stop, b: Base): { from: Zone; home: number } {
  const { l } = s;
  if (l.at && l.at === b.hotel) return { from: b.zone, home: s.end };
  if (l.bus) {
    if (b.hotel && l.bus.stops.includes(b.hotel)) return { from: b.zone, home: s.end };
    const near = [...l.bus.stops].sort((x, y) => travelHours(HOTELS[x].zone, b.zone, s.iso, 12, b.ride) - travelHours(HOTELS[y].zone, b.zone, s.iso, 12, b.ride))[0];
    return { from: HOTELS[near].zone, home: s.end + travelHours(HOTELS[near].zone, b.zone, s.iso, s.end, b.ride) + b.extra };
  }
  return { from: l.zone, home: s.end + travelHours(l.zone, b.zone, s.iso, s.end, b.ride) + b.extra };
}

export interface WeekInput {
  person: Person; catalog: ClassEvent[]; activities: Activity[]; eventPlans: EventPlan[]; photo: PhotoDetails | null; stay: Stay | null; own: OwnItem[];
}

export function buildWeek({ person, catalog, activities, eventPlans, photo, stay, own }: WeekInput): DayPlan[] {
  const unknown = !stay || (!stay.hotel && !stay.zone);
  // Nothing said yet: plan from downtown with a little extra, so nobody is late.
  const base: Base = { hotel: stay?.hotel ?? null, zone: stay?.hotel ? HOTELS[stay.hotel].zone : stay?.zone ?? "city", ride: stay?.ride ?? "unsure", extra: unknown ? 0.25 : 0 };
  const yacht = effectiveYacht(person);
  const picked = pickedEvents(effectiveAnswers(person), yacht, catalog);
  const napoli = parseTimeRange(eventPlans.find((p) => p.activity_id === "napoli")?.start_time ?? null);
  const stops: Stop[] = [];
  const loose: Record<string, string[]> = {};
  for (const { event: e, answer } of picked) {
    const notes: string[] = [];
    if (e.key === CLASS_PHOTO_KEY) {
      if (!photo) { (loose[e.date] ??= []).push("Class photo before the Dinner/Dance (sign in for the time)"); continue; }
      stops.push({ key: e.key, title: "Class Photo", cls: true, iso: photo.date, start: photo.start_hour, end: photo.start_hour + 0.75, about: false, notes,
        l: { zone: zoneFromText(`${photo.place_long} ${photo.maps_query}`) ?? "city", place: photo.place, prep: yacht === "planning" || yacht === "paid" ? "dressy" : "day", early: 15 } });
      continue;
    }
    const l: Logistics = LOGISTICS[e.key] ?? { zone: "city", place: "Meeting point: check your ticket", prep: "day", early: 30, soft: true };
    if (l.note) notes.push(l.note);
    if (e.kind === "mievento" && answer === "planning") notes.push(e.soldOut ? "Sold out, and you haven't marked a ticket." : e.price ? "You still need a ticket." : "Free, but get your ticket on MiEvento.");
    const live = parseTimeRange(e.timeLabel);
    const fallback: Record<string, number> = { m: 8, a: 13, e: 19 };
    const start = (e.key === NAPOLI_KEY && napoli?.start) || l.start || live?.start || fallback[e.periods[0]] || 9;
    const end = Math.max(l.end ?? live?.end ?? start + 3, start + 0.5);
    const about = !!l.soft || (!live && l.start === undefined);
    if (about) notes.unshift(`Time not confirmed: we've assumed ${clock(start)}.`);
    stops.push({ key: e.key, title: e.name.replace(/ at Club de Yates y Pesca$/, "").replace(/ \(BHS '87\)$/, ""), cls: e.kind === "class", iso: e.date, start, end, about, l, notes });
  }
  // Things on their calendar without a clock time (beach day, Bocas, ...).
  const pickedKeys = new Set(picked.map((p) => p.event.key));
  for (const [iso, day] of Object.entries(canonicalSlots(person.slots))) {
    for (const p of PERIODS) {
      const t = day?.[p]?.t;
      if (!t || pickedKeys.has(t) || t === YACHT_KEY) continue;
      const text = `${PERIOD_LABEL[p]}: ${labelForTag(t, activities)}`;
      if (!(loose[iso] ??= []).includes(text)) loose[iso].push(text);
    }
  }
  const days: DayPlan[] = [];
  let lastEnd = -Infinity; // hours since the first day began
  for (let iso = person.arrival, n = 0; iso <= person.departure && n < 31; iso = addDays(iso, 1), n += 1) {
    const list = stops.filter((s) => s.iso === iso).sort((a, b) => a.start - b.start || a.end - b.end);
    const blocks: Block[] = [], events: PlannedEvent[] = [], warnings: string[] = [];
    let dressed = false;
    list.forEach((s, i) => {
      const prev = list[i - 1];
      const r = reach(s, base.zone, base.hotel, base.ride, base.extra);
      let { leave, how } = r;
      // At a later stop the day starts when the bus reaches them.
      let start = Math.max(s.start, r.bus ?? 0);
      const home = prev ? back(prev, base) : null;
      const ready = prev && (s.l.prep !== "dressy" || dressed) ? 0.25 : PREP[s.l.prep];
      if (!prev || home!.home + ready <= leave) {
        if (prev && home!.home > prev.end) blocks.push({ kind: "travel", start: prev.end, end: home!.home, title: "Head back" });
        blocks.push({ kind: "ready", start: leave - ready, end: leave, title: s.l.prep === "dressy" && !dressed ? "Dress up" : prev ? "Freshen up" : "Get ready" });
        if (r.arrive > leave) blocks.push({ kind: "travel", start: leave, end: r.arrive, title: "On your way" });
        if (s.l.prep === "dressy") dressed = true;
      } else {
        // No time to go back in between: go straight there.
        const d = reach(s, home!.from, null, base.ride, 0);
        leave = d.leave; start = Math.max(s.start, d.bus ?? 0); how = `Go straight there. ${d.how}`;
        if (s.start < prev.end) warnings.push(`${prev.title} and ${s.title} overlap. Pick one, or leave early.`);
        else if (d.leave < prev.end) warnings.push(`Tight: leave ${prev.title} by ${clock(d.leave)} to make ${s.title}.`);
        const from = Math.max(Math.min(d.leave, d.arrive), Math.min(prev.end, d.arrive));
        if (d.arrive > from) blocks.push({ kind: "travel", start: from, end: d.arrive, title: "Straight there" });
        if (s.l.prep === "dressy" && !dressed) {
          events[events.length - 1].notes.unshift(`Dress for ${s.title} before you leave, or take a change of clothes: there's no time to go back.`);
          dressed = true;
        }
      }
      blocks.push({ kind: s.cls ? "class" : "event", start, end: s.end, title: s.title, sub: s.l.place, key: s.key, about: s.about });
      // Time on the bus or checking in, so the chart has no unexplained gap.
      const arrive = Math.max(...blocks.filter((b) => b.kind !== "class" && b.kind !== "event" && b.end <= start).map((b) => b.end), -1);
      if (arrive > 0 && start - arrive > 0.05 && start - arrive <= 2.3) blocks.push({ kind: "travel", start: arrive, end: start, title: s.l.bus ? "Bus" : "Check in" });
      events.push({ key: s.key, title: s.title, start, end: s.end, about: s.about, place: s.l.place, leaveBy: leave, how, bring: s.l.bring, notes: [...s.notes] });
      if (i === list.length - 1) {
        const h = back(s, base);
        if (h.home > s.end) blocks.push({ kind: "travel", start: s.end, end: h.home, title: "Head back" });
      }
    });
    for (const o of own.filter((x) => x.date === iso)) {
      const hit = blocks.find((b) => b.kind !== "own" && o.start < b.end && b.start < o.end);
      if (hit) warnings.push(`"${o.title}" overlaps with ${hit.kind === "event" || hit.kind === "class" ? hit.title : `time to get to or from your event (${clock(hit.start)} to ${clock(hit.end)})`}.`);
      blocks.push({ kind: "own", start: o.start, end: o.end, title: o.title, key: o.id });
    }
    blocks.sort((a, b) => a.start - b.start || a.end - b.end);
    if (blocks.length) {
      const first = n * 24 + blocks[0].start;
      if (first - lastEnd < 7) warnings.unshift(`Short night: you're back around ${clock(lastEnd - (n - 1) * 24)}, and up by ${clock(blocks[0].start)}.`);
      lastEnd = n * 24 + Math.max(...blocks.map((b) => b.end));
    }
    days.push({ iso, label: dayLabel(iso), blocks, events, loose: loose[iso] ?? [], warnings });
  }
  return days;
}

/** Days worth a column: all of a short trip; for a long one, empty days at either end are left off. */
export function printDays(days: DayPlan[], max = 8): DayPlan[] {
  const busy = (d: DayPlan) => d.blocks.length > 0 || d.loose.length > 0;
  let a = 0, b = days.length;
  while (b - a > max && b > a && !busy(days[b - 1])) b -= 1;
  while (b - a > max && !busy(days[a])) a += 1;
  return days.slice(a, b);
}
export function hourRange(days: DayPlan[]): [number, number] {
  const all = days.flatMap((d) => d.blocks);
  return [Math.min(7, ...all.map((b) => Math.floor(b.start))), Math.max(22, ...all.map((b) => Math.ceil(b.end)))];
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
/** Panama is UTC-5 all year. */
function icsTime(iso: string, h: number): string {
  return new Date(Date.parse(`${iso}T05:00:00Z`) + Math.round(h * 60) * 60_000).toISOString().replace(/[-:]|\.\d+/g, "");
}
/** Calendar file: each event, with an alert 15 minutes before it's time to leave. */
export function weekIcs(days: DayPlan[], now = new Date()): string {
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//bhs87.com//My week//EN"];
  const add = (iso: string, key: string, start: number, end: number, title: string, place: string, desc: string, alert: number) => out.push(
    "BEGIN:VEVENT", `UID:${key}-${iso}@bhs87.com`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART:${icsTime(iso, start)}`, `DTEND:${icsTime(iso, end)}`,
    `SUMMARY:${icsText(title)}`, ...(place ? [`LOCATION:${icsText(place)}`] : []), ...(desc ? [`DESCRIPTION:${icsText(desc)}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Time to get going", `TRIGGER:-PT${alert}M`, "END:VALARM", "END:VEVENT");
  for (const d of days) {
    for (const e of d.events) add(d.iso, e.key.replace(/[^\w-]/g, ""), e.start, e.end, e.about ? `${e.title} (time not confirmed)` : e.title, e.place,
      [`Leave by ${clock(e.leaveBy)}. ${e.how}.`, e.bring ? `Bring: ${e.bring}.` : "", ...e.notes].filter(Boolean).join("\n"), Math.max(15, Math.round((e.start - e.leaveBy) * 60) + 15));
    for (const b of d.blocks) if (b.kind === "own") add(d.iso, b.key ?? "own", b.start, b.end, b.title, "", "", 30);
  }
  return [...out, "END:VCALENDAR", ""].join("\r\n");
}

// ---------------------------------------------------------------- kept on this device only
const KEY = "bhs87-my-week";
export function loadWeekPrefs(): { stay: Stay | null; own: OwnItem[] } {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { stay?: Stay; own?: OwnItem[] } | null;
    const s = v?.stay;
    const stay = s ? { hotel: s.hotel && s.hotel in HOTELS ? s.hotel : null, zone: ORDER.includes(s.zone as Zone) ? s.zone : null, ride: (["uber", "car", "unsure"] as Ride[]).includes(s.ride) ? s.ride : "unsure" as Ride } : null;
    const own = (Array.isArray(v?.own) ? v!.own! : []).filter((o) => o && typeof o.title === "string" && /^\d{4}-\d\d-\d\d$/.test(o.date) && Number.isFinite(o.start) && Number.isFinite(o.end));
    return { stay, own };
  } catch { return { stay: null, own: [] }; }
}
export function saveWeekPrefs(v: { stay: Stay | null; own: OwnItem[] }): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage blocked: kept until the page closes */ }
}
