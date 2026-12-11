/**
 * Event page + keeping event leads moving (plan part 4, 2026-12-11).
 * - Classmates who picked an event: the plan, the WhatsApp group, RSVP Going / Maybe / Can't (+ guests), "I've joined".
 *   Everyone who picked the event sees who's going (owner). Sign-in reminder until they answer about the group.
 * - The lead (and organizers): who has joined the group, one-by-one nudges, a ready "plan update" message.
 * - Organizers: each lead's step and days without progress. Owner's rhythm: 1 day → the lead's own reminder,
 *   2 days → "Nudge" with a ready message, 5 days → flagged to Ralph, John and Frank.
 * Data: private.event_members / lead_nudges via event_* and org_lead_* (no names or numbers in site code).
 */
import { supabaseRpc } from "@/lib/reunion";
import { firstName } from "@/lib/messaging";

type Opts = { stub: boolean; accessToken: string | null };
export type Rsvp = "going" | "maybe" | "no";
export type GroupStatus = "joined" | "no_whatsapp";
export type LeadStep = "plan" | "group" | "invite" | "done";

export interface EventPlan { status: string | null; event_date: string | null; start_time: string | null; venue: string | null; max_size: number | null; cost: string | null; notes: string | null; updated_at: string | null }
export interface EventMember {
  roster_id: string | null; name: string; me: boolean; rsvp: Rsvp | null; guests: number;
  group_status: GroupStatus | null; email: string | null; whatsapp: string | null; nudged_at: string | null;
}
export interface EventPageData {
  activity_id: string; lead: string | null; chat_link: string | null; plan: EventPlan | null;
  role: "lead" | "organizer" | "member"; picked: boolean;
  me: { rsvp: Rsvp | null; guests: number; group_status: GroupStatus | null } | null;
  members: EventMember[];
  counts: { picked: number; going: number; maybe: number; no: number; guests: number; joined: number };
}
export interface LeadStage { step: LeadStep; since: string; days: number; level: 0 | 1 | 2 | 3 }
export interface LeadProgress {
  activity_id: string; lead: string; lead_since: string; stage: LeadStage | null;
  lead_email: string | null; lead_whatsapp: string | null;
  last_nudge: { at: string; by: string | null; step: string } | null;
  picked: number; joined: number; going: number;
}
export interface LeadProgressData { is_top: boolean; leads: LeadProgress[] }
export interface PromptDue { activity_id: string; lead: string | null; chat_link: string }

// ---------------------------------------------------------------- words
export const RSVP_LABEL: Record<Rsvp, string> = { going: "Going", maybe: "Maybe", no: "Can't make it" };
export const STEP_LABEL: Record<LeadStep, string> = { plan: "Set the plan", group: "Create the WhatsApp group", invite: "Invite classmates", done: "All set" };

/** How the organizers' list describes a lead's state (owner's 1 / 2 / 5-day rhythm). */
export function stageNote(s: LeadStage | null): { text: string; tone: "ok" | "wait" | "nudge" | "flag" } {
  if (!s) return { text: "", tone: "ok" };
  if (s.step === "done") return { text: "All three steps done", tone: "ok" };
  const d = s.days === 1 ? "1 day" : `${s.days} days`;
  if (s.level >= 3) return { text: `Stuck ${d} on "${STEP_LABEL[s.step]}". Flagged for Ralph, John and Frank: add a co-lead or reassign?`, tone: "flag" };
  if (s.level === 2) return { text: `Stuck ${d} on "${STEP_LABEL[s.step]}". Time for a friendly nudge.`, tone: "nudge" };
  if (s.level === 1) return { text: `On "${STEP_LABEL[s.step]}" for ${d}. They get a reminder when they sign in.`, tone: "wait" };
  return { text: `Working on "${STEP_LABEL[s.step]}"`, tone: "ok" };
}

/** Organizer → lead: a friendly nudge for the step they're on. */
export function leadNudgeMessage(lead: string, eventLabel: string, step: LeadStep): string {
  const hi = `Hi ${firstName(lead)}! Thanks again for leading ${eventLabel} for the Class of '87. 🙌`;
  const next = step === "plan"
    ? `Next step: pick a date, time and meeting spot (even a rough one). It only takes a minute on bhs87.com: sign in and tap "My event".`
    : step === "group"
      ? `Next step: create the WhatsApp group for ${eventLabel} and paste its invite link on bhs87.com ("My event" → step 2). The site gives you the group name and description to copy.`
      : `Next step: send the invite to the classmates who picked ${eventLabel}. On bhs87.com, "My event" → step 3 has the message ready in English and Spanish.`;
  return [hi, next, `Anything you need, just ask. We're here to help!`].join("\n\n");
}

/** Lead → one classmate who hasn't joined the group yet. */
export function memberNudgeMessage(member: string, eventLabel: string, lead: string, link: string | null): string {
  return [
    `Hi ${firstName(member)}! It's ${firstName(lead)}. You picked ${eventLabel} for our BHS '87 reunion week. 🎉`,
    link ? `We're planning it in this WhatsApp group: ${link}` : `We're planning it on bhs87.com.`,
    `See the plan and tell us if you're going: bhs87.com`,
  ].join("\n\n");
}

/** Lead → the whole group when the plan changes (WhatsApp group post, or BCC email to those not in the group). */
export function planUpdateMessage(eventLabel: string, plan: EventPlan | null, lead: string): string {
  const d = plan?.event_date ? new Date(`${plan.event_date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : null;
  const lines = [
    `${eventLabel}: plan update 📣`,
    [d && `When: ${d}${plan?.start_time ? `, ${plan.start_time}` : ""}`, plan?.venue && `Where: ${plan.venue}`, plan?.cost && `Cost: ${plan.cost}`].filter(Boolean).join("\n"),
    plan?.notes ? `Notes: ${plan.notes}` : null,
    `Please tap Going / Maybe / Can't make it on bhs87.com so I know how many to plan for.`,
    `– ${firstName(lead)}`,
  ];
  return lines.filter(Boolean).join("\n\n");
}

/** Summary line for counts. */
export function countsLine(c: EventPageData["counts"]): string {
  const bits = [`${c.going} going${c.guests ? ` (+${c.guests} guest${c.guests === 1 ? "" : "s"})` : ""}`, `${c.maybe} maybe`];
  if (c.no) bits.push(`${c.no} can't make it`);
  return bits.join(" · ");
}

// ---------------------------------------------------------------- stub data (harness only)
let stubPage: EventPageData = {
  activity_id: "coronado", lead: "Demo Lead", chat_link: "https://chat.whatsapp.com/DemoInviteCode", role: "lead", picked: true,
  plan: { status: "open", event_date: "2027-01-21", start_time: "10:00 am", venue: "Demo meeting spot", max_size: null, cost: "$25 lunch", notes: "Bring sunscreen and a towel.", updated_at: "2026-12-10T12:00:00Z" },
  me: { rsvp: "going", guests: 0, group_status: "joined" },
  members: [
    { roster_id: "d1", name: "Demo Lead", me: true, rsvp: "going", guests: 0, group_status: "joined", email: null, whatsapp: null, nudged_at: null },
    { roster_id: "d2", name: "Demo Classmate A", me: false, rsvp: "going", guests: 1, group_status: "joined", email: "a@example.invalid", whatsapp: null, nudged_at: null },
    { roster_id: "d3", name: "Demo Classmate B", me: false, rsvp: "maybe", guests: 0, group_status: null, email: "b@example.invalid", whatsapp: "+1 555 0100", nudged_at: null },
    { roster_id: "d4", name: "Demo Classmate C", me: false, rsvp: null, guests: 0, group_status: null, email: null, whatsapp: "+1 555 0101", nudged_at: "2026-12-10T12:00:00Z" },
    { roster_id: "d5", name: "Demo Classmate D", me: false, rsvp: "no", guests: 0, group_status: "no_whatsapp", email: "d@example.invalid", whatsapp: null, nudged_at: null },
  ],
  counts: { picked: 5, going: 2, maybe: 1, no: 1, guests: 1, joined: 2 },
};
let stubProgress: LeadProgressData = {
  is_top: true,
  leads: [
    { activity_id: "coronado", lead: "Demo Lead", lead_since: "2026-12-09T00:00:00Z", stage: { step: "plan", since: "2026-12-09T00:00:00Z", days: 2, level: 2 }, lead_email: "lead@example.invalid", lead_whatsapp: "+1 555 0102", last_nudge: null, picked: 8, joined: 0, going: 0 },
    { activity_id: "napoli", lead: "Demo Organizer", lead_since: "2026-09-09T00:00:00Z", stage: { step: "invite", since: "2026-10-01T00:00:00Z", days: 71, level: 3 }, lead_email: "org@example.invalid", lead_whatsapp: null, last_nudge: { at: "2026-12-10T12:00:00Z", by: "Demo Organizer Two", step: "invite" }, picked: 9, joined: 3, going: 4 },
  ],
};

function recount(p: EventPageData): EventPageData {
  const m = p.members;
  return { ...p, counts: { picked: m.length, going: m.filter((x) => x.rsvp === "going").length, maybe: m.filter((x) => x.rsvp === "maybe").length,
    no: m.filter((x) => x.rsvp === "no").length, guests: m.filter((x) => x.rsvp === "going").reduce((s, x) => s + x.guests, 0), joined: m.filter((x) => x.group_status === "joined").length } };
}

// ---------------------------------------------------------------- data
export async function fetchEventPage(o: Opts, activityId: string): Promise<EventPageData> {
  if (o.stub) return structuredClone({ ...stubPage, activity_id: activityId });
  return supabaseRpc<EventPageData>("event_page", { p_activity_id: activityId }, o.accessToken);
}
export async function setRsvp(o: Opts, activityId: string, rsvp: Rsvp | null, guests = 0): Promise<void> {
  if (o.stub) { stubPage = recount({ ...stubPage, me: { ...(stubPage.me ?? { group_status: null }), rsvp, guests: rsvp === "going" ? guests : 0 }, members: stubPage.members.map((m) => m.me ? { ...m, rsvp, guests: rsvp === "going" ? guests : 0 } : m) }); return; }
  await supabaseRpc("event_set_rsvp", { p_activity_id: activityId, p_rsvp: rsvp, p_guests: guests }, o.accessToken);
}
export async function setGroupStatus(o: Opts, activityId: string, status: GroupStatus | null): Promise<void> {
  if (o.stub) { stubPage = recount({ ...stubPage, me: { ...(stubPage.me ?? { rsvp: null, guests: 0 }), group_status: status }, members: stubPage.members.map((m) => m.me ? { ...m, group_status: status } : m) }); return; }
  await supabaseRpc("event_set_group", { p_activity_id: activityId, p_status: status }, o.accessToken);
}
export async function remindLater(o: Opts, activityId: string, days = 3): Promise<void> {
  if (o.stub) return;
  await supabaseRpc("event_remind_later", { p_activity_id: activityId, p_days: days }, o.accessToken);
}
export async function fetchPromptDue(o: Opts): Promise<PromptDue | null> {
  if (o.stub) return { activity_id: "coronado", lead: "Demo Lead", chat_link: "https://chat.whatsapp.com/DemoInviteCode" };
  if (!o.accessToken) return null;
  return supabaseRpc<PromptDue | null>("event_prompt_due", {}, o.accessToken);
}
export async function memberNudged(o: Opts, activityId: string, rosterId: string): Promise<void> {
  if (o.stub) { stubPage = { ...stubPage, members: stubPage.members.map((m) => m.roster_id === rosterId ? { ...m, nudged_at: new Date().toISOString() } : m) }; return; }
  await supabaseRpc("event_member_nudged", { p_activity_id: activityId, p_roster_id: rosterId }, o.accessToken);
}
export async function fetchLeadProgress(o: Opts): Promise<LeadProgressData> {
  if (o.stub) return structuredClone(stubProgress);
  return supabaseRpc<LeadProgressData>("org_lead_progress", {}, o.accessToken);
}
export async function leadNudged(o: Opts, activityId: string, step: Exclude<LeadStep, "done">): Promise<void> {
  if (o.stub) { stubProgress = { ...stubProgress, leads: stubProgress.leads.map((l) => l.activity_id === activityId ? { ...l, last_nudge: { at: new Date().toISOString(), by: "Demo Organizer", step } } : l) }; return; }
  await supabaseRpc("org_lead_nudged", { p_activity_id: activityId, p_step: step }, o.accessToken);
}
