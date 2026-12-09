import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchPaymentInfo, type PaymentInfo } from "@/lib/payment-info";

/**
 * Orlando 40th (July 2027): how to pay. Opens from bhs87.com/#/?tab=orlando-pay
 * (linked from /orlando-2027). Signed-out visitors are asked to sign in; the
 * database decides who sees the details.
 */
export function OrlandoPayDialog({ open, onOpenChange, stub, accessToken, canView, onSignIn }: {
  open: boolean; onOpenChange: (v: boolean) => void; stub: boolean; accessToken: string | null; canView: boolean; onSignIn: () => void;
}) {
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open || !canView) return;
    setError(false);
    fetchPaymentInfo({ stub, accessToken }).then(setInfo).catch(() => setError(true));
  }, [open, canView, stub, accessToken]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto p-4 sm:p-6" data-testid="dialog-orlando-pay">
        <DialogHeader>
          <DialogTitle>Orlando 40th &middot; July 14&ndash;18, 2027</DialogTitle>
          <DialogDescription>How to pay for the BHS Class of &rsquo;87 events. <a href="/orlando-2027" className="underline underline-offset-2">See the schedule</a>.</DialogDescription>
        </DialogHeader>
        {!canView ? (
          <div className="space-y-3 py-2 text-sm" data-testid="text-orlando-pay-signin">
            <p className="font-medium">$40 per classmate &middot; $30 per guest</p>
            <p>A separate payment from January in Panama ($50 per person, $40 for a plus-one): paying for one doesn&rsquo;t cover the other.</p>
            <p>Sign in with your class name to see how to pay.</p>
            <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onSignIn} data-testid="button-orlando-pay-signin">
              Find my name &amp; sign in
            </button>
          </div>
        ) : error ? (
          <p className="py-4 text-sm text-destructive">Couldn&rsquo;t load the payment details. Please try again in a moment.</p>
        ) : !info ? (
          <p className="py-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-3 text-sm" data-testid="orlando-pay-details">
            <p className="font-medium">{info.info.fee_note}</p>
            <ul className="space-y-2">
              {info.info.methods.map((m) => (
                <li key={m.label} className="rounded-md border bg-muted/40 p-3">
                  <p className="font-medium">{m.label}</p>
                  {m.lines.map((l) => <p key={l} className="select-all">{l}</p>)}
                </li>
              ))}
            </ul>
            <div className="rounded-md border border-amber-400 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950/60 dark:text-amber-50" data-testid="orlando-pay-separate">
              <p className="font-semibold">Separate from January</p>
              <p>Two events, two payments, two prices. Paying for one doesn&rsquo;t cover the other.</p>
              <ul className="mt-1 list-disc pl-5">
                <li><span className="font-semibold">July, Orlando:</span> $40 per classmate, $30 per guest (this page).</li>
                <li><span className="font-semibold">January, Panama:</span> $50 per person, $40 for a plus-one (Dinner/Dance, Jan 20).</li>
              </ul>
            </div>
            <ol className="list-decimal space-y-1 pl-5" data-testid="orlando-pay-steps">
              <li>Send it by Zelle directly to Ralph, as above.</li>
              <li>In the memo field write <span className="font-semibold">July</span> and your name (and your guest&rsquo;s).</li>
              <li>Let Ralph know: text him at the number above or email him directly, and tap &ldquo;I&rsquo;ve paid&rdquo; in the July planner.</li>
            </ol>
            <p className="text-xs text-muted-foreground">For classmates only: please don&rsquo;t share these details outside the class.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
