import { createContext, useContext, useEffect, useState } from "react";
import { AlertTriangle, Camera, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { VENUE_NAME, type Period } from "@/lib/reunion";
import { fetchPhotoMedia, photoPeriod, photoShootNote, type PhotoDetails, type PhotoMedia } from "@/lib/photo-shoot";

interface PhotoShootState {
  /** Time and place: null until a classmate with a claimed name is signed in (see lib/photo-shoot.ts). */
  details: PhotoDetails | null;
  open: () => void;
}
const PhotoShootContext = createContext<PhotoShootState>({ details: null, open: () => {} });
export const PhotoShootProvider = PhotoShootContext.Provider;
export const usePhotoShoot = () => useContext(PhotoShootContext);

const BOX = "flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-left text-sm normal-case tracking-normal text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100";

/**
 * Class photo notice, shown wherever people choose events or fill in timeslots.
 * Before sign-in it says only that there is a photo and why to sign in; `full` is the longer front-page version.
 */
export function PhotoShootNotice({ className, full = false, testId = "photo-shoot-notice" }: { className?: string; full?: boolean; testId?: string }) {
  const { details: d, open } = usePhotoShoot();
  const link = (label: string) => <button type="button" className="font-semibold underline underline-offset-2" onClick={open} data-testid={`${testId}-open`}>{label}</button>;
  return (
    <div className={cn(BOX, className)} data-testid={testId}>
      <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {d ? (
        <p><strong>Class photo: {d.day_label}, {d.time_label}</strong>, {d.place}, then on to the Dinner/Dance. Be there on time to be in it. {link("Map, and what to expect")}</p>
      ) : full ? (
        <p>
          <strong>Want to be in the BHS &rsquo;87 class photo?</strong> We&rsquo;re taking one before the Dinner/Dance, and you&rsquo;ll need to be there on time to be in it.
          Before you buy MiEvento tickets, sign in for the day, time, place and map, so nothing you book gets in the way. We&rsquo;ll put it on the planner we help you build here. {link("Sign in for the details")}
        </p>
      ) : (
        <p><strong>Class photo before the Dinner/Dance.</strong> Check the day and time before you buy tickets. {link("Sign in for the details")}</p>
      )}
    </div>
  );
}

/** Reminder in the timeslot the photo falls in (signed in only). */
export function PhotoShootSlotChip({ iso, period }: { iso: string; period: Period }) {
  const { details: d, open } = usePhotoShoot();
  if (!d || iso !== d.date || period !== photoPeriod(d)) return null;
  return (
    <button type="button" onClick={open} data-testid="slot-photo-shoot"
      className="flex w-full items-start gap-1 rounded-md border border-amber-400 bg-amber-50 px-1.5 py-1 text-left text-[10px] font-semibold leading-tight text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 sm:text-[11px]">
      <Camera className="mt-px size-3 shrink-0" aria-hidden="true" />
      <span>{d.time_label} class photo<span className="hidden sm:inline">, {d.place}</span></span>
    </button>
  );
}

/** Per-event warning when an event runs into, or right up to, the photo (signed in only). */
export function PhotoShootEventNote({ date, timeLabel, testId }: { date: string; timeLabel: string | null | undefined; testId?: string }) {
  const note = photoShootNote(usePhotoShoot().details, date, timeLabel);
  if (!note) return null;
  return (
    <p data-testid={testId} data-tone={note.tone}
      className={cn("mt-1 flex items-start gap-1 text-xs font-medium", note.tone === "miss" ? "text-destructive" : "text-amber-800 dark:text-amber-300")}>
      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> {note.text}
    </p>
  );
}

/** Time and place under the class photo row in the events list. */
export function PhotoShootWhen() {
  const { details: d } = usePhotoShoot();
  return <>{d ? `${d.time_label} · ${d.place}` : "Before the Dinner/Dance · sign in for the time and place"}</>;
}

/** Class photo window: bhs87.com/#/?tab=photo. Everything but the invitation needs a signed-in classmate. */
export function PhotoShootDialog({ open, onOpenChange, opts, signedIn, onSignIn }: { open: boolean; onOpenChange: (v: boolean) => void; opts: { stub: boolean; accessToken: string | null }; signedIn: boolean; onSignIn?: () => void }) {
  const { details: d } = usePhotoShoot();
  const [media, setMedia] = useState<PhotoMedia>({});
  const ready = open && !!d;
  useEffect(() => {
    if (!ready) return;
    fetchPhotoMedia(opts).then(setMedia).catch(() => setMedia({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, opts.accessToken]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6" data-testid="dialog-photo-shoot">
        <DialogHeader>
          <DialogTitle>BHS &rsquo;87 class photo</DialogTitle>
          <DialogDescription>{d ? `${d.day_label}, 2027, ${d.time_label}` : "Before the Dinner/Dance"}</DialogDescription>
        </DialogHeader>
        {d ? (
          <>
            <div className="flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="space-y-1">
                <p>{d.place_long}.</p>
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.maps_query)}`} target="_blank" rel="noopener noreferrer" className="text-xs underline">Open in Google Maps ({d.maps_label})</a>
                <p>Please be there on time to be in the photo. Afterwards we head to the Dinner/Dance at {VENUE_NAME}.</p>
                <p>Buying a MiEvento ticket for that day? Pick one that ends well before {d.time_label}.</p>
              </div>
            </div>
            <div className="space-y-4" data-testid="photo-shoot-media">
              {media.photo && (
                <figure>
                  <img src={media.photo} alt="Joke preview of the class photo: classmates' faces, from 1987 to recent years, on people sitting together" className="w-full rounded-md border" />
                  <figcaption className="mt-1 text-xs text-muted-foreground">What to expect, more or less. A computer-made mock-up: come and replace it with the real one.</figcaption>
                </figure>
              )}
              {media.clip && (
                <video className="mx-auto max-h-[60vh] rounded-md bg-black" controls playsInline preload="none" poster={media.poster} src={media.clip} aria-label="It's gonna be epic: a 14-second joke clip" data-testid="video-photo-shoot" />
              )}
            </div>
          </>
        ) : (
          <div className="space-y-3 text-sm" data-testid="photo-shoot-signin">
            <p>We&rsquo;re taking a class photo before the Dinner/Dance. To be in it, you need to be at the spot on time.</p>
            <p>{signedIn ? "Claim your name on the class list" : "Sign in"} to see the day, time, place and map, plus a sneak peek that&rsquo;s worth a laugh. Do it before you buy MiEvento tickets, and plan your events around it.</p>
            {!signedIn && onSignIn && <Button size="sm" onClick={() => { onOpenChange(false); onSignIn(); }}>Sign in</Button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
