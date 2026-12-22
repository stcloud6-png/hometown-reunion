import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createDemoCode, demoInvite, demoState, fetchDemoCodes, prettyCode, turnOffDemoCode, type DemoCode } from "@/lib/demo-codes";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Organizers (top level) → Demo codes: one code per person, visit log, instant off switch. */
export function DemoCodesTab({ opts }: { opts: { stub: boolean; accessToken: string | null } }) {
  const [codes, setCodes] = useState<DemoCode[] | null>(null);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = () => fetchDemoCodes(opts).then(setCodes).catch(() => { setCodes((c) => c ?? []); setError("Couldn't load the codes just now. Please try again."); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [opts.accessToken]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await load(); return true; }
    catch (e) { setError(`That didn't save. ${e instanceof Error ? e.message : "Please try again."}`); return false; }
    finally { setBusy(false); }
  };
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (label.trim() && await run(() => createDemoCode(opts, label.trim(), days))) setLabel("");
  };
  const copy = async (c: DemoCode) => {
    try { await navigator.clipboard.writeText(demoInvite(c)); setCopied(c.id); }
    catch { setError(`Couldn't copy. The code is ${prettyCode(c.code)}.`); }
  };
  return (
    <div className="space-y-4" data-testid="tab-demo-codes">
      <p className="text-sm text-muted-foreground">
        Let someone from another class look around the demo. It has made-up people only, and a code can&rsquo;t open our real site.
        Each code works in one browser at a time.
      </p>
      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
          Who is it for?
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Name, Class of 1988" className="mt-1 text-foreground" data-testid="input-demo-label" />
        </label>
        <label className="text-xs text-muted-foreground">
          Works for
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground" data-testid="select-demo-days">
            {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}
          </select>
        </label>
        <Button type="submit" disabled={busy || !label.trim()} data-testid="button-demo-create">Create code</Button>
      </form>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {codes === null ? <p className="text-sm text-muted-foreground">Loading…</p> : codes.length === 0 ? <p className="text-sm text-muted-foreground">No codes yet.</p> : (
        <ul className="divide-y" data-testid="list-demo-codes">
          {codes.map((c) => {
            const st = demoState(c);
            return (
              <li key={c.id} className="space-y-1.5 py-3 text-sm" data-testid="demo-code">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-medium">{c.label}</span>
                  <span className="font-mono">{prettyCode(c.code)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {st === "active" ? `Works until ${when(c.expires_at)} ET` : st === "off" ? `Turned off ${when(c.turned_off_at!)} ET` : `Ended ${when(c.expires_at)} ET`}
                  {c.by ? `. Created by ${c.by}` : ""}
                </p>
                {c.visits.length === 0 ? <p className="text-xs text-muted-foreground">Not used yet</p> : (
                  <details className="text-xs">
                    <summary className="cursor-pointer">{c.visits.length === 20 ? "Latest 20 visits" : `${c.visits.length} visit${c.visits.length === 1 ? "" : "s"}`}, last seen {when(c.visits[0].last_seen_at)} ET</summary>
                    <ul className="mt-1 space-y-1 pl-4 text-muted-foreground">
                      {c.visits.map((v) => <li key={v.started_at}>{when(v.started_at)} ET: {v.screens.length ? v.screens.join(", ") : "opened the demo"}</li>)}
                    </ul>
                  </details>
                )}
                {st === "active" && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="outline" className="h-8" onClick={() => void copy(c)} data-testid="button-demo-copy">{copied === c.id ? "Copied" : "Copy invitation"}</Button>
                    <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => void run(() => turnOffDemoCode(opts, c.id))} data-testid="button-demo-off">Turn off now</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
