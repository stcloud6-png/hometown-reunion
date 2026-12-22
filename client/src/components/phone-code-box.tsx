import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { codeRefused } from "@/lib/cluster-phones";

/** Maintenance on, no admin sign-in: a private temporary code shows the numbers until it ends (kickoff exception, 2026-12-22). */
export function PhoneCodeBox({ until, onSubmit, onForget }: { until: string | null; onSubmit: (code: string) => Promise<void>; onForget: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (until) return (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 rounded-md border border-dashed bg-muted/40 p-2 text-xs text-muted-foreground" data-testid="phone-code-on">
      <span>Numbers are on with the temporary code, until {new Date(until).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}. After that, use Admin sign-in.</span>
      <button type="button" className="underline underline-offset-2" onClick={onForget} data-testid="phone-code-forget">Forget the code on this device</button>
    </p>
  );
  const submit = async () => {
    setBusy(true); setError(null);
    try { await onSubmit(code.trim()); setCode(""); }
    catch (e) { setError(codeRefused(e) ? "That code isn't valid, or it has ended. Admin sign-in always works." : "Couldn't check the code just now. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <form className="mb-3 space-y-1.5 rounded-md border border-dashed bg-muted/40 p-2 text-xs text-muted-foreground" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void submit(); }} data-testid="phone-code-box">
      <label htmlFor="phone-code">To see classmates&rsquo; WhatsApp numbers, enter the temporary code, or use Admin sign-in in Maintenance settings.</label>
      <div className="flex gap-2">
        <Input id="phone-code" value={code} onChange={(e) => { setCode(e.target.value); setError(null); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="h-8 max-w-xs font-mono text-sm" data-testid="phone-code-input" />
        <Button type="submit" size="sm" className="h-8" disabled={busy || !code.trim()} data-testid="phone-code-submit">{busy ? "Checking…" : "Show numbers"}</Button>
      </div>
      {error && <p className="text-destructive" data-testid="phone-code-error">{error}</p>}
    </form>
  );
}
