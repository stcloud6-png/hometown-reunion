import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  JUL_SLOTS, EMPTY_PLAN, addJulPill, confirmDinner, dinnerLine, dinnerTotal, fetchDinnerReview, fetchJulPlan, fetchJulSummary,
  pillsFor, saveJulPlan, togglePill, treasurerName, type DinnerReviewRow, type DinnerStatus, type JulAnswer, type JulPlan, type JulSlot, type JulSummary,
} from "@/lib/july-plan";
import { fetchEventDetails, locationLine, type EventDetails } from "@/lib/event-details";

const ANSWERS: { v: JulAnswer; label: string }[] = [
  { v: "in", label: "I'm in" },
  { v: "maybe", label: "Maybe" },
  { v: "no", label: "Not for me" },
];
const DINNER: { v: DinnerStatus; label: string }[] = [
  { v: "planning", label: "Planning to pay" },
  { v: "paid", label: "I've paid" },
];

function Chip({ on, onClick, children, testId, tone = "primary" }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string; tone?: "primary" | "yellow" }) {
  const onCls = tone === "yellow" ? "border-amber-400 bg-amber-300 text-amber-950" : "border-primary bg-primary text-primary-foreground";
  return (
    <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? onCls : "bg-background hover:bg-muted"}`}>
      {children}
    </button>
  );
}

/**
 * "Plan July": the Orlando 40th (Jul 14–18, 2027) class planner. Opens from
 * bhs87.com/#/?tab=july (optionally &slot=<key>), linked from each yellow line on /orlando-2027.
 */
export function JulyPlannerDialog({ open, onOpenChange, stub, accessToken, canEdit, focusSlot, onSignIn, onHowToPay, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; stub: boolean; accessToken: string | null; canEdit: boolean;
  focusSlot?: JulSlot | null; onSignIn: () => void; onHowToPay: () => void; onSaved?: (p: JulPlan) => void;
}) {
  const opts = { stub, accessToken };
  const [summary, setSummary] = useState<JulSummary | null>(null);
  const [plan, setPlan] = useState<JulPlan>(EMPTY_PLAN);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "saving" | "saved" | "error">("idle");
  const [ideaFor, setIdeaFor] = useState<JulSlot | null>(null);
  const [idea, setIdea] = useState("");
  const [review, setReview] = useState<DinnerReviewRow[] | null>(null);
  const [details, setDetails] = useState<EventDetails | null>(null);
  const refs = useRef<Partial<Record<JulSlot, HTMLElement | null>>>({});

  useEffect(() => {
    if (!open) return;
    setState("loading");
    const jobs: Promise<unknown>[] = [fetchJulSummary(opts).then(setSummary)];
    if (canEdit) jobs.push(fetchJulPlan(opts).then((p) => { setPlan(p); setDirty(false); if (p.treasurer) fetchDinnerReview(opts).then(setReview).catch(() => setReview(null)); }));
    if (canEdit && !stub) fetchEventDetails(accessToken).then(setDetails).catch(() => setDetails(null));
    Promise.all(jobs).then(() => setState("idle")).catch(() => setState("error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canEdit, stub, accessToken]);

  useEffect(() => {
    if (!open || !focusSlot || state === "loading") return;
    const t = window.setTimeout(() => refs.current[focusSlot]?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    return () => window.clearTimeout(t);
  }, [open, focusSlot, state]);

  const edit = (next: JulPlan) => { if (!canEdit) { onSignIn(); return; } setPlan(next); setDirty(true); setState("idle"); };

  async function save() {
    setState("saving");
    try {
      const p = await saveJulPlan(opts, plan);
      setPlan(p); setDirty(false); setState("saved"); onSaved?.(p);
      fetchJulSummary(opts).then(setSummary).catch(() => undefined);
    } catch { setState("error"); }
  }

  async function addIdea(slot: JulSlot) {
    const label = idea.trim();
    if (label.length < 2) return;
    try {
      const p = await addJulPill(opts, slot, label);
      const s = await fetchJulSummary(opts);
      setSummary(s);
      const cur = plan.pills[slot] ?? [];
      if (!cur.includes(String(p.id))) edit(togglePill(plan, slot, p.id));
      setIdea(""); setIdeaFor(null);
    } catch { setState("error"); }
  }

  async function setConfirmed(row: DinnerReviewRow, v: boolean) {
    await confirmDinner(opts, row.roster_id, v);
    setReview(await fetchDinnerReview(opts));
  }

  const total = dinnerTotal(plan.guests);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6 [&>*]:min-w-0" data-testid="dialog-july-planner">
        <DialogHeader>
          <DialogTitle>Plan July &middot; Orlando 40th, Jul 14&ndash;18, 2027</DialogTitle>
          <DialogDescription>
            Pick what you&rsquo;re up for and tap the ideas you like. Ideas with 4 or more classmates show for everyone. <a href="/orlando-2027" className="underline underline-offset-2">See the schedule</a>.
          </DialogDescription>
        </DialogHeader>

        {!canEdit && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="july-signin">
            You can look around, but <button type="button" className="font-semibold underline" onClick={onSignIn}>sign in with your class name</button> to pick your plans and suggest ideas.
          </div>
        )}

        {/* Class Special Night: the one paid event so far */}
        <section className="rounded-lg border-2 border-primary/70 p-3" data-testid="july-dinner">
          <p className="font-semibold">Class Special Night &middot; Fri, Jul 16, {details?.["jul2027-night"]?.time?.replace(/^From /, "from ") ?? "from 5:00 p.m."}</p>
          {canEdit && details && (
            <p className="text-sm" data-testid="july-locations">
              <span className="font-medium">Where:</span> {locationLine(details, "jul2027-night")}
              <span className="text-muted-foreground"> &middot; Hospitality Suite ({details["jul2027-suite"]?.time ?? "opens 4:00 p.m."}): </span>{locationLine(details, "jul2027-suite")}
            </p>
          )}
          <p className="text-sm text-muted-foreground">$40 per classmate &middot; $30 per guest, sent to {plan.treasurer_first ? `${plan.treasurer_first} (class organizer/treasurer)` : "the class organizer/treasurer"}. Separate from January&rsquo;s payment ($50 per person, $40 for a plus-one): paying one doesn&rsquo;t cover the other. Write &ldquo;July&rdquo; in the Zelle memo.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DINNER.map((d) => (
              <Chip key={d.v} on={plan.dinner_status === d.v} onClick={() => edit({ ...plan, dinner_status: d.v })} testId={`july-dinner-${d.v}`}>{d.label}</Chip>
            ))}
          </div>
          {plan.dinner_status && plan.dinner_status !== "not_attending" && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span>Guests:</span>
              <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => edit({ ...plan, guests: Math.max(0, plan.guests - 1) })} aria-label="One fewer guest">−</Button>
              <span className="w-5 text-center" data-testid="july-guests">{plan.guests}</span>
              <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => edit({ ...plan, guests: Math.min(6, plan.guests + 1) })} aria-label="One more guest">+</Button>
              <span className="font-medium" data-testid="july-total">Total ${total}</span>
            </div>
          )}
          {canEdit && <p className="mt-2 text-sm" data-testid="july-dinner-line">{dinnerLine(plan)}</p>}
          {plan.dinner_status !== "paid" && plan.dinner_status !== "not_attending" && (
            <p className="mt-1 text-sm">
              <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onHowToPay} data-testid="july-how-to-pay">How to pay</button>
              {" "}&middot; once you&rsquo;ve sent it, tap &ldquo;I&rsquo;ve paid&rdquo; and {treasurerName(plan)} will confirm.
            </p>
          )}
        </section>

        {/* Arriving early */}
        <section className="rounded-lg border p-3">
          <p className="font-semibold">Coming a few days early?</p>
          <p className="text-sm text-muted-foreground">Arrive before Wed, Jul 14 and let&rsquo;s do a few things around town.{summary ? ` ${summary.arrive_early} so far.` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chip tone="yellow" on={plan.arrive_early === true} onClick={() => edit({ ...plan, arrive_early: true })} testId="july-early-yes">Yes, early</Chip>
            <Chip tone="yellow" on={plan.arrive_early === false} onClick={() => edit({ ...plan, arrive_early: false })} testId="july-early-no">No, Wed or later</Chip>
          </div>
        </section>

        {JUL_SLOTS.map((s) => {
          const counts = summary?.slots[s.key];
          const pills = pillsFor(summary, s.key);
          const mine = plan.pills[s.key] ?? [];
          return (
            <section key={s.key} ref={(el) => { refs.current[s.key] = el; }} data-testid={`july-slot-${s.key}`}
              className={`rounded-lg border p-3 ${focusSlot === s.key ? "border-amber-400 ring-2 ring-amber-300" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold">{s.title} <span className="ml-1 whitespace-nowrap rounded bg-amber-300 px-1.5 py-0.5 align-[2px] text-[10px] font-bold uppercase text-amber-950">BHS &rsquo;87</span></p>
                <p className="text-xs text-muted-foreground">{s.day} &middot; {s.time}{counts ? ` · ${counts.in} in, ${counts.maybe} maybe` : ""}</p>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {ANSWERS.map((a) => (
                  <Chip key={a.v} on={plan.answers[s.key] === a.v} onClick={() => edit({ ...plan, answers: { ...plan.answers, [s.key]: a.v } })} testId={`july-${s.key}-${a.v}`}>{a.label}</Chip>
                ))}
              </div>
              <p className="mt-3 text-xs font-medium text-muted-foreground">Ideas (tap the ones you like)</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {pills.map((p) => (
                  <Chip key={p.id} tone="yellow" on={mine.includes(String(p.id))} onClick={() => edit(togglePill(plan, s.key, p.id))} testId={`july-pill-${p.id}`}>
                    {p.label}{p.count > 0 ? ` · ${p.count}` : ""}
                  </Chip>
                ))}
                {ideaFor === s.key ? (
                  <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); void addIdea(s.key); }}>
                    <Input autoFocus value={idea} maxLength={60} onChange={(e) => setIdea(e.target.value)} placeholder="Your idea" className="h-7 w-44 text-xs" data-testid={`july-idea-input-${s.key}`} />
                    <Button type="submit" size="sm" className="h-7 px-2 text-xs" data-testid={`july-idea-add-${s.key}`}>Add</Button>
                    <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setIdeaFor(null); setIdea(""); }}>Cancel</Button>
                  </form>
                ) : (
                  <button type="button" className="rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => (canEdit ? setIdeaFor(s.key) : onSignIn())} data-testid={`july-idea-${s.key}`}>+ Suggest an idea</button>
                )}
              </div>
            </section>
          );
        })}

        {plan.treasurer && review && (
          <section className="rounded-lg border p-3" data-testid="july-treasurer">
            <p className="font-semibold">Treasurer: Class Special Night payments</p>
            <p className="text-xs text-muted-foreground">Classmates who tapped &ldquo;I&rsquo;ve paid&rdquo; wait here until you confirm. Confirmed = paid and attending July.</p>
            {review.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No answers yet.</p> : (
              <ul className="mt-2 divide-y text-sm">
                {review.map((r) => (
                  <li key={r.roster_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5" data-testid="july-review-row">
                    <span>{r.name} <span className="text-xs text-muted-foreground">· {r.status === "paid" ? "says paid" : r.status === "planning" ? "planning" : "not coming"}{r.guests ? ` · +${r.guests} guest${r.guests > 1 ? "s" : ""} ($${dinnerTotal(r.guests)})` : " ($40)"}</span></span>
                    {r.status !== "not_attending" && (
                      r.confirmed
                        ? <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void setConfirmed(r, false)}>Confirmed ✓ (undo)</Button>
                        : <Button size="sm" variant={r.status === "paid" ? "default" : "outline"} className="h-7 text-xs" onClick={() => void setConfirmed(r, true)} data-testid="july-review-confirm">Confirm paid</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {canEdit && (
          <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
            <span className="text-xs text-muted-foreground" data-testid="july-save-state">
              {state === "saving" ? "Saving…" : state === "saved" ? "Saved ✓" : state === "error" ? "Couldn't save. Try again." : dirty ? "Unsaved changes" : ""}
            </span>
            <Button onClick={() => void save()} disabled={!dirty || state === "saving"} data-testid="july-save">Save my July plan</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
