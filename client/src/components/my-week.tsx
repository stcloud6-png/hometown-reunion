// "My week": a classmate's own schedule, on the phone and as a one-page printed chart (2027-01-01). Rules: lib/week-plan.ts.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CalendarPlus, MapPin, Plus, Printer, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ClassEvent } from "@/lib/class-events";
import type { PhotoDetails } from "@/lib/photo-shoot";
import type { Activity, EventPlan, Person } from "@/lib/reunion";
import {
  HOTELS, ZONES, buildWeek, clock, hourRange, loadWeekPrefs, printDays, saveWeekPrefs, weekIcs,
  type BlockKind, type DayPlan, type Hotel, type OwnItem, type Ride, type Stay, type Zone,
} from "@/lib/week-plan";

const COLOR: Record<BlockKind, { bg: string; fg: string; bar: string }> = {
  class: { bg: "#dcebe2", fg: "#14352a", bar: "#2d5242" }, event: { bg: "#dbe8f8", fg: "#12304f", bar: "#2563a8" },
  ready: { bg: "#fdf0cf", fg: "#4d3800", bar: "#d9a520" }, travel: { bg: "#ececea", fg: "#3b3b38", bar: "#8b8b85" }, own: { bg: "#eee3f7", fg: "#3c1f57", bar: "#7c4bab" },
};
const LEGEND: [BlockKind, string][] = [["class", "BHS '87"], ["event", "MiEvento"], ["ready", "Get ready"], ["travel", "Travel and check-in"], ["own", "My own plans"]];

/** Hours down the side, one column per day. Heights are percentages, so the same chart fits the screen and the printed page. */
function Chart({ days, range: [from, to], rowPx, size }: { days: DayPlan[]; range: [number, number]; rowPx: number; size: "screen" | "print" }) {
  const hours = Array.from({ length: to - from }, (_, i) => from + i), H = (to - from) * rowPx;
  const pt = size === "print" ? 7 : 10.5;
  return (
    <div style={{ display: "grid", gridTemplateColumns: `${size === "print" ? 42 : 52}px repeat(${days.length}, minmax(0, 1fr))`, color: "#1f1d1a", fontSize: pt * 1.15, lineHeight: 1.15 }} data-testid={`week-chart-${size}`}>
      <div />
      {days.map((d) => (
        <div key={d.iso} style={{ textAlign: "center", fontWeight: 700, padding: "4px 2px", background: "#2d5242", color: "#fff", borderLeft: "1px solid #fff", fontSize: pt * 1.35 }}>{d.label}</div>
      ))}
      <div style={{ fontSize: pt, color: "#666", padding: "2px 4px 2px 0", textAlign: "right" }}>{days.some((d) => d.loose.length) ? "Also" : ""}</div>
      {days.map((d) => <div key={d.iso} style={{ borderLeft: "1px solid #cfcac0", padding: "2px 3px", fontSize: pt }}>{d.loose.map((t) => <div key={t}>{t}</div>)}</div>)}
      <div style={{ position: "relative", height: H }}>
        {hours.map((h) => <div key={h} style={{ position: "absolute", top: (h - from) * rowPx - (h === from ? 0 : pt * 0.6), right: 4, fontSize: pt, color: "#555", whiteSpace: "nowrap" }}>{clock(h)}</div>)}
      </div>
      {days.map((d) => (
        <div key={d.iso} style={{ position: "relative", height: H, borderLeft: "1px solid #cfcac0", borderBottom: "1px solid #cfcac0" }}>
          {hours.map((h) => <div key={h} style={{ position: "absolute", left: 0, right: 0, top: (h - from) * rowPx, borderTop: "1px solid #e6e2d9" }} />)}
          {d.blocks.map((b, i) => {
            const c = COLOR[b.kind], h = (b.end - b.start) * rowPx, main = b.kind === "class" || b.kind === "event" || b.kind === "own";
            const overlap = d.blocks.some((o, j) => j < i && o.end > b.start + 0.01 && o.start < b.end);
            return (
              <div key={`${b.kind}${b.start}${i}`} title={`${b.title}, ${clock(b.start)} to ${clock(b.end)}`}
                style={{ position: "absolute", top: (b.start - from) * rowPx, height: Math.max(h - 1, 2), left: overlap ? "40%" : 1, right: 1, background: c.bg, color: c.fg, borderLeft: `3px solid ${c.bar}`, overflow: "hidden", padding: h > pt * 2 ? "1px 3px" : "0 3px", zIndex: overlap ? 2 : 1, ...(overlap ? { outline: "1px solid #b42318" } : {}) }}>
                {h >= pt * 1.25 && (main
                  ? <><div style={{ fontWeight: 700 }}>{b.title}</div>{h >= pt * 3.4 && <div style={{ fontSize: pt }}>{b.about ? "about " : ""}{clock(b.start)}–{clock(b.end)}{h >= pt * 6 && b.sub ? <><br />{b.sub}</> : null}</div>}</>
                  : <div style={{ fontSize: pt, whiteSpace: "nowrap" }}>{clock(b.start)} {b.title}</div>)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function DayList({ d, compact }: { d: DayPlan; compact?: boolean }) {
  return (
    <div className={compact ? "week-day" : "space-y-2"}>
      {d.warnings.map((w) => <p key={w} className={compact ? "week-warn" : "flex gap-2 rounded-md border border-amber-400 bg-amber-50 p-2 text-sm text-amber-950"}>{!compact && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}<span>{w}</span></p>)}
      {d.events.map((e) => (
        <div key={e.key} className={compact ? "week-ev" : "rounded-lg border p-3"} data-testid="week-event">
          <p className={compact ? "" : "text-base font-semibold"}><strong>Leave by {clock(e.leaveBy)}</strong></p>
          <p className={compact ? "" : "font-medium"}><strong>{e.title}</strong>, {e.about ? "about " : ""}{clock(e.start)} to {clock(e.end)}</p>
          <p className={compact ? "" : "text-sm"}>{e.how}.</p>
          {!e.how.includes(e.place) && <p className={compact ? "" : "flex items-center gap-1 text-sm text-muted-foreground"}>{!compact && <MapPin className="h-3.5 w-3.5" />}{e.place}</p>}
          {e.bring && <p className={compact ? "" : "text-sm"}>Bring: {e.bring}</p>}
          {e.notes.map((n) => <p key={n} className={compact ? "week-note" : "text-sm text-muted-foreground"}>{n}</p>)}
        </div>
      ))}
      {d.blocks.filter((b) => b.kind === "own").map((b) => <p key={b.key} className={compact ? "week-ev" : "rounded-lg border border-purple-300 p-3 text-sm"}><strong>{b.title}</strong>, {clock(b.start)} to {clock(b.end)}</p>)}
      {d.loose.map((t) => <p key={t} className={compact ? "" : "text-sm"}>{t}</p>)}
      {!d.events.length && !d.loose.length && !d.blocks.length && <p className={compact ? "week-note" : "text-sm text-muted-foreground"}>Nothing planned. Free day!</p>}
    </div>
  );
}

const PRINT_CSS = `
#week-print{display:none}
@media print{
  @page{size:landscape;margin:9mm}
  body>*:not(#week-print){display:none!important}
  html,body{background:#fff!important;height:auto!important;overflow:visible!important}
  #week-print{display:block;color:#1f1d1a;font-family:Switzer,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .week-page{break-after:page;break-inside:avoid}.week-page:last-child{break-after:auto}
  .week-list{columns:3;column-gap:16px;font-size:9.5pt;line-height:1.3}.week-list section{margin-bottom:8px}
  .week-list h3{font-size:11pt;margin:0 0 2px;border-bottom:1.5px solid #2d5242;break-after:avoid}
  .week-ev{break-inside:avoid;margin:0 0 6px}.week-list p{margin:0}.week-note{color:#555}.week-warn{border:1px solid #b45309;padding:1px 4px;margin-bottom:4px!important}
}`;

const STAY_NOTE = "This stays on this device. Nobody else sees it, and we never ask for an address.";

export function MyWeekDialog({ open, onOpenChange, person, catalog, activities, eventPlans, photo, signedIn, loading, onSignIn, onPlan }: {
  open: boolean; onOpenChange: (v: boolean) => void; person: Person | null; catalog: ClassEvent[]; activities: Activity[]; eventPlans: EventPlan[];
  photo: PhotoDetails | null; signedIn: boolean; loading?: boolean; onSignIn: () => void; onPlan: () => void;
}) {
  const [prefs, setPrefs] = useState(loadWeekPrefs);
  const [day, setDay] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ title: "", start: "09:00", end: "10:00" });
  useEffect(() => { if (open) setPrefs(loadWeekPrefs()); }, [open]);
  const update = (v: { stay?: Stay | null; own?: OwnItem[] }) => { const next = { ...prefs, ...v }; setPrefs(next); saveWeekPrefs(next); };
  const days = useMemo(() => (person ? buildWeek({ person, catalog, activities, eventPlans, photo, stay: prefs.stay, own: prefs.own }) : []), [person, catalog, activities, eventPlans, photo, prefs]);
  const shown = useMemo(() => printDays(days), [days]);
  const pages = useMemo(() => Array.from({ length: Math.ceil(shown.length / 8) }, (_, i) => shown.slice(i * 8, i * 8 + 8)), [shown]);
  const any = days.some((d) => d.events.length || d.loose.length);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Panama" });
  const current = days.find((d) => d.iso === day) ?? days.find((d) => d.iso === today) ?? days.find((d) => d.events.length) ?? days[0];
  const stay = prefs.stay, choice = stay?.hotel ?? (stay?.zone ? `z:${stay.zone}` : "");
  const pick = (v: string) => update({ stay: v ? { hotel: v.startsWith("z:") ? null : (v as Hotel), zone: v.startsWith("z:") ? (v.slice(2) as Zone) : null, ride: stay?.ride ?? "uber" } : null });
  const hm = (t: string) => { const [h, m] = t.split(":").map(Number); return h + m / 60; };
  const addOwn = () => {
    if (!current || !draft.title.trim()) return;
    const start = hm(draft.start); let end = hm(draft.end); if (end <= start) end += 24;
    update({ own: [...prefs.own, { id: crypto.randomUUID(), date: current.iso, start, end, title: draft.title.trim().slice(0, 60) }] });
    setDraft({ ...draft, title: "" }); setAdding(false);
  };
  const ics = () => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([weekIcs(days)], { type: "text/calendar" })); a.download = "my-week-in-panama.ics";
    document.body.appendChild(a); a.click(); a.remove();
  };
  const range = hourRange(shown);
  const where = stay?.hotel ? HOTELS[stay.hotel].name : stay?.zone ? ZONES.find((z) => z.id === stay.zone)!.label.split(":")[0] : null;
  const fine = `Times to get ready and travel are estimates${where ? ` from ${where}` : " (no hotel chosen, so from downtown with extra time)"}. Event details can change: check your ticket and canalzonereunion.com.`;
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-6xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-my-week">
          <DialogHeader>
            <DialogTitle>{person ? `${person.name.split(" ")[0]}'s week in Panama` : "My week"}</DialogTitle>
            <DialogDescription>Your events, with time to get ready, get there and get back.</DialogDescription>
          </DialogHeader>
          {!signedIn ? (
            <div className="space-y-3 text-sm"><p>Sign in to see your own week, laid out day by day and ready to print.</p><Button onClick={onSignIn} data-testid="week-signin">Sign in</Button></div>
          ) : !person ? (
            loading ? <p className="text-sm text-muted-foreground">Loading…</p>
              : <div className="space-y-3 text-sm"><p>Tell us your dates and the events you want first. It takes about two minutes, and your week appears here.</p><Button onClick={onPlan}>Plan my week</Button></div>
          ) : (
            <div className="min-w-0 space-y-4">
              <div className="grid grid-cols-1 gap-2 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
                <label className="min-w-0 text-sm font-medium">Where are you staying?
                  <select className="mt-1 w-full rounded-md border border-input bg-background px-2 py-2 text-sm font-normal" value={choice} onChange={(e) => pick(e.target.value)} data-testid="week-stay">
                    <option value="">Not sure yet</option>
                    <optgroup label="Reunion hotels (some events have a bus)">{(Object.keys(HOTELS) as Hotel[]).map((h) => <option key={h} value={h}>{HOTELS[h].name}</option>)}</optgroup>
                    <optgroup label="Another hotel, Airbnb or family: which area?">{ZONES.map((z) => <option key={z.id} value={`z:${z.id}`}>{z.label}</option>)}</optgroup>
                  </select>
                </label>
                <label className="min-w-0 text-sm font-medium">When there&rsquo;s no bus, how will you get around?
                  <select className="mt-1 w-full rounded-md border border-input bg-background px-2 py-2 text-sm font-normal" value={stay?.ride ?? "unsure"} onChange={(e) => update({ stay: { hotel: stay?.hotel ?? null, zone: stay?.zone ?? null, ride: e.target.value as Ride } })} data-testid="week-ride">
                    <option value="uber">Uber, taxi or a friend</option><option value="car">My own or a rental car</option><option value="unsure">Not sure yet</option>
                  </select>
                </label>
                <p className="text-xs text-muted-foreground sm:col-span-2">{STAY_NOTE}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="gap-1.5" onClick={() => window.print()} data-testid="week-print-button"><Printer className="h-4 w-4" /> Print my week</Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={ics} data-testid="week-ics"><CalendarPlus className="h-4 w-4" /> Add to my calendar</Button>
                <Button size="sm" variant="ghost" onClick={onPlan}>Change my events</Button>
              </div>
              {!any && <p className="rounded-md border p-3 text-sm">You haven&rsquo;t picked any events yet. Tap &ldquo;Change my events&rdquo; to add some.</p>}
              <div className="hidden overflow-x-auto rounded-lg border bg-white p-2 lg:block">{pages.map((p) => <Chart key={p[0].iso} days={p} range={range} rowPx={34} size="screen" />)}</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Days">
                {days.map((d) => (
                  <button key={d.iso} type="button" aria-pressed={d.iso === current?.iso} onClick={() => setDay(d.iso)} data-testid={`week-day-${d.iso}`}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-center text-sm ${d.iso === current?.iso ? "border-primary bg-primary text-primary-foreground" : d.events.length ? "bg-background font-medium" : "bg-background text-muted-foreground"}`}>
                    {d.label.split(",")[0]}<span className="block text-xs">{d.label.split(", ")[1]}{d.warnings.length ? " !" : ""}</span>
                  </button>
                ))}
              </div>
              {current && (
                <section aria-label={current.label} className="space-y-2" data-testid="week-day">
                  <h3 className="text-lg font-semibold">{current.label}{current.iso === today ? " (today)" : ""}</h3>
                  {current.blocks[0]?.kind === "ready" && <p className="text-sm">Start getting ready at <strong>{clock(current.blocks[0].start)}</strong>.</p>}
                  <DayList d={current} />
                  {prefs.own.filter((o) => o.date === current.iso).map((o) => <Button key={o.id} size="sm" variant="ghost" className="gap-1 text-red-700" onClick={() => update({ own: prefs.own.filter((x) => x.id !== o.id) })}><X className="h-3.5 w-3.5" /> Remove &ldquo;{o.title}&rdquo;</Button>)}
                  {adding ? (
                    <div className="flex flex-wrap items-end gap-2 rounded-lg border p-2">
                      <Input className="min-w-40 flex-1" value={draft.title} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Flight lands, lunch with my cousin" aria-label="What is it?" data-testid="week-own-title" />
                      <Input type="time" className="w-32" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value || "09:00" })} aria-label="From" />
                      <Input type="time" className="w-32" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value || "10:00" })} aria-label="Until" />
                      <Button size="sm" disabled={!draft.title.trim()} onClick={addOwn} data-testid="week-own-save">Add</Button><Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
                    </div>
                  ) : <Button size="sm" variant="outline" className="gap-1" onClick={() => setAdding(true)} data-testid="week-own-add"><Plus className="h-4 w-4" /> Add my own plans this day</Button>}
                </section>
              )}
              <p className="text-xs text-muted-foreground">{fine}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {open && person && createPortal(
        <div id="week-print">
          <style>{PRINT_CSS}</style>
          {pages.map((p) => (
            <div key={p[0].iso} className="week-page">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                <strong style={{ fontSize: "14pt" }}>{person.name}: my week in Panama</strong>
                <span style={{ fontSize: "8pt" }}>{LEGEND.map(([k, t]) => <span key={k} style={{ marginLeft: 10 }}><span style={{ display: "inline-block", width: 9, height: 9, background: COLOR[k].bar, marginRight: 3 }} />{t}</span>)}</span>
              </div>
              <Chart days={p} range={range} rowPx={Math.min(40, 620 / (range[1] - range[0]))} size="print" />
              <p style={{ fontSize: "7.5pt", margin: "4px 0 0" }}>{fine}</p>
            </div>
          ))}
          <div className="week-page">
            <strong style={{ fontSize: "14pt" }}>Day by day</strong>
            <div className="week-list" style={{ marginTop: 6 }}>{shown.filter((d) => d.events.length || d.blocks.length || d.loose.length).map((d) => <section key={d.iso}><h3>{d.label}</h3><DayList d={d} compact /></section>)}</div>
          </div>
        </div>, document.body)}
    </>
  );
}
