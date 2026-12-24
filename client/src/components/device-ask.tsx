import { useEffect, useState } from "react";
import { MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { deviceAnswerFor, deviceTable, deviceType, IDLE_MINUTES, sharedAndIdle, touchActivity, type DeviceOwner, type DeviceStat } from "@/lib/device";
import { saveDeviceAnswer, supabaseRpc } from "@/lib/reunion";

type Opts = { stub: boolean; accessToken: string | null };

/** First question after signing in on a device. Closing it without an answer asks again at the next visit. */
export function DeviceAsk({ open, email, opts, onDone }: { open: boolean; email: string | null; opts: Opts; onDone: () => void }) {
  const { toast } = useToast();
  const answer = (kind: DeviceOwner) => {
    if (!email) return;
    saveDeviceAnswer(kind, email);
    // Only a tally; never hold up the classmate if it can't be saved.
    if (!opts.stub && opts.accessToken) void supabaseRpc("device_count", { p_device: deviceType(navigator.userAgent, navigator.maxTouchPoints), p_own: kind === "own" }, opts.accessToken).catch(() => { /* not counted */ });
    toast(kind === "own"
      ? { title: "This device will remember you", description: "You can sign out any time." }
      : { title: "This device won't remember you", description: `You'll be signed out when you close the browser, or after ${IDLE_MINUTES} minutes without activity.` });
    onDone();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onDone(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md p-4 sm:p-6" onPointerDownOutside={(e) => e.preventDefault()} data-testid="dialog-device-ask">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8 text-left"><MonitorSmartphone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> Is this your own device?</DialogTitle>
          <DialogDescription className="text-left">If it is, you won&rsquo;t need a new sign-in link each time you come back.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Button className="h-auto w-full justify-start whitespace-normal p-3 text-left" onClick={() => answer("own")} data-testid="device-own">
            <span><span className="block font-medium">Yes, remember me</span><span className="block text-xs font-normal opacity-90">My own phone, tablet or computer</span></span>
          </Button>
          <Button variant="outline" className="h-auto w-full justify-start whitespace-normal p-3 text-left" onClick={() => answer("shared")} data-testid="device-shared">
            <span><span className="block font-medium">No, it&rsquo;s shared or public</span><span className="block text-xs font-normal text-muted-foreground">Library, hotel, work or someone else&rsquo;s. Signs you out when you close the browser.</span></span>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground" data-testid="device-privacy">We count phones, tablets and computers, and own or shared, so we know what to design for. Your name isn&rsquo;t saved with the count.</p>
      </DialogContent>
    </Dialog>
  );
}

/** Shared device: signs out after 30 minutes without a tap, key or scroll. */
export function useSharedIdleSignOut(email: string | null, signOut: () => void) {
  const { toast } = useToast();
  useEffect(() => {
    if (!email) return;
    let lastTouch = 0;
    const check = () => {
      if (!sharedAndIdle(email)) return false;
      signOut();
      toast({ title: "You've been signed out", duration: 86_400_000, description: `No activity for ${IDLE_MINUTES} minutes on a shared device.` });
      return true;
    };
    const active = () => {
      // Check first: waking a computer that sat for an hour must sign out, not count as activity.
      const now = Date.now();
      if (now - lastTouch < 5_000 || deviceAnswerFor(email) !== "shared" || check()) return;
      lastTouch = now; touchActivity(now);
    };
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, active, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", check);
    const t = window.setInterval(check, 30_000);
    return () => { events.forEach((e) => window.removeEventListener(e, active, { capture: true })); document.removeEventListener("visibilitychange", check); window.clearInterval(t); };
  }, [email, signOut, toast]);
}

const STUB_STATS: DeviceStat[] = [{ device: "phone", own: true, total: 14, last30: 9 }, { device: "computer", own: true, total: 8, last30: 5 }, { device: "computer", own: false, total: 2, last30: 2 }];

/** Organizers → History: totals only, there are no names behind them. */
export function DeviceStatsPanel({ opts }: { opts: Opts }) {
  const [rows, setRows] = useState<DeviceStat[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (opts.stub) { setRows(STUB_STATS); return; }
    supabaseRpc<DeviceStat[]>("org_device_stats", {}, opts.accessToken).then((r) => setRows(r ?? [])).catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.accessToken]);
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="device-stats">
      <h3 className="text-sm font-semibold">What classmates sign in with</h3>
      {failed ? <p className="text-xs text-muted-foreground">Couldn&rsquo;t load the totals. Close and reopen this window to try again.</p>
        : !rows ? <p className="text-xs text-muted-foreground">Loading…</p>
        : !rows.length ? <p className="text-xs text-muted-foreground">No answers yet.</p> : (
        <table className="w-full max-w-md text-sm">
          <thead><tr className="text-xs text-muted-foreground"><th className="text-left font-normal">Device</th><th className="text-right font-normal">Own</th><th className="text-right font-normal">Shared</th><th className="text-right font-normal">Last 30 days</th></tr></thead>
          <tbody>{deviceTable(rows).map((r) => <tr key={r.device}><td>{r.label}</td><td className="text-right tabular-nums">{r.own}</td><td className="text-right tabular-nums">{r.shared}</td><td className="text-right tabular-nums">{r.last30}</td></tr>)}</tbody>
        </table>
      )}
      <p className="text-xs text-muted-foreground">Counts answers, not people: someone with a phone and a computer counts twice, and signing out and back in counts again. No names are kept.</p>
    </section>
  );
}
