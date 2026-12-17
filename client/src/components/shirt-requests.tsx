import { useEffect, useRef, useState } from "react";
import { ClipboardCopy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { SIZES } from "@/lib/tshirts";
import {
  decideShirtRequest, fetchMyShirts, fetchPaidSummary, fetchPendingRequests, paidListText, requestText, sendShirtRequest, shirtError, shirtText, withdrawShirtRequest,
  type MyOrder, type MyShirts, type Opts, type PendingRequest, type RequestKind,
} from "@/lib/shirt-requests";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
const field = "h-8 rounded-md border bg-background px-2 text-sm";

/** Organizers: copy the paid list as plain text for an email. The text is shown first, so they see what they're sending. */
export function CopyPaidList({ opts, reunion, refreshKey }: { opts: Opts; reunion: string; refreshKey?: unknown }) {
  const { toast } = useToast();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let cancelled = false;
    setText(null); setError(null);
    // Loaded ahead of the click: phones only allow copying straight from a tap.
    fetchPaidSummary(opts, reunion).then((s) => !cancelled && setText(paidListText(s))).catch((e) => !cancelled && setError(shirtError(e)));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.stub, opts.accessToken, reunion, refreshKey]);
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "List copied", description: "Paste it into your email to the group." });
    } catch {
      setShow(true);
      window.setTimeout(() => { box.current?.focus(); box.current?.select(); }, 50);
      toast({ title: "Your browser blocked the copy", description: "The list is selected below. Copy it from there." });
    }
  };
  return (
    <div className="space-y-2 rounded-md border border-primary/40 p-3" data-testid="copy-paid-list">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="h-8 gap-1.5 text-xs" disabled={!text} onClick={() => void copy()} data-testid="button-copy-paid-list">
          <ClipboardCopy className="h-4 w-4" /> Copy list for email
        </Button>
        <button type="button" className="text-xs text-primary hover:underline disabled:opacity-50" disabled={!text} onClick={() => setShow((v) => !v)} data-testid="button-preview-paid-list">
          {show ? "Hide preview" : "Preview"}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">{error ? `Couldn't load the list to copy. ${error}` : "Organizers only. Who's paid, shirt sizes and totals, up to date. No unpaid orders or contact details."}</p>
      {show && text && <textarea ref={box} readOnly value={text} rows={12} className="w-full rounded-md border bg-background p-2 font-mono text-xs" aria-label="Paid list text" data-testid="text-paid-list-preview" />}
    </div>
  );
}

type Draft = { kind: RequestKind; order: MyOrder | null };

/** A classmate's own shirts for one reunion. Orders are locked; changes go to the class organizer/treasurer as a request. */
export function MyShirtOrders({ opts, reunion, children }: { opts: Opts; reunion: string; children?: React.ReactNode }) {
  const { toast } = useToast();
  const [mine, setMine] = useState<MyShirts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [size, setSize] = useState("");
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setMine(null); setError(null); setDraft(null);
    fetchMyShirts(opts, reunion).then((m) => !cancelled && setMine(m)).catch(() => !cancelled && setError("Couldn't load your shirt order. Please try again in a moment."));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.stub, opts.accessToken, reunion]);
  if (error) return <p className="text-xs text-destructive">{error}</p>;
  if (!mine) return <p className="text-xs text-muted-foreground">Loading your shirt order…</p>;

  const pending = mine.requests.filter((r) => r.status === "pending");
  const answered = mine.requests.filter((r) => r.status !== "pending").slice(0, 3);
  // July, nothing ordered yet: the first choice (passed in by the page) goes straight to the treasurer.
  if (children && mine.orders.length === 0 && mine.requests.length === 0) return <>{children}</>;

  const start = (kind: RequestKind, order: MyOrder | null) => { setDraft({ kind, order }); setSize(order?.size ?? ""); setQty(order?.qty ?? 1); setNote(""); };
  const run = async (fn: () => Promise<MyShirts>, ok: string) => {
    setBusy(true);
    try { setMine(await fn()); setDraft(null); toast({ title: ok }); }
    catch (e) { toast({ title: "That didn't go through", description: shirtError(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const same = draft?.kind === "change" && draft.order?.size === size && draft.order.qty === qty;
  const maxQty = draft?.kind === "change" && draft.order ? (draft.order.paid ? draft.order.qty : Math.max(5, draft.order.qty)) : 5;
  return (
    <div className="mt-2 space-y-2 border-t pt-2" data-testid="my-shirt-orders">
      <p className="font-medium">Your T-shirt order</p>
      {mine.orders.length === 0 && <p>No shirt order on file.</p>}
      <ul className="space-y-1">
        {mine.orders.map((o) => {
          const waiting = pending.some((r) => r.order_id === o.id);
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="my-shirt-order">
              <span><span className="font-medium">{shirtText(o.size, o.qty)}</span> <span className="text-xs text-muted-foreground">({o.paid ? "paid" : "not paid yet"})</span></span>
              {!waiting && (
                <span className="flex gap-3 text-xs">
                  <button type="button" className="py-1 text-primary hover:underline" onClick={() => start("change", o)} data-testid="button-shirt-change">Request a change</button>
                  <button type="button" className="py-1 text-muted-foreground hover:underline" onClick={() => start("remove", o)} data-testid="button-shirt-remove">Ask to cancel</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {pending.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-950" data-testid="my-shirt-pending">
          <span>Waiting for the class organizer/treasurer. {requestText(r)}</span>
          <button type="button" className="py-1 underline disabled:opacity-50" disabled={busy} onClick={() => void run(() => withdrawShirtRequest(opts, reunion, r.id), "Request withdrawn")} data-testid="button-shirt-withdraw">Withdraw</button>
        </div>
      ))}
      {answered.map((r) => (
        <p key={r.id} className="text-xs text-muted-foreground" data-testid="my-shirt-answered">
          {r.status === "approved" ? "Approved" : "Declined"}{r.decided_at ? ` ${day(r.decided_at)}` : ""}. {requestText(r)}{r.decision_note ? `. Note: ${r.decision_note}` : ""}
        </p>
      ))}
      {!draft && !pending.some((r) => r.kind === "add") && (
        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => start("add", null)} data-testid="button-shirt-add">{mine.orders.length ? "Request another shirt" : "Request a shirt"}</Button>
      )}
      {draft && (
        <div className="space-y-2 rounded-md border bg-background p-2" data-testid="shirt-request-form">
          <p className="text-xs font-medium">
            {draft.kind === "add" ? "Request a shirt" : `${draft.kind === "change" ? "Change" : "Cancel"} ${shirtText(draft.order!.size, draft.order!.qty)}${draft.kind === "remove" ? "?" : ""}`}
          </p>
          {draft.kind !== "remove" && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-1">Size
                <select value={size} onChange={(e) => setSize(e.target.value)} className={field} data-testid="shirt-request-size">
                  <option value="">Pick…</option>
                  {SIZES.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1">Qty
                <select value={qty} onChange={(e) => setQty(Number(e.target.value))} className={field} data-testid="shirt-request-qty">
                  {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          )}
          <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note (optional)" className={`${field} w-full`} data-testid="shirt-request-note" />
          <p className="text-xs text-muted-foreground">
            Your order changes only after the class organizer/treasurer approves it.{draft.kind === "add" ? " They'll confirm the cost." : ""}
          </p>
          <div className="flex gap-2">
            <Button size="sm" className="h-8 text-xs" disabled={busy || same || (draft.kind !== "remove" && !size)} data-testid="button-shirt-send"
              onClick={() => void run(() => sendShirtRequest(opts, reunion, { kind: draft.kind, order: draft.order, size: draft.kind === "remove" ? null : size, qty: draft.kind === "remove" ? null : qty, note: note.trim() }), "Request sent")}>
              Send request
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setDraft(null)}>Never mind</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Treasurer: requests waiting for an answer, at the top of the T-shirts tab. Approving updates the order. */
export function ShirtRequestsReview({ opts, reunion, onDecided }: { opts: Opts; reunion: string; onDecided: () => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<PendingRequest[]>([]);
  const [error, setError] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const load = () => fetchPendingRequests(opts, reunion).then((r) => { setRows(r ?? []); setError(false); }).catch(() => setError(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [reunion, opts.accessToken]);
  const decide = async (r: PendingRequest, approve: boolean) => {
    if (approve && r.kind === "remove" && r.now_paid && !window.confirm(`${r.name}'s ${shirtText(r.now_size, r.now_qty)} is already paid. Approving removes the order, and any refund is up to you. Continue?`)) return;
    setBusy(r.id);
    try {
      await decideShirtRequest(opts, r.id, approve, (notes[r.id] ?? "").trim());
      toast({ title: approve ? `Approved. ${r.name}'s order is updated.` : `Declined. ${r.name}'s order stays as it was.` });
      onDecided();
    } catch (e) { toast({ title: "That didn't save", description: shirtError(e), variant: "destructive" }); }
    finally { await load(); setBusy(null); }
  };
  if (error) return <p className="text-xs text-destructive">Couldn&rsquo;t load the shirt requests. Please reopen this window.</p>;
  if (rows.length === 0) return null;
  return (
    <section className="space-y-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-amber-950" data-testid="shirt-requests-review">
      <p className="text-sm font-semibold">{rows.length} shirt request{rows.length === 1 ? "" : "s"} waiting for you</p>
      <ul className="divide-y divide-amber-200">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 py-2 text-sm" data-testid="shirt-request-row">
            <p>
              <span className="font-medium">{r.name}</span> <span className="text-xs">({day(r.created_at)})</span><br />
              {requestText(r, r.kind === "add" || r.missing ? undefined : { size: r.now_size, qty: r.now_qty })}{r.now_paid ? " (paid)" : r.now_paid === false ? " (not paid)" : ""}
            </p>
            {r.note && <p className="text-xs">&ldquo;{r.note}&rdquo;</p>}
            {r.missing && <p className="text-xs">That order was already removed, so this can only be declined.</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" className="h-8 text-xs" disabled={busy !== null || r.missing} onClick={() => void decide(r, true)} data-testid="button-shirt-approve">Approve</Button>
              <Button size="sm" variant="outline" className="h-8 bg-white text-xs text-amber-950" disabled={busy !== null} onClick={() => void decide(r, false)} data-testid="button-shirt-decline">Decline</Button>
              <input value={notes[r.id] ?? ""} maxLength={300} onChange={(e) => setNotes((m) => ({ ...m, [r.id]: e.target.value }))} placeholder="Note to them (optional)" aria-label={`Note to ${r.name}`}
                className="h-8 min-w-[10rem] flex-1 rounded-md border border-amber-300 bg-white px-2 text-xs" data-testid="shirt-decision-note" />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs">Approving updates the order. New shirts are added as not paid.</p>
    </section>
  );
}

/** Treasurer, at sign-in: requests are waiting. Comes back every visit until each one is answered. */
export function ShirtRequestsNotice({ count, enabled, onReview }: { count: number; enabled: boolean; onReview: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (!enabled || hidden || count === 0) return null;
  return (
    <div className="fixed inset-x-3 bottom-36 z-50 mx-auto max-w-md rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg" role="status" data-testid="shirt-requests-notice">
      <p className="font-semibold">{count} T-shirt request{count === 1 ? " needs" : "s need"} your answer</p>
      <p>Orders stay as they are until you approve or decline.</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" className="h-8 text-xs" onClick={onReview} data-testid="button-shirt-requests-review">Review</Button>
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setHidden(true)}>Later</Button>
      </div>
    </div>
  );
}
