// CZR BHS87 Reunion — core data model, date/schedule logic, Supabase REST client,
// and CSV export. This mirrors the behavior of the live reference site at
// https://czr-bhs87-reunion.vercel.app, reconstructed from its production bundle
// and its actual Supabase schema (project esfwaptssbqueayefvrj).
//
// Architecture note: this app talks directly to Supabase's REST endpoints from
// the browser using the public anon key. That is safe because every table has
// Row Level Security enabled — anonymous visitors can select/insert into
// `people`, and can only update/delete rows whose `email` matches their signed-in
// email claim (case-insensitively). There is no custom Express API for data.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Period = "m" | "a" | "e";
export type SlotStatus = "ok" | "maybe" | "busy" | "private" | "pool-day";

export interface SlotValue {
  s: SlotStatus;
  /** Present when s === "busy": the scheduled-event id (or "czr-<activityId>" for a group-planned sub-event) this slot is tied to. */
  t?: string;
}

export type DaySlots = Partial<Record<Period, SlotValue>>;
export type PersonSlots = Record<string, DaySlots>; // keyed by ISO date

export interface Person {
  id?: string;
  name: string;
  email?: string | null;
  arrival: string; // ISO date
  departure: string; // ISO date
  slots: PersonSlots;
  interests: string[];
  attending?: boolean | null; // Ticket-check: true = "Count me in", false = "Not sure yet", null = unanswered
  volunteer_support?: boolean | null;
  volunteer_lead?: boolean | null;
  yacht_paid?: boolean | null;
  mievento_intents?: Record<string, string> | null;
  /** Per sub-event ticket status for the 4 "tickets coming soon" MiEvento events (keyed by ScheduledEvent id), e.g. `{ "mega-cruise-23": { status: "purchased" } }`. */
  mievento_ticket_status?: Record<string, MieventoTicketEntry> | null;
  /** Wed 20 Yacht Club answer (2026-11 revamp). Kept in step with yacht_paid by a DB trigger. */
  yacht_status?: "planning" | "paid" | "not_attending" | null;
  /** Events grid answers keyed by class-event key, e.g. { "golf-21": "purchased", "napoli-lunch-20": "planning" }. */
  event_answers?: Record<string, "planning" | "purchased"> | null;
  /** Interest pill -> the open slots ("2027-01-21:e") the person would join it in. */
  pill_slots?: Record<string, string[]> | null;
  updated_at?: string;
  /** Private test-account entry — visible only to that account (and admins in the directory). */
  is_test?: boolean;
}

export type MieventoTicketStatusValue = "not_registered" | "researching" | "purchased";

export interface MieventoTicketEntry {
  status: MieventoTicketStatusValue;
  /** Optional free text: "is there any other info that would help you decide to go?" */
  note?: string;
}

export interface Activity {
  id: string;
  label: string;
  suggested_by?: string | null;
}

export interface ScheduledEvent {
  id: string;
  label: string;
  note?: string;
  days: string[];
  autoSlots?: Period[];
  blue?: boolean;
  soft?: boolean;
  soon?: boolean;
}

export interface ClusterResource {
  id?: string;
  activity_id: string;
  label: string;
  url: string;
  suggested_by?: string | null;
  created_at?: string;
}

export interface ClusterLead {
  id?: number;
  activity_id: string;
  lead_name?: string | null;
  lead_email?: string | null;
  /** Only filled for classmates with a confirmed name. */
  chat_link?: string | null;
  /** The event has a WhatsApp group (everyone sees this). */
  has_group?: boolean;
  created_at?: string;
}

export type EventPlanStatus = "open" | "full" | "cancelled";

export interface EventPlan {
  id?: number;
  activity_id: string;
  status: EventPlanStatus;
  event_date?: string | null;
  start_time?: string | null;
  venue?: string | null;
  max_size?: number | null;
  cost?: string | null;
  notes?: string | null;
  updated_by?: string | null;
  updated_at?: string;
}

export interface DayInfo {
  iso: string;
  weekday: string;
  label: string;
  short: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Payment phone for the Yacht Club '87 Dinner/Dance. Shown only to signed-in classmates. */
export const ZELLE_PHONE = "813-966-8151";
/** How to pay, worded for signed-in classmates; visitors are asked to sign in instead. */
export function yachtPayHow(signedIn: boolean): string {
  return signedIn
    ? `Zelle ${ZELLE_PHONE} (or text to request a mailing address)`
    : "sign in to see how to pay";
}

export const START_DATE = "2027-01-09";
export const END_DATE = "2027-01-30";
export const MIEVENTO_START = "2027-01-17";
export const MIEVENTO_END = "2027-01-24";
export const EXPECTED_HEADCOUNT = 62;

export const PERIODS: Period[] = ["m", "a", "e"];
export const PERIOD_LABEL: Record<Period, string> = { m: "Morning", a: "Afternoon", e: "Evening" };
export const PERIOD_SHORT: Record<Period, string> = { m: "AM", a: "PM", e: "EVE" };

export const STATUSES: SlotStatus[] = ["ok", "maybe", "busy", "private"];
/** Long labels, used in the CSV export and legend. */
export const STATUS_LABEL: Record<SlotStatus, string> = {
  ok: "Available",
  maybe: "Possibly available",
  busy: "Existing event",
  private: "Private / unavailable",
  "pool-day": "Drinking All Day at the Pool",
};
/** Compact labels used in the slot grid itself (busy is overridden by mieventoOrEventLabel()). */
export const STATUS_SHORT: Record<SlotStatus, string> = {
  ok: "Available",
  maybe: "Maybe",
  busy: "MiEvento",
  private: "Private",
  "pool-day": "Drinking All Day at the Pool",
};

/** Shoulder days: outside the core MiEvento window, on either end of the trip. */
const SHOULDER_START: string[] = [
  "2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12",
  "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16",
];
const SHOULDER_END: string[] = [
  "2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29", "2027-01-30",
];

/** Dates eligible for the open-ended "Drinking All Day at the Pool" commitment. */
const POOL_DAY_DATES: string[] = [
  "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18",
  "2027-01-19", "2027-01-20", "2027-01-21", "2027-01-22", "2027-01-23", "2027-01-24",
  "2027-01-25", "2027-01-26", "2027-01-27",
];

/** The Yacht Club dinner/dance is locked onto every new entry: Wed Jan 20, evening. */
const YACHT_LOCK = { iso: "2027-01-20", slot: "e" as Period, tag: "yacht-club" };

export interface ClusterThresholds {
  publicTop: number;
  publicMinInterest: number;
  candidateAt: number;
  spinoffAt: number;
}

/** Fallback defaults, used until the shared `app_settings` row loads (or when stubbed). */
export const CLUSTER_THRESHOLDS: ClusterThresholds = {
  publicTop: 2,
  publicMinInterest: 4,
  candidateAt: 10,
  spinoffAt: 20,
};

/** Baseline interest/activity pills (BHS87-only activities the group can organize). */
export const BASE_ACTIVITIES: Activity[] = [
  // One Napoli everywhere (owner, 2026-11-19): same name as the class event "napoli-lunch-20".
  { id: "napoli", label: "Napoli Lunch (BHS '87)" },
  { id: "casino", label: "Casino Night" },
  { id: "deep-sea-fishing", label: "Charter Deep-Sea Fishing but send catch to restaurant" },
  { id: "coronado", label: "Coronado Beach" },
  { id: "cruise-87", label: "Chiva 87" },
  { id: "railway-87", label: "Exclusive Railway for 87" },
  { id: "escape-room", label: "Escape Room" },
  { id: "hiking", label: "Hiking" },
  { id: "scuba-diving", label: "Scuba Diving" },
  { id: "sky-diving", label: "Sky Diving" },
  { id: "shopping", label: "Shopping" },
  { id: "karaoke", label: "Karaoke" },
  { id: "bay-cruise-87", label: "Bay Cruise Exclusive for 87" },
  { id: "golf", label: "Another Golf Day exclusive for 87" },
  { id: "bowling", label: "Bowling" },
  { id: "chicken-coup", label: "Chicken coup" },
  { id: "pin-ding", label: "Exclusive 87 Ping Ding" },
  { id: "poolside-87", label: "Exclusive Poolside for 87" },
  { id: "jog-amador-causeway", label: "Jog Amador Causeway" },
  { id: "pickleball", label: "Pickleball" },
  { id: "rooftop-dinner-casco", label: "Rooftop dinner casco" },
  { id: "tennis-doubles", label: "Tennis doubles" },
];

/**
 * Pills no longer shown or offered: the first five duplicate MiEvento events, and Napoli is now
 * a class event in the events grid. Existing picks stay in the database untouched.
 */
// Sky Diving and Charter Deep-Sea Fishing removed by the owner (2026-11-27).
export const HIDDEN_PILL_IDS = ["railway-87", "pin-ding", "golf", "bay-cruise-87", "chicken-coup", "napoli", "poolside-87", "deep-sea-fishing", "sky-diving"];

/**
 * "Exclusive for 87" activities kept out of the Group dashboard's interest clusters and filter
 * (owner, 2026-11-19): MiEvento already runs these, so showing them would confuse people.
 * Chiva 87 ("cruise-87") is the one exclusive that stays. "Chicken coup" is hidden too: the
 * MiEvento Midnite Chicken Coop (Thu 21) is the only chicken-coop event, offered in the timeslots.
 */
export const DASHBOARD_HIDDEN_IDS = ["railway-87", "bay-cruise-87", "golf", "pin-ding", "poolside-87", "chicken-coup", "deep-sea-fishing", "sky-diving"];

/**
 * Timeslots an organizer (event lead) has set for an activity via its open group plan,
 * as "YYYY-MM-DD:m|a|e" ids. Empty when no plan has a date yet.
 */
export function plannedSlotIds(activityId: string, eventPlans: EventPlan[]): string[] {
  return eventPlans
    .filter((p) => p.activity_id === activityId && p.status === "open" && p.event_date)
    .flatMap((p) => autoSlotsForTimeOfDay(activityTimeOfDay(activityId)).map((per) => `${p.event_date}:${per}`));
}

/** Typical time-of-day for an activity, used to auto-slot a group-planned sub-event. */
type TimeOfDay = "evening" | "afternoon" | "day" | "any";
const ACTIVITY_TIME_OF_DAY: Record<string, TimeOfDay> = {
  // Napoli lunch, Wed Jan 20 — reserves the Afternoon (12–5pm) slot.
  napoli: "afternoon",
  casino: "evening",
  "cruise-87": "evening",
  karaoke: "evening",
  "pin-ding": "evening",
  "rooftop-dinner-casco": "evening",
  "coffee-house": "evening",
  coronado: "day",
  "deep-sea-fishing": "day",
  "railway-87": "day",
  hiking: "day",
  "scuba-diving": "day",
  "sky-diving": "day",
  shopping: "day",
  "bay-cruise-87": "day",
  "jog-amador-causeway": "day",
  "tennis-doubles": "day",
  golf: "day",
  bowling: "any",
  "escape-room": "any",
  "chicken-coup": "any",
  "poolside-87": "any",
  pickleball: "day",
};

function activityTimeOfDay(activityId: string): TimeOfDay {
  return ACTIVITY_TIME_OF_DAY[activityId] ?? "any";
}

function autoSlotsForTimeOfDay(tod: TimeOfDay): Period[] {
  return tod === "evening" ? ["e"] : tod === "afternoon" ? ["a"] : tod === "day" ? ["m", "a"] : ["m", "a", "e"];
}

/** The full locked/scheduled events calendar (immutable — organizers manage this list, not attendees). */
export const SCHEDULED_EVENTS: ScheduledEvent[] = [
  { id: "yacht-club", label: "BHS '87 Dinner/Dance at Club de Yates y Pesca", note: "Wed 20 evening", days: ["2027-01-20"] },
  { id: "bocas", label: "Bocas Del Toro", days: SHOULDER_START },
  // Stable IDs preserve existing saved answers; only the displayed names change.
  { id: "vulcan", label: "Volcán", days: [...SHOULDER_START, ...SHOULDER_END] },
  { id: "cerro-punta", label: "Cerro Punta", days: SHOULDER_START },
  { id: "boquette", label: "Boquete", days: [...SHOULDER_START, ...SHOULDER_END] },
  { id: "transit-17", label: "Southbound Partial Transit", note: "Sun 17 morning & afternoon", days: ["2027-01-17"], autoSlots: ["m", "a"], blue: true },
  { id: "gold-coast-18", label: "Gold Coast Bus", note: "Mon 18 morning & afternoon", days: ["2027-01-18"], autoSlots: ["m", "a"], blue: true },
  { id: "chichipati-18", label: "Chichipati Fishing", note: "Mon 18, 6am-4pm", days: ["2027-01-18"], autoSlots: ["m", "a"], soft: true },
  { id: "gatun-fishing-19", label: "Gatun Fishing", note: "Tue 19 morning & afternoon", days: ["2027-01-19"], autoSlots: ["m", "a"] },
  { id: "gatun-cruise-19", label: "Family Gatun Cruise", note: "Tue 19 morning & afternoon", days: ["2027-01-19"], autoSlots: ["m", "a"], blue: true },
  { id: "reprosa-19", label: "Reprosa", note: "Tue 19, 12:30-3:30pm", days: ["2027-01-19"], autoSlots: ["a"], soft: true },
  { id: "prado-19", label: "El Prado/BHS Tour", note: "Tue 19 morning", days: ["2027-01-19"], autoSlots: ["m"] },
  { id: "prado-20", label: "El Prado/BHS Tour", note: "Wed 20 morning", days: ["2027-01-20"], autoSlots: ["m"], blue: true },
  { id: "summit-20", label: "Summit Gardens", note: "Wed 20, 8am-1:30pm", days: ["2027-01-20"], autoSlots: ["m", "a"], soft: true },
  { id: "sprague-20", label: "Sprague Art", note: "Wed 20, 10:30-3:30pm", days: ["2027-01-20"], autoSlots: ["m", "a"], soft: true },
  { id: "miraflores-20", label: "Miraflores Locks", note: "Wed 20, 11am-4pm", days: ["2027-01-20"], autoSlots: ["m", "a"], soft: true },
  { id: "golf-21", label: "Golf Tournament", note: "Thu 21, 8am-2pm", days: ["2027-01-21"], autoSlots: ["m", "a"] },
  { id: "reprosa-21", label: "Reprosa Tour", note: "Thu 21, 8:30-11:30am", days: ["2027-01-21"], autoSlots: ["m"] },
  { id: "museums-21", label: "Museums Tour", note: "Thu 21, 12:30-5pm", days: ["2027-01-21"], autoSlots: ["a"] },
  { id: "locks-21", label: "Locks Tour", note: "Thu 21, 12:30-5pm", days: ["2027-01-21"], autoSlots: ["a"] },
  { id: "chicken-21", label: "Midnite Chicken Coop", note: "Thu 21, 8pm-12am", days: ["2027-01-21"], autoSlots: ["e"] },
  { id: "railway-22", label: "Railway", note: "Fri 22 morning & afternoon", days: ["2027-01-22"], autoSlots: ["m", "a"], blue: true, soon: true },
  { id: "transit-22", label: "Southbound Partial Transit", note: "Fri 22, 9am-5pm", days: ["2027-01-22"], autoSlots: ["m", "a"] },
  { id: "pin-ding-22", label: "CZR PÍN DÍNG", note: "Fri 22, 8pm-1am", days: ["2027-01-22"], autoSlots: ["e"] },
  { id: "dome-car-22", label: "Railroad Dome Car", note: "Fri 22 morning & afternoon", days: ["2027-01-22"], autoSlots: ["m", "a"], blue: true, soon: true },
  { id: "coffee-house-19", label: "Coffee House 2027", note: "Tue 19 evening — tickets coming soon", days: ["2027-01-19"], autoSlots: ["e"], blue: true, soon: true },
  { id: "mega-cruise-23", label: "MEGA Cruise", note: "Sat 23 evening — tickets coming soon", days: ["2027-01-23"], autoSlots: ["e"], blue: true, soon: true },
  { id: "jamboree-23", label: "Jamboree", note: "Sat 23, 10am-6pm", days: ["2027-01-23"], autoSlots: ["m", "a"] },
  { id: "taboga-24", label: "Taboga Island", note: "Sun 24 all day", days: ["2027-01-24"], autoSlots: ["m", "a", "e"], blue: true },
  // Added 2026-11-19: MiEvento listings that weren't in the hand-kept list, plus the
  // BHS '87 Napoli lunch. Slots follow the class-events rules (lib/class-events.ts).
  { id: "move-ancon-18", label: "Move & Mingle Up Ancon Hill", note: "Mon 18, 8:30-11am", days: ["2027-01-18"], autoSlots: ["m"] },
  { id: "carimanola-19", label: "Carimañola Cooking Class", note: "Tue 19, 11:30am-2:30pm", days: ["2027-01-19"], autoSlots: ["a"] },
  { id: "chiva-20", label: "Chiva Parrandera", note: "Wed 20, 7-10pm", days: ["2027-01-20"], autoSlots: ["e"] },
  { id: "vip-bay-cruise-20", label: "VIP Bay Cruise", note: "Wed 20, 7-10pm", days: ["2027-01-20"], autoSlots: ["e"] },
  { id: "napoli-lunch-20", label: "Napoli Lunch (BHS '87)", note: "Wed 20 afternoon", days: ["2027-01-20"], autoSlots: ["a"] },
  { id: "move-causeway-23", label: "Move & Mingle Down The Causeway", note: "Sat 23, 8:30-9:30am", days: ["2027-01-23"], autoSlots: ["m"] },
  // Not offered on Sun 17 (owner, 2026-11-19): that day belongs to MiEvento's Partial Transit.
  { id: "coronado-25", label: "Coronado Beach", days: [...SHOULDER_START, ...SHOULDER_END] },
  { id: "el-valle-26", label: "El Valle", days: [...SHOULDER_START, ...SHOULDER_END] },
  { id: "pool-day", label: "Drinking All Day at the Pool", days: POOL_DAY_DATES },
  // Applies to every shoulder date (both ends of the trip) but never during the
  // core Jan 17–24 MiEvento window — see the period filter in eventsForDate().
  { id: "other", label: "Other commitment", note: "", days: [...SHOULDER_START, ...SHOULDER_END] },
];

const EVENT_LABEL_BY_ID: Record<string, string> = Object.fromEntries(
  SCHEDULED_EVENTS.map((e) => [e.id, e.label]),
);

// ---------------------------------------------------------------------------
// Live MiEvento status (from the daily ticket check), registered when tickets load.
// ---------------------------------------------------------------------------

export type LiveTicketStatus = "available" | "low" | "sold_out";
const LIVE_STATUS = new Map<string, LiveTicketStatus>();
let LIVE_EXTRAS: ScheduledEvent[] = [];

/**
 * Called with the latest daily ticket check:
 * - `status`: calendar event id → MiEvento status. Sold-out events stop being offered in the
 *   timeslot picker (except where that slot already holds it), and "tickets coming soon"
 *   placeholders switch off once a listing exists.
 * - `extras`: MiEvento listings with no hand-kept calendar entry yet (e.g. a newly released
 *   Tue 19 / Sat 23 evening event). They join the timeslot picker on their date and slots.
 */
export function setLiveEvents(status: Record<string, LiveTicketStatus>, extras: ScheduledEvent[]): void {
  LIVE_STATUS.clear();
  for (const [id, st] of Object.entries(status)) LIVE_STATUS.set(id, st);
  LIVE_EXTRAS = extras;
  for (const e of extras) { EVENT_LABEL_BY_ID[e.id] = e.label; SCHEDULED_EVENT_BY_ID[e.id] = e; }
}

/** MiEvento status for a calendar event id, if MiEvento lists it. */
export function liveStatusFor(id: string): LiveTicketStatus | undefined {
  return LIVE_STATUS.get(id);
}

/** Placeholder "tickets coming soon" only while MiEvento hasn't listed the event yet. */
function isStillSoon(e: ScheduledEvent): boolean {
  return !!e.soon && !LIVE_STATUS.has(e.id);
}

/** Note text without the "tickets coming soon" tail once tickets are on sale. */
function liveNote(e: ScheduledEvent): string | undefined {
  if (!e.note || isStillSoon(e)) return e.note;
  return e.note.replace(/\s*[—-]\s*tickets coming soon/i, "");
}

/** Curated venue/booking links per activity id, shown under each interest cluster. */
export const CLUSTER_RESOURCE_LINKS: Record<string, { label: string; url: string }[]> = {
  napoli: [
    { label: "Napoli Pizzeria 1 — TripAdvisor (reviews, photos, contact)", url: "https://www.tripadvisor.com/Restaurant_Review-g294480-d3578995-Reviews-Napoli_Pizzeria_1-Panama_City_Panama_Province.html" },
  ],
  "cruise-87": [
    { label: "Chiva Parrandera Tours — Private Chiva Hire", url: "https://chivaparranderatours.com/private-chiva-hire/" },
  ],
  "railway-87": [
    { label: "Panama Canal Tours — Railway packages", url: "https://panamacanal.tours/packages/railway" },
  ],
  "rooftop-dinner-casco": [
    { label: "CasaCasco — OpenTable (rooftop dining reservations)", url: "https://www.opentable.com/r/casacasco-panama" },
  ],
  "deep-sea-fishing": [
    { label: "Pescaya — charter listing & booking", url: "https://pescaya.com/en/listing_details/62?booking_days=1&booking_persons=1&booking_children=0&booking_date=&orderby=review" },
  ],
  coronado: [
    { label: "Coronado Luxury Club & Suites — Beach Club Day Pass (meals & drinks incl.)", url: "https://www.coronadoluxurysuites.com/en/day-pass-club/" },
    { label: "Hotel Coronado Thalasso & Spa — Day Pass", url: "https://www.hotelcoronado.com/de/day-pass.html" },
  ],
};

export const EVENT_PLAN_STATUS_LABEL: Record<EventPlanStatus, string> = {
  open: "Open",
  full: "Max capacity reached",
  cancelled: "Cancelled",
};

/** Per-day interest level a person can declare for the core MiEvento week (Jan 17–24). */
export type MieventoIntent = "very" | "somewhat" | "skip";
export const MIEVENTO_INTENTS: MieventoIntent[] = ["very", "somewhat", "skip"];
export const MIEVENTO_INTENT_LABEL: Record<MieventoIntent, string> = {
  very: "Very interested",
  somewhat: "Somewhat interested",
  skip: "Not this year",
};

/** The core MiEvento window as a list of DayInfo, for the interest triage dialog. */
export function mieventoDays(): DayInfo[] {
  return DAYS.filter((d) => d.iso >= MIEVENTO_START && d.iso <= MIEVENTO_END);
}

/** Where classmates go to actually buy MiEvento tickets. */
export const MIEVENTO_TICKET_URL = "https://www.mieventos.com/event-multiple-detail/czr-2027";

/** Suggestions, NOT default attendance. Keep ticket status separate from plans. */
export const SUGGESTED_MIEVENTO_IDS = [
  "coffee-house-19", "chicken-21", "railway-22", "pin-ding-22", "mega-cruise-23",
];

export function suggestedMieventoEvents(arrival: string, departure: string): ScheduledEvent[] {
  return SUGGESTED_MIEVENTO_IDS.flatMap((id) =>
    SCHEDULED_EVENTS.filter((event) =>
      event.id === id && event.days?.some((day) => day >= arrival && day <= departure),
    ),
  );
}

export function selectedSuggestedEvents(slots: PersonSlots, arrival: string, departure: string): string[] {
  return suggestedMieventoEvents(arrival, departure)
    .filter((event) => event.days?.some((day) =>
      PERIODS.some((period) => slots[day]?.[period]?.s === "busy" && slots[day]?.[period]?.t === event.id),
    ))
    .map((event) => event.id);
}

/** Only called after explicit review. Unrelated slots and the Yacht lock survive. */
export function applySuggestedEvents(
  slots: PersonSlots, arrival: string, departure: string, selected: string[],
): PersonSlots {
  const next: PersonSlots = Object.fromEntries(
    Object.entries(slots).map(([day, periods]) => [day, { ...periods }]),
  );
  for (const event of suggestedMieventoEvents(arrival, departure)) {
    for (const day of event.days ?? []) {
      if (day < arrival || day > departure || !next[day]) continue;
      for (const period of event.autoSlots ?? []) {
        if (isYachtLockSlot(day, period)) continue;
        if (selected.includes(event.id)) {
          // Preserve existing partial-day answers when reconfirming an old choice.
          const alreadySelected = PERIODS.some((p) => slots[day]?.[p]?.s === "busy" && slots[day]?.[p]?.t === event.id);
          if (!alreadySelected) next[day][period] = { s: "busy", t: event.id };
        } else if (next[day][period]?.t === event.id) {
          next[day][period] = { s: "ok" };
        }
      }
    }
  }
  return next;
}

export const MIEVENTO_TICKET_STATUSES: MieventoTicketStatusValue[] = ["not_registered", "researching", "purchased"];
export const MIEVENTO_TICKET_STATUS_LABEL: Record<MieventoTicketStatusValue, string> = {
  not_registered: "Haven't registered yet",
  researching: "Looking into it",
  purchased: "Purchased my tickets",
};

/**
 * The MiEvento sub-events flagged "tickets coming soon" in the schedule —
 * these are the ones that make up the MiEvento shopping list, since they're
 * the events classmates still need to go register/pay for externally.
 */
export function mieventoShoppingEvents(): ScheduledEvent[] {
  return SCHEDULED_EVENTS.filter((e) => e.blue);
}

/** Tallies each ticket status across everyone, for one MiEvento sub-event id. */
export function mieventoTicketTally(people: Person[], eventId: string): Record<MieventoTicketStatusValue, number> {
  const tally: Record<MieventoTicketStatusValue, number> = { not_registered: 0, researching: 0, purchased: 0 };
  for (const p of people) {
    const entry = p.mievento_ticket_status?.[eventId];
    if (entry?.status) tally[entry.status] += 1;
  }
  return tally;
}

export const MAINTENANCE_PIN = "3817";

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const dropdownDateFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export interface DateOption {
  value: string;
  label: string;
}

/**
 * Milestone suffixes shown in the Arrive/Depart dropdowns next to specific dates,
 * matching the style of the "or earlier"/"or later" boundary suffixes below
 * (plain date label + a space + this text — no extra punctuation).
 */
/**
 * The venue, by its Spanish name everywhere (owner, 2026-12-11), so classmates and drivers find the right place:
 * Club de Yates y Pesca on Avenida Balboa (Balboa Avenue), at the marina on the Bay of Panama.
 */
export const VENUE_NAME = "Club de Yates y Pesca";
export const VENUE_ADDRESS = "Avenida Balboa (Balboa Avenue), at the marina on the Bay of Panama, Panama City";

/**
 * The venue name used to be hidden before sign-in (owner rule 2026-11-29). Owner, 2026-12-11: say "Club de Yates y Pesca"
 * everywhere, for everyone. Kept as a pass-through so the call sites stay readable.
 */
export function publicDinner(text: string, _signedIn: boolean): string {
  return text;
}

const MILESTONE_LABELS: Record<string, string> = {
  "2027-01-17": "CZR Begins",
  "2027-01-20": "BHS '87 class photo + Dinner (Club de Yates y Pesca)",
  "2027-01-24": "CZR Ends",
};

function withMilestone(iso: string, base: string, signedIn: boolean): string {
  const milestone = MILESTONE_LABELS[iso];
  return milestone ? `${base} ${publicDinner(milestone, signedIn)}` : base;
}

/** Arrive dropdown options: plain dates Jan 9–30, with "or earlier" suffix on the first (boundary) option, and milestone suffixes (CZR Begins/Ends, Yacht Club Dinner) on their dates. */
export function arriveOptions(signedIn = true): DateOption[] {
  return DAYS.map((d, i) => {
    const base = i === 0 ? `${dropdownDateFmt.format(parseISO(d.iso))} or earlier` : dropdownDateFmt.format(parseISO(d.iso));
    return { value: d.iso, label: withMilestone(d.iso, base, signedIn) };
  });
}

/** Depart dropdown options: plain dates Jan 9–30, with "or later" suffix on the last (boundary) option, and milestone suffixes (CZR Begins/Ends, Yacht Club Dinner) on their dates. */
export function departOptions(signedIn = true): DateOption[] {
  return DAYS.map((d, i) => {
    const base = i === DAYS.length - 1 ? `${dropdownDateFmt.format(parseISO(d.iso))} or later` : dropdownDateFmt.format(parseISO(d.iso));
    return { value: d.iso, label: withMilestone(d.iso, base, signedIn) };
  });
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

const weekdayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const monthDayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Every day in the reunion window, Jan 9–30, 2027. */
export const DAYS: DayInfo[] = (() => {
  const out: DayInfo[] = [];
  let cursor = START_DATE;
  while (cursor <= END_DATE) {
    const d = parseISO(cursor);
    const weekday = weekdayFmt.format(d);
    out.push({
      iso: cursor,
      weekday,
      label: `${weekday}, ${monthDayFmt.format(d)}`,
      short: `${weekday} ${monthDayFmt.format(d)}`,
    });
    cursor = addDays(cursor, 1);
  }
  return out;
})();

export function formatDateRange(startIso: string, endIso: string): string {
  if (startIso === endIso) return monthDayFmt.format(parseISO(startIso));
  const start = DAYS.find((d) => d.iso === startIso);
  const end = DAYS.find((d) => d.iso === endIso);
  if (start && end) {
    const s = monthDayFmt.format(parseISO(start.iso));
    const e = monthDayFmt.format(parseISO(end.iso));
    return start.iso.slice(0, 7) === end.iso.slice(0, 7) ? `${s} – ${e.split(" ")[1]}` : `${s} – ${e}`;
  }
  return `${startIso} – ${endIso}`;
}

// ---------------------------------------------------------------------------
// Schedule / status business logic
// ---------------------------------------------------------------------------

/** True for the pre-/post-MiEvento shoulder days (loosely organized, not the core group window). */
export function isShoulderDay(iso: string): boolean {
  return SHOULDER_START.includes(iso) || SHOULDER_END.includes(iso);
}

/** Whichever of "MiEvento" or "Event/Activity" a busy slot on this date should be labeled. */
export function mieventoOrEventLabel(iso: string): "MiEvento" | "Event/Activity" {
  return iso >= MIEVENTO_START && iso <= MIEVENTO_END ? "MiEvento" : "Event/Activity";
}

/** Whether a scheduled event applies to a given date. */
export function eventAppliesToDate(eventId: string, iso: string): boolean {
  const event = SCHEDULED_EVENTS.find((e) => e.id === eventId) ?? LIVE_EXTRAS.find((e) => e.id === eventId);
  return !!event?.days.includes(iso);
}

/**
 * The events selectable as a "busy" reason for a given date (excludes yacht-club; excludes
 * pool-day — that's now its own standalone status, see statusesForSlot()).
 *
 * When `period` is given, also restricts to events that can actually happen in that
 * exact time-of-day slot: an event's `autoSlots` list is its full set of valid periods
 * (e.g. ["m"] for a morning-only tour, ["a"] for an afternoon-only tour, ["m","a"] for one
 * that spans the day, ["e"] for evening-only). A period not in that list is never offered —
 * so a morning-only tour never leaks into the afternoon dropdown and vice versa. Events with
 * no autoSlots restriction (no fixed time) are always offered.
 */
/**
 * Events offered in a day/slot's picker. Sold-out MiEvento events are left out (the daily ticket
 * check decides), unless `keepId` — the slot's current pick — is that event, so an existing
 * answer never disappears. Newly listed MiEvento events (no hand-kept entry yet) are included.
 */
export function eventsForDate(iso: string, period?: Period, keepId?: string): ScheduledEvent[] {
  return [...SCHEDULED_EVENTS, ...LIVE_EXTRAS].filter((e) => {
    if (e.id === "yacht-club" || e.id === "pool-day") return false;
    if (LIVE_STATUS.get(e.id) === "sold_out" && e.id !== keepId) return false;
    if (!e.days.includes(iso)) return false;
    if (!period || !e.autoSlots) return true;
    return e.autoSlots.includes(period);
  }).map((e) => (liveNote(e) === e.note ? e : { ...e, note: liveNote(e), soon: false }));
}

export function isPoolDayEligible(iso: string): boolean {
  return POOL_DAY_DATES.includes(iso);
}

/** Evening slots on these dates never offer "busy"/MiEvento as a status — those
 * evenings are exclusively Available/Maybe/Private — unless the slot is *already*
 * set to busy (so an existing pick doesn't silently disappear from the list). */
// Sun 17 evening mirrors Mon 18 evening: Available / Maybe / Private only (owner, 2026-11-19).
const BUSY_HIDDEN_EVENING_DATES: string[] = ["2027-01-17", "2027-01-18", "2027-01-24"];

/**
 * The selectable statuses for a given day+period slot, in the exact order the
 * live site presents them. "Drinking All Day at the Pool" is a 5th, standalone
 * status (not a "busy" reason) offered only on Morning/Afternoon slots within
 * the pool-day-eligible date range (Jan 13–27) — Evening slots never offer it.
 *
 * `currentStatus` lets an evening slot that's already "busy" keep showing that
 * option even on a BUSY_HIDDEN_EVENING_DATES date, so an existing choice never
 * vanishes out from under the person who made it.
 */
export function statusesForSlot(iso: string, period: Period, currentStatus?: SlotStatus): SlotStatus[] {
  const base: SlotStatus[] = ["ok", "maybe", "busy", "private"];
  const withPool = period !== "e" && isPoolDayEligible(iso) ? [...base, "pool-day" as SlotStatus] : base;
  if (period === "e" && BUSY_HIDDEN_EVENING_DATES.includes(iso) && currentStatus !== "busy") {
    return withPool.filter((s) => s !== "busy");
  }
  return withPool;
}

/** Group-planned sub-event ids are prefixed "czr-" + the base activity id. */
export function isGroupPlannedId(id: string): boolean {
  return id.startsWith("czr-");
}
export function toGroupPlannedId(activityId: string): string {
  return `czr-${activityId}`;
}
export function fromGroupPlannedId(id: string): string {
  return id.slice(4);
}

/** Human label for any busy-slot tag id, prefixing "(BHS87 event)" for czr- ids. */
export function labelForTag(rawTag: string, activities: Activity[]): string {
  const tag = canonicalTag(rawTag) ?? rawTag;
  if (isGroupPlannedId(tag)) {
    const activityId = fromGroupPlannedId(tag);
    const base = activities.find((a) => a.id === activityId)?.label ?? BASE_ACTIVITIES.find((a) => a.id === activityId)?.label ?? activityId;
    return `${base} (BHS87 event)`;
  }
  return EVENT_LABEL_BY_ID[tag] ?? tag;
}

// eslint-disable-next-line prefer-const -- extended at runtime by setLiveEvents()
let SCHEDULED_EVENT_BY_ID: Record<string, ScheduledEvent> = Object.fromEntries(
  SCHEDULED_EVENTS.map((e) => [e.id, e]),
);

/** Label including the parenthetical timing/ticket note, e.g. "Railway (Fri 22 morning &
 * afternoon \u2014 tickets coming soon)" \u2014 used only for the live Jan 17\u201324 sub-event picker,
 * where retaining that context (timeframe / ticket status) matters. Other surfaces (roster,
 * heatmap tooltips) keep using the plain `labelForTag` label. */
export function labelWithNoteForTag(tag: string, activities: Activity[]): string {
  if (isGroupPlannedId(tag)) return labelForTag(tag, activities);
  const event = SCHEDULED_EVENT_BY_ID[tag];
  if (!event) return labelForTag(tag, activities);
  const note = liveNote(event);
  return note ? `${event.label} (${note})` : event.label;
}

/** Color/weight category for a resolved MiEvento sub-event tag, matched to the live reference
 * site: "blue" for headline picks, "soon" for tickets-pending, "soft" for optional add-ons,
 * else muted. Group-planned (czr-) tags are handled by their own cluster styling and return
 * undefined here so callers leave that path untouched. */
export function eventCategoryClass(tag: string | undefined): string | undefined {
  if (!tag || isGroupPlannedId(tag)) return undefined;
  const event = SCHEDULED_EVENT_BY_ID[tag];
  if (!event) return undefined;
  if (event.blue) return "text-blue-event";
  if (isStillSoon(event)) return "text-soon-event";
  if (event.soft) return "text-soft-event";
  return "text-muted-foreground";
}

/** Synthetic selectable sub-events generated from open event plans landing on this date.
 * When `period` is given, applies the same evening-only/day-only restriction as
 * `eventsForDate()` so a group-planned evening activity doesn't leak into Morning/Afternoon
 * (and vice versa). */
/**
 * Group plans already covered by a fixed class event, so they never show a second, look-alike option:
 * the Napoli plan IS the "Napoli Lunch (BHS '87)" event (napoli-lunch-20).
 */
const PLAN_COVERED_BY_EVENT: Record<string, string> = { napoli: "napoli-lunch-20" };

/** Old saved tags that now mean a fixed class event (e.g. "czr-napoli" → "napoli-lunch-20"). */
export function canonicalTag(tag: string | undefined): string | undefined {
  if (!tag || !isGroupPlannedId(tag)) return tag;
  return PLAN_COVERED_BY_EVENT[fromGroupPlannedId(tag)] ?? tag;
}

/** Rewrites old look-alike tags in a person's calendar to the one canonical event id (read-time only). */
export function canonicalSlots(slots: PersonSlots | null | undefined): PersonSlots {
  const out: PersonSlots = {};
  for (const [day, periods] of Object.entries(slots ?? {})) {
    const d: PersonSlots[string] = { ...periods };
    for (const per of Object.keys(d) as Period[]) {
      const slot = d[per];
      const t = canonicalTag(slot?.t);
      if (slot && t !== slot.t) d[per] = { ...slot, t };
    }
    out[day] = d;
  }
  return out;
}

export function groupPlannedEventsForDate(iso: string, eventPlans: EventPlan[], activities: Activity[], period?: Period): { id: string; label: string; note?: string; autoSlots: Period[] }[] {
  return eventPlans
    .filter((p) => p.status === "open" && p.event_date === iso && !PLAN_COVERED_BY_EVENT[p.activity_id])
    .map((p) => {
      const base = activities.find((a) => a.id === p.activity_id) ?? BASE_ACTIVITIES.find((a) => a.id === p.activity_id);
      return {
        id: toGroupPlannedId(p.activity_id),
        label: `${base?.label ?? p.activity_id} (BHS87 event)`,
        autoSlots: autoSlotsForTimeOfDay(activityTimeOfDay(p.activity_id)),
      };
    })
    .filter((e) => (period ? e.autoSlots.includes(period) : true));
}

/**
 * Default per-date overrides applied to every fresh entry — the known-event
 * defaults the live site pre-fills so a new respondent sees a realistic
 * starting schedule instead of a blank green grid. Days/periods not listed
 * here default to "ok" (Available). Un-tagged "busy" entries render as an
 * unresolved "Which event?" prompt until the person picks one.
 */
const DEFAULT_SLOT_OVERRIDES: Partial<Record<string, { period: Period; status: SlotStatus; tag?: string }[]>> = {
  "2027-01-17": [
    { period: "m", status: "busy" },
    { period: "a", status: "busy" },
  ],
  "2027-01-24": [
    { period: "m", status: "busy" },
    { period: "a", status: "busy" },
  ],
};

/**
 * Group-planned events pre-fill a fresh entry from the LIVE event plan (date +
 * time of day), so a rescheduled event never leaves a stale "ghost" behind.
 */
export function applyGroupPlanDefaults(slots: PersonSlots, eventPlans: EventPlan[]): PersonSlots {
  const next: PersonSlots = { ...slots };
  for (const plan of eventPlans) {
    if (plan.status !== "open" || !plan.event_date || !next[plan.event_date]) continue;
    // Napoli is picked in the events list (Plan to attend), not pre-filled for everyone.
    if (PLAN_COVERED_BY_EVENT[plan.activity_id]) continue;
    for (const period of autoSlotsForTimeOfDay(activityTimeOfDay(plan.activity_id))) {
      if (isYachtLockSlot(plan.event_date, period)) continue;
      const day = { ...next[plan.event_date] };
      if (day[period]?.s === "ok") day[period] = { s: "busy", t: toGroupPlannedId(plan.activity_id) };
      next[plan.event_date] = day;
    }
  }
  return next;
}

/** Initializes a fresh person's slots as Available across the whole trip, with the known-event defaults and the Yacht Club lock applied. */
export function initSlots(arrival: string, departure: string): PersonSlots {
  const slots: PersonSlots = {};
  let cursor = arrival;
  while (cursor <= departure) {
    slots[cursor] = { m: { s: "ok" }, a: { s: "ok" }, e: { s: "ok" } };
    const overrides = DEFAULT_SLOT_OVERRIDES[cursor];
    if (overrides) {
      for (const o of overrides) {
        slots[cursor][o.period] = o.tag ? { s: o.status, t: o.tag } : { s: o.status };
      }
    }
    cursor = addDays(cursor, 1);
  }
  if (slots[YACHT_LOCK.iso]) {
    slots[YACHT_LOCK.iso][YACHT_LOCK.slot] = { s: "busy", t: YACHT_LOCK.tag };
  }
  return slots;
}

export function isYachtLockSlot(iso: string, period: Period): boolean {
  return iso === YACHT_LOCK.iso && period === YACHT_LOCK.slot;
}

/** In-town check for a specific day/period, or "out" if outside the person's arrival/departure window. */
export function statusFor(person: Person, iso: string, period: Period): SlotStatus | "out" {
  if (isYachtLockSlot(iso, period) && iso >= person.arrival && iso <= person.departure) return "busy";
  if (iso < person.arrival || iso > person.departure) return "out";
  return person.slots?.[iso]?.[period]?.s ?? "ok";
}

export interface WindowTally {
  ok: string[];
  maybe: string[];
  busy: string[];
  private: string[];
  "pool-day": string[];
  out: string[];
}

/** Tallies who's ok/maybe/busy/private/pool-day/out for a specific day+period, optionally filtered to people interested in `activityId`. */
export function tallyWindow(people: Person[], iso: string, period: Period, activityId?: string): WindowTally {
  const tally: WindowTally = { ok: [], maybe: [], busy: [], private: [], "pool-day": [], out: [] };
  for (const person of people) {
    if (activityId && !isInterestedIn(person, activityId)) continue;
    const status = statusFor(person, iso, period);
    tally[status].push(person.name);
  }
  return tally;
}

export interface DetailedWindowTally {
  ok: string[];
  maybe: string[];
  busy: { name: string; label: string }[];
  private: string[];
  out: string[];
}

/** Like tallyWindow, but busy entries carry the event label (for the heatmap's per-cell breakdown popover). */
export function tallyWindowDetailed(people: Person[], iso: string, period: Period, activities: Activity[]): DetailedWindowTally {
  const out: DetailedWindowTally = { ok: [], maybe: [], busy: [], private: [], out: [] };
  for (const person of people) {
    const status = statusFor(person, iso, period);
    if (status === "ok" || status === "pool-day") out.ok.push(person.name);
    else if (status === "maybe") out.maybe.push(person.name);
    else if (status === "private") out.private.push(person.name);
    else if (status === "out") out.out.push(person.name);
    else if (status === "busy") {
      if (isYachtLockSlot(iso, period)) {
        out.busy.push({ name: person.name, label: "BHS '87 Dinner/Dance at Club de Yates y Pesca" });
      } else {
        const tag = person.slots?.[iso]?.[period]?.t;
        out.busy.push({ name: person.name, label: tag ? labelForTag(tag, activities) : "Existing event" });
      }
    }
  }
  return out;
}

/**
 * Merges the built-in seed activities with any classmate-suggested rows from the
 * `activities` table, keeping exactly one entry per id — BASE_ACTIVITIES wins ties.
 *
 * A classmate suggesting a "new" activity that slugifies to an id already in
 * BASE_ACTIVITIES (e.g. typing "Golf" → id "golf", which already exists) inserts a
 * second `activities` row with the same id. Every function that renders or counts
 * activities MUST merge through this helper instead of concatenating the raw arrays
 * — otherwise that same activity renders twice (this caused the Interest Clusters
 * duplicate-pill bug in Maintenance mode, since `clusterSummaries` mapped the raw,
 * un-deduped list while `interestPillCounts` already deduped).
 */
export function mergeActivities(activities: Activity[]): Activity[] {
  return [...BASE_ACTIVITIES, ...activities.filter((a) => !BASE_ACTIVITIES.some((b) => b.id === a.id))];
}

/** Interest pills in the same left-to-right/top-to-bottom order shown on the entry form, each with how many respondents picked it — for the dashboard's left-edge curtain filter. */
export function interestPillCounts(people: Person[], activities: Activity[]): { id: string; label: string; count: number }[] {
  const all = mergeActivities(activities);
  return all.map((activity) => ({
    id: activity.id,
    label: activity.label,
    count: people.filter((p) => isInterestedIn(p, activity.id)).length,
  }));
}

/**
 * Is this person in an interest cluster? Napoli is special: its pill is hidden and
 * the events grid ("Plan to attend" Napoli Lunch) is the control, so a saved Napoli
 * answer counts too (someone can tick Napoli without ever having had the pill).
 */
export function isInterestedIn(p: Person, activityId: string): boolean {
  if (p.interests?.includes(activityId)) return true;
  if (activityId === "napoli") return Boolean(p.event_answers?.["napoli-lunch-20"]);
  return false;
}

/** Day with a fixed class evening everyone attends (plus Napoli lunch): no cluster windows are suggested on it. */
export const CLUSTER_BLOCKED_DAYS = ["2027-01-20"];

/** Periods a cluster's suggested windows may use: its typical time of day (a dinner is never suggested for a morning). */
export function clusterWindowPeriods(activityId: string): Period[] {
  // Napoli spin-off: lunch or an evening meetup both work (owner, 2026-12-04).
  if (activityId === "napoli") return ["e", "a"];
  return autoSlotsForTimeOfDay(activityTimeOfDay(activityId));
}

/** Scopes a people list to those interested in `activityId`; passing null/undefined returns everyone. */
export function scopeByInterest(people: Person[], activityId: string | null | undefined): Person[] {
  if (!activityId) return people;
  return people.filter((p) => isInterestedIn(p, activityId));
}

/** Best windows for the whole group: every day+period ranked by number available ("ok"), highest first. */
export function bestWindows(people: Person[], limit = 5): { iso: string; period: Period; day: DayInfo; available: number; total: number }[] {
  const rows: { iso: string; period: Period; day: DayInfo; available: number; total: number }[] = [];
  for (const day of DAYS) {
    for (const period of PERIODS) {
      const tally = tallyWindow(people, day.iso, period);
      const total = people.length;
      if (total === 0) continue;
      rows.push({ iso: day.iso, period, day, available: tally.ok.length, total });
    }
  }
  return rows.sort((a, b) => b.available - a.available).slice(0, limit);
}

/** Ranked "best windows for the group" row: percentage available per period, per day. Yacht-locked evening (Wed 20) is excluded (null) since it's mandatory for everyone. */
export interface RankedWindowRow {
  day: DayInfo;
  periods: Partial<Record<Period, { available: number; total: number; pct: number } | null>>;
}

/** Group-wide best windows, ranked by average availability across periods, in a 2-column/N-row shape for the dashboard's percentage-badge layout. */
export function bestWindowsRanked(people: Person[], limit = 6): RankedWindowRow[] {
  const scored: (RankedWindowRow & { avg: number })[] = [];
  for (const day of DAYS) {
    const periods: RankedWindowRow["periods"] = {};
    let sum = 0;
    let count = 0;
    for (const period of PERIODS) {
      if (isYachtLockSlot(day.iso, period)) {
        periods[period] = null;
        continue;
      }
      const tally = tallyWindow(people, day.iso, period);
      const inTown = people.length - tally.out.length;
      if (inTown === 0) {
        periods[period] = null;
        continue;
      }
      const pct = Math.round((tally.ok.length / inTown) * 100);
      periods[period] = { available: tally.ok.length, total: inTown, pct };
      sum += pct;
      count++;
    }
    if (count === 0) continue;
    scored.push({ day, periods, avg: sum / count });
  }
  return scored.sort((a, b) => b.avg - a.avg).slice(0, limit).map(({ avg, ...row }) => row);
}

/** Green (high) → olive (low) text/badge color for a 0–100 availability percentage. */
export function pctScaleColor(pct: number): string {
  const hue = 45 + ((152 - 45) * Math.min(Math.max(pct, 0), 100)) / 100;
  return `hsl(${hue.toFixed(0)} 48% 30%)`;
}
export function pctScaleBg(pct: number): string {
  const hue = 45 + ((152 - 45) * Math.min(Math.max(pct, 0), 100)) / 100;
  return `hsl(${hue.toFixed(0)} 48% 92%)`;
}

/** Who most recently saved/updated their entry — for the maintenance-only "last edited by" indicator. */
export function mostRecentEditor(people: Person[]): { name: string; updated_at: string } | null {
  const withTimestamps = people.filter((p) => p.updated_at);
  if (withTimestamps.length === 0) return null;
  const latest = withTimestamps.reduce((a, b) => ((a.updated_at! > b.updated_at!) ? a : b));
  return { name: latest.name, updated_at: latest.updated_at! };
}

/** The most recent `limit` people to have saved/edited their availability, newest first.
 * Uses the existing `people.updated_at` save timestamp — not a separate page-visit log. */
export function recentEditors(people: Person[], limit = 5): { name: string; updated_at: string }[] {
  return people
    .filter((p) => p.updated_at)
    .slice()
    .sort((a, b) => (b.updated_at! > a.updated_at! ? 1 : b.updated_at! < a.updated_at! ? -1 : 0))
    .slice(0, limit)
    .map((p) => ({ name: p.name, updated_at: p.updated_at! }));
}

export interface ClusterSummary {
  activity: Activity;
  interestedCount: number;
  interestedNames: string[];
  /** Same people, with their entry id (names can repeat). */
  interested: { id?: string; name: string }[];
  tier: "none" | "public" | "candidate" | "spinoff";
}

/** Interest-cluster stage label shown on each cluster card, per the group's published legend. */
export function clusterStage(count: number, thresholds: ClusterThresholds = CLUSTER_THRESHOLDS): "Gathering" | "Sub-event candidate" | "Spin-off" {
  if (count >= thresholds.spinoffAt) return "Spin-off";
  if (count >= thresholds.candidateAt) return "Sub-event candidate";
  return "Gathering";
}

/**
 * Best windows scoped to the people interested in one activity — "Day, Period — X of Y free" lines for a cluster card.
 * Only the activity's fitting periods (clusterWindowPeriods), never a blocked day (Wed Jan 20), and at most one
 * window per day so each line is a different day to choose from.
 */
export function bestWindowsForActivity(people: Person[], activityId: string, limit = 3): { iso: string; period: Period; day: DayInfo; available: number; total: number }[] {
  const interested = people.filter((p) => isInterestedIn(p, activityId));
  const total = interested.length;
  if (total === 0) return [];
  const periods = clusterWindowPeriods(activityId);
  const rows: { iso: string; period: Period; day: DayInfo; available: number; total: number }[] = [];
  for (const day of DAYS) {
    if (CLUSTER_BLOCKED_DAYS.includes(day.iso)) continue;
    let best: (typeof rows)[number] | null = null;
    for (const period of periods) {
      const tally = tallyWindow(interested, day.iso, period);
      if (!best || tally.ok.length > best.available) best = { iso: day.iso, period, day, available: tally.ok.length, total };
    }
    if (best && best.available > 0) rows.push(best);
  }
  return rows.sort((a, b) => b.available - a.available).slice(0, limit);
}

/** Buckets each activity's interest level against CLUSTER_THRESHOLDS. */
export function clusterSummaries(people: Person[], activities: Activity[]): ClusterSummary[] {
  return mergeActivities(activities).map((activity) => {
    const interested = people.filter((p) => isInterestedIn(p, activity.id)).map((p) => ({ id: p.id, name: p.name }));
    const interestedNames = interested.map((p) => p.name);
    const count = interestedNames.length;
    let tier: ClusterSummary["tier"] = "none";
    if (count >= CLUSTER_THRESHOLDS.spinoffAt) tier = "spinoff";
    else if (count >= CLUSTER_THRESHOLDS.candidateAt) tier = "candidate";
    else if (count >= CLUSTER_THRESHOLDS.publicMinInterest) tier = "public";
    return { activity, interestedCount: count, interestedNames, interested, tier };
  }).sort((a, b) => b.interestedCount - a.interestedCount);
}

export interface SharedCommitment {
  event: ScheduledEvent;
  count: number;
  /** Distinct dates (short label, e.g. "Tue Jan 12") this event is marked on someone's schedule. */
  dates: string[];
}

/** Tallies how many respondents currently have each known scheduled event (Yacht Club, MiEvento week bookings, tours, pool day, ...) marked on their schedule — "times blocked by existing events the group already knows about." */
export function sharedCommitments(people: Person[]): SharedCommitment[] {
  const counts: Record<string, number> = {};
  const dateSets: Record<string, Set<string>> = {};
  function markDate(eventId: string, iso: string) {
    if (!dateSets[eventId]) dateSets[eventId] = new Set();
    dateSets[eventId].add(iso);
  }
  for (const person of people) {
    const seen = new Set<string>();
    for (const [iso, day] of Object.entries(person.slots ?? {})) {
      for (const slot of Object.values(day ?? {})) {
        if ((slot?.s === "busy" || slot?.s === "pool-day") && slot.t && !isGroupPlannedId(slot.t)) {
          seen.add(slot.t);
          markDate(slot.t, iso);
        }
      }
    }
    if (person.arrival <= YACHT_LOCK.iso && person.departure >= YACHT_LOCK.iso) {
      seen.add(YACHT_LOCK.tag);
      markDate(YACHT_LOCK.tag, YACHT_LOCK.iso);
    }
    for (const id of Array.from(seen)) counts[id] = (counts[id] ?? 0) + 1;
  }
  return SCHEDULED_EVENTS.filter((e) => e.id !== "other" && counts[e.id])
    .map((event) => ({
      event,
      count: counts[event.id],
      dates: Array.from(dateSets[event.id] ?? [])
        .sort()
        .map((iso) => DAYS.find((d) => d.iso === iso)?.short ?? iso),
    }))
    .sort((a, b) => b.count - a.count);
}

/** Distinct labels of any auto-slot conflicts (scheduled group events) a person's slots reference. */
export function autoSlotConflicts(person: Person): string[] {
  const labels: string[] = [];
  for (const day of Object.values(person.slots ?? {})) {
    for (const slot of Object.values(day ?? {})) {
      if (slot?.s === "busy" && slot.t) {
        const event = SCHEDULED_EVENTS.find((e) => e.id === slot.t);
        if (event?.autoSlots && !labels.includes(event.label)) labels.push(event.label);
      }
    }
  }
  return labels;
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

export function exportAvailabilityCsv(people: Person[], activities: Activity[], emailById?: Map<string, string>): void {
  const header = [
    "Name", "Email", "In town from", "In town to", "Interests",
    ...DAYS.flatMap((day) => PERIODS.map((p) => `${day.short} ${PERIOD_SHORT[p]}`)),
  ];
  const rows = people.map((person) => [
    person.name,
    (person.id ? emailById?.get(person.id) : undefined) ?? person.email ?? "",
    person.arrival,
    person.departure,
    person.interests.join("; "),
    ...DAYS.flatMap((day) =>
      PERIODS.map((p) => {
        const status = statusFor(person, day.iso, p);
        if (status === "out") return "Out of town";
        const slot = person.slots?.[day.iso]?.[p];
        return status === "busy" && slot?.t ? `${STATUS_LABEL[status]} (${labelForTag(slot.t, activities)})` : STATUS_LABEL[status];
      }),
    ),
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "czr-bhs87-reunion-availability.csv";
  a.click();
  URL.revokeObjectURL(url);
}

import { rememberReturn } from "@/lib/auth-return";
import { clearDeviceAnswer, deviceAnswerFor, deviceIsOwn, SHARED_CLEANUP, touchActivity, writeDeviceAnswer, type DeviceOwner } from "@/lib/device";

// ---------------------------------------------------------------------------
// Storage — window.name-backed key/value store
// ---------------------------------------------------------------------------
//
// Matches the live site's own approach: `window.name` survives navigation within
// a tab and, unlike localStorage/sessionStorage/cookies, is not blocked in
// sandboxed cross-origin iframes (this platform's preview) or third-party
// storage-partitioned contexts. Falls back to an in-memory object if `window`
// is unavailable (SSR-safe no-op).

//
// 2026-11-27: the same store is now also kept in localStorage, so a sign-in
// survives a refresh, a closed tab or a new tab. window.name alone was lost on
// refresh by some phone browsers (notably ones opened from an email app).
// localStorage wins when both exist, because it is shared by every tab and so
// holds the newest refresh token; window.name stays as the fallback where
// localStorage is blocked.

const STORE_PREFIX = "hr-store:";
const LOCAL_KEY = "hr-store";

function parseStore(raw: string | null | undefined): Record<string, unknown> {
  try {
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readWindowName(): Record<string, unknown> {
  try {
    const raw = window.name;
    if (!raw || !raw.startsWith(STORE_PREFIX)) return {};
    return parseStore(raw.slice(STORE_PREFIX.length));
  } catch {
    return {};
  }
}

function readLocal(): Record<string, unknown> {
  try {
    return parseStore(window.localStorage.getItem(LOCAL_KEY));
  } catch {
    return {};
  }
}

// 2026-12-24: who is signed in is kept in localStorage only on a device its owner said is theirs (or that was already
// remembered before the question existed). Otherwise it lives in sessionStorage: gone when the tab or browser closes.
const PRIVATE_KEYS = ["hr-email", "hr-access-token", "hr-refresh-token", "hr-my-identity"];

function readSession(): Record<string, unknown> {
  try {
    return parseStore(window.sessionStorage.getItem(LOCAL_KEY));
  } catch {
    return {};
  }
}

function isRemembered(): boolean {
  return deviceIsOwn() || "hr-refresh-token" in readLocal();
}

function readStore(): Record<string, unknown> {
  return { ...readWindowName(), ...readSession(), ...readLocal() };
}

function writeStore(store: Record<string, unknown>, remember = isRemembered()): void {
  let kept = store;
  try {
    if (remember) window.sessionStorage.removeItem(LOCAL_KEY);
    else {
      const entries = Object.entries(store);
      window.sessionStorage.setItem(LOCAL_KEY, JSON.stringify(Object.fromEntries(entries.filter(([k]) => PRIVATE_KEYS.includes(k)))));
      kept = Object.fromEntries(entries.filter(([k]) => !PRIVATE_KEYS.includes(k)));
    }
  } catch {
    /* sessionStorage blocked: window.name below holds it for this tab */
  }
  const json = JSON.stringify(kept);
  try {
    window.name = STORE_PREFIX + json;
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.setItem(LOCAL_KEY, remember ? json : JSON.stringify(Object.fromEntries(Object.entries(kept).filter(([k]) => !PRIVATE_KEYS.includes(k)))));
  } catch {
    /* storage blocked (private mode, sandboxed preview): window.name still holds it */
  }
}

export const storage = {
  get<T = unknown>(key: string): T | null {
    try {
      const store = readStore();
      return (key in store ? (store[key] as T) : null);
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      const store = readStore();
      store[key] = value;
      writeStore(store);
    } catch {
      /* ignore */
    }
  },
  del(key: string): void {
    try {
      const store = readStore();
      delete store[key];
      writeStore(store);
    } catch {
      /* ignore */
    }
  },
};

const STORAGE_KEYS = {
  leadInvite: "hr-lead-invite",
  email: "hr-email",
  accessToken: "hr-access-token",
  refreshToken: "hr-refresh-token",
  clusterThresholds: "cluster-thresholds",
  /** Name + email captured on the My Availability tab — used to identify "me" for
   * volunteer sign-up, independent of the Roll Call magic-link auth session. */
  myIdentity: "hr-my-identity",
} as const;

/** Saves a fresh sign-in. A different person than the one this device was remembered for is asked again. */
export function saveSignIn(s: { accessToken: string; refreshToken: string; email?: string }): void {
  const store = readStore();
  for (const k of [STORAGE_KEYS.accessToken, STORAGE_KEYS.refreshToken, STORAGE_KEYS.email]) delete store[k];
  store[STORAGE_KEYS.accessToken] = s.accessToken;
  store[STORAGE_KEYS.refreshToken] = s.refreshToken;
  if (s.email) store[STORAGE_KEYS.email] = s.email;
  const own = deviceAnswerFor(s.email) === "own";
  if (!own) clearDeviceAnswer();
  touchActivity();
  writeStore(store, own);
}

/** The answer to "Is this your own device?": moves the sign-in to where it belongs. */
export function saveDeviceAnswer(kind: DeviceOwner, email: string): void {
  const store = readStore();
  writeDeviceAnswer(kind, email);
  touchActivity();
  writeStore(store, kind === "own");
}

/** Signs this browser out. On a shared device nothing about the person stays behind. */
export function clearSignIn(): void {
  const shared = deviceAnswerFor(storage.get<string>(STORAGE_KEYS.email)) === "shared";
  const store = readStore();
  for (const k of [STORAGE_KEYS.accessToken, STORAGE_KEYS.refreshToken, STORAGE_KEYS.email]) delete store[k];
  if (shared) {
    delete store[STORAGE_KEYS.myIdentity];
    for (const k of SHARED_CLEANUP) { try { window.localStorage.removeItem(k); } catch { /* storage blocked */ } }
  }
  clearDeviceAnswer();
  writeStore(store, false);
}

export interface MyIdentity {
  name: string;
  email: string;
}

// ---------------------------------------------------------------------------
// Supabase REST client (hand-rolled fetch, matching the live site — no supabase-js)
// ---------------------------------------------------------------------------

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function requireEnv(): { url: string; key: string } {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY environment variables.");
  }
  return { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };
}

/** Address of a past-reunion photo in the public "reunion-photos" storage. */
export function reunionPhotoUrl(path: string): string {
  return `${requireEnv().url}/storage/v1/object/public/reunion-photos/${path}`;
}

export function parseAuthHashFragment(hash: string): { accessToken?: string; refreshToken?: string; email?: string } {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const accessToken = params.get("access_token") ?? undefined;
  const refreshToken = params.get("refresh_token") ?? undefined;
  let email: string | undefined;
  if (accessToken) {
    try {
      const payload = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      email = payload.email;
    } catch {
      /* ignore malformed token */
    }
  }
  return { accessToken, refreshToken, email };
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const supabaseAuth = {
  /** Sends a magic-link sign-in email (creates the auth user on first use). */
  async sendMagicLink(email: string): Promise<void> {
    const { url, key } = requireEnv();
    // Signing in from a direct link (e.g. the survey): the emailed link leads back to that page.
    const back = rememberReturn(window.location);
    const res = await fetch(`${url}/auth/v1/otp${back ? `?redirect_to=${encodeURIComponent(back)}` : ""}`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, create_user: true }),
    });
    if (!res.ok) throw new Error(`Could not send sign-in email (${res.status})`);
  },

  /** Verifies the token_hash from a magic-link redirect, trying magiclink then signup. */
  async verifyMagicLink(tokenHash: string): Promise<{ access_token: string; refresh_token: string }> {
    const { url, key } = requireEnv();
    for (const type of ["magiclink", "signup"] as const) {
      const res = await fetch(`${url}/auth/v1/verify`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ type, token_hash: tokenHash }),
      });
      if (res.ok) return res.json();
    }
    throw new Error("This sign-in link is invalid or has expired.");
  },

  /**
   * Password sign-in — used only by the private test account (created by an
   * admin, no email verification). The database grants password sign-ins no
   * rights over real member entries; only listed test accounts are honoured.
   */
  async signInWithPassword(email: string, password: string): Promise<{ access_token: string; refresh_token: string; user?: { email?: string } }> {
    const { url, key } = requireEnv();
    const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error("Sign-in failed. Check the email and password.");
    return res.json();
  },

  async refreshSession(refreshToken: string): Promise<{ access_token: string; refresh_token: string }> {
    const { url, key } = requireEnv();
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) throw new Error("Session refresh failed");
    return res.json();
  },

  async getUser(accessToken: string): Promise<{ email?: string }> {
    const { url, key } = requireEnv();
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error("Could not load session user");
    return res.json();
  },
};

function jwtExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Returns a usable access token for the signed-in visitor, refreshing it with
 * the stored refresh token when it is about to expire (Supabase tokens last
 * about an hour). If the refresh fails the stored session is cleared and the
 * request falls back to anonymous access, instead of failing the whole page.
 */
async function freshAccessToken(token: string): Promise<string | null> {
  if (token === "stub-token") return token;
  const stored = storage.get<string>(STORAGE_KEYS.accessToken);
  const current = stored && stored !== token && (jwtExpiry(stored) ?? 0) > (jwtExpiry(token) ?? 0) ? stored : token;
  const exp = jwtExpiry(current);
  if (exp === null || exp - Date.now() / 1000 > 60) return current;
  const refreshToken = storage.get<string>(STORAGE_KEYS.refreshToken);
  if (!refreshToken) return null;
  if (!refreshInFlight) {
    refreshInFlight = supabaseAuth
      .refreshSession(refreshToken)
      .then((next) => {
        storage.set(STORAGE_KEYS.accessToken, next.access_token);
        storage.set(STORAGE_KEYS.refreshToken, next.refresh_token);
        window.dispatchEvent(new CustomEvent("reunion-session-refreshed", { detail: next }));
        return next.access_token;
      })
      .catch(() => {
        storage.del(STORAGE_KEYS.accessToken);
        storage.del(STORAGE_KEYS.refreshToken);
        storage.del(STORAGE_KEYS.email);
        window.dispatchEvent(new CustomEvent("reunion-session-expired"));
        return null;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

/** Turns raw database/permission errors into plain-language messages. */
export function friendlyError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/sign in with your class name/i.test(raw)) return "Please sign in with your class name to lead an event.";
  if (/already has an Event Organizer/i.test(raw)) return "This event already has an Event Organizer.";
  if (/test account cannot/i.test(raw)) return "The test account can't volunteer as a public Event Organizer.";
  if (/Admin sign-in required/i.test(raw)) return "Admin sign-in required. Use the admin sign-in link first.";
  if (/\(409\)|23505|duplicate key/i.test(raw)) return "That name is already on the list. Sign in with the email you used to update that entry.";
  if (/\(401\)|\(403\)|42501|row-level security|permission denied|JWT/i.test(raw)) return "You don't have permission to make that change. Sign in with the right email and try again.";
  return raw && raw.length < 160 && !/Supabase request failed/.test(raw) ? raw : fallback;
}

/** Calls a Postgres function exposed through PostgREST (`/rpc/<name>`). */
export async function supabaseRpc<T = unknown>(name: string, args: Record<string, unknown> = {}, accessToken?: string | null): Promise<T> {
  return supabaseRest<T>(`/rpc/${name}`, { method: "POST", body: args, accessToken });
}

/** Generic PostgREST fetch wrapper. Uses the signed-in session token when present, else the anon key only. */
export async function supabaseRest<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; accessToken?: string | null; prefer?: string } = {},
): Promise<T> {
  const { url, key } = requireEnv();
  const token = options.accessToken ? await freshAccessToken(options.accessToken) : null;
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${token || key}`,
    "Content-Type": "application/json",
  };
  if (options.prefer) headers["Prefer"] = options.prefer;
  const res = await fetch(`${url}/rest/v1${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase request failed (${res.status}): ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export { STORAGE_KEYS };

/** Upload one file to a Supabase Storage bucket as the signed-in user (bucket policies decide who may). */
export async function supabaseUpload(bucket: string, path: string, file: Blob, accessToken: string): Promise<void> {
  const { url, key } = requireEnv();
  const token = await freshAccessToken(accessToken);
  if (!token) throw new Error("sign-in required");
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": file.type || "image/jpeg", "x-upsert": "false" },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status}): ${await res.text().catch(() => "")}`);
}

/** Short-lived links for files in a private bucket. Only files the caller may read come back with a link. */
export async function supabaseSignedUrls(bucket: string, paths: string[], accessToken?: string | null, expiresIn = 3600): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { url, key } = requireEnv();
  const token = accessToken ? await freshAccessToken(accessToken) : null;
  const res = await fetch(`${url}/storage/v1/object/sign/${bucket}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${token || key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn, paths }),
  });
  if (!res.ok) return {};
  const rows = (await res.json()) as { path?: string; signedURL?: string | null; error?: string | null }[];
  const out: Record<string, string> = {};
  for (const r of rows) if (r.path && r.signedURL) out[r.path] = `${url}/storage/v1${r.signedURL}`;
  return out;
}

/** Shrink a photo in the browser before upload (longest side ≤ maxSide, JPEG). Keeps uploads small and strips camera metadata. */
export async function shrinkImage(file: File, maxSide = 1200): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that image."))), "image/jpeg", 0.88));
}

const VISITOR_KEY_STORAGE = "hr-visitor-key";

// Deliberately raw `localStorage`, not the window.name-based `storage` helper
// above (that helper exists to survive the Computer preview's sandboxed-iframe
// localStorage restriction, but only persists within a single tab session).
// The visitor key needs to survive across real browser restarts/days on the
// live site, which window.name does not. Falls back to a per-session id if
// localStorage is unavailable (e.g. private browsing) rather than throwing.
function getVisitorKey(): string {
  try {
    let id = window.localStorage.getItem(VISITOR_KEY_STORAGE);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(VISITOR_KEY_STORAGE, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * Logs one anonymous page-visit row per browser per calendar day (UTC), used
 * only for the Maintenance-mode "site traffic" indicator — no personal info
 * is recorded, just a random per-browser key and a timestamp. A repeat call
 * on the same day hits the `site_visits` unique (visitor_key, visit_date)
 * constraint and is silently ignored, by design.
 */
export async function logVisit(): Promise<void> {
  try {
    await supabaseRest("/site_visits", {
      method: "POST",
      prefer: "return=minimal",
      body: { visitor_key: getVisitorKey() },
    });
  } catch {
    // Already logged today, or a network hiccup — either way, nothing to do.
  }
}

/** Counts `site_visits` rows recorded at or after `sinceIso` — used for the
 * Maintenance-mode "anonymous visits" indicators. Returns null on failure
 * (e.g. offline) so callers can show a neutral state instead of a wrong 0. */
export async function fetchVisitCount(sinceIso: string): Promise<number | null> {
  try {
    const { url, key } = requireEnv();
    // GET + Range: 0-0 is the standard PostgREST "count only, no rows" pattern —
    // deliberately not HEAD, which can stall behind Supabase's edge/CDN layer.
    const res = await fetch(
      `${url}/rest/v1/site_visits?select=id&visited_at=gte.${encodeURIComponent(sinceIso)}`,
      {
        method: "GET",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Prefer: "count=exact",
          Range: "0-0",
          "Range-Unit": "items",
        },
      },
    );
    if (!res.ok) return null;
    const range = res.headers.get("content-range"); // e.g. "0-0/42"
    const total = range ? parseInt(range.split("/")[1] ?? "", 10) : NaN;
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

/** Reads the name+email captured on the My Availability tab, if any. */
export function readMyIdentity(): MyIdentity | null {
  return storage.get<MyIdentity>(STORAGE_KEYS.myIdentity);
}

/** Persists the name+email captured on the My Availability tab so volunteer
 * sign-up can identify "me" without requiring the Roll Call magic-link sign-in. */
export function writeMyIdentity(identity: MyIdentity): void {
  storage.set(STORAGE_KEYS.myIdentity, identity);
}

// ---------------------------------------------------------------------------
// Demo/seed data — used only for local QA against stubbed routes, never
// written to the live project. Names here are fictional and are NOT the
// classmates who have actually responded on the live site.
// ---------------------------------------------------------------------------

type SlotEdit = [dayOffset: number, period: Period, status: SlotStatus, tag?: string];

export function buildDemoPerson(
  name: string,
  arrivalOffset: number,
  departureOffset: number,
  edits: SlotEdit[],
  interests: string[],
  extra: Partial<Person> = {},
): Person {
  const arrival = addDays(START_DATE, arrivalOffset);
  const departure = addDays(START_DATE, departureOffset);
  const slots = initSlots(arrival, departure);
  for (const [dayOffset, period, status, tag] of edits) {
    const iso = addDays(START_DATE, dayOffset);
    if (slots[iso]) slots[iso][period] = tag ? { s: status, t: tag } : { s: status };
  }
  return { name, arrival, departure, slots, interests, updated_at: new Date().toISOString(), ...extra };
}

export const DEMO_PEOPLE: Person[] = [
  buildDemoPerson("Marcus Bell", 4, 21, [
    [12, "m", "busy", "golf-21"],
    [12, "a", "busy", "golf-21"],
    [13, "m", "busy", "railway-22"],
  ], ["railway-87", "deep-sea-fishing", "cruise-87"], {
    email: "marcus.demo@example.com",
    yacht_paid: true,
    mievento_ticket_status: { "railway-22": { status: "purchased" }, "mega-cruise-23": { status: "researching" } },
  }),
  buildDemoPerson("Danny Whitfield", 4, 10, [
    [8, "m", "busy", "transit-17"],
    [8, "a", "busy", "transit-17"],
  ], ["napoli", "coronado", "casino"], {
    email: "danny.demo@example.com",
    volunteer_support: true,
    volunteer_lead: true,
    mievento_intents: { "2027-01-17": "very", "2027-01-18": "somewhat" },
    mievento_ticket_status: { "coffee-house-19": { status: "not_registered", note: "Waiting to see who else is going first." } },
  }),
  buildDemoPerson("Jerry Pankow", 0, 21, [], ["napoli", "hiking", "escape-room"], { volunteer_support: true }),
];
