import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BarChart3, ClipboardPaste, Copy, Mail, Plus, Trash2 } from "lucide-react";
import {
  KIND_LABEL, STATUS_LABEL, closePoll, declinePoll, deletePoll, draftProblems, fetchOrgPolls, fetchPolls, fetchPublicPoll, parseSurvey, percent,
  pollEmail, pollLink, pollText, releasePoll, savePoll, votePoll,
  type DraftQuestion, type OrgPolls, type Poll, type PollDraft, type PollKind, type PublicPoll, type VoteAnswer,
} from "@/lib/polls";

type Opts = { stub: boolean; accessToken: string | null };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); const ok = document.execCommand("copy"); t.remove(); return ok;
    } catch { return false; }
  }
}

const statusTone: Record<string, string> = {
  live: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  declined: "bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100",
  draft: "bg-muted text-muted-foreground", closed: "bg-muted text-muted-foreground",
};
function StatusPill({ status }: { status: Poll["status"] }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", statusTone[status])} data-testid="poll-status">{STATUS_LABEL[status]}</span>;
}

// ---------------------------------------------------------------- results
export function PollResults({ poll, showNames }: { poll: Poll; showNames?: boolean }) {
  return (
    <div className="space-y-4" data-testid="poll-results">
      <p className="text-xs text-muted-foreground">{poll.respondents} classmate{poll.respondents === 1 ? "" : "s"} answered so far.</p>
      {poll.questions.map((q, qi) => (
        <div key={q.id} className="space-y-1.5">
          <p className="text-sm font-medium">{qi + 1}. {q.prompt}</p>
          {q.kind === "text" ? (
            showNames && q.answers?.length ? (
              <ul className="space-y-1 text-sm">{q.answers.map((a) => <li key={a.name} className="rounded-md bg-muted/60 px-2 py-1"><span className="font-medium">{a.name}:</span> {a.text}</li>)}</ul>
            ) : (
              <p className="text-xs text-muted-foreground">{q.responses} written answer{q.responses === 1 ? "" : "s"}{showNames ? "" : " (the organizers read these)"}.</p>
            )
          ) : (
            q.options.map((o, i) => {
              const pct = percent(q.counts[i] ?? 0, poll.respondents);
              const mine = q.mine?.choices.includes(i);
              const who = showNames ? (q.answers ?? []).filter((a) => a.choices.includes(i)).map((a) => a.name) : [];
              return (
                <div key={i} className="text-sm">
                  <div className="flex justify-between gap-2"><span>{o}{mine && <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-400">(your pick)</span>}</span><span className="tabular-nums text-muted-foreground">{q.counts[i] ?? 0} · {pct}%</span></div>
                  <div className="mt-0.5 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                  {who.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{who.join(", ")}</p>}
                </div>
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- voting
function VoteForm({ poll, opts, onDone }: { poll: Poll; opts: Opts; onDone: (p: Poll) => void }) {
  const { toast } = useToast();
  const [ans, setAns] = useState<Record<string, { choices: number[]; text: string }>>(() =>
    Object.fromEntries(poll.questions.map((q) => [q.id, { choices: q.mine?.choices ?? [], text: q.mine?.text ?? "" }])));
  const [busy, setBusy] = useState(false);
  const any = Object.values(ans).some((a) => a.choices.length > 0 || a.text.trim());
  const pick = (qid: string, kind: PollKind, i: number) => setAns((x) => {
    const c = x[qid].choices;
    const next = kind === "single" ? [i] : c.includes(i) ? c.filter((v) => v !== i) : [...c, i].sort((a, b) => a - b);
    return { ...x, [qid]: { ...x[qid], choices: next } };
  });
  const submit = async () => {
    setBusy(true);
    try {
      const answers: VoteAnswer[] = poll.questions.map((q) => ({ question_id: q.id, choices: ans[q.id].choices, text: ans[q.id].text }));
      onDone(await votePoll(opts, poll.id, answers));
      toast({ title: "Thanks! Your answers are in." });
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4" data-testid="poll-vote-form">
      {poll.questions.map((q, qi) => (
        <fieldset key={q.id} className="space-y-1.5">
          <legend className="text-sm font-medium">{qi + 1}. {q.prompt} <span className="text-xs font-normal text-muted-foreground">({KIND_LABEL[q.kind]})</span></legend>
          {q.kind === "text" ? (
            <Textarea value={ans[q.id].text} onChange={(e) => setAns((x) => ({ ...x, [q.id]: { ...x[q.id], text: e.target.value } }))} maxLength={1000} rows={2} className="text-sm" data-testid={`poll-text-${qi}`} />
          ) : q.options.map((o, i) => (
            <label key={i} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted">
              <input type={q.kind === "single" ? "radio" : "checkbox"} name={q.id} className="mt-1" checked={ans[q.id].choices.includes(i)} onChange={() => pick(q.id, q.kind, i)} data-testid={`poll-opt-${qi}-${i}`} />
              <span>{o}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="flex justify-end"><Button disabled={!any || busy} onClick={() => void submit()} data-testid="button-poll-submit">{poll.answered ? "Update my answers" : "Send my answers"}</Button></div>
    </div>
  );
}

function ClassmatePoll({ poll, opts, onChange }: { poll: Poll; opts: Opts; onChange: (p: Poll) => void }) {
  const [editing, setEditing] = useState(!poll.answered && poll.status === "live");
  return (
    <div className="space-y-3 rounded-lg border p-3" data-testid={`poll-${poll.code}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{poll.title}</p>
          {poll.intro && <p className="text-sm text-muted-foreground">{poll.intro}</p>}
          {poll.closes_at && <p className="text-xs text-muted-foreground">{poll.status === "live" ? "Closes" : "Closed"} {day(poll.closes_at)}</p>}
        </div>
        <StatusPill status={poll.status} />
      </div>
      {editing && poll.status === "live" ? (
        <VoteForm poll={poll} opts={opts} onDone={(p) => { onChange(p); setEditing(false); }} />
      ) : (
        <>
          <PollResults poll={poll} />
          {poll.status === "live" && (
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(true)} data-testid="button-poll-change">{poll.answered ? "Change my answers" : "Answer this poll"}</Button>
          )}
        </>
      )}
    </div>
  );
}

/** Classmates' Polls window (header button, home card, bhs87.com/poll?p=CODE). */
export function PollsDialog({ open, onOpenChange, opts, canView, focusCode, onSignIn, onLoaded }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; canView: boolean; focusCode?: string | null; onSignIn: () => void; onLoaded?: (p: Poll[]) => void;
}) {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [pub, setPub] = useState<PublicPoll | null>(null);
  useEffect(() => {
    if (!open) return;
    if (!canView) { setPolls(null); if (focusCode) fetchPublicPoll(opts, focusCode).then(setPub).catch(() => setPub(null)); return; }
    fetchPolls(opts).then((p) => { setPolls(p); onLoaded?.(p); }).catch(() => setPolls([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canView, opts.accessToken, focusCode]);
  const ordered = useMemo(() => (polls ?? []).slice().sort((a, b) => Number(b.code === focusCode) - Number(a.code === focusCode)), [polls, focusCode]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-polls">
        <DialogHeader>
          <DialogTitle>Class polls</DialogTitle>
          <DialogDescription>Vote once per poll; you can change your answers until it closes. Everyone signed in sees the totals.</DialogDescription>
        </DialogHeader>
        {!canView ? (
          <div className="space-y-3 text-sm" data-testid="polls-signed-out">
            {pub && <div className="rounded-lg border p-3"><p className="font-semibold">{pub.title}</p>{pub.intro && <p className="text-muted-foreground">{pub.intro}</p>}</div>}
            <p>Polls are for BHS &rsquo;87 classmates. Sign in with your email and find your name to vote.</p>
            <Button onClick={onSignIn} data-testid="button-polls-sign-in">Sign in to vote</Button>
          </div>
        ) : polls === null ? <p className="text-sm text-muted-foreground">Loading…</p>
          : polls.length === 0 ? <p className="text-sm text-muted-foreground">No class polls right now. Check back soon!</p>
          : <div className="space-y-3">{ordered.map((p) => <ClassmatePoll key={p.id} poll={p} opts={opts} onChange={(np) => setPolls((x) => (x ?? []).map((y) => y.id === np.id ? np : y))} />)}</div>}
      </DialogContent>
    </Dialog>
  );
}

/** Home-page card for a live poll the classmate hasn't answered yet. */
export function PollHomeCard({ polls, onOpen }: { polls: Poll[]; onOpen: (code: string) => void }) {
  const p = polls.find((x) => x.status === "live" && x.show_on_site && !x.answered);
  if (!p) return null;
  return (
    <button type="button" onClick={() => onOpen(p.code)} className="mt-2 flex items-center gap-3 rounded-xl border border-primary/40 bg-card px-3 py-2 text-left shadow-sm transition-colors hover:bg-muted/60" data-testid="poll-home-card">
      <BarChart3 className="h-8 w-8 shrink-0 text-primary" />
      <span className="text-sm"><span className="block font-semibold">Class poll: {p.title}</span><span className="block text-xs text-muted-foreground">{p.respondents} answered so far &middot; Takes a minute &rarr;</span></span>
    </button>
  );
}

// ---------------------------------------------------------------- organizers: builder
const blankQ = (): DraftQuestion => ({ prompt: "", kind: "single", options: ["", ""] });
const toDraft = (p: Poll): PollDraft => ({ title: p.title, intro: p.intro ?? "", questions: p.questions.map((q) => ({ prompt: q.prompt, kind: q.kind, options: q.options })) });
// End of the chosen day, Eastern time.
export const closesFromDate = (d: string) => (d ? new Date(`${d}T23:59:00-05:00`).toISOString() : null);
const dateFromCloses = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10) : "");

export function PollBuilder({ opts, start, poll, isApprover, onDone, onCancel }: {
  opts: Opts; start: "paste" | "new" | "edit"; poll?: Poll | null; isApprover: boolean; onDone: (msg: string, saved?: Poll, posted?: boolean) => void; onCancel: () => void;
}) {
  const { toast } = useToast();
  const [step, setStep] = useState<"paste" | "edit">(start === "paste" ? "paste" : "edit");
  const [raw, setRaw] = useState("");
  const [d, setD] = useState<PollDraft>(() => (poll ? toDraft(poll) : { title: "", intro: "", questions: [blankQ()] }));
  const [optText, setOptText] = useState<string[]>(() => d.questions.map((q) => q.options.join("\n")));
  const [closes, setCloses] = useState(dateFromCloses(poll?.closes_at ?? null));
  const [show, setShow] = useState(poll?.show_on_site ?? true);
  const [busy, setBusy] = useState(false);
  const draft: PollDraft = { ...d, questions: d.questions.map((q, i) => ({ ...q, options: (optText[i] ?? "").split("\n").map((s) => s.trim()).filter(Boolean) })) };
  const problems = draftProblems(draft, closesFromDate(closes));
  const setQ = (i: number, q: Partial<DraftQuestion>) => setD((x) => ({ ...x, questions: x.questions.map((y, j) => (j === i ? { ...y, ...q } : y)) }));
  const addQ = () => { setD((x) => ({ ...x, questions: [...x.questions, blankQ()] })); setOptText((x) => [...x, ""]); };
  const delQ = (i: number) => { setD((x) => ({ ...x, questions: x.questions.filter((_, j) => j !== i) })); setOptText((x) => x.filter((_, j) => j !== i)); };
  const convert = () => {
    const p = parseSurvey(raw);
    if (p.questions.length === 0) { toast({ title: "No questions found", description: "Put each question on its own line (numbered, or ending with ?), with its choices on the lines under it.", variant: "destructive" }); return; }
    setD(p); setOptText(p.questions.map((q) => q.options.join("\n"))); setStep("edit");
  };
  const save = async (mode: "draft" | "submit" | "post") => {
    setBusy(true);
    try {
      const saved = await savePoll(opts, poll?.id ?? null, draft, closesFromDate(closes), show, raw || null, mode === "submit");
      if (mode === "post") await releasePoll(opts, saved.id);
      onDone(mode === "post" ? "Posted! Classmates can vote now. Copy the message below to send it out." : mode === "submit" ? "Sent for approval. The approvers will see it when they next sign in." : "Draft saved.", saved, mode === "post");
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  if (step === "paste") {
    return (
      <div className="space-y-3" data-testid="poll-paste">
        <p className="text-sm font-medium">Paste your survey</p>
        <p className="text-xs text-muted-foreground">Copy it from your email, Word or Google Form and paste it below. Put each question on its own line (numbered, or ending with &ldquo;?&rdquo;) with its choices on the lines under it. You can fix anything on the next screen.</p>
        <Textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={10} maxLength={10000} className="font-mono text-xs" placeholder={"Orlando Friday plans\n1. What should we do Friday daytime?\na) Kennedy Space Center\nb) Disney Springs\nc) Pool day\n2. Which nights work? (check all that apply)\n- Wednesday\n- Thursday\n3. Any other ideas? (write-in)"} data-testid="input-poll-paste" />
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("edit")}>Start from scratch instead</Button>
            <Button disabled={raw.trim().length < 5} onClick={convert} data-testid="button-poll-convert"><ClipboardPaste className="mr-1 h-4 w-4" />Turn it into a poll</Button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="poll-builder">
      {raw && <p className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100">We turned your pasted survey into {d.questions.length} question{d.questions.length === 1 ? "" : "s"}. Check each one, then save.</p>}
      {poll?.org?.decline_note && <p className="rounded-md bg-rose-50 p-2 text-xs text-rose-900 dark:bg-rose-900/30 dark:text-rose-100">Sent back with this note: {poll.org.decline_note}</p>}
      <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Poll title" maxLength={120} data-testid="input-poll-title" />
      <Textarea value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} placeholder="Short intro (optional)" maxLength={1000} rows={2} className="text-sm" />
      {d.questions.map((q, i) => (
        <div key={i} className="space-y-2 rounded-md border p-2" data-testid={`poll-q-${i}`}>
          <div className="flex gap-2">
            <Input value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} placeholder={`Question ${i + 1}`} maxLength={300} className="text-sm" />
            <select value={q.kind} onChange={(e) => setQ(i, { kind: e.target.value as PollKind })} className="rounded-md border bg-background px-2 text-xs" aria-label="Question type" data-testid={`poll-kind-${i}`}>
              {(Object.keys(KIND_LABEL) as PollKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <Button size="icon" variant="ghost" aria-label="Remove question" disabled={d.questions.length === 1} onClick={() => delQ(i)}><Trash2 className="h-4 w-4" /></Button>
          </div>
          {q.kind !== "text" && (
            <Textarea value={optText[i] ?? ""} onChange={(e) => setOptText((x) => x.map((y, j) => (j === i ? e.target.value : y)))} rows={Math.max(2, (optText[i] ?? "").split("\n").length)} className="text-sm" placeholder="One choice per line" data-testid={`poll-options-${i}`} />
          )}
        </div>
      ))}
      <Button size="sm" variant="outline" disabled={d.questions.length >= 15} onClick={addQ}><Plus className="mr-1 h-4 w-4" />Add a question</Button>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-muted-foreground">Closes on (optional)<Input type="date" value={closes} onChange={(e) => setCloses(e.target.value)} className="text-sm" /></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={show} onCheckedChange={setShow} />Show it on the home page</label>
      </div>
      {problems.length > 0 && <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300" data-testid="poll-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button variant="outline" disabled={busy || d.title.trim().length < 3} onClick={() => void save("draft")} data-testid="button-poll-draft">Save draft</Button>
        {isApprover
          ? <Button disabled={busy || problems.length > 0} onClick={() => void save("post")} data-testid="button-poll-post">Post it now</Button>
          : <Button disabled={busy || problems.length > 0} onClick={() => void save("submit")} data-testid="button-poll-submit-approval">Send for approval</Button>}
      </div>
    </div>
  );
}

export function ShareBox({ poll }: { poll: Pick<Poll, "title" | "intro" | "code" | "closes_at" | "questions"> }) {
  const { toast } = useToast();
  const mail = pollEmail(poll);
  const copy = async (text: string, what: string) => toast({ title: (await copyText(text)) ? `${what} copied. Paste it into your email or chat.` : "Couldn't copy; select the text and copy it instead." });
  return (
    <div className="space-y-2 rounded-md bg-muted/50 p-2" data-testid="poll-share">
      <p className="text-xs font-medium">Send it out from your own email (BCC your list) or WhatsApp:</p>
      <Textarea readOnly value={`Subject: ${mail.subject}\n\n${mail.body}`} rows={6} className="bg-background text-xs" data-testid="poll-share-email" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={() => void copy(`${mail.body}`, "Email message")} data-testid="button-copy-email"><Copy className="mr-1 h-3.5 w-3.5" />Copy email message</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void copy(mail.subject, "Subject line")}>Copy subject</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void copy(pollText(poll), "Short message")} data-testid="button-copy-text"><Copy className="mr-1 h-3.5 w-3.5" />Copy WhatsApp/text message</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" asChild><a href={`mailto:?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`}><Mail className="mr-1 h-3.5 w-3.5" />Open in my email</a></Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void copy(pollLink(poll.code), "Link")}>Copy link only</Button>
      </div>
    </div>
  );
}

function OrgPollCard({ poll, data, opts, onEdit, reload }: { poll: Poll; data: OrgPolls; opts: Opts; onEdit: () => void; reload: (msg?: string) => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(poll.status === "pending" || poll.status === "live");
  const [note, setNote] = useState("");
  const [declining, setDeclining] = useState(false);
  const [sureDelete, setSureDelete] = useState(false);
  const o = poll.org;
  const run = async (f: () => Promise<void>, msg: string) => {
    try { await f(); reload(msg); } catch (e) { toast({ title: "That didn't work", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
  };
  return (
    <div className="space-y-2 rounded-lg border p-3" data-testid={`org-poll-${poll.code}`}>
      <button type="button" className="flex w-full flex-wrap items-start justify-between gap-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span><span className="block font-semibold">{poll.title}</span>
          <span className="block text-xs text-muted-foreground">by {poll.created_by}{o?.approved_by ? ` · posted by ${o.approved_by}` : ""}{poll.status !== "draft" && poll.status !== "pending" ? ` · ${poll.respondents} answered` : ""}{poll.closes_at ? ` · closes ${day(poll.closes_at)}` : ""}</span></span>
        <StatusPill status={poll.status} />
      </button>
      {open && (
        <div className="space-y-3">
          {o?.decline_note && <p className="text-xs text-rose-700 dark:text-rose-300">Sent back: {o.decline_note}</p>}
          {(poll.status === "live" || poll.status === "closed") ? <PollResults poll={poll} showNames /> : (
            <ol className="list-decimal space-y-1 pl-5 text-sm">{poll.questions.map((q) => <li key={q.id}>{q.prompt} <span className="text-xs text-muted-foreground">({KIND_LABEL[q.kind]}{q.options.length ? `: ${q.options.join(" / ")}` : ""})</span></li>)}</ol>
          )}
          {poll.status === "live" && <ShareBox poll={poll} />}
          {poll.status === "pending" && !data.is_approver && <p className="text-xs text-muted-foreground">Waiting for {data.approvers.join(", ") || "an approver"} to approve it.</p>}
          {declining && (
            <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change? (optional)" maxLength={500} className="text-sm" />
              <Button size="sm" variant="destructive" onClick={() => void run(() => declinePoll(opts, poll.id, note), "Sent back with your note.")}>Send back</Button></div>
          )}
          <div className="flex flex-wrap gap-2">
            {o?.can_release && <Button size="sm" className="h-7 text-xs" onClick={() => void run(() => releasePoll(opts, poll.id), "Posted! Classmates can vote now.")} data-testid="button-poll-approve">{o.mine ? "Post it now" : "Approve and post"}</Button>}
            {o?.can_release && poll.status === "pending" && !o.mine && !declining && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDeclining(true)} data-testid="button-poll-decline">Send back with a note</Button>}
            {o?.can_edit && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onEdit} data-testid="button-poll-edit">Edit</Button>}
            {o?.can_close && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void run(() => closePoll(opts, poll.id), "Poll closed. Results stay visible.")} data-testid="button-poll-close">Close poll</Button>}
            {o?.can_delete && (sureDelete
              ? <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => void run(() => deletePoll(opts, poll.id), "Poll deleted.")} data-testid="button-poll-delete-confirm">Tap again to delete{poll.respondents ? " (and its answers)" : ""}</Button>
              : <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSureDelete(true)}>Delete</Button>)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Organizers → Polls. `start` opens straight into paste / new (from the treasurer's sign-in prompt). */
export function OrgPollsTab({ opts, start, onStartUsed }: { opts: Opts; start?: "paste" | "new" | null; onStartUsed?: () => void }) {
  const { toast } = useToast();
  const [data, setData] = useState<OrgPolls | null>(null);
  const [mode, setMode] = useState<{ start: "paste" | "new" | "edit"; poll?: Poll } | null>(start ? { start } : null);
  useEffect(() => { if (start) onStartUsed?.(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const load = (msg?: string) => {
    if (msg) toast({ title: msg });
    fetchOrgPolls(opts).then(setData).catch((e) => { setData({ is_approver: false, approvers: [], pending: 0, polls: [] }); toast({ title: "Couldn't load polls", description: String(e), variant: "destructive" }); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(), [opts.accessToken]);
  if (!data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  if (mode) return <PollBuilder opts={opts} start={mode.start} poll={mode.poll} isApprover={data.is_approver && (!mode.poll || !!mode.poll.org?.mine)} onCancel={() => setMode(null)} onDone={(m) => { setMode(null); load(m); }} />;
  return (
    <div className="space-y-3" data-testid="org-polls">
      <p className="text-xs text-muted-foreground">
        Post a quick poll or survey for classmates. Any organizer can draft one; {data.approvers.length ? data.approvers.join(", ") : "an approver"} approve{data.approvers.length === 1 ? "s" : ""} it before it goes live.
        Signed-in classmates vote and see the totals; organizers also see who answered what.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setMode({ start: "paste" })} data-testid="button-poll-paste"><ClipboardPaste className="mr-1 h-4 w-4" />I have a survey: paste it</Button>
        <Button size="sm" variant="outline" onClick={() => setMode({ start: "new" })} data-testid="button-poll-new"><Plus className="mr-1 h-4 w-4" />Build a new poll</Button>
      </div>
      {data.polls.length === 0 ? <p className="text-sm text-muted-foreground">No polls yet.</p>
        : data.polls.map((p) => <OrgPollCard key={p.id} poll={p} data={data} opts={opts} onEdit={() => setMode({ start: "edit", poll: p })} reload={load} />)}
    </div>
  );
}

/** For organizers with release authority: a poll is waiting for their approval. */
export function PollApprovalNotice({ opts, enabled, onReview }: { opts: Opts; enabled: boolean; onReview: () => void }) {
  const [n, setN] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem("poll-approval-nag") === "1"; } catch { return false; } });
  useEffect(() => {
    if (!enabled) return;
    fetchOrgPolls(opts).then((d) => setN(d.is_approver ? d.pending : 0)).catch(() => setN(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || hidden || n === 0) return null;
  const hide = () => { setHidden(true); try { sessionStorage.setItem("poll-approval-nag", "1"); } catch { /* ignore */ } };
  return (
    <div className="fixed inset-x-3 bottom-36 z-40 mx-auto max-w-md rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg dark:bg-amber-950/80 dark:text-amber-50" data-testid="poll-approval-notice">
      <p className="font-semibold">{n} class poll{n === 1 ? " is" : "s are"} waiting for your approval</p>
      <p>Approve it to post it on the site, or send it back with a note.</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={() => { hide(); onReview(); }} data-testid="button-poll-approval-review">Review</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={hide}>Later</Button>
      </div>
    </div>
  );
}
