/**
 * Organizer tools (2026-11-29): a small group of classmates chosen by the owner can mark who is / isn't
 * attending each reunion, RIP, Honorary '87, and approve new names. Every check is done by the database
 * (organizer-only functions tied to the signed-in, claimed roster name); the browser only shows screens.
 * No contact details are returned to these screens, except the sign-in email of someone asking for a name (2026-12-22),
 * which organizers need to check it's really them.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseRpc } from "@/lib/reunion";
import { activityLabel } from "@/lib/leads";

export type ReunionCode = "jan2027" | "jul2027";
export const REUNIONS: { code: ReunionCode; label: string }[] = [
  { code: "jan2027", label: "Jan 2027" },
  { code: "jul2027", label: "Jul 2027" },
];
export type Attending = "yes" | "no" | null;

export interface OrganizerChange {
  id: number;
  at: string;
  by: string | null;
  action: "attending" | "rip" | "honorary" | "new_name" | string;
  name: string | null;
  reunion: string | null;
  old: string | null;
  new: string | null;
}

export interface OrganizerStatus {
  is_organizer: boolean;
  name?: string;
  /** Ralph, John and Frank (2026-12-09): manage everything from the top (leads, roles, approvals). */
  top_level?: boolean;
  /** Organizer title, e.g. "Media". */
  title?: string | null;
  powers?: { attendance: boolean; rip: boolean; names: boolean; honorary: boolean };
  welcome_due?: boolean;
  unseen?: OrganizerChange[];
  organizers?: string[];
}

export interface OrganizerSearchRow {
  kind: "roster" | "yearbook";
  roster_id: string | null;
  name: string;
  yearbook_name: string | null;
  page: number | null;
  status: string | null;
  honorary: boolean | null;
  rip: boolean;
  reunions: Partial<Record<ReunionCode, { attending: Attending; stamp: string | null }>>;
}

/** Sign-in reminder to confirm who is really coming (paid list ≠ attending). */
export interface AttendanceReminder {
  due: boolean;
  reunion?: ReunionCode;
  label?: string;
  treasurer?: boolean;
  treasurer_name?: string | null;
  paid_list_undecided?: number;
  all_undecided?: number;
}

/** One line of the attendance check. `shirt` / `shirt_only` are filled only for the reunion's shirt manager. */
export interface AttendanceRow {
  roster_id: string;
  name: string;
  on_paid_list: boolean;
  dinner_paid: boolean;
  attending: Attending;
  stamp: string | null;
  shirt: string | null;
  shirt_only: boolean | null;
  honorary: boolean;
  /** Registered on the site as attending: counts as attending unless an organizer marks Not attending. */
  registered?: boolean;
}

export interface PendingName {
  id: string;
  display_name: string;
  created_at: string;
  suggestions: { name: string; score: number; taken: boolean }[];
}

/** Someone asking to be linked to a name on the class list, with an email we don't have on file for it. */
export interface NameClaim {
  id: string;
  name: string;
  email: string;
  created_at: string;
  /** We have a different email for this classmate. */
  has_email_on_file: boolean;
  /** The name carries organizer rights: only the top level can approve. */
  organizer_name: boolean;
  can_approve: boolean;
}

export interface HistoryRow {
  id: number;
  at: string;
  by_name: string | null;
  action: string;
  name: string | null;
  reunion: string | null;
  old_value: string | null;
  new_value: string | null;
}

const reunionLabel = (code: string | null) => REUNIONS.find((r) => r.code === code)?.label ?? code ?? "";

/** One plain-English line for a logged change, e.g. "marked <name> not attending Jan 2027". */
export function describeChange(c: { action: string; name: string | null; reunion: string | null; old: string | null; new: string | null }): string {
  const who = c.name ?? "a classmate";
  switch (c.action) {
    case "attending":
      if (c.new === "yes") return `marked ${who} attending ${reunionLabel(c.reunion)}`;
      if (c.new === "no") return `marked ${who} not attending ${reunionLabel(c.reunion)}`;
      return `cleared ${who}'s ${reunionLabel(c.reunion)} answer`;
    case "rip":
      return c.new === "on" ? `marked ${who} RIP` : `removed RIP from ${who}`;
    case "honorary":
      return c.new === "on" ? `marked ${who} Honorary '87` : `removed Honorary '87 from ${who}`;
    case "new_name":
      if (c.new === "rejected") return `turned down the new name ${who}`;
      if (c.old === "self") return `${who} signed up; the name matches the yearbook, so it was accepted automatically`;
      if (c.new?.startsWith("approved: ")) return `approved the new name ${who} (yearbook: ${c.new.slice(10)})`;
      return `approved the new name ${who}`;
    case "name_claim":
      // Claiming a name (2026-12-22). old = "self" (picked on the class list) or "new" (typed); new = what happened.
      if (c.new === "email on file") return `${who} signed up on their own; their email matched our records`;
      if (c.new === "waiting") return c.old === "new" ? `Someone asked to be added as ${who}. Please check it under Organizers → New names` : `Someone asked to be linked to ${who}. Please check it's really them under Organizers → New names`;
      return c.new === "approved" ? `approved the sign-up for ${who}` : `turned down a sign-up for ${who}`;
    case "poll": {
      const t = c.name ? `the poll "${c.name}"` : "a poll";
      if (c.new === "pending") return `sent ${t} for approval`;
      if (c.new === "live") return `posted ${t}`;
      if (c.new === "declined") return `sent ${t} back with a note`;
      if (c.new === "closed") return `closed ${t}`;
      if (c.new === "deleted") return `deleted ${t}`;
      if (c.new?.startsWith("reworded")) return `reworded ${t}`;
      if (c.new?.startsWith("results: ")) return `set ${t} to ${c.new === "results: organizers only" ? "organizers-only results" : "show totals to classmates"}`;
      if (c.new === "asked at sign-in") return `set ${t} to be asked at sign-in`;
      if (c.new === "not asked at sign-in") return `stopped asking ${t} at sign-in`;
      return `started ${t}`;
    }
    case "missing_photo":
      return `added a Missing photos picture for ${who}`;
    case "memorial":
      // Memorial pages (2026-12-11): life story, gallery, classmates' posts.
      if (c.new?.startsWith("life story")) return `${c.new === "life story added" ? "wrote the life story on" : c.new === "life story removed" ? "removed the life story from" : "edited the life story on"} ${who}'s memorial page`;
      if (c.new === "gallery photo sent by a classmate") return `sent a photo to ${who}'s memorial page (waiting for approval)`;
      if (c.new?.startsWith("gallery photo")) return `${c.new === "gallery photo added" ? "added a photo to" : c.new === "gallery photo approved" ? "approved a photo on" : c.new === "gallery photo turned down" ? "turned down a photo for" : c.new === "gallery photo removed" ? "removed a photo from" : "added a photo (waiting for approval) to"} ${who}'s memorial page`;
      if (c.new === "tribute approved") return `approved a classmate's words on ${who}'s memorial page`;
      if (c.new === "tribute declined") return `declined a classmate's words on ${who}'s memorial page`;
      if (c.new?.startsWith("photo")) return `${c.new === "photo added" ? "added a memorial photo for" : c.new === "photo approved" ? "approved the memorial photo for" : c.new === "photo turned down" ? "turned down the memorial photo for" : c.new === "photo removed" ? "removed the memorial photo for" : "added a memorial photo (waiting for approval) for"} ${who}`;
      return `set ${who}'s In Memory year to ${c.new ?? "unknown"}`;
    case "media": {
      // Media page (2026-12-15). name = who added the item (for approvals) or the album title.
      const v = c.new ?? "";
      if (v === "media album added") return `added the Media album "${c.name}"`;
      if (v === "media album removed") return "removed a Media album";
      if (v === "media approved") return `approved a Media item from ${c.name ?? "a classmate"}`;
      if (v === "media turned down") return `turned down a Media item from ${c.name ?? "a classmate"}`;
      if (v === "media removed") return "removed an item from Media";
      const kind = v.includes("video") ? "a video link" : "a photo";
      return v.endsWith("waiting for approval") ? `sent ${kind} to Media (waiting for approval)` : `added ${kind} to Media`;
    }
    case "archive":
      // Class AI project (2026-12-26). name = the item's title.
      if (c.new === "archive accepted") return `accepted "${c.name}" for the Class AI project`;
      if (c.new === "archive removed") return `removed "${c.name}" from the Class AI project`;
      if (c.new === "archive need saved") return `updated the Class AI project list: "${c.name}"`;
      if (c.new === "archive need removed") return "removed an item from the Class AI project list";
      return `${c.new === "archive promise sent" ? "offered" : "sent"} "${c.name}" for the Class AI project`;
    case "lead_nudge":
      // Organizer nudged an event lead (part 4, 2026-12-11); new = the step they were on.
      return `nudged ${who} about the next step (${c.new === "plan" ? "set the plan" : c.new === "group" ? "create the WhatsApp group" : "invite classmates"})`;
    case "passing_report":
      // Report of a classmate's passing (2026-12-11).
      return c.new === "confirmed" ? `confirmed a report that ${who} has passed away (added to In Memory)`
        : c.new === "not_correct" ? `marked a report about ${who} as not correct`
        : `marked a report about ${who} as "can't confirm yet"`;
    case "event_lead": {
      // name = the lead; new = event id when someone became lead; old = previous lead.
      const ev = activityLabel(c.new ?? "") || "an event";
      if (c.new) return c.old ? `made ${who} lead of ${ev} (was ${c.old})` : `${who} is now leading ${ev}`;
      return `${who} is no longer leading an event`;
    }
    case "organizer_role":
      if (c.new === "removed") return `removed ${who} as an organizer`;
      if (c.new?.startsWith("added")) return `added ${who} as an organizer${c.new.includes("top level") ? " (top level)" : ""}${c.new.includes(": ") ? `, ${c.new.split(": ").slice(1).join(": ")}` : ""}`;
      return `set ${who}'s role to ${c.new ?? "organizer"}`;
    case "demo_code":
      return c.new === "turned off" ? `turned off the demo code for ${c.name ?? "a guest"}` : `created a demo code for ${c.name ?? "a guest"}`;
    case "message":
      return c.new ?? "sent a message";
    case "group_link":
      return `posted the WhatsApp group link for ${activityLabel(c.name ?? "an event")}`;
    case "event_detail":
      return `set the ${c.name ?? "event"} location to ${c.new ?? ""}`;
    default:
      return `changed ${who}`;
  }
}

export const historyToChange = (h: HistoryRow): OrganizerChange =>
  ({ id: h.id, at: h.at, by: h.by_name, action: h.action, name: h.name, reunion: h.reunion, old: h.old_value, new: h.new_value });

/** Display stamp for a reunion, same rule as the database's reunion_stamp() (used by the demo data). */
export function stampFor(code: ReunionCode, o: { rip: boolean; attending: Attending; paid: boolean; pendingWithSize?: boolean }): string | null {
  const label = reunionLabel(code);
  if (o.rip || o.attending === "no") return null;
  if (o.paid) return label;
  if (o.attending === "yes" || (code === "jan2027" && o.pendingWithSize)) return `${label} – Soon`;
  return `${label} – Soon?`;
}

// ---------------------------------------------------------------------------
// Demo data for stub mode only (never sent anywhere). Any email starting with "organizer@" is an organizer.
// ---------------------------------------------------------------------------
type StubPerson = { id: string; name: string; yb: string | null; page: number | null; rip: boolean; honorary: boolean; paid: boolean; att: Record<ReunionCode, Attending> };
const stub = {
  welcomed: false,
  seen: 0,
  log: [
    { id: 1, at: "2026-11-29T23:10:00Z", by: "Demo Organizer Two", action: "attending", name: "Demo Classmate A", reunion: "jan2027", old: null, new: "no" },
    { id: 2, at: "2026-11-29T23:12:00Z", by: "Demo Organizer Two", action: "honorary", name: "Demo Classmate B", reunion: null, old: "off", new: "on" },
  ] as OrganizerChange[],
  people: [
    { id: "o-1", name: "Demo Classmate A", yb: "Demo Classmate A", page: 14, rip: false, honorary: false, paid: true, att: { jan2027: "no", jul2027: null } },
    { id: "o-2", name: "Demo Classmate B", yb: null, page: null, rip: false, honorary: true, paid: false, att: { jan2027: null, jul2027: null } },
    { id: "o-3", name: "Demo Classmate C", yb: "Demo Classmate C", page: 18, rip: false, honorary: false, paid: false, att: { jan2027: "yes", jul2027: "yes" } },
  ] as StubPerson[],
  yearbookOnly: [{ name: "Demo Yearbook Only", page: 19, rip: false }],
  pending: [{ id: "p-1", display_name: "Demo New Name", created_at: "2026-11-28T15:00:00Z", suggestions: [{ name: "Demo Classmate C", score: 0.41, taken: true }, { name: "Demo Yearbook Only", score: 0.33, taken: false }] }] as PendingName[],
  claims: [
    { id: "nc-1", name: "Demo Classmate C", email: "demo.c@example.com", created_at: "2026-12-22T15:00:00Z", has_email_on_file: true, organizer_name: false, can_approve: true },
    { id: "nc-2", name: "Demo Organizer Two", email: "someone@example.com", created_at: "2026-12-22T16:00:00Z", has_email_on_file: false, organizer_name: true, can_approve: false },
  ] as NameClaim[],
};
const STUB_ME = "Demo Organizer";
let stubReminderSeen = false;
const stubAttendance: AttendanceRow[] = [
  { roster_id: "o-1", name: "Demo Classmate A", on_paid_list: true, dinner_paid: false, attending: null, stamp: "Jan 2027", shirt: "L paid", shirt_only: false, honorary: false },
  { roster_id: "o-3", name: "Demo Classmate C", on_paid_list: true, dinner_paid: true, attending: null, stamp: "Jan 2027", shirt: "XL ×2 paid, L paid", shirt_only: false, honorary: false },
  { roster_id: "o-6", name: "Demo Registered", on_paid_list: true, dinner_paid: true, attending: "yes", stamp: "Jan 2027", shirt: null, shirt_only: null, honorary: false, registered: true },
  { roster_id: "o-4", name: "Demo Classmate D", on_paid_list: true, dinner_paid: false, attending: "no", stamp: null, shirt: "M paid", shirt_only: true, honorary: false },
  { roster_id: "o-5", name: "Demo Classmate E", on_paid_list: false, dinner_paid: false, attending: null, stamp: "Jan 2027 \u2013 Soon?", shirt: null, shirt_only: null, honorary: true },
];
function stubLog(action: string, name: string, reunion: string | null, old: string | null, nw: string | null) {
  stub.log.push({ id: (stub.log.at(-1)?.id ?? 0) + 1, at: new Date().toISOString(), by: STUB_ME, action, name, reunion, old, new: nw });
}
function stubRow(p: StubPerson): OrganizerSearchRow {
  return {
    kind: "roster", roster_id: p.id, name: p.name, yearbook_name: p.yb, page: p.page, status: p.rip && !p.yb ? "memorial" : "unclaimed",
    honorary: p.honorary, rip: p.rip,
    reunions: Object.fromEntries(REUNIONS.map((r) => [r.code, { attending: p.att[r.code], stamp: stampFor(r.code, { rip: p.rip, attending: p.att[r.code], paid: r.code === "jan2027" && p.paid }) }])),
  };
}
async function stubRpc(fn: string, args: Record<string, any>): Promise<any> {
  await new Promise((r) => setTimeout(r, 120));
  switch (fn) {
    case "am_i_organizer":
      return {
        is_organizer: true, name: STUB_ME, powers: { attendance: true, rip: true, names: true, honorary: true },
        welcome_due: !stub.welcomed, unseen: stub.log.filter((l) => l.id > stub.seen && l.by !== STUB_ME),
        organizers: [STUB_ME, "Demo Organizer Two"],
      } satisfies OrganizerStatus;
    case "org_ack_welcome": stub.welcomed = true; return null;
    case "org_attendance_reminder": {
      const undecided = stubAttendance.filter((r) => r.on_paid_list && r.attending === null).length;
      return { due: undecided > 0 && !stubReminderSeen, reunion: "jan2027", label: "Jan 2027", treasurer: true, treasurer_name: STUB_ME,
        paid_list_undecided: undecided, all_undecided: stubAttendance.filter((r) => r.attending === null).length } satisfies AttendanceReminder;
    }
    case "org_attendance_reminder_seen": stubReminderSeen = true; return null;
    case "org_attendance_review": return stubAttendance.map((r) => ({ ...r }));
    case "org_mark_seen": stub.seen = Math.max(stub.seen, args.p_last_id ?? 0); return null;
    case "org_roster_search": {
      const q = String(args.q ?? "").toLowerCase();
      return [
        ...stub.people.filter((p) => p.name.toLowerCase().includes(q)).map(stubRow),
        ...stub.yearbookOnly.filter((y) => y.name.toLowerCase().includes(q)).map((y) => ({ kind: "yearbook", roster_id: null, name: y.name, yearbook_name: y.name, page: y.page, status: null, honorary: null, rip: y.rip, reunions: {} })),
      ];
    }
    case "org_set_attending": {
      const a = stubAttendance.find((x) => x.roster_id === args.p_roster_id);
      if (a) { a.attending = args.p_attending; a.stamp = stampFor("jan2027", { rip: false, attending: a.attending, paid: a.on_paid_list }); }
      const p = stub.people.find((x) => x.id === args.p_roster_id);
      if (!p) { stubLog("attending", a?.name ?? "Demo", args.p_reunion, null, args.p_attending); return null; }
      const old = p.att[args.p_reunion as ReunionCode];
      p.att[args.p_reunion as ReunionCode] = args.p_attending;
      if (old !== args.p_attending) stubLog("attending", p.name, args.p_reunion, old, args.p_attending);
      return null;
    }
    case "org_set_rip": {
      const p = args.p_roster_id ? stub.people.find((x) => x.id === args.p_roster_id) : stub.yearbookOnly.find((y) => y.name === args.p_yearbook_name);
      if (!p) throw new Error("unknown name");
      if (p.rip !== args.p_on) stubLog("rip", p.name, null, p.rip ? "on" : "off", args.p_on ? "on" : "off");
      p.rip = args.p_on;
      return null;
    }
    case "org_set_honorary": {
      const p = stub.people.find((x) => x.id === args.p_roster_id)!;
      if (p.honorary !== args.p_on) stubLog("honorary", p.name, null, p.honorary ? "on" : "off", args.p_on ? "on" : "off");
      p.honorary = args.p_on;
      return null;
    }
    case "org_pending_names": return stub.pending;
    case "org_pending_claims": return stub.claims;
    case "org_review_claim": {
      const n = stub.claims.find((x) => x.id === args.p_id);
      stub.claims = stub.claims.filter((x) => x.id !== args.p_id);
      stubLog("name_claim", n?.name ?? "Demo", null, "waiting", args.p_approve ? "approved" : "rejected");
      return null;
    }
    case "org_review_name": {
      const n = stub.pending.find((x) => x.id === args.p_id);
      if (!n) throw new Error("not a pending name");
      stub.pending = stub.pending.filter((x) => x.id !== args.p_id);
      if (args.p_decision === "approve") {
        stub.people.push({ id: `o-${Date.now()}`, name: n.display_name, yb: args.p_yearbook_name ?? null, page: null, rip: false, honorary: false, paid: false, att: { jan2027: null, jul2027: null } });
        stubLog("new_name", n.display_name, null, "pending", args.p_yearbook_name ? `approved: ${args.p_yearbook_name}` : "approved");
      } else stubLog("new_name", n.display_name, null, "pending", "rejected");
      return null;
    }
    case "org_history":
      return [...stub.log].reverse().map((l) => ({ id: l.id, at: l.at, by_name: l.by, action: l.action, name: l.name, reunion: l.reunion, old_value: l.old, new_value: l.new }));
    default: throw new Error(`unknown ${fn}`);
  }
}

/**
 * Organizer state for the signed-in classmate. `status.is_organizer` is false for everyone else
 * (and for visitors), so nothing organizer-related shows.
 */
export function useOrganizer(opts: { stub: boolean; accessToken: string | null; sessionEmail: string | null }) {
  const { stub: isStub, accessToken, sessionEmail } = opts;
  const [status, setStatus] = useState<OrganizerStatus>({ is_organizer: false });
  const [reminder, setReminder] = useState<AttendanceReminder>({ due: false });
  const stubOrganizer = isStub && !!sessionEmail && /^organizer@/i.test(sessionEmail);
  const signedIn = isStub ? stubOrganizer : !!accessToken;
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;

  const rpc = useCallback(async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    if (isStub) return stubRpc(fn, args) as Promise<T>;
    if (!tokenRef.current) throw new Error("sign-in required");
    return supabaseRpc<T>(fn, args, tokenRef.current);
  }, [isStub]);

  const refreshStatus = useCallback(async () => {
    if (!signedIn) { setStatus({ is_organizer: false }); return; }
    try {
      const st = (await rpc<OrganizerStatus>("am_i_organizer")) ?? { is_organizer: false };
      setStatus(st);
      if (st.is_organizer) setReminder((await rpc<AttendanceReminder>("org_attendance_reminder").catch(() => null)) ?? { due: false });
    } catch { setStatus({ is_organizer: false }); } // never block the site if this check fails
  }, [rpc, signedIn]);

  useEffect(() => { void refreshStatus(); }, [refreshStatus, sessionEmail]);

  return {
    status,
    refreshStatus,
    reminder,
    /** Close the attendance reminder for now (the treasurer sees it again next visit; others in a week). */
    dismissReminder: async () => { setReminder((r) => ({ ...r, due: false })); await rpc("org_attendance_reminder_seen").catch(() => undefined); },
    refreshReminder: async () => { setReminder((await rpc<AttendanceReminder>("org_attendance_reminder").catch(() => null)) ?? { due: false }); },
    attendanceReview: (reunion: ReunionCode) => rpc<AttendanceRow[]>("org_attendance_review", { p_reunion: reunion }),
    ackWelcome: async () => { await rpc("org_ack_welcome"); setStatus((s) => ({ ...s, welcome_due: false })); },
    markSeen: async (lastId: number) => { await rpc("org_mark_seen", { p_last_id: lastId }); setStatus((s) => ({ ...s, unseen: [] })); },
    search: (q: string) => rpc<OrganizerSearchRow[]>("org_roster_search", { q }),
    setAttending: (rosterId: string, reunion: ReunionCode, attending: Attending) =>
      rpc("org_set_attending", { p_roster_id: rosterId, p_reunion: reunion, p_attending: attending }),
    setRip: (row: OrganizerSearchRow, on: boolean) =>
      rpc("org_set_rip", { p_roster_id: row.roster_id, p_yearbook_name: row.roster_id ? null : row.yearbook_name, p_on: on }),
    setHonorary: (rosterId: string, on: boolean) => rpc("org_set_honorary", { p_roster_id: rosterId, p_on: on }),
    pendingNames: () => rpc<PendingName[]>("org_pending_names"),
    pendingClaims: () => rpc<NameClaim[]>("org_pending_claims"),
    reviewClaim: (id: string, approve: boolean) => rpc("org_review_claim", { p_id: id, p_approve: approve }),
    reviewName: (id: string, decision: "approve" | "reject", yearbookName: string | null) =>
      rpc("org_review_name", { p_id: id, p_decision: decision, p_yearbook_name: yearbookName }),
    history: (limit = 50) => rpc<HistoryRow[]>("org_history", { p_limit: limit }),
  };
}
export type OrganizerApi = ReturnType<typeof useOrganizer>;
