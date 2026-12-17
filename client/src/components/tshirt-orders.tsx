import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CopyPaidList, ShirtRequestsReview } from "@/components/shirt-requests";
import type { Opts } from "@/lib/shirt-requests";
import { SIZES, tshirtCsv, tshirtTotals, type Size, type TshirtApi, type TshirtHistoryRow, type TshirtOrder, type TshirtSave } from "@/lib/tshirts";

type Filter = "all" | "paid" | "unpaid" | "nosize";
const toSave = (o: TshirtOrder): TshirtSave => ({ id: o.id, roster_id: o.roster_id, name_text: o.on_roster ? null : o.name, size: o.size, qty: o.qty, paid: o.paid, shirt_only: o.shirt_only, note: o.note });

function SizeSelect({ value, onChange, disabled, testid }: { value: Size | null; onChange: (s: Size | null) => void; disabled?: boolean; testid: string }) {
  return (
    <select className="h-7 rounded border bg-background px-1 text-xs" value={value ?? ""} disabled={disabled}
      onChange={(e) => onChange((e.target.value || null) as Size | null)} data-testid={testid}>
      <option value="">?</option>
      {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function OrderRow({ o, busy, onSave, onDelete, onAddAnother }: {
  o: TshirtOrder; busy: boolean; onSave: (s: TshirtSave) => void; onDelete: () => void; onAddAnother: () => void;
}) {
  const [note, setNote] = useState(o.note ?? "");
  useEffect(() => setNote(o.note ?? ""), [o.note]);
  const s = toSave(o);
  return (
    <tr className={cn("border-b align-middle", !o.paid && "bg-amber-50/60 dark:bg-amber-900/10")} data-testid="tshirt-row">
      <td className="py-1 pr-2">
        <span className="font-medium">{o.name}</span>
        {!o.on_roster && <span className="ml-1 text-[10px] text-muted-foreground">(not on class list)</span>}
      </td>
      <td className="pr-2"><SizeSelect value={o.size} disabled={busy} onChange={(size) => onSave({ ...s, size })} testid="tshirt-size" /></td>
      <td className="pr-2">
        <input type="number" min={1} max={20} className="h-7 w-12 rounded border bg-background px-1 text-xs" defaultValue={o.qty} key={`${o.id}-${o.qty}`}
          disabled={busy} onBlur={(e) => { const q = Math.max(1, Math.min(20, Number(e.target.value) || 1)); if (q !== o.qty) onSave({ ...s, qty: q }); }}
          data-testid="tshirt-qty" />
      </td>
      <td className="pr-2 text-center">
        <input type="checkbox" checked={o.paid} disabled={busy} onChange={(e) => onSave({ ...s, paid: e.target.checked })} aria-label="Paid" data-testid="tshirt-paid" />
        {o.paid && o.paid_on && <span className="block text-[10px] text-muted-foreground">{o.paid_on.slice(5).replace("-", "/")}</span>}
      </td>
      <td className="pr-2 text-center">
        <input type="checkbox" checked={o.shirt_only} disabled={busy} onChange={(e) => onSave({ ...s, shirt_only: e.target.checked })} aria-label="Shirt only" data-testid="tshirt-so" />
      </td>
      <td className="pr-2">
        <input className="h-7 w-full min-w-[6rem] rounded border bg-background px-1 text-xs" value={note} disabled={busy} placeholder="note"
          onChange={(e) => setNote(e.target.value)} onBlur={() => { if ((note || null) !== (o.note || null)) onSave({ ...s, note: note || null }); }}
          data-testid="tshirt-note" />
      </td>
      <td className="whitespace-nowrap">
        <button type="button" className="px-1 text-xs text-primary hover:underline disabled:opacity-50" disabled={busy} onClick={onAddAnother} title="Add another size for this person" data-testid="tshirt-add-another">+ size</button>
        <button type="button" className="px-1 text-xs text-destructive hover:underline disabled:opacity-50" disabled={busy} onClick={onDelete} data-testid="tshirt-delete">Remove</button>
      </td>
    </tr>
  );
}

function AddOrder({ api, reunion, preset, onAdded, onCancel }: {
  api: TshirtApi; reunion: string; preset: { roster_id: string | null; name: string } | null; onAdded: () => void; onCancel: () => void;
}) {
  const { toast } = useToast();
  const [q, setQ] = useState(preset?.name ?? "");
  const [who, setWho] = useState<{ roster_id: string | null; name: string } | null>(preset);
  const [hits, setHits] = useState<{ roster_id: string; name: string }[]>([]);
  const [size, setSize] = useState<Size | null>(null);
  const [qty, setQty] = useState(1);
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (who || q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => api.searchNames(reunion, q.trim()).then((h) => setHits(h ?? [])).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, who]);
  const save = async () => {
    const target = who ?? (q.trim() ? { roster_id: null, name: q.trim() } : null);
    if (!target) return;
    setBusy(true);
    try {
      await api.save(reunion, { id: null, roster_id: target.roster_id, name_text: target.roster_id ? null : target.name, size, qty, paid, shirt_only: false, note: null });
      toast({ title: `Added: ${target.name}${size ? ` (${qty} × ${size})` : ""}` });
      onAdded();
    } catch (e) {
      toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2 rounded-md border bg-muted/40 p-3" data-testid="tshirt-add-form">
      <div className="relative">
        <Input value={who ? who.name : q} onChange={(e) => { setWho(null); setQ(e.target.value); }} placeholder="Classmate's name" disabled={!!preset} data-testid="tshirt-add-name" />
        {!who && hits.length > 0 && (
          <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover text-sm shadow">
            {hits.map((h) => (
              <li key={h.roster_id}><button type="button" className="w-full px-2 py-1 text-left hover:bg-muted" onClick={() => setWho(h)}>{h.name}</button></li>
            ))}
          </ul>
        )}
        {!who && q.trim().length >= 2 && <p className="mt-1 text-[11px] text-muted-foreground">Pick from the list, or save as typed if they&rsquo;re not on the class list.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1">Size <SizeSelect value={size} onChange={setSize} testid="tshirt-add-size" /></label>
        <label className="flex items-center gap-1">Qty <input type="number" min={1} max={20} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} className="h-7 w-12 rounded border bg-background px-1" /></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Paid</label>
        <Button size="sm" className="h-7 text-xs" disabled={busy || !(who || q.trim())} onClick={save} data-testid="tshirt-add-save">Add</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

const describe = (h: TshirtHistoryRow) => {
  const o = h.old ?? {}, n = h.new ?? {};
  if (h.action.startsWith("add")) return `added ${h.name} (${n.qty ?? 1} × ${n.size ?? "no size"}${n.paid ? ", paid" : ""})`;
  if (h.action.startsWith("delete")) return `removed ${h.name}'s ${o.size ?? "no-size"} line`;
  const parts: string[] = [];
  if (o.size !== n.size) parts.push(`size ${o.size ?? "?"} → ${n.size ?? "?"}`);
  if (o.qty !== n.qty) parts.push(`qty ${o.qty} → ${n.qty}`);
  if (o.paid !== n.paid) parts.push(n.paid ? "marked paid" : "marked not paid");
  if (o.shirt_only !== n.shirt_only) parts.push(n.shirt_only ? "shirt only" : "not shirt only");
  if ((o.note ?? null) !== (n.note ?? null)) parts.push("note changed");
  return `${h.name}: ${parts.join(", ") || "no change"}`;
};

/** The T-shirts tab: totals per size, the order list (edit in place), add, export, history. */
export function TshirtOrders({ api, reunion, label, opts, onRequestDecided }: { api: TshirtApi; reunion: string; label: string; opts: Opts; onRequestDecided?: () => void }) {
  const { toast } = useToast();
  const [orders, setOrders] = useState<TshirtOrder[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adding, setAdding] = useState<null | { preset: { roster_id: string | null; name: string } | null }>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<TshirtHistoryRow[] | null>(null);

  const load = () => api.list(reunion).then((r) => setOrders(r ?? [])).catch((e) => {
    setOrders([]);
    toast({ title: "Couldn't load the shirt orders", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [reunion]);
  useEffect(() => { if (showHistory) api.history(reunion).then((h) => setHistory(h ?? [])).catch(() => setHistory([])); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [showHistory, orders]);

  const totals = useMemo(() => tshirtTotals(orders ?? []), [orders]);
  const shown = useMemo(() => (orders ?? []).filter((o) =>
    (filter === "all" || (filter === "paid" && o.paid) || (filter === "unpaid" && !o.paid) || (filter === "nosize" && !o.size))
    && (!q.trim() || o.name.toLowerCase().includes(q.trim().toLowerCase()))), [orders, filter, q]);

  const save = async (s: TshirtSave) => {
    setBusyId(s.id);
    // Show the change at once; the reload below brings the saved values (or puts things back if it failed).
    setOrders((prev) => prev && prev.map((o) => (o.id === s.id ? { ...o, size: s.size, qty: s.qty, paid: s.paid, shirt_only: s.shirt_only, note: s.note } : o)));
    try { await api.save(reunion, s); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { await load(); setBusyId(null); }
  };
  const remove = async (o: TshirtOrder) => {
    if (!window.confirm(`Remove ${o.name}'s ${o.size ?? "no-size"} line (${o.qty} shirt${o.qty > 1 ? "s" : ""})?`)) return;
    setBusyId(o.id);
    try { await api.remove(reunion, o.id); await load(); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusyId(null); }
  };
  const download = () => {
    const blob = new Blob([tshirtCsv(orders ?? [])], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bhs87-tshirts-${reunion}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (orders === null) return <p className="text-xs text-muted-foreground">Loading…</p>;
  return (
    <div className="min-w-0 max-w-full space-y-3">
      <p className="text-xs text-muted-foreground">{label} reunion shirts. Only you can see this list. Changes save as you make them.</p>
      <ShirtRequestsReview opts={opts} reunion={reunion} onDecided={() => { void load(); onRequestDecided?.(); }} />
      <CopyPaidList opts={opts} reunion={reunion} refreshKey={orders} />

      <div className="overflow-x-auto rounded-md border" data-testid="tshirt-totals">
        <table className="w-full text-xs">
          <thead className="bg-muted/60"><tr><th className="px-2 py-1 text-left">Size</th>{totals.bySize.map((t) => <th key={t.size} className="px-2 py-1">{t.size}</th>)}<th className="px-2 py-1">Total</th></tr></thead>
          <tbody>
            <tr><td className="px-2 py-1 font-medium">Paid</td>{totals.bySize.map((t) => <td key={t.size} className="px-2 text-center">{t.paid || ""}</td>)}<td className="px-2 text-center font-semibold">{totals.paidShirts}</td></tr>
            <tr><td className="px-2 py-1 font-medium">Not paid</td>{totals.bySize.map((t) => <td key={t.size} className="px-2 text-center">{t.unpaid || ""}</td>)}<td className="px-2 text-center font-semibold">{totals.unpaidShirts}</td></tr>
          </tbody>
        </table>
        <p className="border-t px-2 py-1 text-[11px] text-muted-foreground">
          {totals.paidPeople} people paid · {totals.unpaidPeople} not paid yet{totals.noSize ? ` · ${totals.noSize} listed without a size (likely no shirt requested; not counted)` : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "paid", "unpaid", "nosize"] as Filter[]).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} data-testid={`tshirt-filter-${f}`}
            className={cn("rounded-full border px-2 py-0.5 text-xs", filter === f ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {{ all: "All", paid: "Paid", unpaid: "Not paid", nosize: "No size" }[f]}
          </button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a name" className="h-7 w-36 text-xs" data-testid="tshirt-find" />
        <div className="flex gap-2 sm:ml-auto">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={download} data-testid="tshirt-download">Download (Excel)</Button>
          <Button size="sm" className="h-7 text-xs" onClick={() => setAdding({ preset: null })} data-testid="tshirt-add">+ Add order</Button>
        </div>
      </div>

      {adding && <AddOrder api={api} reunion={reunion} preset={adding.preset} onCancel={() => setAdding(null)} onAdded={() => { setAdding(null); void load(); }} />}

      <div className="max-h-[45vh] max-w-full overflow-auto">
        <table className="w-full text-xs" data-testid="tshirt-table">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-1">Name</th><th>Size</th><th>Qty</th><th className="text-center">Paid</th>
              <th className="text-center" title="Buying a shirt but not coming">Shirt only</th><th>Note</th><th />
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <OrderRow key={o.id} o={o} busy={busyId === o.id} onSave={save} onDelete={() => remove(o)}
                onAddAnother={() => setAdding({ preset: { roster_id: o.roster_id, name: o.name } })} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">No orders match.</p>}
      </div>

      <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShowHistory((v) => !v)} data-testid="tshirt-history-toggle">
        {showHistory ? "Hide change history" : "Show change history"}
      </button>
      {showHistory && (
        <ul className="max-h-48 divide-y overflow-y-auto text-xs" data-testid="tshirt-history">
          {(history ?? []).length === 0 && <li className="py-2 text-muted-foreground">No changes yet.</li>}
          {(history ?? []).map((h, i) => (
            <li key={i} className="py-1">
              {describe(h)}{h.action.includes("request approved") ? " (request approved)" : ""}
              <span className="ml-1 text-muted-foreground">({new Date(h.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET{h.by_name ? `, ${h.by_name}` : ""})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
