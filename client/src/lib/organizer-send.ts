/**
 * Send from bhs87.com (owner, 2026-12-22): Ralph, John and Frank email one classmate at a time; replies go to the sender.
 * Addresses stay in the database. Data: org_send_overview, org_send_email, org_send_result.
 */
import { DASHBOARD_HIDDEN_IDS, HIDDEN_PILL_IDS, supabaseRpc } from "@/lib/reunion";
import { firstName } from "@/lib/messaging";

type Opts = { stub: boolean; accessToken: string | null };
export interface SendEvent { picked: number; has_lead: boolean; i_picked: boolean; has_group: boolean; who: string[]; asked: string | null }
export interface SendPerson { roster_id: string; name: string; needs_group: string[]; could_lead: string[]; last_emailed: string | null }
export interface SendOverview { ready: boolean; left_today: number; copied: string[]; events: Record<string, SendEvent>; people: SendPerson[] }
export type SendTopic = "group" | "lead" | "own" | "everyone";
export interface Draft { topic: SendTopic; subject: string; body: string; activityId: string | null }

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const word = (n: number) => WORDS[n] ?? String(n);
/** How an event reads in the middle of a sentence. */
const PHRASE: Record<string, string> = { "rooftop-dinner-casco": "the rooftop dinner in Casco", hiking: "hiking", "cruise-87": "Chiva 87" };
const phrase = (id: string, label: (id: string) => string) => PHRASE[id] ?? label(id);
const list = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

const HIDDEN = new Set<string>([...DASHBOARD_HIDDEN_IDS, ...HIDDEN_PILL_IDS]);
/** Events with no lead that at least 3 classmates want: worth asking everyone who picked them. */
export function needLead(o: SendOverview): string[] {
  return Object.keys(o.events).filter((id) => !HIDDEN.has(id) && !o.events[id].has_lead && o.events[id].picked >= 3 && o.events[id].who.length > 0)
    .sort((a, b) => o.events[b].picked - o.events[a].picked || a.localeCompare(b));
}
/** One message to everyone who picked an event: who would like to lead it? The top-level organizers are copied. */
export function everyoneDraft(id: string, o: SendOverview, label: (id: string) => string): Draft {
  const ev = label(id), chiva = id === "cruise-87", n = o.events[id].who.length;
  return { topic: "everyone", activityId: id, subject: `${ev}: who'd like to lead it?`, body: [
    "Hi everyone,",
    `${word(n)} of you picked ${chiva ? "Chiva 87, our Chiva bus experience," : phrase(id, label)} for reunion week, but it doesn't have a lead yet. Would one of you like to take it on?`,
    `It mostly means starting a WhatsApp group${chiva ? ", picking an evening and asking about hiring a bus. There's a link to a private Chiva company under Chiva 87 on the Group dashboard to get you started" : " and picking a day"}. If two of you want to do it together, even better.`,
    `If you're up for it, just reply to this email. Or sign in at bhs87.com, open the Group dashboard, and volunteer under ${ev}.`,
    `${list(o.copied.map(firstName))} are copied here and happy to help you get it going.`,
    "Thanks!"].join("\n\n") };
}

/** Events with no lead that enough classmates want, most wanted first. */
export function leadable(p: SendPerson, o: SendOverview): string[] {
  return p.could_lead.filter((id) => !HIDDEN.has(id) && (o.events[id]?.picked ?? 0) >= 3).sort((a, b) => o.events[b].picked - o.events[a].picked || a.localeCompare(b));
}

/** To an event lead with no WhatsApp group link yet (owner's wording, 2026-12-22). */
export function groupDraft(p: SendPerson, id: string, o: SendOverview, label: (id: string) => string): Draft {
  const ev = label(id), e = o.events[id];
  const n = e?.picked ?? 0;
  const opener = n >= 5
    ? `${e.i_picked ? `${word(n)} of us` : `${word(n)} classmates`} have picked ${ev} for reunion week, so your event is a popular one. Thank you for taking the lead!`
    : `Thank you for taking the lead on ${ev} for reunion week!`;
  return { topic: "group", activityId: id, subject: `${ev}: do you have a WhatsApp group?`, body: [
    `Hi ${firstName(p.name)},`, opener, "Do you already have a WhatsApp group for it?",
    "If yes, just reply with the invite link and we'll post it on bhs87.com so classmates can join. In WhatsApp, open the group, tap its name, then Invite via link, then Copy link.",
    "If not, it takes about two minutes. Sign in at bhs87.com and tap \"My event\", then step 2. The group name and description are there to copy. If you'd rather do it together, tell me a good time and I'll walk you through it.",
    "The day and meeting spot can wait. You can sort those out with everyone in the group.", "Thanks again!"].join("\n\n") };
}

/** To someone who offered to help and picked events that have no lead (owner's wording, 2026-12-22). */
export function leadDraft(p: SendPerson, ids: string[], o: SendOverview, label: (id: string) => string): Draft {
  const names = ids.map((id) => phrase(id, label));
  const counts = ids.map((id, i) => i === 0 ? `${o.events[id].picked} classmates have picked ${names[i]}` : `${o.events[id].picked} picked ${names[i]}`);
  const none = ids.length === 1 ? "it doesn't have a lead yet" : ids.length === 2 ? "neither has a lead yet" : "none of them has a lead yet";
  const ask = ids.length === 1 ? "lead it" : ids.length === 2 ? "lead one or both" : "lead one or more";
  return { topic: "lead", activityId: null, subject: `Would you like to lead ${list(names).replace(/ and (?=[^,]*$)/, " or ")}?`, body: [
    `Hi ${firstName(p.name)}!`,
    `For reunion week, ${list(counts)}, and ${none}. You offered to help, so would you like to ${ask}?`,
    "It mostly means starting a WhatsApp group and picking a day. If you already have a group, send me the invite link and we'll post it on bhs87.com. If not, I'll help you set it up.",
    "And if you'd rather just help out, that's fine too!"].join("\n\n") };
}
export const ownDraft = (p: SendPerson): Draft => ({ topic: "own", activityId: null, subject: "BHS '87", body: `Hi ${firstName(p.name)},\n\n` });

export interface Suggestion { key: string; person: SendPerson; label: string; draft: Draft }
/** Who could use a message now: leads without a group first, then helpers for events with no lead. */
export function suggestions(o: SendOverview, label: (id: string) => string): Suggestion[] {
  return [
    ...o.people.flatMap((p) => p.needs_group.map((id) => ({ key: `g-${p.roster_id}-${id}`, person: p, label: `${label(id)}: WhatsApp group?`, draft: groupDraft(p, id, o, label) }))),
    ...o.people.filter((p) => leadable(p, o).length).map((p) => ({ key: `l-${p.roster_id}`, person: p, label: `Lead ${list(leadable(p, o).map(label)).replace(/ and (?=[^,]*$)/, " or ")}?`, draft: leadDraft(p, leadable(p, o), o, label) })),
  ];
}

/** The database's own words out of "Supabase request failed (400): {...}". */
export function sendError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  try { return (JSON.parse(m.slice(m.indexOf("{"))) as { message?: string }).message || m; } catch { return m; }
}

const stubState: SendOverview = { ready: true, left_today: 25, copied: ["Frank Demo", "John Demo", "Ralph Demo"],
  events: { coronado: { picked: 9, has_lead: true, i_picked: true, has_group: false, who: ["Demo Lead"], asked: null }, "cruise-87": { picked: 5, has_lead: false, i_picked: false, has_group: false, who: ["Al A", "Bo B", "Cy C", "Di D", "Ed E"], asked: null }, "rooftop-dinner-casco": { picked: 5, has_lead: false, i_picked: false, has_group: false, who: ["Sample Helper"], asked: null }, hiking: { picked: 4, has_lead: false, i_picked: false, has_group: false, who: ["Sample Helper"], asked: null } },
  people: [
    { roster_id: "s1", name: "Demo Lead", needs_group: ["coronado"], could_lead: [], last_emailed: null },
    { roster_id: "s2", name: "Sample Helper", needs_group: [], could_lead: ["hiking", "rooftop-dinner-casco"], last_emailed: null },
    { roster_id: "s3", name: "Pat Placeholder", needs_group: [], could_lead: [], last_emailed: null }] };
export async function fetchSendOverview(o: Opts): Promise<SendOverview> {
  return o.stub ? structuredClone(stubState) : supabaseRpc<SendOverview>("org_send_overview", {}, o.accessToken);
}
export async function sendEmail(o: Opts, p: SendPerson, d: Draft): Promise<number> {
  if (o.stub) { stubState.left_today--; stubState.people.find((x) => x.roster_id === p.roster_id)!.last_emailed = new Date().toISOString(); return 1; }
  return supabaseRpc<number>("org_send_email", { p_roster_id: p.roster_id, p_subject: d.subject, p_body: d.body, p_topic: d.topic, p_activity_id: d.activityId }, o.accessToken);
}
export async function sendEveryone(o: Opts, d: Draft): Promise<number> {
  if (o.stub) { const e = stubState.events[d.activityId!]; e.asked = new Date().toISOString(); stubState.left_today -= e.who.length; return 1; }
  return supabaseRpc<number>("org_send_group", { p_activity_id: d.activityId, p_subject: d.subject, p_body: d.body }, o.accessToken);
}
export async function postGroupLink(o: Opts, activityId: string, link: string): Promise<void> {
  if (o.stub) { stubState.events[activityId].has_group = true; return; }
  await supabaseRpc("org_set_group_link", { p_activity_id: activityId, p_link: link.trim() }, o.accessToken);
}
/** Waits up to about 15 seconds for the email service's answer. */
export async function waitForResult(o: Opts, id: number): Promise<"sent" | "failed" | "waiting"> {
  if (o.stub) return "sent";
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const s = await supabaseRpc<"sent" | "failed" | "waiting" | null>("org_send_result", { p_id: id }, o.accessToken).catch(() => "waiting" as const);
    if (s === "sent" || s === "failed") return s;
  }
  return "waiting";
}
