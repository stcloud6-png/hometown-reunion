/**
 * Directory messaging (2026-12-11): "Let's email" / "Let's WhatsApp" for organizers and event leads.
 * The site never sends anything: it opens the sender's own email app (everyone in BCC, in batches)
 * or one WhatsApp chat at a time with the message typed in. WhatsApp has no link that messages
 * several people at once or creates a group.
 * Data: dir_message_list (organizers: everyone with an email / WhatsApp on file; leads: their event's
 * classmates, shared details only) and dir_message_log (counts only, for the organizer History).
 */
import { supabaseRpc } from "@/lib/reunion";
import { phoneDigits } from "@/lib/directory";

export type Channel = "email" | "whatsapp";
export interface MsgPerson { roster_id: string; name: string; email: string | null; whatsapp: string | null; events: string[] }
export interface MsgList { role: "organizer" | "lead"; my_events: { activity_id: string; chat_link: string | null }[]; chat_links?: Record<string, string>; people: MsgPerson[] }
export interface MsgContext { eventLabel?: string | null; chatLink?: string | null }
export interface Template { id: string; label: string; subject: string; body: string; needsGroup?: boolean }

type Opts = { stub: boolean; accessToken: string | null };

/** First word of the display name, for "Hi Pat," in WhatsApp messages. */
export function firstName(name: string): string {
  return (name.trim().split(/\s+/)[0] ?? "").replace(/[,(].*$/, "") || "there";
}

/** Can this person be picked for this channel? */
export const reachable = (p: MsgPerson, c: Channel) => (c === "email" ? !!p.email : !!p.whatsapp);

/** Ready-made messages. "{first}" becomes the classmate's first name in WhatsApp chats; emails say "Hi everyone". */
export function templates(ctx: MsgContext): Template[] {
  const ev = ctx.eventLabel ?? "our event";
  const list: Template[] = [
    { id: "reminder", label: "Reunion reminder", subject: "BHS '87 40th reunion: save the dates",
      body: "Hi {first},\n\nA quick reminder about our 40th reunion: Panama during the Canal Zone Reunion (Jan 17–24, 2027), with our BHS '87 Dinner/Dance on Wednesday, Jan 20, and the Class Special Night in Orlando on Friday, July 16, 2027.\n\nSign in at bhs87.com to tell us your plans and see who's coming.\n\nSee you there!" },
    { id: "payment", label: "Payment reminder (Jan / Jul)", subject: "BHS '87 reunion: payment reminder",
      body: "Hi {first},\n\nA friendly reminder about payments; January and July are paid separately:\n- January Dinner/Dance (Panama, Wed Jan 20): $50 per person, $40 for a plus-one. Memo \"January\".\n- July Class Special Night (Orlando, Fri Jul 16): $40 per classmate, $30 per guest. Memo \"July\".\n\nPay by Zelle to our class treasurer; sign in at bhs87.com for the Zelle details, then text or email the treasurer so we can mark you paid.\n\nThank you!" },
    { id: "update-info", label: "Please update your info", subject: "BHS '87: please check your Class Directory info",
      body: "Hi {first},\n\nWe're keeping the BHS '87 Class Directory up to date so we can all find each other at the reunion. Please sign in at bhs87.com and check your email, phone (and whether you're on WhatsApp) and hometown. You can hide your phone or hometown if you prefer.\n\nThanks!" },
    { id: "survey", label: "Class Awards survey reminder", subject: "BHS '87 Class Awards survey: tell us about YOU",
      body: "Hi {first},\n\nHave you filled in our Class Awards survey yet? It's about you, not a vote: how many grandkids, when you married, how far you're traveling and so on. It takes about 2 minutes, you can skip anything, and only the organizers see your answers.\n\nSign in at bhs87.com and it will pop up.\n\nThanks!" },
    { id: "tiebreak", label: "Tie-break vote announcement", subject: "BHS '87 Class Awards: tie-break vote",
      body: "Hi {first},\n\nThanks to everyone who filled in the Class Awards survey! A few awards ended in a tie, so it's up to the class: sign in at bhs87.com and vote in the tie-break poll.\n\nThanks!" },
  ];
  if (ctx.chatLink) {
    list.push({ id: "group", label: `Join our ${ev} WhatsApp group`, subject: `BHS '87: join our ${ev} WhatsApp group`, needsGroup: true,
      body: `Hi {first},\n\nYou picked ${ev} for the reunion, so here's our WhatsApp group to plan it together:\n${ctx.chatLink}\n\nTap the link to join. See you there!` });
  }
  list.push({ id: "own", label: "Write my own", subject: "BHS '87", body: "Hi {first},\n\n" });
  return list;
}

/** The message for one classmate ({first} filled in) or for a group email ("Hi everyone"). */
export function personalize(body: string, name: string | null): string {
  return body.replace(/\{first\}/g, name ? firstName(name) : "everyone");
}

/**
 * BCC email links, split so each stays under ~1,900 characters (some email apps cut longer links off)
 * and at most 40 addresses (some mail servers refuse more per message).
 */
export function mailtoBatches(emails: string[], subject: string, body: string, maxLen = 1900, maxPer = 40): string[] {
  const tail = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(personalize(body, null))}`;
  const out: string[] = [];
  let cur: string[] = [];
  const url = (xs: string[]) => `mailto:?bcc=${xs.map(encodeURIComponent).join(",")}&${tail}`;
  for (const e of emails) {
    const next = [...cur, e];
    if (cur.length && (url(next).length > maxLen || next.length > maxPer)) { out.push(url(cur)); cur = [e]; }
    else cur = next;
  }
  if (cur.length) out.push(url(cur));
  // A very long message alone can pass the limit: still one link per batch (the app may shorten it; "Copy message" is the backup).
  return out;
}

/** One WhatsApp chat with the message typed in. */
export function whatsappChat(phone: string, text: string): string | null {
  const d = phoneDigits(phone).replace(/^\+/, "");
  return d.length >= 7 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}

// --- data -------------------------------------------------------------------
const STUB: MsgList = {
  role: "organizer",
  my_events: [{ activity_id: "coronado", chat_link: "https://chat.whatsapp.com/DemoInviteCode" }],
  chat_links: { coronado: "https://chat.whatsapp.com/DemoInviteCode" },
  people: [
    { roster_id: "r0", name: "Demo Classmate", email: "person0@example.invalid", whatsapp: "+1 555 0100", events: ["coronado", "napoli"] },
    { roster_id: "r1", name: "Alex Example", email: "person1@example.invalid", whatsapp: null, events: ["napoli"] },
    { roster_id: "r2", name: "Sam Sample", email: "person2@example.invalid", whatsapp: "+507 6000 0000", events: ["coronado"] },
    { roster_id: "r3", name: "Pat Placeholder", email: null, whatsapp: "+44 7700 900000", events: [] },
  ],
};
export const stubLog: { channel: Channel; count: number; topic: string }[] = [];

export async function fetchMsgList(o: Opts): Promise<MsgList> {
  if (o.stub) return STUB;
  return supabaseRpc<MsgList>("dir_message_list", {}, o.accessToken);
}
/** Counts only (no addresses, numbers or text) go to the organizer History. */
export async function logMessage(o: Opts, channel: Channel, count: number, topic: string): Promise<void> {
  if (o.stub) { stubLog.push({ channel, count, topic }); return; }
  await supabaseRpc("dir_message_log", { p_channel: channel, p_count: count, p_topic: topic }, o.accessToken);
}
