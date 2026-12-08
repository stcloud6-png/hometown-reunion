import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  FEEDBACK_STATUS, answerPrompt, fetchAllPrompts, fetchMyFeedback, reopenPrompt, sendFeedback,
  type OrgFeedback, type OrgPrompt,
} from "@/lib/organizer-prompts";

type Opts = { stub: boolean; accessToken: string | null };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** "What would you like on the site / what would help you?" Used in the sign-in prompt and in My prompts. */
export function FeedbackForm({ opts, promptKey, onDone, onLater }: { opts: Opts; promptKey?: string | null; onDone?: (list: OrgFeedback[]) => void; onLater?: () => void }) {
  const { toast } = useToast();
  const [wish, setWish] = useState("");
  const [helps, setHelps] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (nothing: boolean) => {
    setBusy(true);
    try {
      const list = await sendFeedback(opts, nothing ? "" : wish, nothing ? "" : helps, promptKey ?? null);
      toast({ title: nothing ? "Got it. You can send ideas any time from Organizers → My prompts." : "Thank you! Your ideas were saved; we'll review them and get back to you." });
      setWish(""); setHelps(""); onDone?.(list);
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const has = !!(wish.trim() || helps.trim());
  return (
    <div className="space-y-2" data-testid="feedback-form">
      <label className="block space-y-1 text-xs font-medium text-muted-foreground">Anything you&rsquo;d like to see on the site, or a feature you&rsquo;d like built?
        <Textarea value={wish} onChange={(e) => setWish(e.target.value)} rows={3} maxLength={4000} className="text-sm" placeholder="e.g. a list of who still owes for July, a photo wall, a way to message everyone…" data-testid="input-feedback-wish" />
      </label>
      <label className="block space-y-1 text-xs font-medium text-muted-foreground">Is there anything else that would help you?
        <Textarea value={helps} onChange={(e) => setHelps(e.target.value)} rows={2} maxLength={4000} className="text-sm" data-testid="input-feedback-helps" />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        {onLater && <Button variant="ghost" onClick={onLater}>Ask me later</Button>}
        {promptKey && <Button variant="outline" disabled={busy} onClick={() => void send(true)} data-testid="button-feedback-nothing">Nothing right now</Button>}
        <Button disabled={busy || !has} onClick={() => void send(false)} data-testid="button-feedback-send">Send my ideas</Button>
      </div>
    </div>
  );
}

function PromptCard({ p, opts, onAction, reload }: { p: OrgPrompt; opts: Opts; onAction?: (kind: string) => void; reload: (msg?: string) => void }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState(p.answer ?? "");
  const [note, setNote] = useState(p.input_label ? p.note ?? "" : "");
  const run = async (f: () => Promise<void>, msg: string) => {
    try { await f(); setEditing(false); reload(msg); } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
  };
  const open = !p.answer;
  return (
    <div className={cn("space-y-2 rounded-lg border p-3", open && "border-amber-400")} data-testid={`prompt-${p.key}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-medium">{p.question}</p>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px]", open ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-muted text-muted-foreground")}>
          {open ? "Not answered yet" : `Answered ${p.answered_at ? day(p.answered_at) : ""}`}
        </span>
      </div>
      {p.intro && <p className="text-xs text-muted-foreground">{p.intro}</p>}
      {!open && <p className="text-xs">Your answer: <span className="font-medium">{p.answer}</span>{p.note ? ` · ${p.note}` : ""}</p>}
      {p.actions && p.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">{p.actions.map((a) => <Button key={a.kind} size="sm" variant="outline" className="h-7 text-xs" onClick={() => onAction?.(a.kind)} data-testid={`prompt-action-${a.kind}`}>{a.label}</Button>)}</div>
      )}
      {p.form === "feedback" ? (
        open && <FeedbackForm opts={opts} promptKey={p.key} onDone={() => reload()} />
      ) : editing ? (
        <div className="space-y-2">
          {p.input_label ? (
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={p.input_label} maxLength={160} className="text-sm" />
          ) : (
            <>
              {p.options.map((o) => (
                <label key={o} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted">
                  <input type="radio" name={`p-${p.key}`} className="mt-1" checked={pick === o} onChange={() => setPick(o)} /><span>{o}</span>
                </label>
              ))}
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add? (optional)" maxLength={500} className="text-sm" />
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" className="h-7 text-xs" disabled={p.input_label ? note.trim().length < 2 : !p.options.includes(pick)}
              onClick={() => void run(() => answerPrompt(opts, p.key, p.input_label ? "Location set" : pick, note || null), "Saved.")} data-testid="button-prompt-save">Save answer</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {p.options.length > 0 || p.input_label ? (
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(true)} data-testid="button-prompt-answer">{open ? "Answer now" : "Change my answer"}</Button>
          ) : null}
        </div>
      )}
      {!open && (
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void run(() => reopenPrompt(opts, p.key), "We'll ask you again next time you sign in.")} data-testid="button-prompt-reopen">Ask me again at sign-in</Button>
      )}
    </div>
  );
}

/** Organizers → My prompts: everything the site has asked you, so nothing skipped is lost. */
export function MyPromptsTab({ opts, onAction }: { opts: Opts; onAction?: (kind: string) => void }) {
  const { toast } = useToast();
  const [prompts, setPrompts] = useState<OrgPrompt[] | null>(null);
  const [ideas, setIdeas] = useState<OrgFeedback[]>([]);
  const load = (msg?: string) => {
    if (msg) toast({ title: msg });
    fetchAllPrompts(opts).then(setPrompts).catch(() => setPrompts([]));
    fetchMyFeedback(opts).then(setIdeas).catch(() => setIdeas([]));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(), [opts.accessToken]);
  if (!prompts) return <p className="text-xs text-muted-foreground">Loading…</p>;
  const hasFeedbackPrompt = prompts.some((p) => p.form === "feedback" && !p.answer);
  return (
    <div className="space-y-3" data-testid="my-prompts">
      <p className="text-xs text-muted-foreground">Everything the site has asked you at sign-in. Skipped one, or changed your mind? Act on it or change your answer here any time.</p>
      {prompts.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has been asked yet.</p> : prompts.map((p) => <PromptCard key={p.key} p={p} opts={opts} onAction={onAction} reload={load} />)}
      {!hasFeedbackPrompt && (
        <div className="space-y-2 rounded-lg border p-3" data-testid="ideas-box">
          <p className="text-sm font-medium">Ideas for the site</p>
          <FeedbackForm opts={opts} onDone={setIdeas} />
        </div>
      )}
      {ideas.length > 0 && (
        <div className="space-y-1" data-testid="ideas-sent">
          <p className="text-xs font-medium">Ideas you&rsquo;ve sent</p>
          {ideas.map((f) => (
            <div key={f.id} className="rounded-md bg-muted/50 p-2 text-xs">
              <p className="text-muted-foreground">{day(f.created_at)} · {FEEDBACK_STATUS[f.status] ?? f.status}</p>
              {f.wish && <p>{f.wish}</p>}
              {f.helps && <p className="italic">{f.helps}</p>}
              {f.review_note && <p className="mt-1 text-emerald-800 dark:text-emerald-300">Reply: {f.review_note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
