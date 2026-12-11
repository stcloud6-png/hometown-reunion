import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, Mail, MessageCircle, Minus, Plus, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { Activity } from "@/lib/reunion";
import { activityLabel } from "@/lib/leads";
import { mailtoBatches, whatsappChat } from "@/lib/messaging";
import {
  RSVP_LABEL, countsLine, fetchEventPage, fetchLeadProgress, fetchPromptDue, leadNudgeMessage, leadNudged, memberNudgeMessage,
  memberNudged, planUpdateMessage, remindLater, setGroupStatus, setRsvp, stageNote,
  type EventMember, type EventPageData, type LeadProgress, type PromptDue, type Rsvp,
} from "@/lib/event-page";

type Opts = { stub: boolean; accessToken: string | null };
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Supabase request failed \(\d+\): /, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1");
const WA_GREEN = "bg-[hsl(142_70%_32%)] text-white border-[hsl(142_70%_26%)] hover:bg-[hsl(142_70%_28%)]";
const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };

function PlanBox({ d }: { d: EventPageData }) {
  const p = d.plan;
  const date = p?.event_date ? new Date(`${p.event_date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : null;
  if (!p || (!date && !p.venue && !p.start_time && !p.cost && !p.notes)) {
    return <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground" data-testid="event-plan-empty">{d.lead ? `${d.lead} hasn't set the date and place yet.` : "No plan yet."}</p>;
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border bg-muted/40 p-3 text-sm" data-testid="event-plan">
      {date && <><dt className="text-muted-foreground">When</dt><dd className="font-medium">{date}{p.start_time ? `, ${p.start_time}` : ""}</dd></>}
      {p.venue && <><dt className="text-muted-foreground">Where</dt><dd>{p.venue}</dd></>}
      {p.cost && <><dt className="text-muted-foreground">Cost</dt><dd>{p.cost}</dd></>}
      {p.notes && <><dt className="text-muted-foreground">Notes</dt><dd className="whitespace-pre-line">{p.notes}</dd></>}
    </dl>
  );
}

function Rsvps({ d, opts, onChanged }: { d: EventPageData; opts: Opts; onChanged: () => void }) {
  const { toast } = useToast();
  const [guests, setGuests] = useState(d.me?.guests ?? 0);
  useEffect(() => setGuests(d.me?.guests ?? 0), [d.me?.guests]);
  const mine = d.me?.rsvp ?? null;
  const save = async (r: Rsvp | null, g = guests) => {
    try { await setRsvp(opts, d.activity_id, r, g); onChanged(); } catch (e) { toast({ title: "That didn't save", description: errText(e), variant: "destructive" }); }
  };
  if (!d.picked && d.role !== "lead") return null;
  return (
    <section className="space-y-2" data-testid="event-rsvp">
      <h3 className="text-sm font-semibold">Are you going?</h3>
      <div className="flex flex-wrap gap-2">
        {(["going", "maybe", "no"] as Rsvp[]).map((r) => (
          <Button key={r} size="sm" variant={mine === r ? "default" : "outline"} onClick={() => void save(mine === r ? null : r)} aria-pressed={mine === r} data-testid={`event-rsvp-${r}`}>
            {mine === r && <Check className="mr-1 h-3.5 w-3.5" />}{RSVP_LABEL[r]}
          </Button>
        ))}
      </div>
      {mine === "going" && (
        <div className="flex items-center gap-2 text-sm" data-testid="event-guests">
          <span>Bringing guests?</span>
          <Button size="icon" variant="outline" className="h-7 w-7" disabled={guests <= 0} onClick={() => { const g = guests - 1; setGuests(g); void save("going", g); }} aria-label="One fewer guest"><Minus className="h-3.5 w-3.5" /></Button>
          <span className="w-4 text-center tabular-nums">{guests}</span>
          <Button size="icon" variant="outline" className="h-7 w-7" disabled={guests >= 5} onClick={() => { const g = guests + 1; setGuests(g); void save("going", g); }} aria-label="One more guest"><Plus className="h-3.5 w-3.5" /></Button>
        </div>
      )}
    </section>
  );
}

function GroupBox({ d, opts, onChanged }: { d: EventPageData; opts: Opts; onChanged: () => void }) {
  const { toast } = useToast();
  const st = d.me?.group_status ?? null;
  const set = async (s: "joined" | "no_whatsapp" | null) => {
    try { await setGroupStatus(opts, d.activity_id, s); onChanged(); } catch (e) { toast({ title: "That didn't save", description: errText(e), variant: "destructive" }); }
  };
  if (!d.chat_link) return <p className="text-sm text-muted-foreground" data-testid="event-group-soon">WhatsApp group coming soon. {d.lead ? `${d.lead} will share the link.` : ""}</p>;
  if (d.role === "lead") return null;
  return (
    <section className="space-y-2 rounded-md border border-emerald-300 bg-emerald-50/60 p-3 dark:bg-emerald-950/20" data-testid="event-group">
      <p className="text-sm">The planning happens in the WhatsApp group: date changes, meeting spot, who&rsquo;s driving.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm" className={cn("gap-1.5", WA_GREEN)}>
          <a href={d.chat_link} target="_blank" rel="noreferrer" data-testid="event-group-join"><MessageCircle className="h-4 w-4" /> Join the WhatsApp group</a>
        </Button>
        {st === "joined" ? (
          <span className="flex items-center gap-1 text-sm font-medium text-emerald-800"><Check className="h-4 w-4" /> You&rsquo;re in the group <button type="button" className="ml-1 text-xs text-muted-foreground underline" onClick={() => void set(null)}>undo</button></span>
        ) : st === "no_whatsapp" ? (
          <span className="text-xs text-muted-foreground">Not on WhatsApp: {d.lead ?? "the lead"} will email you updates. <button type="button" className="underline" onClick={() => void set(null)}>undo</button></span>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => void set("joined")} data-testid="event-group-joined">I&rsquo;ve joined</Button>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => void set("no_whatsapp")} data-testid="event-group-none">I&rsquo;m not on WhatsApp</Button>
          </>
        )}
      </div>
    </section>
  );
}

function WhoList({ d }: { d: EventPageData }) {
  const groups: { title: string; list: EventMember[] }[] = [
    { title: "Going", list: d.members.filter((m) => m.rsvp === "going") },
    { title: "Maybe", list: d.members.filter((m) => m.rsvp === "maybe") },
    { title: "Can't make it", list: d.members.filter((m) => m.rsvp === "no") },
    { title: "Picked it, not answered yet", list: d.members.filter((m) => !m.rsvp) },
  ];
  return (
    <section className="space-y-2" data-testid="event-who">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Users className="h-4 w-4" /> Who&rsquo;s coming</h3>
      <p className="-mt-1 text-xs text-muted-foreground" data-testid="event-counts">{countsLine(d.counts)}</p>
      {groups.filter((g) => g.list.length).map((g) => (
        <div key={g.title}>
          <p className="text-xs font-medium text-muted-foreground">{g.title} ({g.list.length})</p>
          <p className="text-sm">{g.list.map((m) => `${m.name}${m.me ? " (you)" : ""}${m.guests ? ` +${m.guests}` : ""}`).join(", ")}</p>
        </div>
      ))}
    </section>
  );
}

/** The lead's (and organizers') tools: who's in the group, one-by-one nudges, a ready plan update. */
function LeadTools({ d, opts, label, onChanged }: { d: EventPageData; opts: Opts; label: string; onChanged: () => void }) {
  const { toast } = useToast();
  const lead = d.lead ?? "the lead";
  const others = d.members.filter((m) => !m.me && m.roster_id);
  const notJoined = others.filter((m) => m.group_status !== "joined");
  const update = planUpdateMessage(label, d.plan, lead);
  const emailsOut = notJoined.map((m) => m.email).filter((e): e is string => !!e);
  const mail = emailsOut.length ? mailtoBatches(emailsOut, `${label}: plan update`, update) : [];
  const nudge = async (m: EventMember, url: string) => {
    window.open(url, "_blank", "noopener");
    if (m.roster_id) await memberNudged(opts, d.activity_id, m.roster_id).catch(() => undefined);
    onChanged();
  };
  return (
    <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3" data-testid="event-lead-tools">
      <h3 className="text-sm font-semibold">{d.role === "lead" ? "Your lead tools" : "Lead tools (organizer view)"}</h3>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">
          In the WhatsApp group: {d.counts.joined} of {others.length}. {d.role === "lead" ? "Only the contact details classmates chose to share are shown." : "Organizers see every contact on file."}
        </p>
        <ul className="divide-y rounded-md border bg-background text-sm" data-testid="event-members">
          {others.map((m) => {
            const wa = m.whatsapp ? whatsappChat(m.whatsapp, memberNudgeMessage(m.name, label, lead, d.chat_link)) : null;
            const em = m.email ? `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(label)}&body=${encodeURIComponent(memberNudgeMessage(m.name, label, lead, d.chat_link))}` : null;
            return (
              <li key={m.roster_id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5" data-testid="event-member">
                <span>
                  {m.name}
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    {m.group_status === "joined" ? "in the group" : m.group_status === "no_whatsapp" ? "not on WhatsApp" : "not in the group yet"}
                    {m.rsvp ? ` · ${RSVP_LABEL[m.rsvp]}` : ""}
                    {m.nudged_at ? ` · nudged ${new Date(m.nudged_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
                  </span>
                </span>
                {m.group_status !== "joined" && (
                  <span className="flex gap-1">
                    {wa && m.group_status !== "no_whatsapp" && <Button size="sm" className={cn("h-7 gap-1 px-2 text-xs", WA_GREEN)} onClick={() => void nudge(m, wa)} data-testid="event-nudge-wa"><MessageCircle className="h-3.5 w-3.5" /> Nudge</Button>}
                    {em && <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => void nudge(m, em)} data-testid="event-nudge-email"><Mail className="h-3.5 w-3.5" /> Email</Button>}
                    {!wa && !em && <span className="text-[11px] text-muted-foreground">no contact shared</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium">Changed the plan? Send everyone the update</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md border bg-background p-2 font-sans text-xs" data-testid="event-update-text">{update}</pre>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={async () => toast({ title: (await copy(update)) ? "Copied. Paste it in the WhatsApp group." : "Couldn't copy" })} data-testid="event-update-copy"><Copy className="h-3.5 w-3.5" /> Copy for the WhatsApp group</Button>
          {mail.map((href, i) => (
            <Button key={href} asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
              <a href={href} data-testid="event-update-email"><Mail className="h-3.5 w-3.5" /> Email the {emailsOut.length} not in the group{mail.length > 1 ? ` (part ${i + 1})` : ""}</a>
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">To change the date, time, place or cost, use &ldquo;My event&rdquo; → step 1.</p>
      </div>
    </section>
  );
}

/** Event page: bhs87.com/#/?tab=event&a=<id> (signed-in classmates who picked it, its lead, organizers). */
export function EventPageDialog({ open, onOpenChange, opts, activityId, activities, onOpenLead }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; activityId: string | null; activities?: Activity[]; onOpenLead?: () => void;
}) {
  const [d, setD] = useState<EventPageData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => { if (activityId) fetchEventPage(opts, activityId).then((x) => { setD(x); setErr(null); }).catch((e) => setErr(errText(e))); };
  useEffect(() => { if (open && activityId) { setD(null); setErr(null); load(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, activityId, opts.accessToken]);
  const label = activityId ? activityLabel(activityId, activities) : "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6" data-testid="dialog-event-page">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{d?.lead ? <>Led by <span className="font-medium text-foreground">{d.lead}</span> · BHS &rsquo;87 reunion week</> : "BHS '87 reunion week"}</DialogDescription>
        </DialogHeader>
        {err ? (
          <p className="text-sm" data-testid="event-page-error">{/claimed name required/.test(err) ? "Sign in to bhs87.com to see the event page." : err}</p>
        ) : !d ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <PlanBox d={d} />
            <GroupBox d={d} opts={opts} onChanged={load} />
            <Rsvps d={d} opts={opts} onChanged={load} />
            <WhoList d={d} />
            {(d.role === "lead" || d.role === "organizer") && <LeadTools d={d} opts={opts} label={label} onChanged={load} />}
            {d.role === "lead" && onOpenLead && <Button variant="outline" size="sm" onClick={() => { onOpenChange(false); onOpenLead(); }} data-testid="event-open-lead">Edit the plan (My event)</Button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Sign-in reminder for classmates who picked an event that has a WhatsApp group (until they answer). */
export function EventJoinPrompt({ opts, enabled, activities, onOpen }: { opts: Opts; enabled: boolean; activities?: Activity[]; onOpen: (activityId: string) => void }) {
  const { toast } = useToast();
  const [due, setDue] = useState<PromptDue | null>(null);
  useEffect(() => {
    if (!enabled) { setDue(null); return; }
    fetchPromptDue(opts).then(setDue).catch(() => setDue(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || !due) return null;
  const label = activityLabel(due.activity_id, activities);
  const done = async (fn: () => Promise<void>, msg?: string) => { setDue(null); try { await fn(); if (msg) toast({ title: msg }); } catch { /* asks again next time */ } };
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-xl border border-emerald-400 bg-emerald-50 p-3 text-sm text-emerald-950 shadow-lg dark:bg-emerald-950/80 dark:text-emerald-50" data-testid="event-join-prompt">
      <p className="font-semibold">{label} has a WhatsApp group</p>
      <p>You picked {label}. {due.lead ? `${due.lead} is planning it` : "It's being planned"} in WhatsApp. Join so you don&rsquo;t miss the details.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button asChild size="sm" className={cn("h-7 gap-1 text-xs", WA_GREEN)}><a href={due.chat_link} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" /> Join</a></Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void done(() => setGroupStatus(opts, due.activity_id, "joined"), "Thanks!")} data-testid="event-prompt-joined">I&rsquo;ve joined</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void done(() => setGroupStatus(opts, due.activity_id, "no_whatsapp"))}>Not on WhatsApp</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { onOpen(due.activity_id); void done(() => remindLater(opts, due.activity_id, 3)); }}>Event page</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void done(() => remindLater(opts, due.activity_id, 3))}>Later</Button>
      </div>
    </div>
  );
}

/** Organizers: each lead's progress, with a Nudge (owner's 1 / 2 / 5-day rhythm). Used in Organizers → Leads & roles. */
export function LeadProgressPanel({ opts, activities }: { opts: Opts; activities?: Activity[] }) {
  const { toast } = useToast();
  const [data, setData] = useState<{ is_top: boolean; leads: LeadProgress[] } | null>(null);
  const load = () => fetchLeadProgress(opts).then(setData).catch(() => setData({ is_top: false, leads: [] }));
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [opts.accessToken]);
  if (!data) return <p className="text-xs text-muted-foreground">Loading lead progress…</p>;
  if (data.leads.length === 0) return null;
  const nudge = async (l: LeadProgress, url: string) => {
    window.open(url, "_blank", "noopener");
    if (l.stage && l.stage.step !== "done") await leadNudged(opts, l.activity_id, l.stage.step).catch((e) => toast({ title: errText(e), variant: "destructive" }));
    void load();
  };
  return (
    <section className="space-y-2" data-testid="lead-progress">
      <h3 className="text-sm font-semibold">How the leads are doing</h3>
      <p className="text-xs text-muted-foreground">After 1 day without progress the lead gets a reminder at sign-in; after 2 days you can nudge them here; after 5 days it&rsquo;s flagged for Ralph, John and Frank.</p>
      <ul className="space-y-2">
        {data.leads.map((l) => {
          const label = activityLabel(l.activity_id, activities);
          const note = stageNote(l.stage);
          const msg = l.stage && l.stage.step !== "done" ? leadNudgeMessage(l.lead, label, l.stage.step) : "";
          const wa = msg && l.lead_whatsapp ? whatsappChat(l.lead_whatsapp, msg) : null;
          const em = msg && l.lead_email ? `mailto:${encodeURIComponent(l.lead_email)}?subject=${encodeURIComponent(`${label}: next step`)}&body=${encodeURIComponent(msg)}` : null;
          return (
            <li key={l.activity_id} className={cn("space-y-1 rounded-md border p-2.5 text-sm", note.tone === "flag" ? "border-red-300 bg-red-50/70" : note.tone === "nudge" ? "border-amber-300 bg-amber-50/70" : "bg-background")} data-testid={`lead-progress-${l.activity_id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span><span className="font-medium">{label}</span> · {l.lead}</span>
                <span className="text-xs text-muted-foreground">{l.picked} picked · {l.joined} in group · {l.going} going</span>
              </div>
              <p className={cn("flex items-start gap-1 text-xs", note.tone === "flag" ? "font-medium text-red-800" : note.tone === "nudge" ? "text-amber-900" : "text-muted-foreground")}>
                {note.tone === "flag" && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}{note.text}
              </p>
              {l.last_nudge && <p className="text-[11px] text-muted-foreground">Last nudged {new Date(l.last_nudge.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{l.last_nudge.by ? ` by ${l.last_nudge.by}` : ""}</p>}
              {msg && (note.tone === "nudge" || note.tone === "flag") && (
                <div className="flex flex-wrap gap-1.5">
                  {wa && <Button size="sm" className={cn("h-7 gap-1 text-xs", WA_GREEN)} onClick={() => void nudge(l, wa)} data-testid="lead-nudge-wa"><MessageCircle className="h-3.5 w-3.5" /> Nudge on WhatsApp</Button>}
                  {em && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => void nudge(l, em)} data-testid="lead-nudge-email"><Mail className="h-3.5 w-3.5" /> Nudge by email</Button>}
                  <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={async () => { toast({ title: (await copy(msg)) ? "Message copied" : "Couldn't copy" }); }}><Copy className="h-3.5 w-3.5" /> Copy message</Button>
                </div>
              )}
              {note.tone === "flag" && data.is_top && <p className="text-[11px] text-red-800">You can add a co-lead or reassign it below (assign lead).</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Sign-in notice for organizers when a lead is stuck 2+ days (top level also sees the 5-day flags). Once per browser session. */
export function LeadNudgeNotice({ opts, enabled, onReview }: { opts: Opts; enabled: boolean; onReview: () => void }) {
  const [n, setN] = useState<{ nudge: number; flag: number }>({ nudge: 0, flag: 0 });
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem("lead-nudge-nag") === "1"; } catch { return false; } });
  useEffect(() => {
    if (!enabled) return;
    fetchLeadProgress(opts).then((d) => setN({ nudge: d.leads.filter((l) => l.stage?.level === 2).length, flag: d.is_top ? d.leads.filter((l) => l.stage?.level === 3).length : 0 })).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || hidden || (n.nudge === 0 && n.flag === 0)) return null;
  const hide = () => { setHidden(true); try { sessionStorage.setItem("lead-nudge-nag", "1"); } catch { /* ignore */ } };
  return (
    <div className="fixed inset-x-3 bottom-[18rem] z-40 mx-auto max-w-md rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg" data-testid="lead-nudge-notice">
      <p className="font-semibold">{n.flag ? `${n.flag} event lead${n.flag === 1 ? " is" : "s are"} stuck 5+ days` : `${n.nudge} event lead${n.nudge === 1 ? " could" : "s could"} use a nudge`}</p>
      <p>{n.flag ? "Add a co-lead, reassign, or send a friendly nudge." : "A quick, friendly message usually does it. It's ready to send."}</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={() => { hide(); onReview(); }} data-testid="button-lead-nudge-review">See the leads</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={hide}>Later</Button>
      </div>
    </div>
  );
}
