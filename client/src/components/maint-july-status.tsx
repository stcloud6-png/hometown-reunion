import { useEffect, useState } from "react";
import { Palmtree } from "lucide-react";
import { MAINTENANCE_PIN, supabaseRpc } from "@/lib/reunion";

/** Maintenance-only July 2027 (Orlando) snapshot (owner, 2026-12-10). Data: maint_jul_status(p_pin), names only. */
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

export function MaintJulyStatus({ isDemo }: { isDemo: boolean }) {
  const [s, setS] = useState<JulStatus | null>(isDemo ? STUB_JUL_STATUS : null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (isDemo) return;
    supabaseRpc<JulStatus>("maint_jul_status", { p_pin: MAINTENANCE_PIN }).then(setS).catch(() => setErr(true));
  }, [isDemo]);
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
