import { useEffect, useState } from "react";
import { Camera, CheckCircle2, ChevronRight, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { usePhotoShoot } from "@/components/photo-shoot";
import { fetchPhotoMedia, fetchPhotoOverview, photoAskLater, type PhotoMedia, savePhotoAnswer, type PhotoAnswer, type PhotoOverview } from "@/lib/photo-shoot";

type Opts = { stub: boolean; accessToken: string | null };

const CHOICES: { value: PhotoAnswer; label: string }[] = [
  { value: "yes", label: "Yes, I plan to be there" },
  { value: "difficult", label: "I'd like to, but the time is difficult for me" },
  { value: "no", label: "I can't make it" },
];

/** One line in the "next up" list after the class photo question. */
export interface TodoItem { key: string; label: string; detail?: string; onGo: () => void }

/**
 * First thing a classmate sees after signing in (owner, 2026-12-21): the preview photo and clip to break the ice, the class photo
 * question, then what's left for them to do. `onAnswered(answer)` after saving; `onClose(true)` when they saw the to-do list.
 */
export function PhotoShootAsk({ open, opts, todos, onAnswered, onClose, onDetails, startAtTodos = false, beforeTodos }: { open: boolean; opts: Opts; todos: TodoItem[];
  /** Reopened straight on the to-do list, after the Missing Photos page. */
  startAtTodos?: boolean;
  /** Something to show between the question and the list (the Missing Photos page); it reopens this with `startAtTodos`. */
  beforeTodos?: () => void; onAnswered: (answer?: PhotoAnswer) => void; onClose: (sawTodos: boolean) => void; onDetails: () => void }) {
  const { toast } = useToast();
  const { details: d } = usePhotoShoot();
  const [answer, setAnswer] = useState<PhotoAnswer | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"photo" | "todo">("photo");
  const [media, setMedia] = useState<PhotoMedia>({});
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!open) return;
    setStep(startAtTodos ? "todo" : "photo"); setPlaying(false);
    if (startAtTodos) return;
    fetchPhotoMedia(opts).then(setMedia).catch(() => setMedia({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opts.accessToken]);
  const next = () => { if (beforeTodos) { setPlaying(false); beforeTodos(); } else if (todos.length) { setPlaying(false); setStep("todo"); } else onClose(false); };
  const later = () => { onAnswered(); void photoAskLater(opts).catch(() => { /* asks again next time */ }); next(); };
  const save = async () => {
    if (!answer) return;
    setBusy(true);
    try {
      await savePhotoAnswer(opts, answer, answer === "yes" ? "" : note);
      toast({ title: answer === "yes" ? "Great, see you there! It's on your planner." : "Thanks for letting us know." });
      onAnswered(answer);
      next();
    } catch (e) {
      toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open && !!d} onOpenChange={(v) => {
      if (v || busy) return;
      if (step === "todo") { onClose(true); return; }
      onAnswered(); void photoAskLater(opts).catch(() => { /* asks again next time */ }); onClose(false);
    }}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto p-4 sm:p-6" data-testid="dialog-photo-ask">
        {step === "todo" ? (
          <div className="space-y-3" data-testid="signin-todo">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-primary" /> While you&rsquo;re here</DialogTitle>
              <DialogDescription>A few things for you. Start with any one, or come back any time.</DialogDescription>
            </DialogHeader>
            <ul className="space-y-2">
              {todos.map((t) => (
                <li key={t.key}>
                  <button type="button" onClick={() => { onClose(true); t.onGo(); }} data-testid={`todo-${t.key}`}
                    className={cn("flex w-full items-center gap-2 rounded-md border p-3 text-left text-sm hover:bg-muted/60", t.key === "memorial" && "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100")}>
                    <span className="flex-1"><span className="block font-medium">{t.label}</span>{t.detail && <span className="block text-xs text-muted-foreground">{t.detail}</span>}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end"><Button variant="outline" size="sm" onClick={() => onClose(true)} data-testid="todo-close">Not now</Button></div>
          </div>
        ) : (<>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Camera className="h-5 w-5 text-primary" /> Class photo: will you be there?</DialogTitle>
          <DialogDescription>{d ? `${d.day_label}, ${d.time_label}, ${d.place}, then on to the Dinner/Dance.` : "Before the Dinner/Dance."}</DialogDescription>
        </DialogHeader>
        {(media.photo || media.clip) && (
          <figure className="space-y-1" data-testid="photo-ask-media">
            {playing && media.clip
              ? <video className="mx-auto max-h-[45vh] rounded-md bg-black" controls autoPlay playsInline poster={media.poster} src={media.clip} aria-label="It's gonna be epic: a 14-second joke clip" data-testid="photo-ask-video" />
              : media.photo && <img src={media.photo} alt="Joke preview of the class photo: classmates' faces, from 1987 to recent years, on people sitting together" className="w-full rounded-md border" />}
            <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>What to expect, more or less. Computer-made: help us replace it with the real one!</span>
              {media.clip && <Button type="button" variant="secondary" size="sm" className="h-8 gap-1" onClick={() => setPlaying((p) => !p)} data-testid="photo-ask-play">{playing ? "Back to the photo" : <><Play className="h-3.5 w-3.5" /> Play the 14-second clip</>}</Button>}
            </figcaption>
          </figure>
        )}
        <div className="space-y-2" role="radiogroup" aria-label="Will you be at the class photo?">
          {CHOICES.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={answer === c.value} onClick={() => setAnswer(c.value)} data-testid={`photo-ask-${c.value}`}
              className={cn("w-full rounded-md border p-3 text-left text-sm font-medium", answer === c.value ? "border-primary bg-primary/10" : "hover:bg-muted/60")}>{c.label}</button>
          ))}
        </div>
        {(answer === "difficult" || answer === "no") && (
          <label className="block space-y-1 text-sm">
            <span>Anything you&rsquo;d like the organizers to know? (optional)</span>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} data-testid="photo-ask-note" />
          </label>
        )}
        <p className="text-xs text-muted-foreground" data-testid="photo-ask-privacy">
          {answer === "difficult" || answer === "no"
            ? "Only Ralph, John and Frank see this answer and your note."
            : "A yes shows your name in the events list, like the Napoli lunch. Any other answer goes only to Ralph, John and Frank."}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" className="mr-auto" onClick={onDetails} data-testid="photo-ask-details">Map, and what to expect</Button>
          <Button variant="outline" size="sm" onClick={later} disabled={busy} data-testid="photo-ask-later">Later</Button>
          <Button size="sm" onClick={() => void save()} disabled={!answer || busy} data-testid="photo-ask-save">Save</Button>
        </div>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

const GROUPS: { key: PhotoAnswer; title: string }[] = [
  { key: "difficult", title: "Would like to, but the time is difficult" },
  { key: "no", title: "Can't make it" },
  { key: "yes", title: "Plan to be there" },
];

/** Organizers → Leads & roles, top level only (Ralph, John, Frank); the database refuses anyone else. */
export function PhotoShootOverviewPanel({ opts }: { opts: Opts }) {
  const { details: d } = usePhotoShoot();
  const [data, setData] = useState<PhotoOverview | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { fetchPhotoOverview(opts).then(setData).catch(() => setFailed(true)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [opts.accessToken]);
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="photo-overview">
      <h3 className="text-sm font-semibold">Class photo{d ? `, ${d.day_label}, ${d.time_label}` : ""}</h3>
      {failed ? <p className="text-xs text-muted-foreground">Couldn&rsquo;t load the answers. Close and reopen this window to try again.</p>
        : !data ? <p className="text-xs text-muted-foreground">Loading answers…</p> : (
        <>
          <p className="text-sm"><strong>{data.yes}</strong> yes · <strong>{data.difficult}</strong> time is difficult · <strong>{data.no}</strong> can&rsquo;t make it</p>
          <p className="text-xs text-muted-foreground">Only Ralph, John and Frank see this. Classmates were told so; please don&rsquo;t pass on names or notes.</p>
          {GROUPS.map((g) => {
            const list = data.answers.filter((a) => a.answer === g.key);
            if (!list.length) return null;
            return (
              <div key={g.key} className="text-sm">
                <p className="text-xs font-semibold text-muted-foreground">{g.title}</p>
                {g.key === "yes" ? <p>{list.map((a) => a.name).join(", ")}</p>
                  : <ul>{list.map((a, i) => <li key={`${a.name}-${i}`}><span className="font-medium">{a.name}</span>{a.note ? `: ${a.note}` : ""}</li>)}</ul>}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

const SEEN_KEY = "bhs87-photo-difficult-seen";

/** Quiet heads-up for Ralph, John and Frank when more people say the time is difficult (or can't come). */
export function PhotoShootOrgNotice({ opts, enabled, onReview }: { opts: Opts; enabled: boolean; onReview: () => void }) {
  const [o, setO] = useState<PhotoOverview | null>(null);
  useEffect(() => {
    if (!enabled) { setO(null); return; }
    fetchPhotoOverview(opts).then((d) => {
      let seen = 0;
      try { seen = Number(window.localStorage.getItem(SEEN_KEY)) || 0; } catch { /* storage blocked */ }
      setO(d.difficult + d.no > seen ? d : null);
    }).catch(() => setO(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.accessToken]);
  if (!enabled || !o) return null;
  const close = () => { try { window.localStorage.setItem(SEEN_KEY, String(o.difficult + o.no)); } catch { /* storage blocked */ } setO(null); };
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-xl border bg-card p-3 text-sm shadow-lg" data-testid="photo-org-notice">
      <p className="font-semibold">Class photo answers</p>
      <p>{o.yes} yes, {o.difficult} say the time is difficult, {o.no} can&rsquo;t make it. Only you, and the other two of Ralph, John and Frank, can see who.</p>
      <div className="mt-2 flex gap-1.5">
        <Button size="sm" className="h-7 text-xs" onClick={() => { close(); onReview(); }}>See answers</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={close}>Close</Button>
      </div>
    </div>
  );
}
