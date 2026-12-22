import { useEffect, useState } from "react";
import { Palmtree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savedStatusCode, saveStatusCode } from "@/lib/cluster-phones";
import { supabaseRpc } from "@/lib/reunion";

/** Maintenance-only July 2027 (Orlando) snapshot (owner, 2026-12-10). Data: maint_jul_status, names only.
 * Opens for a signed-in admin or with the private temporary code; the Maintenance PIN alone doesn't open it (2026-12-22). */
export interface JulStatus {
  attendance: { yes: number; maybe: number; no: number; paid: number; yes_names: string[] };
  planner: {
    plans: number; arrive_early: number; planning_to_pay: number; paid_waiting: number; paid_confirmed: number; not_attending: number;
    guests: number; shirt_use_jan: number; shirt_new: number;
    recent: { name: string; at: string; status: string | null; guests: number }[];
  };
  top_picks: { slot: string; label: string; count: number; suggested: boolean }[];
  suggested_pills: number;
  shirt_orders: { orders: number; shirts: number; paid: number };
  details: { label: string; time: string | null; location_set: boolean }[];
  activity: { at: string; by: string | null; action: string; name: string | null; old: string | null; new: string | null }[];
}

const SLOT: Record<string, string> = {
  "wed-day": "Wed day", "wed-night": "Wed night", "thu-day": "Thu day", "thu-night": "Thu night",
  "fri-day": "Fri day", "sat-day": "Sat day", "sun-stay": "Sun",
};
const STATUS: Record<string, string> = { planning: "planning to pay", paid: "paid", not_attending: "not coming" };
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${Math.max(m, 1)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

export const STUB_JUL_STATUS: JulStatus = {
  attendance: { yes: 3, maybe: 1, no: 0, paid: 1, yes_names: ["Demo One", "Demo Three", "Demo Two"] },
  planner: { plans: 4, arrive_early: 2, planning_to_pay: 2, paid_waiting: 1, paid_confirmed: 1, not_attending: 0, guests: 3, shirt_use_jan: 2, shirt_new: 1,
    recent: [{ name: "Demo One", at: new Date(Date.now() - 2 * 3600e3).toISOString(), status: "planning", guests: 1 }] },
  top_picks: [{ slot: "thu-day", label: "Kennedy Space Center", count: 3, suggested: false }, { slot: "wed-night", label: "Mango's Tropical Cafe", count: 2, suggested: false }],
  suggested_pills: 1,
  shirt_orders: { orders: 1, shirts: 1, paid: 0 },
  details: [{ label: "Class Special Night", time: "From 5:00 p.m.", location_set: false }, { label: "Hospitality Suite", time: "Opens 4:00 p.m.", location_set: false }],
  activity: [],
};

export function MaintJulyStatus({ isDemo, accessToken = null }: { isDemo: boolean; accessToken?: string | null }) {
  const [s, setS] = useState<JulStatus | null>(isDemo ? STUB_JUL_STATUS : null);
  const [err, setErr] = useState(false);
  const [ask, setAsk] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    if (isDemo) return;
    void open(savedStatusCode());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, accessToken]);
  const open = async (c: string | null, typed = false) => {
    setErr(false); setWrong(false);
    try { setS(await supabaseRpc<JulStatus>("maint_jul_status", { p_pin: c ?? "" }, accessToken)); setAsk(false); if (typed) saveStatusCode(c); }
    catch (e) {
      if (/invalid pin/i.test(e instanceof Error ? e.message : String(e))) { if (!typed) saveStatusCode(null); setAsk(true); setWrong(typed); }
      else setErr(true);
    }
  };
  if (ask && !s) return (
    <form className="mt-3 space-y-1.5 border-t border-dashed pt-2.5 text-xs text-muted-foreground" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void open(code.trim(), true); }} data-testid="july-code-box">
      <label htmlFor="july-code">July 2027 status: enter the temporary code, or use Admin sign-in in Maintenance settings.</label>
      <div className="flex gap-2">
        <Input id="july-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="h-8 max-w-xs font-mono text-sm" />
        <Button type="submit" size="sm" className="h-8" disabled={!code.trim()}>Show status</Button>
      </div>
      {wrong && <p className="text-destructive">That code isn&rsquo;t valid, or it has ended.</p>}
    </form>
  );
  if (err) return <p className="mt-2 text-[11px] text-muted-foreground">July 2027 status couldn't load.</p>;
  if (!s) return <p className="mt-2 text-[11px] text-muted-foreground">Loading July 2027 status…</p>;
  const p = s.planner;
  const nothingYet = p.plans === 0 && s.attendance.yes + s.attendance.maybe === 0 && s.shirt_orders.orders === 0;
  const Stat = ({ n, label, sub }: { n: number; label: string; sub?: string }) => (
    <div className="flex items-baseline gap-1">
      <span className="text-sm font-semibold text-primary">{n}</span>
      <span className="text-muted-foreground">{label}{sub && <span className="text-[10px]"> ({sub})</span>}</span>
    </div>
  );
  return (
    <div className="mt-3 border-t border-dashed pt-2.5 text-xs" data-testid="maint-july-status">
      <p className="mb-1.5 flex items-center gap-1.5 font-semibold">
        <Palmtree className="h-3.5 w-3.5 text-primary" /> July 2027 · Orlando, Jul 14–18
      </p>
      {nothingYet && <p className="mb-1.5 text-muted-foreground">No July activity yet: nobody has used the July planner or been marked for Orlando.</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <Stat n={s.attendance.yes} label="marked attending" sub={`${s.attendance.maybe} maybe · ${s.attendance.no} not coming`} />
        <Stat n={p.plans} label="used the July planner" sub={`${p.arrive_early} arriving early`} />
        <Stat n={p.paid_confirmed} label="Special Night paid" sub={`${p.paid_waiting} waiting for confirmation · ${p.planning_to_pay} planning to pay · ${p.guests} guests`} />
        <Stat n={p.shirt_use_jan + p.shirt_new} label="shirt choices" sub={`${p.shirt_use_jan} using Jan shirt · ${p.shirt_new} new · ${s.shirt_orders.orders} July order${s.shirt_orders.orders === 1 ? "" : "s"}`} />
      </div>
      <div className="mt-1.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        <div>
          <p className="font-medium text-foreground">Top picks</p>
          {s.top_picks.length ? (
            <ul>{s.top_picks.slice(0, 5).map((t) => <li key={`${t.slot}-${t.label}`} className="text-muted-foreground">{t.label} <span className="text-[10px]">({SLOT[t.slot] ?? t.slot}) · {t.count}</span></li>)}</ul>
          ) : <p className="text-muted-foreground">None yet.</p>}
          {s.suggested_pills > 0 && <p className="text-[10px] text-muted-foreground">{s.suggested_pills} idea{s.suggested_pills === 1 ? "" : "s"} suggested by classmates</p>}
        </div>
        <div>
          <p className="font-medium text-foreground">Recent July updates</p>
          {p.recent.length ? (
            <ul>{p.recent.slice(0, 5).map((r) => <li key={`${r.name}-${r.at}`} className="text-muted-foreground"><span className="text-foreground">{r.name}</span>{r.status ? `, ${STATUS[r.status] ?? r.status}` : ""}{r.guests ? ` +${r.guests}` : ""} <span className="text-[10px]">· {ago(r.at)}</span></li>)}</ul>
          ) : <p className="text-muted-foreground">None yet.</p>}
        </div>
      </div>
      <p className="mt-1.5 text-muted-foreground">
        <span className="font-medium text-foreground">Rooms:</span>{" "}
        {s.details.map((d) => `${d.label} ${d.location_set ? "set" : "not set yet"}`).join(" · ")}
        {s.attendance.yes_names.length > 0 && <> · <span className="font-medium text-foreground">Attending:</span> {s.attendance.yes_names.join(", ")}</>}
      </p>
    </div>
  );
}
