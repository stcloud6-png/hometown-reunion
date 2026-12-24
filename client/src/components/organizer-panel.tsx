import { useEffect, useState } from "react";
import { TshirtOrders } from "@/components/tshirt-orders";
import type { TshirtApi } from "@/lib/tshirts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DeviceStatsPanel } from "@/components/device-ask";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabaseRpc } from "@/lib/reunion";
import { OrgDirectoryTab } from "@/components/directory";
import { OrgPollsTab } from "@/components/polls";
import { FeedbackForm, MyPromptsTab } from "@/components/organizer-prompts";
import { OrgLeadsTab } from "@/components/org-leads";
import { DemoCodesTab } from "@/components/demo-codes";
import type { Activity } from "@/lib/reunion";
import { PollWalkthrough, walkthroughKeys } from "@/components/poll-walkthrough";
import type { OrgPrompt } from "@/lib/organizer-prompts";
import { EVENT_KEYS, fetchEventDetails, setEventDetail, type EventDetails, type EventKey } from "@/lib/event-details";
import {
  REUNIONS, describeChange, historyToChange,
  type Attending, type AttendanceRow, type HistoryRow, type NameClaim, type OrganizerApi, type OrganizerChange, type OrganizerSearchRow, type PendingName, type ReunionCode,
} from "@/lib/organizer";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

function ChangeList({ items, testid }: { items: OrganizerChange[]; testid: string }) {
  if (items.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">No changes yet.</p>;
  return (
    <ul className="max-h-72 divide-y overflow-y-auto text-sm" data-testid={testid}>
      {items.map((c) => (
        <li key={c.id} className="py-1.5">
          {(c.action === "event_lead" && c.new && !c.old) || (c.action === "new_name" && c.old === "self") || (c.action === "name_claim" && !c.by) ? (
            <>{describeChange(c)}{c.by && c.by !== c.name ? <span className="text-muted-foreground"> (set by {c.by})</span> : null}</>
          ) : (
            <><span className="font-medium">{c.by ?? (c.action === "memorial" ? "The site owner" : "An organizer")}</span> {describeChange(c)}</>
          )}
          <span className="block text-xs text-muted-foreground">{when(c.at)} ET</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * After sign-in: the one-time welcome for a newly chosen organizer, then the changes other organizers
 * made since their last visit. Closing a notice records it in the database, so it doesn't come back.
 */
export function OrganizerNotices({ org, onReviewAttendance }: { org: OrganizerApi; onReviewAttendance?: () => void }) {
  const s = org.status;
  const [busy, setBusy] = useState(false);
  if (!s.is_organizer) return null;
  const showWelcome = !!s.welcome_due;
  const unseen = s.unseen ?? [];
  const showChanges = !showWelcome && unseen.length > 0;
  const lastId = unseen.reduce((m, c) => Math.max(m, c.id), 0);
  const others = (s.organizers ?? []).filter((n) => n !== s.name);
  const rem = org.reminder;
  const showReminder = !showWelcome && !showChanges && rem.due;

  return (
    <>
      <Dialog open={showWelcome} onOpenChange={() => { /* closed only with "Got it" */ }}>
        <DialogContent className="max-w-md [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()} data-testid="dialog-organizer-welcome">
          <DialogHeader>
            <DialogTitle>You&rsquo;ve been selected as a BHS &rsquo;87 organizer</DialogTitle>
            <DialogDescription>You can now help keep the class yearbook and roster up to date:</DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>mark who is or isn&rsquo;t attending the Jan 2027 and Jul 2027 reunions;</li>
            <li>mark classmates who have passed away (RIP);</li>
            <li>approve or turn down new names asking to join;</li>
            <li>mark Honorary &rsquo;87 classmates.</li>
          </ul>
          <p className="text-sm text-muted-foreground">
            Every change is shown to the other organizers and kept in a history. Please only make changes you&rsquo;ve
            confirmed, and keep classmates&rsquo; details private.
          </p>
          {others.length > 0 && <p className="text-xs text-muted-foreground">Fellow organizers: {others.join(", ")}.</p>}
          <p className="text-xs text-muted-foreground">You&rsquo;ll find the tools under the <span className="font-medium text-foreground">Organizers</span> button at the top of the page.</p>
          <DialogFooter>
            <Button disabled={busy} onClick={async () => { setBusy(true); try { await org.ackWelcome(); } finally { setBusy(false); } }} data-testid="button-organizer-welcome-ok">
              Got it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showReminder} onOpenChange={(v) => { if (!v) void org.dismissReminder(); }}>
        <DialogContent className="max-w-md" data-testid="dialog-attendance-reminder">
          <DialogHeader>
            <DialogTitle>Attendance check: {rem.label}</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-foreground">{rem.paid_list_undecided}</span> classmate{rem.paid_list_undecided === 1 ? "" : "s"} on
              the paid list {rem.paid_list_undecided === 1 ? "doesn't" : "don't"} have a confirmed attendance answer yet.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            Being on the paid list, or buying a T-shirt, doesn&rsquo;t mean someone is coming. Some have backed out or haven&rsquo;t paid the
            full Dinner/Dance amount.
          </p>
          {rem.treasurer ? (
            <p className="text-sm" data-testid="text-reminder-treasurer">
              <span className="font-semibold">As class organizer and treasurer, you make the final call</span> on who is expected to attend. You&rsquo;ll see
              this reminder every time you sign in until everyone on the paid list is marked.
            </p>
          ) : (
            <p className="text-sm" data-testid="text-reminder-organizer">
              If you know whether any of them are coming, please mark them.{rem.treasurer_name ? <> {rem.treasurer_name} (class organizer/treasurer) makes the final call.</> : null}
            </p>
          )}
          <p className="text-xs text-muted-foreground">&ldquo;Shirt only&rdquo; buyers are confirmed not attending and are already marked.</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => void org.dismissReminder()} data-testid="button-reminder-later">Later</Button>
            <Button onClick={() => { void org.dismissReminder(); onReviewAttendance?.(); }} data-testid="button-reminder-review">Review now</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showChanges} onOpenChange={(v) => { if (!v) void org.markSeen(lastId); }}>
        <DialogContent className="max-w-md" data-testid="dialog-organizer-changes">
          <DialogHeader>
            <DialogTitle>What&rsquo;s new since your last visit</DialogTitle>
            <DialogDescription>New sign-ups, and changes made by other organizers.</DialogDescription>
          </DialogHeader>
          <ChangeList items={unseen} testid="list-organizer-unseen" />
          <DialogFooter>
            <Button onClick={() => void org.markSeen(lastId)} data-testid="button-organizer-changes-ok">OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Three-way choice for one reunion: Attending / Not attending / Not known. */
function AttendSwitch({ value, onChange, disabled, testid }: { value: Attending; onChange: (v: Attending) => void; disabled: boolean; testid: string }) {
  const opts: { v: Attending; label: string }[] = [{ v: "yes", label: "Attending" }, { v: "no", label: "Not attending" }, { v: null, label: "Not known" }];
  return (
    <div className="inline-flex overflow-hidden rounded-md border text-xs" role="radiogroup" data-testid={testid}>
      {opts.map((o) => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} disabled={disabled}
          onClick={() => value !== o.v && onChange(o.v)}
          className={cn("px-2 py-1 transition-colors disabled:opacity-50", value === o.v ? (o.v === "no" ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground") : "hover:bg-muted")}
          data-testid={`${testid}-${o.v ?? "clear"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ClassmateCard({ row, org, onChanged }: { row: OrganizerSearchRow; org: OrganizerApi; onChanged: () => void }) {
  const { toast } = useToast();
  const p = org.status.powers;
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); onChanged(); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const isRoster = row.kind === "roster" && !!row.roster_id;
  const canAttend = isRoster && row.status !== "memorial" && !row.rip;
  return (
    <li className="space-y-2 py-3" data-testid="organizer-classmate">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{row.name}</span>
        {row.yearbook_name && row.yearbook_name !== row.name && <span className="text-xs text-muted-foreground">yearbook: {row.yearbook_name}</span>}
        {row.page && <span className="text-xs text-muted-foreground">p. {row.page}</span>}
        {!isRoster && <span className="text-xs text-muted-foreground">(yearbook only, not on the class list)</span>}
        {row.rip && <span className="rounded bg-zinc-700 px-1.5 text-[10px] font-semibold text-white">RIP</span>}
        {row.honorary && <span className="rounded bg-zinc-400 px-1.5 text-[10px] font-semibold text-white">Honorary &rsquo;87</span>}
      </div>
      {canAttend && p?.attendance && REUNIONS.map((r) => {
        const cur = row.reunions[r.code];
        return (
          <div key={r.code} className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-xs font-medium">{r.label}</span>
            <AttendSwitch value={cur?.attending ?? null} disabled={busy} testid={`switch-attend-${r.code}`}
              onChange={(v) => run(() => org.setAttending(row.roster_id!, r.code as ReunionCode, v), `${row.name}: ${r.label} updated`)} />
            <span className="text-xs text-muted-foreground" data-testid={`stamp-${r.code}`}>{cur?.stamp ? `shows “${cur.stamp}”` : "no stamp"}</span>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {p?.rip && (
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} data-testid="button-organizer-rip"
            onClick={() => {
              if (!row.rip && !window.confirm(`Mark ${row.name} as RIP? Every organizer will see this change.`)) return;
              void run(() => org.setRip(row, !row.rip), row.rip ? `RIP removed from ${row.name}` : `${row.name} marked RIP`);
            }}>
            {row.rip ? "Remove RIP" : "Mark RIP"}
          </Button>
        )}
        {p?.honorary && isRoster && (
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} data-testid="button-organizer-honorary"
            onClick={() => run(() => org.setHonorary(row.roster_id!, !row.honorary), row.honorary ? `Honorary '87 removed from ${row.name}` : `${row.name} marked Honorary '87`)}>
            {row.honorary ? "Remove Honorary '87" : "Mark Honorary '87"}
          </Button>
        )}
      </div>
    </li>
  );
}

function ClassmatesTab({ org }: { org: OrganizerApi }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<OrganizerSearchRow[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setRows(null); return; }
    let cancelled = false;
    const t = setTimeout(() => { org.search(term).then((r) => !cancelled && setRows(r ?? [])).catch(() => !cancelled && setRows([])); }, 250);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, tick]);
  return (
    <div className="space-y-2">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type part of a name…" data-testid="input-organizer-search" />
      {q.trim().length < 2 ? (
        <p className="text-xs text-muted-foreground">Search by today&rsquo;s name or yearbook name. Changes show in the yearbook the next time it&rsquo;s opened.</p>
      ) : rows === null ? (
        <p className="text-xs text-muted-foreground">Searching…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">No one found by that name.</p>
      ) : (
        <ul className="max-h-[55vh] divide-y overflow-y-auto pr-1">
          {rows.map((r) => <ClassmateCard key={`${r.kind}-${r.roster_id ?? r.name}`} row={r} org={org} onChanged={() => setTick((n) => n + 1)} />)}
        </ul>
      )}
    </div>
  );
}

const claimMail = (c: NameClaim) =>
  `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent("Your bhs87.com sign-up")}&body=${encodeURIComponent(`Hi ${c.name.split(" ")[0]},\n\nYour name is confirmed on bhs87.com. Please sign in again with this email to see everything.\n\nSee you at the reunion!`)}`;

/** Sign-ups with an email we don't have on file for that name: an organizer checks it's really them (2026-12-22). */
function NameClaims({ org, onCount }: { org: OrganizerApi; onCount: (n: number) => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<NameClaim[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<NameClaim | null>(null);
  const load = () => org.pendingClaims().then((r) => { setItems(r ?? []); onCount((r ?? []).length); }).catch(() => onCount(0));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  const review = async (c: NameClaim, approve: boolean) => {
    if (!window.confirm(approve ? `Link ${c.email} to ${c.name}? They will see the class directory. Only approve if you know it's really them.` : `Turn down this sign-up for ${c.name}?`)) return;
    setBusy(c.id);
    try { await org.reviewClaim(c.id, approve); setDone(approve ? c : null); toast({ title: approve ? `${c.name} approved` : "Turned down" }); await load(); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(null); }
  };
  return (
    <>
      {done && <p className="mb-2 rounded-md border bg-muted/40 p-2 text-xs">{done.name} is approved. <a className="font-medium text-primary underline underline-offset-2" href={claimMail(done)}>Email them the good news</a></p>}
      {items.length > 0 && (
        <div className="mb-3 space-y-1">
          <p className="text-sm font-semibold">Is it really them?</p>
          <p className="text-xs text-muted-foreground">They signed up with an email we don&rsquo;t have on file for that name. Check with the classmate before you approve: it opens the class directory.</p>
          <ul className="divide-y" data-testid="list-organizer-claims">
            {items.map((c) => (
              <li key={c.id} className="space-y-1.5 py-3">
                <p><span className="font-medium">{c.name}</span> <span className="text-xs text-muted-foreground">asked {when(c.created_at)} ET</span></p>
                <p className="break-all text-sm">{c.email}</p>
                {c.has_email_on_file && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">We have a different email for {c.name}. Look them up in the Directory and ask there first.</p>}
                {c.organizer_name && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">This name has organizer rights, so only Ralph, John or Frank can approve it.</p>}
                <div className="flex gap-2">
                  <Button size="sm" className="h-7 text-xs" disabled={busy === c.id || !c.can_approve} onClick={() => void review(c, true)} data-testid="button-claim-approve">Yes, it&rsquo;s them</Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === c.id} onClick={() => void review(c, false)} data-testid="button-claim-reject">Turn down</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function NewNamesTab({ org }: { org: OrganizerApi }) {
  const [claims, setClaims] = useState(0);
  return <div className="max-h-[60vh] overflow-y-auto pr-1"><NameClaims org={org} onCount={setClaims} /><AddedNames org={org} quiet={claims > 0} /></div>;
}

function AddedNames({ org, quiet }: { org: OrganizerApi; quiet: boolean }) {
  const { toast } = useToast();
  const [items, setItems] = useState<PendingName[] | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => org.pendingNames().then((r) => {
    setItems(r ?? []);
    // Same name as a free yearbook portrait: already picked, the organizer can change it.
    setPick((m) => Object.fromEntries((r ?? []).map((n) => [n.id, m[n.id] ?? n.suggestions.find((s) => !s.taken && s.name.toLowerCase() === n.display_name.toLowerCase())?.name ?? ""])));
  }).catch(() => setItems([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  const review = async (n: PendingName, decision: "approve" | "reject") => {
    if (decision === "reject" && !window.confirm(`Turn down "${n.display_name}"? They can ask again later.`)) return;
    setBusy(n.id);
    try {
      await org.reviewName(n.id, decision, decision === "approve" ? pick[n.id] || null : null);
      toast({ title: decision === "approve" ? `${n.display_name} approved` : `${n.display_name} turned down` });
      await load();
    } catch (e) {
      toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally { setBusy(null); }
  };
  if (items === null) return <p className="text-xs text-muted-foreground">Loading…</p>;
  if (items.length === 0) return quiet ? null : <p className="py-4 text-center text-sm text-muted-foreground">No new names waiting.</p>;
  return (
    <ul className="divide-y" data-testid="list-organizer-new-names">
      {items.map((n) => (
        <li key={n.id} className="space-y-2 py-3">
          <p><span className="font-medium">{n.display_name}</span> <span className="text-xs text-muted-foreground">asked {when(n.created_at)} ET</span></p>
          <label className="block text-xs text-muted-foreground">
            Link to a yearbook portrait (optional)
            <select className="mt-1 block w-full rounded-md border bg-background px-2 py-1 text-sm text-foreground" value={pick[n.id] ?? ""}
              onChange={(e) => setPick((m) => ({ ...m, [n.id]: e.target.value }))} data-testid="select-organizer-yearbook">
              <option value="">No portrait / not sure</option>
              {n.suggestions.map((s) => (
                <option key={s.name} value={s.name} disabled={s.taken}>{s.name}{s.taken ? " (already linked)" : ""}</option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-xs" disabled={busy === n.id} onClick={() => review(n, "approve")} data-testid="button-organizer-approve">Approve</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === n.id} onClick={() => review(n, "reject")} data-testid="button-organizer-reject">Turn down</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function HistoryTab({ org }: { org: OrganizerApi }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { org.history(100).then((r) => setRows(r ?? [])).catch(() => setRows([])); }, []);
  if (rows === null) return <p className="text-xs text-muted-foreground">Loading…</p>;
  return <ChangeList items={rows.map(historyToChange)} testid="list-organizer-history" />;
}

type AttFilter = "paid" | "undecided" | "decided" | "all";
function AttendanceTab({ org }: { org: OrganizerApi }) {
  const { toast } = useToast();
  // January until it's over, then July (organizers can switch either way).
  const [reunion, setReunion] = useState<ReunionCode>(() => org.reminder.reunion ?? (new Date() > new Date("2027-01-25T00:00:00") ? "jul2027" : "jan2027"));
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [filter, setFilter] = useState<AttFilter>("paid");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => org.attendanceReview(reunion).then((r) => setRows(r ?? [])).catch(() => setRows([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setRows(null); void load(); }, [reunion]);
  const jul = reunion === "jul2027";
  const switcher = (
    <div className="inline-flex overflow-hidden rounded-md border text-xs" role="radiogroup" data-testid="attendance-reunion">
      {REUNIONS.map((r) => (
        <button key={r.code} type="button" role="radio" aria-checked={reunion === r.code} onClick={() => setReunion(r.code as ReunionCode)}
          className={cn("px-3 py-1", reunion === r.code ? "bg-primary text-primary-foreground" : "hover:bg-muted")} data-testid={`attendance-reunion-${r.code}`}>
          {r.label}
        </button>
      ))}
    </div>
  );
  if (rows === null) return <div className="space-y-2">{switcher}<p className="text-xs text-muted-foreground">Loading…</p></div>;
  const paidUndecided = rows.filter((r) => r.on_paid_list && r.attending === null).length;
  const shown = rows.filter((r) =>
    (filter === "all" || (filter === "paid" && r.on_paid_list && r.attending === null) || (filter === "undecided" && r.attending === null) || (filter === "decided" && r.attending !== null))
    && (!q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase())));
  const set = async (r: AttendanceRow, v: Attending) => {
    setBusy(r.roster_id);
    setRows((prev) => prev && prev.map((x) => (x.roster_id === r.roster_id ? { ...x, attending: v } : x)));
    try { await org.setAttending(r.roster_id, reunion, v); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { await load(); void org.refreshReminder(); setBusy(null); }
  };
  const labels: Record<AttFilter, string> = { paid: `Paid list, not decided (${paidUndecided})`, undecided: "Everyone not decided", decided: "Decided", all: "All" };
  return (
    <div className="min-w-0 space-y-2">
      {switcher}
      <p className="text-xs text-muted-foreground">
        {jul ? (
          <>Jul 2027 (Orlando): mark who is really coming. The paid list is anyone who tapped &ldquo;I&rsquo;ve paid&rdquo; for the Class Special Night in the July planner
          or whom the class organizer/treasurer confirmed. Classmates with a Class Special Night answer count as registered (attending) unless you mark them Not attending.
          Your answer sets the yearbook stamp.</>
        ) : (
          <>Jan 2027: mark who is really coming. The paid list (organizer list or Dinner/Dance paid on the site) and T-shirt orders don&rsquo;t
          confirm attendance. Classmates registered on the site as attending count as attending unless you mark them Not attending.
          Your answer sets the yearbook stamp.</>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(labels) as AttFilter[]).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} data-testid={`attendance-filter-${f}`}
            className={cn("rounded-full border px-2 py-0.5 text-xs", filter === f ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {labels[f]}
          </button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a name" className="h-7 w-36 text-xs" data-testid="attendance-find" />
      </div>
      <ul className="max-h-[50vh] divide-y overflow-y-auto pr-1" data-testid="list-attendance">
        {shown.map((r) => (
          <li key={r.roster_id} className="space-y-1 py-2" data-testid="attendance-row">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-medium">{r.name}</span>
              {r.on_paid_list && <span className="rounded bg-emerald-100 px-1.5 text-[10px] font-semibold text-emerald-900">Paid list</span>}
              {r.dinner_paid && <span className="rounded bg-sky-100 px-1.5 text-[10px] font-semibold text-sky-900">{jul ? "Says paid (July planner)" : "Dinner paid on site"}</span>}
              {r.registered && <span className="rounded bg-violet-100 px-1.5 text-[10px] font-semibold text-violet-900" title="Registered on bhs87.com as attending">Registered on site</span>}
              {r.honorary && <span className="rounded bg-zinc-200 px-1.5 text-[10px] font-semibold text-zinc-800">Honorary &rsquo;87</span>}
              {r.shirt_only && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-900">Shirt only</span>}
              {r.shirt && <span className="text-[11px] text-muted-foreground">Shirt: {r.shirt}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AttendSwitch value={r.attending} disabled={busy === r.roster_id} testid="switch-attendance" onChange={(v) => void set(r, v)} />
              <span className="text-xs text-muted-foreground">{r.stamp ? `shows “${r.stamp}”` : "no stamp"}</span>
            </div>
          </li>
        ))}
        {shown.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">{filter === "paid" ? "Everyone on the paid list has an answer. 🎉" : "No one here."}</li>}
      </ul>
    </div>
  );
}

/**
 * The Organizers window: Classmates (attendance, RIP, Honorary), New names, History, and T-shirts
 * for the reunion shirt manager(s). Each tab shows only for those allowed to use it.
 */
export function OrganizerPanel({ org, tshirts, open, onOpenChange, initialTab, accessToken, stub, pollStart, onPollStartUsed, onPromptAction, activities, shirtRequests, onShirtRequestDecided }: {
  org: OrganizerApi; tshirts?: TshirtApi; open: boolean; onOpenChange: (v: boolean) => void; initialTab?: string; accessToken?: string | null; stub?: boolean; activities?: Activity[];
  pollStart?: "paste" | "new" | null; onPollStartUsed?: () => void; onPromptAction?: (kind: string) => void;
  shirtRequests?: Record<string, number>; onShirtRequestDecided?: () => void;
}) {
  const popts = { stub: !!stub, accessToken: accessToken ?? null };
  const p = org.status.powers;
  const isOrg = org.status.is_organizer;
  const shirtReunions = tshirts?.reunions ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto overflow-x-hidden p-4 sm:p-6 [&>*]:min-w-0" data-testid="dialog-organizer-panel">
        <DialogHeader>
          <DialogTitle>Organizers</DialogTitle>
          <DialogDescription>
            {isOrg ? <>Signed in as {org.status.name}{org.status.title ? ` (${org.status.title})` : ""}{org.status.top_level ? " · top level" : ""}. Changes to classmates are shown to the other organizers.</> : <>Reunion T-shirt orders.</>}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <Tabs className="min-w-0" defaultValue={initialTab ?? (isOrg ? "attendance" : `tshirts-${shirtReunions[0]?.code}`)}>
            <TabsList className="h-auto max-w-full flex-wrap justify-start">
              {isOrg && p?.attendance && <TabsTrigger value="attendance" data-testid="tab-organizer-attendance">Attendance check</TabsTrigger>}
              {isOrg && <TabsTrigger value="classmates" data-testid="tab-organizer-classmates">Classmates</TabsTrigger>}
              {isOrg && p?.names && <TabsTrigger value="names" data-testid="tab-organizer-names">New names</TabsTrigger>}
              {isOrg && <TabsTrigger value="directory" data-testid="tab-organizer-directory">Directory</TabsTrigger>}
              {isOrg && <TabsTrigger value="july-details" data-testid="tab-organizer-july-details">July details</TabsTrigger>}
              {isOrg && <TabsTrigger value="leads" data-testid="tab-organizer-leads">Leads &amp; roles</TabsTrigger>}
              {isOrg && <TabsTrigger value="polls" data-testid="tab-organizer-polls">Polls</TabsTrigger>}
              {isOrg && <TabsTrigger value="prompts" data-testid="tab-organizer-prompts">My prompts</TabsTrigger>}
              {isOrg && org.status.top_level && <TabsTrigger value="demo" data-testid="tab-organizer-demo">Demo codes</TabsTrigger>}
              {isOrg && <TabsTrigger value="history" data-testid="tab-organizer-history">History</TabsTrigger>}
              {shirtReunions.map((r) => (
                <TabsTrigger key={r.code} value={`tshirts-${r.code}`} data-testid={`tab-tshirts-${r.code}`}>
                  T-shirts{shirtReunions.length > 1 ? ` (${r.label})` : ""}{shirtRequests?.[r.code] ? <span className="ml-1 rounded-full bg-amber-300 px-1.5 text-[10px] font-semibold text-amber-950">{shirtRequests[r.code]}</span> : null}
                </TabsTrigger>
              ))}
            </TabsList>
            {isOrg && p?.attendance && <TabsContent value="attendance" className="min-w-0"><AttendanceTab org={org} /></TabsContent>}
            {isOrg && <TabsContent value="classmates"><ClassmatesTab org={org} /></TabsContent>}
            {isOrg && p?.names && <TabsContent value="names"><NewNamesTab org={org} /></TabsContent>}
            {isOrg && <TabsContent value="directory"><OrgDirectoryTabWrap accessToken={accessToken ?? null} stub={!!stub} /></TabsContent>}
            {isOrg && <TabsContent value="july-details"><JulyDetailsTab accessToken={accessToken ?? null} /></TabsContent>}
            {isOrg && <TabsContent value="leads" className="min-w-0"><OrgLeadsTab opts={popts} activities={activities} search={org.search} /></TabsContent>}
            {isOrg && <TabsContent value="polls"><OrgPollsTab opts={popts} start={pollStart} onStartUsed={onPollStartUsed} /></TabsContent>}
            {isOrg && <TabsContent value="prompts"><MyPromptsTab opts={popts} onAction={onPromptAction} /></TabsContent>}
            {isOrg && org.status.top_level && <TabsContent value="demo" className="min-w-0"><DemoCodesTab opts={popts} /></TabsContent>}
            {isOrg && <TabsContent value="history" className="space-y-4"><DeviceStatsPanel opts={popts} /><HistoryTab org={org} /></TabsContent>}
            {tshirts && shirtReunions.map((r) => (
              <TabsContent key={r.code} value={`tshirts-${r.code}`} className="min-w-0"><TshirtOrders api={tshirts} reunion={r.code} label={r.label} opts={popts} onRequestDecided={onShirtRequestDecided} /></TabsContent>
            ))}
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * One-time questions for an organizer, asked at sign-in (e.g. the treasurer: how to track July T-shirts).
 * Questions and answers live in the database (`org_my_questions` / `org_answer_question`).
 */
type OrgQuestion = { key: string; intro?: string | null; question: string; options: string[]; actions?: { kind: string; label: string }[]; input_label?: string | null; form?: "feedback" | null };
export function OrganizerQuestions({ accessToken, enabled, onAction, onActive }: { accessToken: string | null; enabled: boolean; onAction?: (kind: string) => void; onActive?: (showing: boolean) => void }) {
  const { toast } = useToast();
  const [qs, setQs] = useState<OrgQuestion[]>([]);
  const [pick, setPick] = useState<string>("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // "Ask me later" skips a question for this visit and moves on to the next one.
  const [skipped, setSkipped] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled || !accessToken) { setQs([]); return; }
    supabaseRpc<OrgQuestion[]>("org_my_questions", {}, accessToken).then((r) => setQs(r ?? [])).catch(() => setQs([]));
  }, [enabled, accessToken]);
  const q = qs.find((x) => !skipped.includes(x.key));
  const showing = !!q && enabled;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => { onActive?.(showing); }, [showing, onActive]);
  if (!q) return null;
  // Treasurer's guided flow (owner 2026-12-08): poll first, then the photos question, then "anything more?".
  const wt = walkthroughKeys(qs.filter((x) => !skipped.includes(x.key)) as OrgPrompt[]);
  if (wt.poll) {
    const keys = [wt.poll, wt.photos, wt.ideas].filter(Boolean).map((x) => x!.key);
    return <PollWalkthrough opts={{ stub: false, accessToken }} poll={wt.poll} photos={wt.photos} ideas={wt.ideas}
      onAction={onAction} onFinish={() => setSkipped((x) => [...x, ...keys])} />;
  }
  const later = () => { setSkipped((x) => [...x, q.key]); setPick(""); setNote(""); };
  const isInput = !!q.input_label;
  const save = async () => {
    setBusy(true);
    try {
      await supabaseRpc("org_answer_question", { p_key: q.key, p_answer: isInput ? "Location set" : pick, p_note: note || null }, accessToken);
      toast({ title: "Thanks! Your answer was saved." });
      setQs((x) => x.slice(1)); setPick(""); setNote("");
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) later(); }}>
      <DialogContent key={q.key} className="w-[calc(100vw-1rem)] max-w-md p-4 sm:p-6" data-testid="dialog-organizer-question">
        <DialogHeader>
          <DialogTitle>{q.intro ? "When you have a few minutes" : "Quick question for you"}</DialogTitle>
          <DialogDescription>{q.intro ?? q.question}</DialogDescription>
        </DialogHeader>
        {q.actions && q.actions.length > 0 && (
          <div className="flex flex-wrap gap-2" data-testid="organizer-question-actions">
            {q.actions.map((a) => (
              <Button key={a.kind} size="sm" variant="outline" className="h-8 text-xs" onClick={() => { setSkipped(qs.map((x) => x.key)); onAction?.(a.kind); }} data-testid={`organizer-question-action-${a.kind}`}>
                {a.label}
              </Button>
            ))}
          </div>
        )}
        {q.intro && <p className="text-sm font-medium">{q.question}</p>}
        {q.form === "feedback" ? (
          <FeedbackForm opts={{ stub: false, accessToken }} promptKey={q.key} onLater={later} onDone={() => { setQs((x) => x.slice(1)); setPick(""); setNote(""); }} />
        ) : isInput ? (
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="orgq-input">{q.input_label}</label>
            <Input id="orgq-input" value={note} onChange={(e) => setNote(e.target.value)} className="text-sm" maxLength={160} data-testid="input-organizer-question" />
            <p className="text-xs text-muted-foreground">Not set yet? Tap &ldquo;Not yet, ask me later&rdquo; and we&rsquo;ll ask again next time.</p>
          </div>
        ) : (
        <div className="space-y-2" role="radiogroup">
          {q.options.map((o) => (
            <label key={o} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted">
              <input type="radio" name="orgq" className="mt-1" checked={pick === o} onChange={() => setPick(o)} />
              <span>{o}</span>
            </label>
          ))}
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add? (optional)" className="text-sm" maxLength={500} />
        </div>
        )}
        {q.form !== "feedback" && (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={later}>{isInput ? "Not yet, ask me later" : "Ask me later"}</Button>
          <Button disabled={(isInput ? note.trim().length < 2 : !pick) || busy} onClick={() => void save()} data-testid="button-organizer-question-save">Save answer</Button>
        </div>
        )}
        <p className="text-[11px] text-muted-foreground" data-testid="organizer-question-hint">Skipping is fine: this question and your answer stay in Organizers &rarr; My prompts, where you can act on it or change it any time.</p>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Organizers → July details: Hospitality Suite and Class Special Night time + location, editable any time.
 * Times show on /orlando-2027 for everyone; locations only for signed-in classmates.
 */
function JulyDetailsTab({ accessToken }: { accessToken: string | null }) {
  const { toast } = useToast();
  const [d, setD] = useState<EventDetails | null>(null);
  const [edit, setEdit] = useState<Record<string, { time: string; location: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    fetchEventDetails(accessToken).then((x) => {
      setD(x);
      setEdit(Object.fromEntries(EVENT_KEYS.map((k) => [k, { time: x[k]?.time ?? "", location: x[k]?.location ?? "" }])));
    }).catch(() => setD({}));
  }, [accessToken]);
  if (!d) return <p className="text-xs text-muted-foreground">Loading…</p>;
  const save = async (k: EventKey) => {
    setBusy(k);
    try {
      const x = await setEventDetail(accessToken, k, edit[k].time, edit[k].location);
      setD(x); toast({ title: "Saved. The Orlando page shows it now." });
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(null); }
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Orlando, Fri Jul 16. Update these any time plans change. Times show on bhs87.com/orlando-2027 for everyone; locations show only to signed-in classmates
        (visitors see &ldquo;location set, sign in to see it&rdquo;).
      </p>
      {EVENT_KEYS.map((k) => (
        <div key={k} className="space-y-2 rounded-md border p-3" data-testid={`july-detail-${k}`}>
          <p className="text-sm font-semibold">{d[k]?.label ?? k}</p>
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            <Input value={edit[k]?.time ?? ""} onChange={(e) => setEdit((x) => ({ ...x, [k]: { ...x[k], time: e.target.value } }))} placeholder="Time" maxLength={60} className="text-sm" data-testid={`july-detail-time-${k}`} />
            <Input value={edit[k]?.location ?? ""} onChange={(e) => setEdit((x) => ({ ...x, [k]: { ...x[k], location: e.target.value } }))} placeholder="Location (leave empty if not set yet)" maxLength={160} className="text-sm" data-testid={`july-detail-location-${k}`} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">{d[k]?.location ? `Location: ${d[k]?.location}` : "Location to be announced"}</span>
            <Button size="sm" className="h-7 text-xs" disabled={busy === k} onClick={() => void save(k)} data-testid={`july-detail-save-${k}`}>Save</Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function OrgDirectoryTabWrap({ accessToken, stub }: { accessToken: string | null; stub: boolean }) {
  const { toast } = useToast();
  return <OrgDirectoryTab opts={{ stub, accessToken }} toast={toast} />;
}
