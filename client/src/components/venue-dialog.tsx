import { useEffect, useState } from "react";
import { KeyRound, MapPin } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { supabaseRpc, VENUE_ADDRESS, VENUE_NAME } from "@/lib/reunion";

type Opts = { stub: boolean; accessToken: string | null };

/** What to tell the guard at the marina gate: kept in the database, only for signed-in classmates (owner, 2026-12-11). */
export async function fetchGateWord(o: Opts): Promise<string | null> {
  if (o.stub) return "Demo access words";
  if (!o.accessToken) return null;
  return supabaseRpc<string | null>("class_note", { p_key: "venue_gate" }, o.accessToken);
}

/** The gate line on its own (used in the venue window). */
export function VenueGateNote({ opts, signedIn, onSignIn }: { opts: Opts; signedIn: boolean; onSignIn?: () => void }) {
  const [word, setWord] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!signedIn) { setWord(null); return; }
    fetchGateWord(opts).then(setWord).catch(() => setWord(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, opts.accessToken]);
  return (
    <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" data-testid="venue-gate">
      <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      {signedIn && word ? (
        <p>There&rsquo;s a gate at the entrance to the marina. Tell the guard you&rsquo;re with the <strong data-testid="venue-gate-word">{word}</strong>.</p>
      ) : signedIn && word === undefined ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : signedIn ? (
        <p>There&rsquo;s a gate at the entrance to the marina, and you&rsquo;ll need to tell the guard who you&rsquo;re with. Claim your name on the class list to see what to say.</p>
      ) : (
        <div className="space-y-2">
          <p>There&rsquo;s a gate at the entrance to the marina, and you&rsquo;ll need to tell the guard who you&rsquo;re with. Sign in to see what to say.</p>
          {onSignIn && <Button size="sm" onClick={onSignIn} data-testid="venue-signin">Sign in</Button>}
        </div>
      )}
    </div>
  );
}

/** "Getting there" for the BHS '87 Dinner/Dance: venue for everyone; the gate words after sign-in. bhs87.com/#/?tab=venue */
export function VenueDialog({ open, onOpenChange, opts, signedIn, onSignIn }: { open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; signedIn: boolean; onSignIn?: () => void }) {
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${VENUE_NAME}, ${VENUE_ADDRESS}`)}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md p-4 sm:p-6" data-testid="dialog-venue">
        <DialogHeader>
          <DialogTitle>BHS &rsquo;87 Dinner/Dance: getting there</DialogTitle>
          <DialogDescription>Wednesday, January 20, 2027, evening</DialogDescription>
        </DialogHeader>
        <div className="flex items-start gap-2 text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div>
            <p className="font-semibold" data-testid="venue-name">{VENUE_NAME}</p>
            <p>{VENUE_ADDRESS}</p>
            <a href={maps} target="_blank" rel="noopener noreferrer" className="text-xs underline">Open in Google Maps</a>
            <p className="mt-1 text-xs text-muted-foreground">Use the Spanish name, {VENUE_NAME}, with taxis and drivers. It isn&rsquo;t the Balboa Yacht Club on the Amador Causeway.</p>
          </div>
        </div>
        <VenueGateNote opts={opts} signedIn={signedIn} onSignIn={onSignIn ? () => { onOpenChange(false); onSignIn(); } : undefined} />
      </DialogContent>
    </Dialog>
  );
}
