import { useEffect, useState } from "react";
import { AlertTriangle, Check, ExternalLink, Mail, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { diedLabel, safeLink } from "@/lib/memorial";
import {
  STATUS_CHIP, fetchMyReports, fetchOrgReports, lastActiveLabel, markReportsSeen, recentlyActive, reporterStatus, reviewReport,
  searchClassmates, submitReport, validateReport,
  type ClassmatePick, type MyReport, type OrgReport, type OrgReports, type ReportInput,
} from "@/lib/passing";

type Opts = { stub: boolean; accessToken: string | null };
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Supabase request failed \(\d+\): /, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

/** Search box that picks a classmate (roster or yearbook name). */
function ClassmatePicker({ opts, value, onPick, placeholder }: { opts: Opts; value: ClassmatePick | null; onPick: (p: ClassmatePick | null) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClassmatePick[] | null>(null);
  useEffect(() => {
    if (value || q.trim().length < 2) { setHits(null); return; }
    let off = false;
    const t = setTimeout(() => { searchClassmates(opts, q).then((h) => { if (!off) setHits(h); }).catch(() => { if (!off) setHits([]); }); }, 250);
    return () => { off = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, value]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="passing-picked">
        <span><span className="font-medium">{value.name}</span>{value.page ? <span className="text-xs text-muted-foreground"> · yearbook p. {value.page}</span> : null}</span>
        <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs" onClick={() => { onPick(null); setQ(""); }}>Change</Button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder ?? "Type part of their name (yearbook or today's name)"} className="h-9 pl-7 text-sm" data-testid="passing-search" />
      </div>
      {hits && (
        <ul className="max-h-48 divide-y overflow-y-auto rounded-md border bg-background text-sm" data-testid="passing-search-hits">
          {hits.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">No one found by that name.</li>}
          {hits.map((h) => (
            <li key={`${h.roster_id ?? ""}-${h.yearbook_name ?? ""}-${h.name}`}>
              <button type="button" disabled={h.already_rip} onClick={() => onPick(h)} className="flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left hover:bg-muted disabled:cursor-default disabled:opacity-60">
                <span>{h.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{h.already_rip ? "already on In Memory" : h.page ? `p. ${h.page}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const EMPTY: ReportInput = { pick: null, typedName: "", year: "", date: "", source: "", link: "", note: "", okContact: true };

/** Any signed-in classmate: report a classmate's passing, and see what happened to earlier reports. */
export function ReportPassingDialog({ open, onOpenChange, opts, signedIn, onSignIn, prefill }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; signedIn: boolean; onSignIn?: () => void; prefill?: ClassmatePick | null;
}) {
  const { toast } = useToast();
  const [f, setF] = useState<ReportInput>(EMPTY);
  const [notListed, setNotListed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<MyReport[]>([]);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({ ...EMPTY, pick: prefill ?? null }); setNotListed(false); setSent(false);
    if (signedIn) fetchMyReports(opts).then((m) => { setMine(m); if (m.some((x) => x.unseen)) void markReportsSeen(opts); }).catch(() => setMine([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, signedIn, prefill?.name]);
  const set = (p: Partial<ReportInput>) => setF((x) => ({ ...x, ...p }));
  const send = async () => {
    const err = validateReport(notListed ? { ...f, pick: null } : f);
    if (err) { toast({ title: err, variant: "destructive" }); return; }
    setBusy(true);
    try {
      await submitReport(opts, notListed ? { ...f, pick: null } : f);
      setSent(true);
      fetchMyReports(opts).then(setMine).catch(() => undefined);
    } catch (e) { toast({ title: "That didn't send", description: errText(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6" data-testid="dialog-report-passing">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Report a classmate&rsquo;s passing</DialogTitle>
          <DialogDescription>
            We&rsquo;re sorry for the loss. Your report goes privately to the class organizers. Nothing on the site changes until they confirm it.
          </DialogDescription>
        </DialogHeader>
        {!signedIn ? (
          <div className="space-y-3 text-sm">
            <p>Please sign in to bhs87.com first, so the organizers know who sent the report.</p>
            {onSignIn && <Button onClick={() => { onOpenChange(false); onSignIn(); }} data-testid="passing-signin">Sign in</Button>}
          </div>
        ) : sent ? (
          <div className="space-y-3 text-sm" data-testid="passing-sent">
            <p className="flex items-center gap-2 font-medium text-[#2d5242]"><Check className="h-4 w-4" /> Thank you. The organizers will look into it.</p>
            <p className="text-muted-foreground">You&rsquo;ll see what they find here next time you open this window, and we&rsquo;ll let you know when you sign in.</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setF(EMPTY); setNotListed(false); setSent(false); }}>Report someone else</Button>
              <Button onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm" data-testid="passing-form">
            <div className="space-y-1">
              <span className="font-medium">Who?</span>
              {notListed ? (
                <Input value={f.typedName} onChange={(e) => set({ typedName: e.target.value.slice(0, 120) })} placeholder="Their name (maiden name too, if you know it)" className="h-9" data-testid="passing-typed-name" />
              ) : (
                <ClassmatePicker opts={opts} value={f.pick} onPick={(p) => set({ pick: p })} />
              )}
              <button type="button" className="text-xs text-muted-foreground underline" onClick={() => { setNotListed((v) => !v); set({ pick: null }); }} data-testid="passing-not-listed">
                {notListed ? "Search the class list instead" : "Can't find them? Type the name instead"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1"><span className="font-medium">Year</span> <span className="text-xs text-muted-foreground">(if known)</span>
                <Input inputMode="numeric" value={f.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="e.g. 2021" className="h-9" data-testid="passing-year" />
              </label>
              <label className="space-y-1"><span className="font-medium">Exact date</span> <span className="text-xs text-muted-foreground">(if known)</span>
                <Input type="date" min="1987-01-01" max={new Date().toISOString().slice(0, 10)} value={f.date} onChange={(e) => set({ date: e.target.value })} className="h-9 px-2" data-testid="passing-date" />
              </label>
            </div>
            <label className="block space-y-1"><span className="font-medium">How did you hear?</span>
              <Input value={f.source} onChange={(e) => set({ source: e.target.value.slice(0, 300) })} placeholder="e.g. their sister told me; a Facebook post; the newspaper" className="h-9" data-testid="passing-source" />
            </label>
            <label className="block space-y-1"><span className="font-medium">Obituary or news link</span> <span className="text-xs text-muted-foreground">(optional)</span>
              <Input value={f.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://…" className="h-9" data-testid="passing-link" />
            </label>
            <label className="block space-y-1"><span className="font-medium">Anything else the organizers should know?</span> <span className="text-xs text-muted-foreground">(optional)</span>
              <Textarea value={f.note} onChange={(e) => set({ note: e.target.value.slice(0, 1500) })} rows={3} data-testid="passing-note" />
            </label>
            <label className="flex items-start gap-2">
              <Checkbox checked={f.okContact} onCheckedChange={(v) => set({ okContact: v === true })} className="mt-0.5" data-testid="passing-ok-contact" />
              <span>The organizers may email me about this report.</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button disabled={busy} onClick={() => void send()} data-testid="passing-send">{busy ? "Sending…" : "Send to the organizers"}</Button>
            </div>
          </div>
        )}
        {signedIn && mine.length > 0 && (
          <section className="space-y-2 border-t pt-3" data-testid="passing-mine">
            <h3 className="text-sm font-semibold">Your reports</h3>
            <ul className="space-y-2">
              {mine.map((m) => (
                <li key={m.id} className="rounded-md border bg-muted/30 p-2 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{m.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{when(m.created_at)}</span>
                  </div>
                  <p className="text-xs">{reporterStatus(m.status)}</p>
                  {m.org_note && <p className="mt-0.5 text-xs italic text-muted-foreground">Organizers: {m.org_note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReviewCard({ r, opts, canConfirm, onDone }: { r: OrgReport; opts: Opts; canConfirm: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const [pick, setPick] = useState<ClassmatePick | null>(null);
  const [busy, setBusy] = useState(false);
  const open = r.status === "new" || r.status === "unconfirmed";
  const href = safeLink(r.link);
  const died = diedLabel({ died_year: r.died_year, died_on: r.died_on });
  const active = r.target_claimed || r.target_last_active ? lastActiveLabel(r.target_last_active) : null;
  const warn = recentlyActive(r.target_last_active, r.created_at);
  const act = async (action: "confirm" | "unconfirmed" | "not_correct") => {
    if (action === "confirm" && !window.confirm(`Add ${pick?.name ?? r.name} to the In Memory page? This shows on the site for everyone.`)) return;
    setBusy(true);
    try {
      await reviewReport(opts, r.id, action, { note, pick });
      toast({ title: action === "confirm" ? `${pick?.name ?? r.name} is now on the In Memory page.` : action === "unconfirmed" ? "Marked: can't confirm yet." : "Marked: not correct." });
      onDone();
    } catch (e) { toast({ title: "That didn't save", description: errText(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <li className={open ? "space-y-2 rounded-md border border-amber-300 bg-white p-3" : "space-y-1 rounded-md border bg-muted/30 p-3 opacity-80"} data-testid={`passing-report-${r.status}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-serif text-base font-semibold">{r.name}{r.page ? <span className="ml-1 text-xs font-normal text-muted-foreground">yearbook p. {r.page}</span> : null}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{STATUS_CHIP[r.status]}</span>
      </div>
      <p className="text-xs text-muted-foreground">Reported by {r.reporter} · {when(r.created_at)}{r.others > 0 ? ` · ${r.others} other report${r.others === 1 ? "" : "s"} about them` : ""}</p>
      {warn && open && (
        <p className="flex items-start gap-1.5 rounded bg-red-50 p-1.5 text-xs font-medium text-red-800" data-testid="passing-active-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {active}. Please double-check before confirming.
        </p>
      )}
      {active && !warn && <p className="text-xs text-muted-foreground">{active}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {died && <><dt className="text-muted-foreground">When</dt><dd>{died}</dd></>}
        {r.source && <><dt className="text-muted-foreground">Heard</dt><dd>{r.source}</dd></>}
        {href && <><dt className="text-muted-foreground">Link</dt><dd><a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 underline">Open <ExternalLink className="h-3 w-3" /></a></dd></>}
        {r.note && <><dt className="text-muted-foreground">Note</dt><dd className="whitespace-pre-line">{r.note}</dd></>}
      </dl>
      {r.ok_contact && r.reporter_email && open && (
        <a href={`mailto:${r.reporter_email}?subject=${encodeURIComponent(`Your report about ${r.name}`)}`} className="inline-flex items-center gap-1 text-xs font-medium text-[#2d5242] underline" data-testid="passing-email-reporter">
          <Mail className="h-3.5 w-3.5" /> Email {r.reporter.split(" ")[0]}
        </a>
      )}
      {!open && <p className="text-xs text-muted-foreground">{STATUS_CHIP[r.status]}{r.reviewed_by ? ` by ${r.reviewed_by}` : ""} · {when(r.reviewed_at)}{r.org_note ? ` · "${r.org_note}"` : ""}</p>}
      {open && (
        <div className="space-y-2 border-t pt-2">
          {r.already_rip && <p className="text-xs text-muted-foreground">Already on the In Memory page. Confirming just closes the report.</p>}
          {!r.linked && canConfirm && (
            <div className="space-y-1">
              <span className="text-xs font-medium">Typed-in name. Pick the matching classmate to confirm:</span>
              <ClassmatePicker opts={opts} value={pick} onPick={setPick} placeholder="Find them on the class list" />
            </div>
          )}
          <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="Note for the reporter (optional; they'll see it)" className="h-8 text-xs" data-testid="passing-org-note" />
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={busy} onClick={() => void act("not_correct")} data-testid="passing-not-correct"><X className="h-3 w-3" /> Not correct</Button>
            {r.status !== "unconfirmed" && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => void act("unconfirmed")} data-testid="passing-unconfirmed">Can&rsquo;t confirm yet</Button>}
            {canConfirm ? (
              <Button size="sm" className="h-7 gap-1 text-xs" disabled={busy || (!r.linked && !pick)} onClick={() => void act("confirm")} data-testid="passing-confirm"><Check className="h-3 w-3" /> Confirm and add to In Memory</Button>
            ) : (
              <span className="self-center text-[11px] text-muted-foreground">Confirming needs the RIP permission.</span>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** Organizers: reports of a classmate's passing. */
export function PassingReviewDialog({ open, onOpenChange, opts, onChanged }: { open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; onChanged?: () => void }) {
  const [data, setData] = useState<OrgReports | null>(null);
  const load = () => fetchOrgReports(opts).then(setData).catch(() => setData({ can_confirm: false, open: 0, reports: [] }));
  useEffect(() => { if (open) { setData(null); void load(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, opts.accessToken]);
  const openOnes = (data?.reports ?? []).filter((r) => r.status === "new" || r.status === "unconfirmed");
  const closed = (data?.reports ?? []).filter((r) => r.status === "confirmed" || r.status === "not_correct");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-passing-review">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Reports of a classmate&rsquo;s passing</DialogTitle>
          <DialogDescription>Private to organizers. Nothing public changes until someone with the RIP permission confirms. The reporter sees the outcome and any note you add.</DialogDescription>
        </DialogHeader>
        {data === null ? <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p> : (
          <>
            {openOnes.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No reports waiting.</p> : (
              <ul className="space-y-3">{openOnes.map((r) => <ReviewCard key={r.id} r={r} opts={opts} canConfirm={data.can_confirm} onDone={() => { void load(); onChanged?.(); }} />)}</ul>
            )}
            {closed.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Done in the last 60 days ({closed.length})</summary>
                <ul className="mt-2 space-y-2">{closed.map((r) => <ReviewCard key={r.id} r={r} opts={opts} canConfirm={data.can_confirm} onDone={() => void load()} />)}</ul>
              </details>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Organizers: a small notice when reports are waiting (once per browser session, like the poll approvals). */
export function PassingReportNotice({ opts, enabled, onReview }: { opts: Opts; enabled: boolean; onReview: () => void }) {
  const [n, setN] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem("passing-report-nag") === "1"; } catch { return false; } });
  useEffect(() => {
    if (!enabled) return;
    fetchOrgReports(opts).then((d) => setN(d.open)).catch(() => setN(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || hidden || n === 0) return null;
  const hide = () => { setHidden(true); try { sessionStorage.setItem("passing-report-nag", "1"); } catch { /* ignore */ } };
  return (
    <div className="fixed inset-x-3 bottom-56 z-40 mx-auto max-w-md rounded-xl border border-zinc-400 bg-[#f1ede4] p-3 text-sm text-zinc-900 shadow-lg" data-testid="passing-report-notice">
      <p className="font-semibold">{n} report{n === 1 ? "" : "s"} of a classmate&rsquo;s passing to look at</p>
      <p>A classmate let us know. Please check before anything is added to In Memory.</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={() => { hide(); onReview(); }} data-testid="button-passing-review">Review</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={hide}>Later</Button>
      </div>
    </div>
  );
}

/** Reporter: one-time notice when the organizers have looked into a report. */
export function PassingOutcomeNotice({ opts, enabled, onOpen }: { opts: Opts; enabled: boolean; onOpen: () => void }) {
  const [unseen, setUnseen] = useState<MyReport[]>([]);
  useEffect(() => {
    if (!enabled) return;
    fetchMyReports(opts).then((m) => setUnseen(m.filter((x) => x.unseen))).catch(() => setUnseen([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || unseen.length === 0) return null;
  const done = () => { setUnseen([]); void markReportsSeen(opts); };
  const first = unseen[0];
  return (
    <div className="fixed inset-x-3 bottom-56 z-40 mx-auto max-w-md rounded-xl border border-zinc-400 bg-[#f1ede4] p-3 text-sm text-zinc-900 shadow-lg" data-testid="passing-outcome-notice">
      <p className="font-semibold">About your report: {first.name}</p>
      <p>{reporterStatus(first.status)}</p>
      {first.org_note && <p className="mt-0.5 italic">Organizers: {first.org_note}</p>}
      {unseen.length > 1 && <p className="mt-0.5 text-xs">and {unseen.length - 1} more update{unseen.length === 2 ? "" : "s"}.</p>}
      <div className="mt-2 flex gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={done}>OK</Button>
        {unseen.length > 1 && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { done(); onOpen(); }}>See all</Button>}
      </div>
    </div>
  );
}
