import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { OrgSendPanel } from "@/components/org-send";
import { LeadProgressPanel } from "@/components/event-page";
import { PhotoShootOverviewPanel } from "@/components/photo-shoot-ask";
import { cn } from "@/lib/utils";
import { DASHBOARD_HIDDEN_IDS, HIDDEN_PILL_IDS, type Activity } from "@/lib/reunion";
import type { OrganizerSearchRow } from "@/lib/organizer";
import {
  activityLabel, fetchLeadsOverview, setEventLead, setOrganizer, slotLabel,
  type LeadsOverview, type OverviewEvent, type OverviewOrganizer,
} from "@/lib/leads";

type Opts = { stub: boolean; accessToken: string | null };
/** Owner 2026-12-09: until after Aug 2027 the top level is set by the site owner, not on the site. */
export const TOP_LEVEL_LOCKED_UNTIL = new Date("2027-09-01T00:00:00-04:00");
const topLevelLocked = () => Date.now() < TOP_LEVEL_LOCKED_UNTIL.getTime();
const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function EventRow({ e, label, canManage, opts, onChanged }: { e: OverviewEvent; label: string; canManage: boolean; opts: Opts; onChanged: () => void }) {
  const { toast } = useToast();
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); setPick(""); onChanged(); }
    catch (err) { toast({ title: "That didn't save", description: err instanceof Error ? err.message : String(err), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const candidates = e.interested.filter((p) => p.name !== e.lead);
  const steps = e.steps ? [e.plan?.date || e.plan?.venue, e.has_chat, e.steps.invited].filter(Boolean).length : (e.plan?.date ? 1 : 0) + (e.has_chat ? 1 : 0);
  return (
    <li className="space-y-1.5 py-3" data-testid={`org-lead-event-${e.activity_id}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{e.interested.length} interested</span>
        {e.lead ? (
          <span className="rounded bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-900">Lead: {e.lead}{e.lead_since ? ` · since ${when(e.lead_since)}` : ""}</span>
        ) : (
          <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900">No lead yet</span>
        )}
        {e.lead && (e.has_chat
          ? <span className="rounded bg-green-100 px-1.5 text-[11px] text-green-900">WhatsApp group ✓</span>
          : <span className="rounded bg-zinc-100 px-1.5 text-[11px] text-zinc-800">No WhatsApp group yet</span>)}
        {e.lead && <span className="text-[11px] text-muted-foreground">setup {steps}/3</span>}
        {e.plan?.date && <span className="text-[11px] text-muted-foreground">{slotLabel(e.plan.date)}{e.plan.time ? ` ${e.plan.time}` : ""}{e.plan.venue ? ` · ${e.plan.venue}` : ""}</span>}
      </div>
      {e.interested.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {e.interested.map((p, i) => (
            <span key={p.id}>{i > 0 && ", "}{p.name}{p.lead && p.name !== e.lead ? " ★ willing to lead" : ""}{p.helps && !p.lead ? " (helping)" : ""}</span>
          ))}
        </p>
      )}
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-7 rounded-md border bg-background px-2 text-xs" value={pick} onChange={(ev) => setPick(ev.target.value)} data-testid={`org-lead-pick-${e.activity_id}`}>
            <option value="">{e.lead ? "Change lead to…" : "Make lead…"}</option>
            {candidates.map((p) => <option key={p.id} value={p.id} disabled={!p.can_lead}>{p.name}{p.lead ? " ★" : ""}{!p.can_lead ? " (no sign-in email)" : ""}</option>)}
          </select>
          <Button size="sm" className="h-7 text-xs" disabled={!pick || busy} data-testid={`org-lead-assign-${e.activity_id}`}
            onClick={() => run(() => setEventLead(opts, e.activity_id, pick), `${candidates.find((p) => p.id === pick)?.name} now leads ${label}`)}>
            {e.lead ? "Change" : "Assign"}
          </Button>
          {e.lead && (
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} data-testid={`org-lead-remove-${e.activity_id}`}
              onClick={() => { if (window.confirm(`Remove ${e.lead} as lead of ${label}? The WhatsApp link stays.`)) void run(() => setEventLead(opts, e.activity_id, null), `${label} has no lead now`); }}>
              Remove lead
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function OrganizerRow({ o, canManage, opts, onChanged }: { o: OverviewOrganizer; canManage: boolean; opts: Opts; onChanged: () => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState(o.title ?? "");
  const [top, setTop] = useState(o.top_level);
  const [busy, setBusy] = useState(false);
  const dirty = title.trim() !== (o.title ?? "") || top !== o.top_level;
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); onChanged(); }
    catch (err) { toast({ title: "That didn't save", description: err instanceof Error ? err.message : String(err), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <li className="flex flex-wrap items-center gap-2 py-2" data-testid="org-role-row">
      <span className="min-w-[9rem] font-medium">{o.name}{o.me ? " (you)" : ""}</span>
      {o.top_level && <span className="rounded bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">Top level</span>}
      {!canManage ? (
        <span className="text-xs text-muted-foreground">{o.title ?? "Organizer"}</span>
      ) : (
        <>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. Media" maxLength={40} className="h-7 w-56 text-xs" data-testid="org-role-title" />
          {!topLevelLocked() && (
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={top} disabled={o.me} onChange={(e) => setTop(e.target.checked)} data-testid="org-role-top" /> Top level
            </label>
          )}
          <Button size="sm" className="h-7 text-xs" disabled={!dirty || busy} onClick={() => run(() => setOrganizer(opts, o.roster_id, title, top), `${o.name} updated`)} data-testid="org-role-save">Save</Button>
          {!o.me && !o.top_level && (
            <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" disabled={busy}
              onClick={() => { if (window.confirm(`Remove ${o.name} as an organizer?`)) void run(() => setOrganizer(opts, o.roster_id, "", false, true), `${o.name} is no longer an organizer`); }}>
              Remove
            </Button>
          )}
        </>
      )}
    </li>
  );
}

function AddOrganizer({ opts, search, onChanged }: { opts: Opts; search: (q: string) => Promise<OrganizerSearchRow[]>; onChanged: () => void }) {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<OrganizerSearchRow[]>([]);
  const [title, setTitle] = useState("");
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRows([]); return; }
    const h = setTimeout(() => { search(t).then((r) => setRows((r ?? []).filter((x) => x.kind === "roster" && x.roster_id))).catch(() => setRows([])); }, 250);
    return () => clearTimeout(h);
  }, [q, search]);
  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="org-role-add">
      <p className="text-xs font-medium">Add an organizer</p>
      <div className="flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type part of a name…" className="h-8 w-52 text-xs" />
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={40} className="h-8 w-40 text-xs" />
      </div>
      {rows.length > 0 && (
        <ul className="divide-y text-sm">
          {rows.slice(0, 6).map((r) => (
            <li key={r.roster_id} className="flex items-center justify-between gap-2 py-1">
              <span>{r.name}</span>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={async () => {
                try { await setOrganizer(opts, r.roster_id!, title, false); toast({ title: `${r.name} is now an organizer` }); setQ(""); setTitle(""); onChanged(); }
                catch (err) { toast({ title: "That didn't save", description: err instanceof Error ? err.message : String(err), variant: "destructive" }); }
              }}>Add</Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">New organizers get the welcome at their next sign-in. They need to have signed in with their class name first.</p>
    </div>
  );
}

type Filter = "attention" | "led" | "all";
/** Organizers → Leads & roles. Everyone can look; Ralph, John and Frank (top level) can change things. */
export function OrgLeadsTab({ opts, activities, search }: { opts: Opts; activities?: Activity[]; search: (q: string) => Promise<OrganizerSearchRow[]> }) {
  const [data, setData] = useState<LeadsOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("attention");
  const load = () => fetchLeadsOverview(opts).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [opts.accessToken]);
  const events = useMemo(() => {
    if (!data) return [];
    const hidden = new Set([...DASHBOARD_HIDDEN_IDS, ...HIDDEN_PILL_IDS]);
    return data.events
      .filter((e) => e.lead || (!hidden.has(e.activity_id) && e.interested.length > 0))
      .sort((a, b) => b.interested.length - a.interested.length || a.activity_id.localeCompare(b.activity_id));
  }, [data]);
  if (err) return <p className="text-sm text-destructive">Couldn&rsquo;t load: {err}</p>;
  if (!data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  const noLead = events.filter((e) => !e.lead);
  const noChat = events.filter((e) => e.lead && !e.has_chat);
  const shown = events.filter((e) => filter === "all" || (filter === "led" ? !!e.lead : !e.lead || !e.has_chat));
  const labels: Record<Filter, string> = { attention: `Needs attention (${new Set([...noLead, ...noChat]).size})`, led: `Have a lead (${events.length - noLead.length})`, all: `All (${events.length})` };
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-xs text-muted-foreground">
        {data.can_manage
          ? <>You&rsquo;re top level: you can assign, change or remove event leads, add or remove organizers and set their titles. Classmates who volunteer become lead right away; their Lead dashboard walks them through the WhatsApp group.{topLevelLocked() ? " Top level itself (Ralph, John and Frank) is set by the site owner until September 2027." : ""}</>
          : <>Event leads and organizer roles. Ralph, John and Frank (top level) can make changes; tell one of them if something needs fixing.</>}
      </p>
      {data.can_manage && <PhotoShootOverviewPanel opts={opts} />}
      {data.can_manage && <OrgSendPanel opts={opts} activities={activities} />}
      <LeadProgressPanel opts={opts} activities={activities} />
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Event leads</h3>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(labels) as Filter[]).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} data-testid={`org-leads-filter-${f}`}
              className={cn("rounded-full border px-2 py-0.5 text-xs", filter === f ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{labels[f]}</button>
          ))}
        </div>
        <ul className="max-h-[45vh] divide-y overflow-y-auto pr-1" data-testid="org-leads-list">
          {shown.map((e) => <EventRow key={e.activity_id} e={e} label={activityLabel(e.activity_id, activities)} canManage={data.can_manage} opts={opts} onChanged={load} />)}
          {shown.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">Nothing needs attention. 🎉</li>}
        </ul>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Organizers and roles</h3>
        <ul className="divide-y" data-testid="org-roles-list">
          {data.organizers.map((o) => <OrganizerRow key={`${o.roster_id}-${o.title}-${o.top_level}`} o={o} canManage={data.can_manage} opts={opts} onChanged={load} />)}
        </ul>
        {data.can_manage && <AddOrganizer opts={opts} search={search} onChanged={load} />}
        {topLevelLocked() && <p className="text-[11px] text-muted-foreground" data-testid="org-top-locked">Top level is set by the site owner until September 2027. You can add standard organizers and event leads.</p>}
      </section>
    </div>
  );
}
