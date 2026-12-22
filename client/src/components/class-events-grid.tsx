import { Fragment, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Info, Ticket, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PhotoShootEventNote, PhotoShootNotice, PhotoShootWhen } from "@/components/photo-shoot";
import {
  checkChoice, toggleChoice, yachtEvent, CLASS_PHOTO_KEY, NAPOLI_KEY,
  type ClassEvent, type EventAnswer, type EventAnswers, type WhoGoing, type YachtStatus,
} from "@/lib/class-events";
import { MIEVENTO_TICKETS_URL, formatTicketDay } from "@/lib/ticket-watch";

// ---------------------------------------------------------------------------
// "Who's going" — hover (or tap) an event to see classmates' answers before choosing
// ---------------------------------------------------------------------------

function NameList({ title, names, tone }: { title: string; names: string[]; tone: "ticket" | "plan" }) {
  return (
    <div>
      <p className={cn("text-xs font-semibold", tone === "ticket" ? "text-[hsl(155_48%_28%)] dark:text-[hsl(150_40%_70%)]" : "text-primary")}>
        {title} ({names.length})
      </p>
      {names.length === 0 ? <p className="text-xs text-muted-foreground">No one yet</p>
        : <p className="text-xs leading-relaxed">{names.join(", ")}</p>}
    </div>
  );
}

/** Wraps an event's title: hovering (desktop) or tapping (phone) shows who has tickets and who plans to go. */
function WhoPopover({ who, ticketLabel = "Have tickets", paidOnly = false, children, testId }: {
  who?: WhoGoing; ticketLabel?: string;
  /** Show only the ticket/paid list (Yacht Club: planning and can't-make-it stay private). */
  paidOnly?: boolean;
  children: React.ReactNode; testId: string;
}) {
  const [open, setOpen] = useState(false);
  const w = who ?? { purchased: [], planning: [] };
  const total = paidOnly ? w.purchased.length : w.purchased.length + w.planning.length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
          data-testid={testId}
        >
          {children}
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground underline decoration-dotted underline-offset-2">
            <Users className="h-3 w-3" />
            {total === 0 ? "No classmates yet" : paidOnly ? `${w.purchased.length} ${ticketLabel.toLowerCase()}` : `${w.purchased.length} with tickets · ${w.planning.length} planning`}
          </span>
        </div>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-72 space-y-2 p-3" onOpenAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} data-testid={`${testId}-list`}>
        <NameList title={ticketLabel} names={w.purchased} tone="ticket" />
        {!paidOnly && <NameList title="Planning to go" names={w.planning} tone="plan" />}
        <p className="border-t pt-1.5 text-[10px] text-muted-foreground">From what classmates have entered on this site.</p>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Step: Yacht Club gate
// ---------------------------------------------------------------------------

const YACHT_OPTIONS: { value: YachtStatus; title: string; hint: string }[] = [
  { value: "paid", title: "Paid — I have my ticket", hint: "Already paid for the Wed 20 dinner/dance." },
  { value: "planning", title: "Planning to attend", hint: "Haven't paid yet, but I'm going." },
  { value: "not_attending", title: "Can't make it", hint: "I won't be at the Wed 20 dinner/dance." },
];

/** `zellePhone` is passed only for signed-in visitors (owner rule: payment details only after sign-in). */
export function YachtGate({ value, onChange, disabled, who, zellePhone, signedIn = true, onVenue }: { value: YachtStatus | null; onChange: (v: YachtStatus) => void; disabled?: boolean; who?: WhoGoing; zellePhone?: string | null; signedIn?: boolean; onVenue?: () => void }) {
  return (
    <Card data-testid="card-yacht-gate">
      <CardHeader>
        {/* Owner 2026-12-11: no "N paid" count here; the treasurer (Ralph) keeps the paid/attending status. */}
        <CardTitle className="flex items-center gap-2">BHS '87 Dinner/Dance at Club de Yates y Pesca — Wed Jan 20, evening</CardTitle>
        <p className="text-sm text-muted-foreground">
          The class event everyone should be at. Let us know where you stand — you can change this later.
          {onVenue && <>{" "}<button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onVenue} data-testid="button-venue">Getting there{signedIn ? " (and what to tell the gate guard)" : ""}</button></>}
        </p>
        <PhotoShootNotice testId="photo-notice-dinner" />
        <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm" data-testid="text-yacht-how-to-pay">
          <span className="font-semibold">How to pay:</span> Dinner ticket $50 ($40 for a plus-one); T-shirts $30.{" "}
          {zellePhone
            ? <>Send by <span className="font-semibold">Zelle to {zellePhone}</span> with <span className="font-semibold">January</span> and your name in the memo, or text that number to get an address to mail a check. Orlando in July is a separate event and payment ($40 per classmate, $30 per guest); paying one doesn&rsquo;t cover the other.</>
            : <>Sign in to see the payment details.</>}
        </p>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        {YACHT_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            data-testid={`yacht-${o.value}`}
            className={cn(
              "rounded-md border p-4 text-left transition-colors hover-elevate active-elevate-2 disabled:opacity-60",
              value === o.value ? "border-primary bg-primary/10" : "border-card-border",
            )}
          >
            <p className="flex items-center gap-1.5 font-medium">
              {value === o.value && <CheckCircle2 className="h-4 w-4 text-primary" />} {o.title}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{o.hint}</p>
          </button>
        ))}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step: MiEvento + BHS class events grid
// ---------------------------------------------------------------------------

interface GridProps {
  catalog: ClassEvent[];
  answers: EventAnswers;
  yacht: YachtStatus | null;
  arrival: string;
  departure: string;
  onChange: (next: EventAnswers) => void;
  /** Shown under the grid until pressed; after that, changes go straight to the calendar. */
  done: boolean;
  onDone: () => void;
  /** Classmates' answers per event key (names only). */
  who?: Record<string, WhoGoing>;
}

interface Note { key: string; col: EventAnswer; text: string; tone: "block" | "warn" }

export function ClassEventsGrid({ catalog, answers, yacht, arrival, departure, onChange, done, onDone, who }: GridProps) {
  const [note, setNote] = useState<Note | null>(null);
  const ctx = { answers, yacht, catalog, arrival, departure };

  function click(event: ClassEvent, col: EventAnswer) {
    const { answers: next, result } = toggleChoice(event, col, ctx);
    if (!result.allowed) setNote({ key: event.key, col, text: result.reason ?? "Not available.", tone: "block" });
    else if (result.warning) setNote({ key: event.key, col, text: result.warning, tone: "warn" });
    else setNote(null);
    if (next !== answers) onChange(next);
  }

  let lastDate = "";
  const photoRowKey = catalog.find((e) => e.date === yachtEvent().date)?.key;
  const picked = Object.keys(answers).length;

  return (
    <Card data-testid="card-class-events">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Ticket className="h-5 w-5" /> MiEvento &amp; BHS class events</CardTitle>
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>Go row by row. For each event tick <strong>one</strong> box — or neither if you're skipping it.</p>
          <p>
            <strong>Plan / want to attend</strong> = you intend to go. <strong>Have my ticket</strong> = you've already bought it on MiEvento.
            Sold-out events only allow “Have my ticket”. You can't pick two events at the same time.
          </p>
          <a href={MIEVENTO_TICKETS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2">
            Buy tickets on MiEvento <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-sm" data-testid="table-class-events">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2">Event</th>
                <th className="w-24 px-2 py-2 text-center sm:w-36">Plan / want to attend</th>
                <th className="w-24 px-2 py-2 text-center sm:w-36">ALREADY HAVE MY TICKET</th>
              </tr>
            </thead>
            <tbody>
              {catalog.map((event) => {
                const showDay = event.date !== lastDate;
                lastDate = event.date;
                const out = event.date < arrival || event.date > departure;
                const current = answers[event.key];
                const planCheck = current === "planning" ? { allowed: true } : checkChoice(event, "planning", ctx);
                const ticketCheck = current === "purchased" ? { allowed: true } : checkChoice(event, "purchased", ctx);
                const rowNote = note?.key === event.key ? note : null;
                return (
                  <Fragment key={event.key}>
                    {showDay && (
                      <tr key={`d-${event.date}`} className="border-b bg-muted/20">
                        <td colSpan={3} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {formatTicketDay(event.date)}{event.key === NAPOLI_KEY ? " · BHS '87 class event" : ""}
                        </td>
                      </tr>
                    )}
                    {event.key === photoRowKey && (
                      <tr className="border-b"><td colSpan={3} className="p-2"><PhotoShootNotice testId="photo-notice-events" /></td></tr>
                    )}
                    <tr key={event.key} className={cn("border-b align-top last:border-0", out && "opacity-50")} data-testid={`row-event-${event.key}`}>
                      <td className="px-3 py-2">
                        <WhoPopover who={who?.[event.key]} ticketLabel={event.planOnly ? "Going" : "Have tickets"} testId={`who-${event.key}`}>
                        <p className={cn("font-medium leading-snug", event.soldOut && "text-muted-foreground")}>{event.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {event.key === CLASS_PHOTO_KEY && <PhotoShootWhen />}
                          {[event.timeLabel, event.price != null ? (event.price === 0 ? "Free" : `$${event.price}`) : null].filter(Boolean).join(" · ")}
                          {event.soldOut && <span className="ml-1.5 rounded-full border border-red-200 bg-red-100 px-1.5 text-[10px] font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">Sold out</span>}
                          {event.lowStock != null && <span className="ml-1.5 rounded-full border border-amber-200 bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">Only {event.lowStock} left</span>}
                        </p>
                        </WhoPopover>
                        {event.kind === "mievento" && <PhotoShootEventNote date={event.date} timeLabel={event.timeLabel} testId={`photo-note-${event.key}`} />}
                        {rowNote && (
                          <p
                            role="status"
                            className={cn("mt-1.5 flex items-start gap-1.5 rounded-md px-2 py-1 text-xs",
                              rowNote.tone === "block" ? "bg-destructive/10 text-destructive" : "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200")}
                            data-testid={`note-${event.key}`}
                          >
                            {rowNote.tone === "block" ? <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                            {rowNote.text}
                          </p>
                        )}
                      </td>
                      <Cell checked={current === "planning"} blocked={!planCheck.allowed} label={`Plan to attend ${event.name}`}
                        onClick={() => click(event, "planning")} testId={`plan-${event.key}`} />
                      {event.planOnly ? (
                        <td className="px-2 py-2 text-center text-xs text-muted-foreground">No ticket needed</td>
                      ) : (
                        <Cell checked={current === "purchased"} blocked={!ticketCheck.allowed} label={`Have my ticket for ${event.name}`}
                          onClick={() => click(event, "purchased")} testId={`ticket-${event.key}`} />
                      )}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {done ? (
          <p className="flex items-center gap-1.5 text-sm text-[hsl(155_48%_25%)] dark:text-[hsl(150_40%_70%)]" data-testid="text-events-done">
            <CheckCircle2 className="h-4 w-4" /> Your calendar below is filled in from these choices. Changes here update it straight away.
          </p>
        ) : (
          <div className="border-t pt-3">
            <Button type="button" onClick={onDone} data-testid="button-events-done">
              I'm done selecting MiEvento / BHS class events{picked ? ` (${picked})` : ""}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">We'll put these on your calendar below. You can come back and change them any time.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Cell({ checked, blocked, label, onClick, testId }: { checked: boolean; blocked: boolean; label: string; onClick: () => void; testId: string }) {
  // Blocked boxes stay clickable so the reason shows up immediately next to the row.
  return (
    <td className="px-2 py-2 text-center">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        onClick={onClick}
        data-testid={testId}
        data-blocked={blocked || undefined}
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-md border-2 transition-colors",
          checked ? "border-primary bg-primary text-primary-foreground" : blocked ? "cursor-not-allowed border-dashed border-muted-foreground/40 bg-muted/60" : "border-muted-foreground/50 hover:border-primary",
        )}
      >
        {checked && <CheckCircle2 className="h-4 w-4" />}
      </button>
    </td>
  );
}
