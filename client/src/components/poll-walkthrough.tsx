import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PollBuilder, ShareBox, closesFromDate } from "@/components/polls";
import { FeedbackForm } from "@/components/organizer-prompts";
import { KIND_LABEL, draftProblems, fetchOrgPolls, releasePoll, savePoll, type DraftQuestion, type Poll, type PollDraft, type PollKind } from "@/lib/polls";
import { answerPrompt, type OrgPrompt } from "@/lib/organizer-prompts";

type Opts = { stub: boolean; accessToken: string | null };

/** Which open sign-in questions belong to the guided flow (poll → photos → anything more). */
export function walkthroughKeys(qs: OrgPrompt[]): { poll?: OrgPrompt; photos?: OrgPrompt; ideas?: OrgPrompt } {
  return {
    poll: qs.find((q) => q.key.startsWith("poll-offer")),
    photos: qs.find((q) => q.key.startsWith("review-missing-photos")),
    ideas: qs.find((q) => q.form === "feedback"),
  };
}

// ---------------------------------------------------------------- step-by-step poll builder
type WStep = { kind: "about" } | { kind: "question"; i: number } | { kind: "close" } | { kind: "review" };
const blank = (): DraftQuestion => ({ prompt: "", kind: "single", options: [] });

export function GuidedPollWizard({ opts, isApprover, onDone, onBack }: { opts: Opts; isApprover: boolean; onDone: (p: Poll, posted: boolean) => void; onBack: () => void }) {
  const { toast } = useToast();
  const [step, setStep] = useState<WStep>({ kind: "about" });
  const [d, setD] = useState<PollDraft>({ title: "", intro: "", questions: [blank()] });
  const [optText, setOptText] = useState<string[]>([""]);
  const [closes, setCloses] = useState("");
  const [show, setShow] = useState(true);
  const [busy, setBusy] = useState(false);
  const draft: PollDraft = { ...d, questions: d.questions.map((q, i) => ({ ...q, options: (optText[i] ?? "").split("\n").map((x) => x.trim()).filter(Boolean) })) };
  const setQ = (i: number, q: Partial<DraftQuestion>) => setD((x) => ({ ...x, questions: x.questions.map((y, j) => (j === i ? { ...y, ...q } : y)) }));
  const qOk = (i: number) => {
    const q = draft.questions[i];
    return !!q && q.prompt.trim().length > 0 && (q.kind === "text" || (q.options.length >= 2 && q.options.length <= 12));
  };
  const total = d.questions.length;
  const save = async (mode: "post" | "submit" | "draft") => {
    setBusy(true);
    try {
      const saved = await savePoll(opts, null, draft, closesFromDate(closes), show, null, mode === "submit");
      if (mode === "post") await releasePoll(opts, saved.id);
      onDone(saved, mode === "post");
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const nav = (back: () => void, next: (() => void) | null, nextLabel = "Next", nextOk = true) => (
    <div className="flex justify-between gap-2 pt-1">
      <Button variant="ghost" onClick={back}>Back</Button>
      {next && <Button disabled={!nextOk} onClick={next} data-testid="button-wizard-next">{nextLabel}</Button>}
    </div>
  );

  if (step.kind === "about") return (
    <div className="space-y-3" data-testid="wizard-about">
      <p className="text-sm font-medium">Step 1. What&rsquo;s the poll about?</p>
      <p className="text-xs text-muted-foreground">Give it a short title classmates will recognize, like &ldquo;Friday daytime in Orlando&rdquo; or &ldquo;Shirt color for July&rdquo;.</p>
      <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Poll title" maxLength={120} data-testid="wizard-title" />
      <Textarea value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} placeholder="A sentence of background (optional)" maxLength={1000} rows={2} className="text-sm" />
      {nav(onBack, () => setStep({ kind: "question", i: 0 }), "Next: first question", d.title.trim().length >= 3)}
    </div>
  );

  if (step.kind === "question") {
    const i = step.i;
    const q = d.questions[i];
    return (
      <div className="space-y-3" data-testid={`wizard-question-${i}`}>
        <p className="text-sm font-medium">Step 2. Question {i + 1}{total > 1 ? ` of ${total}` : ""}</p>
        <label className="block space-y-1 text-xs text-muted-foreground">What do you want to ask?
          <Input value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} placeholder="e.g. What should we do Friday daytime?" maxLength={300} className="text-sm" data-testid="wizard-prompt" />
        </label>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">How should classmates answer?</p>
          <div className="flex flex-wrap gap-2">
            {(["single", "multi", "text"] as PollKind[]).map((k) => (
              <button key={k} type="button" onClick={() => setQ(i, { kind: k })}
                className={cn("rounded-md border px-3 py-1.5 text-xs", q.kind === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")} data-testid={`wizard-kind-${k}`}>
                {k === "single" ? "Pick one choice" : k === "multi" ? "Pick as many as they like" : "Write their own answer"}
              </button>
            ))}
          </div>
        </div>
        {q.kind !== "text" && (
          <label className="block space-y-1 text-xs text-muted-foreground">The choices, one per line (2 to 12)
            <Textarea value={optText[i] ?? ""} onChange={(e) => setOptText((x) => x.map((y, j) => (j === i ? e.target.value : y)))} rows={4} className="text-sm" placeholder={"Kennedy Space Center\nDisney Springs\nPool day"} data-testid="wizard-options" />
          </label>
        )}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <Button variant="ghost" onClick={() => setStep(i === 0 ? { kind: "about" } : { kind: "question", i: i - 1 })}>Back</Button>
          <div className="flex flex-wrap gap-2">
            {i > 0 && i === total - 1 && <Button variant="ghost" onClick={() => { setD((x) => ({ ...x, questions: x.questions.slice(0, -1) })); setOptText((x) => x.slice(0, -1)); setStep({ kind: "question", i: i - 1 }); }}>Remove this question</Button>}
            {i < total - 1 ? (
              <Button disabled={!qOk(i)} onClick={() => setStep({ kind: "question", i: i + 1 })}>Next question</Button>
            ) : (
              <>
                <Button variant="outline" disabled={!qOk(i) || total >= 15} onClick={() => { setD((x) => ({ ...x, questions: [...x.questions, blank()] })); setOptText((x) => [...x, ""]); setStep({ kind: "question", i: i + 1 }); }} data-testid="wizard-add">Add another question</Button>
                <Button disabled={!qOk(i)} onClick={() => setStep({ kind: "close" })} data-testid="wizard-done-questions">That&rsquo;s all my questions</Button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (step.kind === "close") return (
    <div className="space-y-3" data-testid="wizard-close">
      <p className="text-sm font-medium">Step 3. When should it close?</p>
      <p className="text-xs text-muted-foreground">Pick a date, or leave it empty and close it yourself whenever you like (Organizers &rarr; Polls).</p>
      <Input type="date" value={closes} onChange={(e) => setCloses(e.target.value)} className="max-w-xs text-sm" />
      <label className="flex items-center gap-2 text-sm"><Switch checked={show} onCheckedChange={setShow} />Also show it on the home page</label>
      {nav(() => setStep({ kind: "question", i: total - 1 }), () => setStep({ kind: "review" }), "Next: review", !draftProblems(draft, closesFromDate(closes)).some((p) => p.includes("closing")))}
    </div>
  );

  const problems = draftProblems(draft, closesFromDate(closes));
  return (
    <div className="space-y-3" data-testid="wizard-review">
      <p className="text-sm font-medium">Step 4. Look it over</p>
      <div className="rounded-md border p-3 text-sm">
        <p className="font-semibold">{draft.title}</p>
        {draft.intro && <p className="text-muted-foreground">{draft.intro}</p>}
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {draft.questions.map((q, i) => (
            <li key={i}>
              <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => setStep({ kind: "question", i })}>{q.prompt}</button>
              <span className="text-xs text-muted-foreground"> ({KIND_LABEL[q.kind]}{q.options.length ? `: ${q.options.join(" / ")}` : ""})</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">{closes ? `Closes ${closes}` : "No closing date"} &middot; {show ? "shown on the home page" : "not on the home page"}. Tap a question to change it.</p>
      </div>
      {problems.length > 0 && <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={() => setStep({ kind: "close" })}>Back</Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy || problems.length > 0} onClick={() => void save("draft")} data-testid="wizard-save-draft">Save as a draft</Button>
          {isApprover
            ? <Button disabled={busy || problems.length > 0} onClick={() => void save("post")} data-testid="wizard-post">Post it now</Button>
            : <Button disabled={busy || problems.length > 0} onClick={() => void save("submit")} data-testid="wizard-submit">Send for approval</Button>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the whole sign-in walkthrough
type Phase = "ask" | "paste" | "guided" | "posted" | "photos" | "ideas";

/**
 * Sign-in walkthrough for the treasurer (owner 2026-12-08):
 * 1) Already have a survey? paste it : build one together step by step.  2) Photos question.  3) "Anything more?" ideas.
 * Every step can be skipped; unanswered ones come back next sign-in and always sit in Organizers → My prompts.
 */
export function PollWalkthrough({ opts, poll, photos, ideas, onFinish, onAction }: {
  opts: Opts; poll: OrgPrompt; photos?: OrgPrompt; ideas?: OrgPrompt; onFinish: () => void; onAction?: (kind: string) => void;
}) {
  const { toast } = useToast();
  const [phase, setPhase] = useState<Phase>("ask");
  const [isApprover, setIsApprover] = useState(false);
  const [made, setMade] = useState<{ poll: Poll; posted: boolean } | null>(null);
  const [pick, setPick] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => { fetchOrgPolls(opts).then((d) => setIsApprover(d.is_approver)).catch(() => setIsApprover(false)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const next = (from: Phase) => {
    if (from === "ask" || from === "posted") { if (photos) setPhase("photos"); else if (ideas) setPhase("ideas"); else onFinish(); }
    else if (from === "photos") { if (ideas) setPhase("ideas"); else onFinish(); }
    else onFinish();
  };
  const noPoll = async () => {
    try { await answerPrompt(opts, poll.key, poll.options[0] ?? "No poll for now", null); } catch { /* still move on */ }
    next("ask");
  };
  const savePhotos = async () => {
    if (!photos) return;
    try { await answerPrompt(opts, photos.key, pick, note || null); toast({ title: "Thanks! Your answer was saved." }); next("photos"); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
  };
  const stepNo = { ask: 1, paste: 1, guided: 1, posted: 1, photos: 2, ideas: 3 }[phase];
  const steps = 1 + (photos ? 1 : 0) + (ideas ? 1 : 0);
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onFinish(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-poll-walkthrough">
        <DialogHeader>
          <DialogTitle>{phase === "photos" ? "Classmate photos" : phase === "ideas" ? "Anything more?" : "Post a class poll or survey"}</DialogTitle>
          <DialogDescription>{steps > 1 ? `Part ${Math.min(stepNo, steps)} of ${steps} · ` : ""}Skip anything you like: it stays in Organizers &rarr; My prompts for later.</DialogDescription>
        </DialogHeader>

        {phase === "ask" && (
          <div className="space-y-3" data-testid="walkthrough-ask">
            {poll.intro && <p className="text-sm text-muted-foreground">{poll.intro}</p>}
            <p className="font-medium">{poll.question}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => setPhase("paste")} className="rounded-lg border p-3 text-left hover:bg-muted" data-testid="walkthrough-have-survey">
                <span className="block font-semibold">Yes, I have one</span><span className="text-xs text-muted-foreground">Paste it and we&rsquo;ll turn it into a poll you can check before posting.</span>
              </button>
              <button type="button" onClick={() => setPhase("guided")} className="rounded-lg border p-3 text-left hover:bg-muted" data-testid="walkthrough-build-with-me">
                <span className="block font-semibold">No, build one with me</span><span className="text-xs text-muted-foreground">No problem: we&rsquo;ll walk you through it one question at a time. Takes a few minutes.</span>
              </button>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => next("ask")} data-testid="walkthrough-not-now">Not now</Button>
              <Button variant="outline" onClick={() => void noPoll()} data-testid="walkthrough-no-poll">No poll for now, don&rsquo;t ask again</Button>
            </div>
          </div>
        )}

        {phase === "paste" && (
          <PollBuilder opts={opts} start="paste" isApprover={isApprover} onCancel={() => setPhase("ask")}
            onDone={(_m, saved, posted) => { if (saved) { setMade({ poll: saved, posted: !!posted }); setPhase("posted"); } else next("posted"); }} />
        )}

        {phase === "guided" && (
          <GuidedPollWizard opts={opts} isApprover={isApprover} onBack={() => setPhase("ask")} onDone={(p, posted) => { setMade({ poll: p, posted }); setPhase("posted"); }} />
        )}

        {phase === "posted" && made && (
          <div className="space-y-3" data-testid="walkthrough-posted">
            <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100">
              {made.posted ? "Posted! Classmates can vote now when they sign in." : made.poll.status === "pending" ? "Sent for approval. It goes live once it's approved." : "Saved as a draft. Finish it any time in Organizers → Polls."}
            </p>
            {made.posted && <ShareBox poll={made.poll} />}
            <div className="flex justify-end"><Button onClick={() => next("posted")} data-testid="walkthrough-next">{photos || ideas ? "Next" : "Done"}</Button></div>
          </div>
        )}

        {phase === "photos" && photos && (
          <div className="space-y-3" data-testid="walkthrough-photos">
            {photos.intro && <p className="text-sm text-muted-foreground">{photos.intro}</p>}
            <p className="font-medium">{photos.question}</p>
            <div className="flex flex-wrap gap-2">
              {(photos.actions ?? []).map((a) => a.kind === "missing-photos"
                ? <Button key={a.kind} size="sm" variant="outline" className="h-8 text-xs" asChild><a href="/missing-photos" target="_blank" rel="noopener noreferrer">{a.label}</a></Button>
                : <Button key={a.kind} size="sm" variant="outline" className="h-8 text-xs" onClick={() => { onFinish(); onAction?.(a.kind); }}>{a.label}</Button>)}
            </div>
            <div className="space-y-2" role="radiogroup">
              {photos.options.map((o) => (
                <label key={o} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted">
                  <input type="radio" name="wt-photos" className="mt-1" checked={pick === o} onChange={() => setPick(o)} /><span>{o}</span>
                </label>
              ))}
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add? (optional)" maxLength={500} className="text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => next("photos")} data-testid="walkthrough-photos-skip">Ask me later</Button>
              <Button disabled={!pick} onClick={() => void savePhotos()} data-testid="walkthrough-photos-save">Save and continue</Button>
            </div>
          </div>
        )}

        {phase === "ideas" && ideas && (
          <div className="space-y-3" data-testid="walkthrough-ideas">
            {ideas.intro && <p className="text-sm text-muted-foreground">{ideas.intro}</p>}
            <p className="font-medium">{ideas.question}</p>
            <FeedbackForm opts={opts} promptKey={ideas.key} onLater={onFinish} onDone={onFinish} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
