/**
 * Event leads and the Lead dashboards (2026-12-09).
 * - Event lead: any classmate who volunteers to lead an event (first to volunteer = lead, automatic). Their
 *   dashboard walks them through planning the event, creating the WhatsApp group and inviting classmates.
 * - Top level (Ralph, John, Frank; listed only in the database): assign / reassign / remove leads and organizer titles.
 * Data: public.cluster_leads + event_plans, private.lead_steps, private.organizers via lead_* and org_* functions.
 * The site never creates a WhatsApp group itself (a person has to); it guides the lead and stores the invite link.
 */
import { supabaseRpc, BASE_ACTIVITIES, type Activity } from "@/lib/reunion";

export interface LeadPlan { status: string | null; event_date: string | null; start_time: string | null; venue: string | null; max_size: number | null; cost: string | null; notes: string | null }
export interface LeadSteps { intro: boolean; group: boolean; invited: boolean }
export interface LeadPerson { name: string; helps: boolean; slots: string[] }
export interface LeadEvent {
  activity_id: string; lead_name: string; chat_link: string | null; plan: LeadPlan | null; steps: LeadSteps;
  people: LeadPerson[]; helpers_contact: string[] | null;
}
export interface OverviewPerson { id: string; name: string; lead: boolean; helps: boolean; can_lead: boolean }
export interface OverviewEvent {
  activity_id: string; lead: string | null; lead_since: string | null; has_chat: boolean;
  plan: { status: string | null; date: string | null; time: string | null; venue: string | null } | null;
  steps: LeadSteps | null; interested: OverviewPerson[];
}
export interface OverviewOrganizer { roster_id: string; name: string; title: string | null; top_level: boolean; me: boolean }
export interface LeadsOverview { can_manage: boolean; events: OverviewEvent[]; organizers: OverviewOrganizer[] }

type Opts = { stub: boolean; accessToken: string | null };

/** Display name for an activity id ("hiking" → "Hiking"; "Hike" and "Hiking" are the same event). */
export function activityLabel(id: string, activities: Activity[] = []): string {
  return activities.find((a) => a.id === id)?.label ?? BASE_ACTIVITIES.find((a) => a.id === id)?.label ?? id;
}

const DAY = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const PERIOD: Record<string, string> = { m: "morning", a: "afternoon", e: "evening" };

/** "2027-01-21:a" → "Thu, Jan 21 afternoon". */
export function slotLabel(slot: string): string {
  const [d, p] = slot.split(":");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? "")) return slot;
  return `${DAY(d)}${p && PERIOD[p] ? ` ${PERIOD[p]}` : ""}`;
}

/** Days classmates picked for this event, most popular first (one vote per person per day). */
export function popularDays(people: LeadPerson[]): { date: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const p of people) {
    const days = new Set(p.slots.map((s) => s.split(":")[0]).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    days.forEach((d) => m.set(d, (m.get(d) ?? 0) + 1));
  }
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([date, count]) => ({ date, label: DAY(date), count }));
}

export function stepsDone(e: LeadEvent): number {
  const planned = !!(e.plan?.event_date || e.plan?.venue);
  return [planned, e.steps.group || !!e.chat_link, e.steps.invited].filter(Boolean).length;
}
/** The lead still has something to do (shown at sign-in until done or snoozed). */
export const needsAttention = (e: LeadEvent) => stepsDone(e) < 3;

/**
 * The WhatsApp *group* invite link inside whatever the lead pasted (WhatsApp's own share text included), or null.
 * Personal chat links (wa.me) are refused: they'd show the lead's own number.
 */
export function groupLinkFrom(pasted: string): string | null {
  const m = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,60})/i.exec(pasted);
  return m ? `https://chat.whatsapp.com/${m[1]}` : null;
}
export const GROUP_LINK_HELP = "That doesn't look like a WhatsApp group link. In the group, tap its name, then \"Invite via link\", then \"Copy link\". It starts with https://chat.whatsapp.com/.";

export function groupName(label: string, year = "2027"): string {
  return `BHS '87 · ${label} · ${year}`.slice(0, 100);
}

function whenLine(plan: LeadPlan | null, lang: "en" | "es"): string {
  if (!plan?.event_date && !plan?.venue && !plan?.start_time) return lang === "en" ? "Date and place: we'll decide together in the group." : "Fecha y lugar: lo decidimos juntos en el grupo.";
  const d = plan?.event_date ? new Date(`${plan.event_date}T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "es-PA", { weekday: "long", month: "long", day: "numeric" }) : null;
  const bits = [d, plan?.start_time, plan?.venue].filter(Boolean).join(" · ");
  return (lang === "en" ? "When & where: " : "Cuándo y dónde: ") + bits;
}

/** WhatsApp group description (fits WhatsApp's 512-character limit). */
export function groupDescription(label: string, lead: string, plan: LeadPlan | null): string {
  const lines = [
    `Balboa High School Class of '87, 40th reunion (Panama, Jan 17–24, 2027).`,
    `${label}, led by ${lead}.`,
    whenLine(plan, "en"),
    plan?.cost ? `Cost: ${plan.cost}` : null,
    `Plans, polls and who's coming: bhs87.com`,
  ].filter(Boolean);
  return lines.join("\n").slice(0, 512);
}

/** The message a lead sends to classmates with the group link (English + Spanish). */
export function inviteMessage(label: string, lead: string, plan: LeadPlan | null, link: string | null, lang: "en" | "es"): string {
  const l = link || (lang === "en" ? "[paste the group link here]" : "[pega aquí el enlace del grupo]");
  if (lang === "es") {
    return [
      `¡Hola! Soy ${lead} y voy a organizar ${label} para la Clase del '87 durante nuestra reunión en Panamá (17–24 de enero de 2027). 🎉`,
      whenLine(plan, "es"),
      `Únete al grupo de WhatsApp para planificarlo juntos: ${l}`,
      `Todos los detalles y quién viene: bhs87.com`,
    ].join("\n\n");
  }
  return [
    `Hi! It's ${lead}. I'm leading ${label} for the Class of '87 during our 40th reunion in Panama (Jan 17–24, 2027). 🎉`,
    whenLine(plan, "en"),
    `Join the WhatsApp group so we can plan it together: ${l}`,
    `All the details and who's coming: bhs87.com`,
  ].join("\n\n");
}

/** Pinned first message inside the new group. */
export function welcomeMessage(label: string, lead: string, plan: LeadPlan | null): string {
  return [
    `Welcome to ${label}! 👋 I'm ${lead}, your lead for this one.`,
    whenLine(plan, "en"),
    `What I'll post here: the final date, time and meeting point, the cost (if any) and any changes.`,
    `Please reply with 👍 if you're in, and tell us if you're bringing a guest. Questions any time!`,
  ].join("\n\n");
}

// ---------------------------------------------------------------- stub data (demo only, never sent anywhere)
let stubEvents: LeadEvent[] = [
  { activity_id: "coronado", lead_name: "Demo Lead", chat_link: null, plan: null, steps: { intro: false, group: false, invited: false },
    people: [
      { name: "Demo Classmate A", helps: true, slots: ["2027-01-21:m", "2027-01-21:a"] },
      { name: "Demo Classmate B", helps: false, slots: ["2027-01-21:a", "2027-01-22:a"] },
      { name: "Demo Classmate C", helps: false, slots: [] },
    ], helpers_contact: ["Demo Organizer", "Demo Organizer Two"] },
];
let stubOverview: LeadsOverview = {
  can_manage: true,
  events: [
    { activity_id: "coronado", lead: "Demo Lead", lead_since: "2026-12-08T23:00:00Z", has_chat: false, plan: null, steps: { intro: false, group: false, invited: false },
      interested: [{ id: "p1", name: "Demo Lead", lead: true, helps: true, can_lead: true }, { id: "p2", name: "Demo Classmate A", lead: false, helps: true, can_lead: true }] },
    { activity_id: "hiking", lead: null, lead_since: null, has_chat: false, plan: null, steps: null,
      interested: [{ id: "p3", name: "Demo Helper", lead: false, helps: true, can_lead: true }, { id: "p4", name: "Demo Classmate D", lead: false, helps: false, can_lead: false }] },
    { activity_id: "napoli", lead: "Demo Organizer", lead_since: "2026-09-09T00:00:00Z", has_chat: true, plan: { status: "open", date: "2027-01-20", time: "11:30am", venue: "Napoli" }, steps: null,
      interested: [{ id: "p5", name: "Demo Organizer", lead: true, helps: true, can_lead: true }] },
  ],
  organizers: [
    { roster_id: "o1", name: "Demo Organizer", title: "Class organizer & treasurer", top_level: true, me: true },
    { roster_id: "o2", name: "Demo Organizer Two", title: null, top_level: true, me: false },
    { roster_id: "o3", name: "Demo Media", title: "Media", top_level: false, me: false },
  ],
};

export async function fetchMyLeadEvents(o: Opts): Promise<LeadEvent[]> {
  if (o.stub) return structuredClone(stubEvents);
  if (!o.accessToken) return [];
  return (await supabaseRpc<LeadEvent[]>("lead_my_events", {}, o.accessToken)) ?? [];
}
export async function saveLeadPlan(o: Opts, id: string, p: { date: string | null; time: string; venue: string; max: number | null; cost: string; notes: string }): Promise<void> {
  if (o.stub) {
    stubEvents = stubEvents.map((e) => e.activity_id === id ? { ...e, plan: { status: "open", event_date: p.date, start_time: p.time || null, venue: p.venue || null, max_size: p.max, cost: p.cost || null, notes: p.notes || null } } : e);
    return;
  }
  await supabaseRpc("lead_save_plan", { p_activity_id: id, p_date: p.date, p_time: p.time, p_venue: p.venue, p_max: p.max, p_cost: p.cost, p_notes: p.notes }, o.accessToken);
}
export async function setLeadChatLink(o: Opts, id: string, link: string | null): Promise<void> {
  if (o.stub) {
    if (link && !/^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//i.test(link)) throw new Error("Please paste the WhatsApp invite link (it starts with https://chat.whatsapp.com/).");
    stubEvents = stubEvents.map((e) => e.activity_id === id ? { ...e, chat_link: link, steps: { ...e.steps, group: !!link } } : e);
    return;
  }
  await supabaseRpc("lead_set_chat_link", { p_activity_id: id, p_link: link }, o.accessToken);
}
export async function markLeadStep(o: Opts, id: string, step: "intro" | "invited" | "reset"): Promise<void> {
  if (o.stub) {
    stubEvents = stubEvents.map((e) => e.activity_id === id ? { ...e, steps: step === "reset" ? { ...e.steps, intro: false, invited: false } : { ...e.steps, [step]: true } } : e);
    return;
  }
  await supabaseRpc("lead_mark_step", { p_activity_id: id, p_step: step }, o.accessToken);
}
export async function stepDown(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubEvents = stubEvents.filter((e) => e.activity_id !== id); return; }
  await supabaseRpc("lead_step_down", { p_activity_id: id }, o.accessToken);
}

export async function fetchLeadsOverview(o: Opts): Promise<LeadsOverview> {
  if (o.stub) return structuredClone(stubOverview);
  return supabaseRpc<LeadsOverview>("org_leads_overview", {}, o.accessToken);
}
export async function setEventLead(o: Opts, activityId: string, personId: string | null): Promise<void> {
  if (o.stub) {
    stubOverview = { ...stubOverview, events: stubOverview.events.map((e) => e.activity_id !== activityId ? e
      : { ...e, lead: personId ? e.interested.find((p) => p.id === personId)?.name ?? null : null, lead_since: personId ? new Date().toISOString() : null }) };
    return;
  }
  await supabaseRpc("org_set_event_lead", { p_activity_id: activityId, p_person: personId }, o.accessToken);
}
export async function setOrganizer(o: Opts, rosterId: string, title: string, topLevel: boolean, remove = false): Promise<void> {
  if (o.stub) {
    const exists = stubOverview.organizers.some((x) => x.roster_id === rosterId);
    stubOverview = { ...stubOverview, organizers: remove ? stubOverview.organizers.filter((x) => x.roster_id !== rosterId)
      : exists ? stubOverview.organizers.map((x) => x.roster_id === rosterId ? { ...x, title: title.trim() || null, top_level: topLevel } : x)
      : [...stubOverview.organizers, { roster_id: rosterId, name: "Demo New Organizer", title: title.trim() || null, top_level: topLevel, me: false }] };
    return;
  }
  await supabaseRpc("org_set_organizer", { p_roster_id: rosterId, p_title: title, p_top_level: topLevel, p_remove: remove }, o.accessToken);
}
