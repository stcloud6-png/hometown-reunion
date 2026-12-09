import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { Activity } from "@/lib/reunion";
import {
  activityLabel, fetchMyLeadEvents, groupDescription, groupName, inviteMessage, markLeadStep, needsAttention, popularDays,
  saveLeadPlan, setLeadChatLink, stepDown, stepsDone, welcomeMessage, type LeadEvent,
} from "@/lib/leads";

type Opts = { stub: boolean; accessToken: string | null };

async function copyText(s: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(s); return true; }
  catch {
    try {
      const t = document.createElement("textarea"); t.value = s; document.body.appendChild(t); t.select();
      const ok = document.execCommand("copy"); t.remove(); return ok;
    } catch { return false; }
  }
}

function CopyBox({ label, text, rows = 3, testid }: { label: string; text: string; rows?: number; testid: string }) {
  const { toast } = useToast();
  return (
    <div className="space-y-1" data-testid={testid}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={async () => toast({ title: (await copyText(text)) ? "Copied" : "Couldn't copy. Select the text and copy it." })} data-testid={`${testid}-copy`}>
          Copy
        </Button>
      </div>
      {rows === 1
        ? <Input readOnly value={text} className="text-sm" onFocus={(e) => e.currentTarget.select()} />
        : <Textarea readOnly value={text} rows={rows} className="text-sm" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

const STEPS = ["Plan it", "WhatsApp group", "Invite classmates", "Keep it going"] as const;

function PlanStep({ ev, opts, label, onSaved }: { ev: LeadEvent; opts: Opts; label: string; onSaved: () => void }) {
  const { toast } = useToast();
  const p = ev.plan;
  const [date, setDate] = useState(p?.event_date ?? "");
  const [time, setTime] = useState(p?.start_time ?? "");
  const [venue, setVenue] = useState(p?.venue ?? "");
  const [max, setMax] = useState(p?.max_size ? String(p.max_size) : "");
  const [cost, setCost] = useState(p?.cost ?? "");
  const [notes, setNotes] = useState(p?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const days = useMemo(() => popularDays(ev.people), [ev.people]);
  const save = async () => {
    setBusy(true);
    try {
      await saveLeadPlan(opts, ev.activity_id, { date: date || null, time, venue, max: max ? Number(max) : null, cost, notes });
      toast({ title: "Saved. Classmates see it on the Group dashboard." }); onSaved();
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm">
        Pick a day, a time and a meeting place for <span className="font-medium">{label}</span>. Nothing has to be final: you can change it any time,
        and if you&rsquo;d rather decide together, leave it empty and ask in the WhatsApp group.
      </p>
      <div className="rounded-md border p-3 text-sm" data-testid="lead-interested">
        <p className="font-medium">{ev.people.length} classmate{ev.people.length === 1 ? "" : "s"} interested{ev.people.some((x) => x.helps) ? `, ${ev.people.filter((x) => x.helps).length} offered to help` : ""}</p>
        {ev.people.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{ev.people.map((x) => x.name + (x.helps ? " (helping)" : "")).join(", ")}</p>}
        {days.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Days they picked:</span>
            {days.slice(0, 5).map((d) => (
              <button key={d.date} type="button" onClick={() => setDate(d.date)} data-testid={`lead-day-${d.date}`}
                className={cn("rounded-full border px-2 py-0.5 text-xs", date === d.date ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                {d.label} · {d.count}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted-foreground">Day
          <Input type="date" min="2027-01-09" max="2027-01-30" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 text-sm" data-testid="lead-plan-date" /></label>
        <label className="text-xs font-medium text-muted-foreground">Start time
          <Input value={time} onChange={(e) => setTime(e.target.value)} placeholder="e.g. 9:00 a.m." maxLength={60} className="mt-1 text-sm" data-testid="lead-plan-time" /></label>
        <label className="text-xs font-medium text-muted-foreground sm:col-span-2">Place or meeting point
          <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. lobby of the hotel, or the restaurant name" maxLength={160} className="mt-1 text-sm" data-testid="lead-plan-venue" /></label>
        <label className="text-xs font-medium text-muted-foreground">Group size limit (optional)
          <Input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="no limit" className="mt-1 text-sm" data-testid="lead-plan-max" /></label>
        <label className="text-xs font-medium text-muted-foreground">Cost per person (optional)
          <Input value={cost} onChange={(e) => setCost(e.target.value)} placeholder="e.g. about $25, pay on the day" maxLength={80} className="mt-1 text-sm" data-testid="lead-plan-cost" /></label>
        <label className="text-xs font-medium text-muted-foreground sm:col-span-2">Notes for classmates (optional)
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} className="mt-1 text-sm" placeholder="What to bring, transport, reservations…" data-testid="lead-plan-notes" /></label>
      </div>
      <div className="flex justify-end"><Button onClick={() => void save()} disabled={busy} data-testid="lead-plan-save">Save plan</Button></div>
    </div>
  );
}

function GroupStep({ ev, opts, label, onSaved }: { ev: LeadEvent; opts: Opts; label: string; onSaved: () => void }) {
  const { toast } = useToast();
  const [link, setLink] = useState(ev.chat_link ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (v: string | null) => {
    setBusy(true);
    try { await setLeadChatLink(opts, ev.activity_id, v); toast({ title: v ? "Link saved. Classmates now see “Join the group chat”." : "Link removed." }); onSaved(); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm">The site can&rsquo;t create a WhatsApp group for you (WhatsApp only lets a person do that), but it takes about two minutes:</p>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm" data-testid="lead-group-steps">
        <li>Open <span className="font-medium">WhatsApp</span> on your phone and tap <span className="font-medium">New group</span> (on iPhone: Chats → ✎ → New Group).</li>
        <li>Add at least one person you already have in your contacts (WhatsApp needs one to start the group). Everyone else will join with the link.</li>
        <li>Name the group (copy the name below) and add the description.</li>
        <li>Optional: set the group photo to the class logo. <a className="underline" href="/reunion-logo.jpg" download target="_blank" rel="noreferrer">Download the logo</a>.</li>
        <li>Open the group, tap its name → <span className="font-medium">Invite via link</span> (or &ldquo;Invite to group via link&rdquo;) → <span className="font-medium">Copy link</span>.</li>
        <li>Paste the link below and tap Save.</li>
      </ol>
      <CopyBox label="Group name" text={groupName(label)} rows={1} testid="lead-copy-name" />
      <CopyBox label="Group description" text={groupDescription(label, ev.lead_name, ev.plan)} rows={4} testid="lead-copy-description" />
      <div className="space-y-1 rounded-md border p-3">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="lead-link">WhatsApp invite link</label>
        <div className="flex flex-wrap gap-2">
          <Input id="lead-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://chat.whatsapp.com/…" className="min-w-0 flex-1 text-sm" data-testid="lead-link-input" />
          <Button disabled={busy || !link.trim()} onClick={() => void save(link.trim())} data-testid="lead-link-save">Save</Button>
          {ev.chat_link && <Button variant="ghost" disabled={busy} onClick={() => { setLink(""); void save(null); }}>Remove</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Once saved, everyone who picked {label} sees a &ldquo;Join the group chat&rdquo; button on the Group dashboard.</p>
      </div>
    </div>
  );
}

function InviteStep({ ev, opts, label, onSaved }: { ev: LeadEvent; opts: Opts; label: string; onSaved: () => void }) {
  const [lang, setLang] = useState<"en" | "es">("en");
  const msg = inviteMessage(label, ev.lead_name, ev.plan, ev.chat_link, lang);
  return (
    <div className="space-y-3">
      {!ev.chat_link && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-950 dark:bg-amber-950/60 dark:text-amber-50">Add the WhatsApp link first (step 2) so it&rsquo;s in the message.</p>}
      <p className="text-sm">
        Send this to classmates you&rsquo;re in touch with, and post it in the Zonian / BHS groups you&rsquo;re in. Classmates who picked {label} on the site
        see the link automatically.
      </p>
      {ev.people.length > 0 && <p className="text-xs text-muted-foreground" data-testid="lead-invite-names">Interested on the site: {ev.people.map((x) => x.name).join(", ")}.</p>}
      <div className="inline-flex overflow-hidden rounded-md border text-xs" role="radiogroup">
        {(["en", "es"] as const).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
            className={cn("px-3 py-1", lang === l ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{l === "en" ? "English" : "Español"}</button>
        ))}
      </div>
      <CopyBox label="Invite message" text={msg} rows={8} testid="lead-copy-invite" />
      <div className="flex flex-wrap gap-2">
        <Button asChild className="bg-[hsl(142_70%_32%)] text-white hover:bg-[hsl(142_70%_28%)]">
          <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" data-testid="lead-invite-whatsapp">Send with WhatsApp</a>
        </Button>
        <Button variant="outline" asChild><a href={`mailto:?subject=${encodeURIComponent(`BHS '87: ${label}`)}&body=${encodeURIComponent(msg)}`}>Email</a></Button>
        <Button variant={ev.steps.invited ? "secondary" : "default"} onClick={() => void markLeadStep(opts, ev.activity_id, "invited").then(onSaved)} data-testid="lead-invited-done">
          {ev.steps.invited ? "Invites sent ✓" : "I've sent the invites"}
        </Button>
      </div>
    </div>
  );
}

function KeepStep({ ev, opts, label, onSaved, onClose }: { ev: LeadEvent; opts: Opts; label: string; onSaved: () => void; onClose: () => void }) {
  const { toast } = useToast();
  const helpers = ev.helpers_contact?.join(", ");
  return (
    <div className="space-y-3">
      <CopyBox label="First message to pin in the group" text={welcomeMessage(label, ev.lead_name, ev.plan)} rows={6} testid="lead-copy-welcome" />
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Pin the date, time and meeting point in the group (long-press the message → Pin).</li>
        <li>Use a WhatsApp poll (📎 → Poll) to settle the day or the restaurant quickly.</li>
        <li>When plans change, update step 1 here too, so the Group dashboard stays right.</li>
        <li>Collecting money? Agree on it in the group; class payments ($40 dinner) go to Ralph, not to event leads.</li>
        {helpers && <li>Need a hand? Message {helpers} (they run the reunion).</li>}
      </ul>
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground" data-testid="lead-step-down"
          onClick={async () => {
            if (!window.confirm(`Step down as lead of ${label}? Someone else can then volunteer.`)) return;
            try { await stepDown(opts, ev.activity_id); toast({ title: `You're no longer the lead of ${label}.` }); onSaved(); onClose(); }
            catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
          }}>
          I can&rsquo;t lead this after all
        </Button>
      </div>
    </div>
  );
}

/** Event-lead dashboard: for any classmate leading an event. Walks them through plan → WhatsApp group → invites. */
export function LeadDashboard({ open, onOpenChange, opts, activities, focus, onChanged }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; activities?: Activity[]; focus?: string | null; onChanged?: () => void;
}) {
  const [events, setEvents] = useState<LeadEvent[] | null>(null);
  const [sel, setSel] = useState<string | null>(focus ?? null);
  const [step, setStep] = useState(0);
  const load = () => fetchMyLeadEvents(opts).then((r) => { setEvents(r); setSel((s) => s && r.some((e) => e.activity_id === s) ? s : r[0]?.activity_id ?? null); }).catch(() => setEvents([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) void load(); }, [open, opts.accessToken]);
  const ev = events?.find((e) => e.activity_id === sel) ?? null;
  // Start on the first step that isn't done yet.
  useEffect(() => {
    if (!ev) return;
    const planned = !!(ev.plan?.event_date || ev.plan?.venue);
    setStep(!planned ? 0 : !(ev.steps.group || ev.chat_link) ? 1 : !ev.steps.invited ? 2 : 3);
    if (!ev.steps.intro) void markLeadStep(opts, ev.activity_id, "intro").catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, events === null]);
  const changed = () => { void load(); onChanged?.(); };
  const label = ev ? activityLabel(ev.activity_id, activities) : "";
  const done = ev ? [!!(ev.plan?.event_date || ev.plan?.venue), ev.steps.group || !!ev.chat_link, ev.steps.invited, false] : [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-lead-dashboard">
        <DialogHeader>
          <DialogTitle>Lead dashboard{label ? `: ${label}` : ""}</DialogTitle>
          <DialogDescription>You&rsquo;re leading this get-together. Thank you! Three short steps and the class is on its way.</DialogDescription>
        </DialogHeader>
        {events === null ? <p className="text-sm text-muted-foreground">Loading…</p> : !ev ? (
          <p className="text-sm text-muted-foreground" data-testid="lead-none">You&rsquo;re not leading an event right now. On the Group dashboard, open an event and tap &ldquo;volunteer as Event Organizer&rdquo; to lead one.</p>
        ) : (
          <div className="min-w-0 space-y-4">
            {events.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {events.map((e) => (
                  <button key={e.activity_id} type="button" onClick={() => setSel(e.activity_id)} data-testid={`lead-event-${e.activity_id}`}
                    className={cn("rounded-full border px-3 py-1 text-xs", e.activity_id === sel ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {activityLabel(e.activity_id, activities)} · {stepsDone(e)}/3
                  </button>
                ))}
              </div>
            )}
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-testid="lead-steps">
              {STEPS.map((s, i) => (
                <li key={s}>
                  <button type="button" onClick={() => setStep(i)} data-testid={`lead-step-${i}`}
                    className={cn("w-full rounded-md border px-2 py-1.5 text-left text-xs", step === i ? "border-primary bg-primary/10 font-semibold" : "hover:bg-muted")}>
                    <span className={cn("mr-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px]", done[i] ? "bg-emerald-600 text-white" : "bg-muted text-foreground")}>{done[i] ? "✓" : i + 1}</span>
                    {s}
                  </button>
                </li>
              ))}
            </ol>
            <div key={`${ev.activity_id}-${step}`}>
              {step === 0 && <PlanStep ev={ev} opts={opts} label={label} onSaved={() => { changed(); setStep(1); }} />}
              {step === 1 && <GroupStep ev={ev} opts={opts} label={label} onSaved={changed} />}
              {step === 2 && <InviteStep ev={ev} opts={opts} label={label} onSaved={changed} />}
              {step === 3 && <KeepStep ev={ev} opts={opts} label={label} onSaved={changed} onClose={() => onOpenChange(false)} />}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</Button>
              {step < 3 ? <Button variant="outline" onClick={() => setStep((s) => s + 1)} data-testid="lead-next">Next</Button>
                : <Button onClick={() => onOpenChange(false)}>Done for now</Button>}
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const SNOOZE_KEY = "lead-nudge-snooze";
/**
 * At sign-in: if the classmate leads an event that still needs setting up, a short card offers the Lead dashboard.
 * "Later" hides it for a day on this device; it stops once the three steps are done.
 */
export function LeadSignInNudge({ opts, enabled, activities, onOpen }: { opts: Opts; enabled: boolean; activities?: Activity[]; onOpen: (activityId: string) => void }) {
  const [ev, setEv] = useState<LeadEvent | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    try { const t = Number(localStorage.getItem(SNOOZE_KEY) ?? 0); if (Date.now() - t < 24 * 3600 * 1000) return; } catch { /* ignore */ }
    fetchMyLeadEvents(opts).then((r) => setEv(r.find(needsAttention) ?? null)).catch(() => setEv(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!ev || closed || !enabled) return null;
  const label = activityLabel(ev.activity_id, activities);
  const later = () => { setClosed(true); try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* ignore */ } };
  const first = !ev.steps.intro;
  return (
    <Dialog open onOpenChange={(v) => { if (!v) later(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md" data-testid="dialog-lead-nudge">
        <DialogHeader>
          <DialogTitle>{first ? `You're leading ${label}! 🎉` : `${label}: ${stepsDone(ev)} of 3 steps done`}</DialogTitle>
          <DialogDescription>
            {first ? <>Thanks for volunteering. Your Lead dashboard walks you through it: pick a day and place, start the WhatsApp group (with ready-made
              name, description and messages to copy), and invite classmates. About 10 minutes.</>
              : <>Pick up where you left off in your Lead dashboard.</>}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{ev.people.length} classmate{ev.people.length === 1 ? " has" : "s have"} picked {label} so far.</p>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={later} data-testid="lead-nudge-later">Later</Button>
          <Button onClick={() => { setClosed(true); onOpen(ev.activity_id); }} data-testid="lead-nudge-open">Open my Lead dashboard</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
