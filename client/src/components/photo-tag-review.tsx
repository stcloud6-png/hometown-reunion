import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { reunionPhotoUrl } from "@/lib/reunion";
import { closeUp, fetchSuggestionQueue, reviewSuggestion, type OrgSuggestion, type TagOpts } from "@/lib/photo-tags";
import { GROUP_PHOTOS } from "@/lib/yearbook-reunions";

const PHOTOS = GROUP_PHOTOS.flatMap((g) => [{ ...g }, ...(g.more ?? []).map((m) => ({ ...m, label: `${g.label}, small group`, year: g.year }))]);

/** Organizers: names classmates suggested on the class photos, each with a close-up. */
export function PhotoTagReviewDialog({ open, onOpenChange, opts }: { open: boolean; onOpenChange: (v: boolean) => void; opts: TagOpts }) {
  const [items, setItems] = useState<OrgSuggestion[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => fetchSuggestionQueue(opts).then(setItems).catch(() => { setItems([]); setError("Couldn't load the suggestions just now. Please close this and try again."); });
  useEffect(() => { if (open) { setItems(null); setError(null); void load(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, opts.accessToken]);
  const decide = async (s: OrgSuggestion, ok: boolean) => {
    setBusy(s.id); setError(null);
    try { await reviewSuggestion(opts, s.id, ok); } catch (e) { if (!/already handled/i.test(e instanceof Error ? e.message : "")) setError("That didn't save. Please try again."); }
    await load(); setBusy(null);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6" data-testid="dialog-photo-tag-review">
        <DialogHeader>
          <DialogTitle>Names suggested for class photos</DialogTitle>
          <DialogDescription>Is this the right person? Approved names show to signed-in classmates.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!items ? <p className="text-sm text-muted-foreground">Loading…</p> : items.length === 0 ? !error && <p className="text-sm text-muted-foreground">All done. Nothing is waiting.</p> : (
          <ul className="space-y-3">
            {items.map((s) => {
              const p = PHOTOS.find((x) => x.path === s.photo);
              const c = p && closeUp(s.x, s.y, p.width, p.height);
              return (
                <li key={s.id} className="flex gap-3 rounded-md border p-2" data-testid="photo-tag-suggestion">
                  {p && c && (
                    <div role="img" aria-label={`Close-up from the ${p.label} photo`} className="relative h-36 w-36 shrink-0 overflow-hidden rounded bg-muted"
                      style={{ backgroundImage: `url(${reunionPhotoUrl(p.path)})`, backgroundSize: `${c.w}px ${c.h}px`, backgroundPosition: `-${c.left}px -${c.top}px` }}>
                      <span className="absolute h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-400" style={{ left: c.dotX, top: c.dotY }} />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col text-sm">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-xs text-muted-foreground">{p ? `${p.label}, ${p.year}` : ""}</span>
                    <span className="text-xs text-muted-foreground">Suggested by {s.by}</span>
                    <div className="mt-auto flex gap-1.5 pt-2">
                      <Button size="sm" className="h-8" disabled={busy !== null} onClick={() => void decide(s, true)} data-testid="button-suggestion-approve">Approve</Button>
                      <Button size="sm" variant="outline" className="h-8" disabled={busy !== null} onClick={() => void decide(s, false)} data-testid="button-suggestion-decline">Decline</Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LATER_KEY = "photo-tag-suggestions-later";
/** Organizers' sign-in heads-up; "Later" hides it for this browser session. */
export function PhotoTagReviewNotice({ opts, enabled, onReview }: { opts: TagOpts; enabled: boolean; onReview: () => void }) {
  const [n, setN] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(LATER_KEY) === "1"; } catch { return false; } });
  useEffect(() => {
    if (!enabled || hidden) return;
    fetchSuggestionQueue(opts).then((q) => setN(q.length)).catch(() => setN(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hidden, opts.accessToken]);
  if (!enabled || hidden || n === 0) return null;
  const hide = () => { setHidden(true); try { sessionStorage.setItem(LATER_KEY, "1"); } catch { /* storage blocked */ } };
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-xl border bg-card p-3 text-sm shadow-lg" data-testid="photo-tag-review-notice">
      <p className="font-semibold">{n} name{n === 1 ? "" : "s"} suggested for our class photos</p>
      <p>Classmates helped name some faces. Please check them before they show.</p>
      <div className="mt-2 flex gap-1.5">
        <Button size="sm" className="h-7 text-xs" onClick={() => { hide(); onReview(); }}>Review</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={hide}>Later</Button>
      </div>
    </div>
  );
}
