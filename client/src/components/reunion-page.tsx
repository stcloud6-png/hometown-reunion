import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { reunionPhotoUrl } from "@/lib/reunion";
import { GROUP_PHOTOS, PAST_REUNIONS, groupPhotoByCode, portraitCrop, reunionByCode, type ReunionPerson } from "@/lib/yearbook-reunions";

/**
 * Reunion page (owner, 2026-12-18): everyone from one past reunion together, instead of page by page in the yearbook.
 * Public, like the yearbook. bhs87.com/#/?tab=reunions&r=2012
 */
export function ReunionPageDialog({ open, onOpenChange, code, onCode, lists, error, onOpenYearbook }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  onCode: (code: string) => void;
  /** People per reunion code; a reunion that isn't loaded yet is missing. */
  lists: Record<string, ReunionPerson[]>;
  error?: boolean;
  onOpenYearbook: (code: string) => void;
}) {
  const group = groupPhotoByCode(code) ?? GROUP_PHOTOS[0];
  // Some years have only the class photo; the 25th and 30th also have everyone's own picture.
  const r = reunionByCode(group.code);
  const people = r ? lists[r.code] : undefined;
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => setPhotoFailed(false), [group.code, open]);
  const groupSrc = reunionPhotoUrl(group.path);
  const [rip, setRip] = useState<string | null>(null);
  useEffect(() => setRip(null), [code, open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto bg-[#f4ecd8]" data-testid="dialog-reunion-page">
        <DialogTitle className="pr-10 font-serif text-2xl">Class of &rsquo;87 &mdash; {group.label}, {group.year}</DialogTitle>
        <DialogDescription>{!r ? "The class photo." : people ? `The class photo, and ${r.who(people.length)}.` : "Loading…"}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          {GROUP_PHOTOS.map((x) => (
            <Button key={x.code} size="sm" variant={x.code === group.code ? "default" : "outline"} className="h-8 px-2.5" aria-pressed={x.code === group.code} onClick={() => onCode(x.code)} data-testid={`reunion-page-tab-${x.code}`}>
              {x.year === 1987 ? "1987" : x.label.replace(" Reunion", "")}
            </Button>
          ))}
          {r && (
            <Button size="sm" variant="outline" className="ml-auto h-8 gap-1.5" onClick={() => onOpenYearbook(r.code)} data-testid="button-reunion-page-yearbook">
              <BookOpen className="h-4 w-4" /> See it in the yearbook
            </Button>
          )}
        </div>
        {!photoFailed && (
          <figure className="space-y-1.5" data-testid="reunion-group-photo">
            <a href={groupSrc} target="_blank" rel="noopener noreferrer" title="Open the photo full size" className="mx-auto block max-w-3xl overflow-hidden bg-muted shadow-md">
              <img key={group.code} src={groupSrc} alt={group.alt} width={group.width} height={group.height} className="h-auto w-full" onError={() => setPhotoFailed(true)} />
            </a>
            <figcaption className="text-center text-xs text-muted-foreground">Class photo, {group.year}. Tap it to open it full size.</figcaption>
          </figure>
        )}
        {group.more?.map((p) => {
          const src = reunionPhotoUrl(p.path);
          return (
            <figure key={p.path} className="space-y-1.5" data-testid="reunion-more-photo">
              <a href={src} target="_blank" rel="noopener noreferrer" title="Open the photo full size" className="mx-auto block max-w-2xl overflow-hidden bg-muted shadow-md">
                <img src={src} alt={p.alt} width={p.width} height={p.height} loading="lazy" className="h-auto w-full" onError={(e) => { const f = e.currentTarget.closest("figure"); if (f) f.hidden = true; }} />
              </a>
              <figcaption className="text-center text-xs text-muted-foreground">{p.caption}</figcaption>
            </figure>
          );
        })}
        {!r ? null : !people ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{error ? "Couldn't load the photos just now. Please close this and try again." : "Loading photos…"}</p>
        ) : people.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No photos yet.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-5 md:grid-cols-7" data-testid="list-reunion-people">
            {people.map((p) => {
              const scan = p.page !== null ? `${import.meta.env.BASE_URL}yearbook/page-${String(p.page).padStart(3, "0")}.jpg` : null;
              const photo = p.src
                ? <img src={p.src} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                : scan && p.yb_box && <div role="img" aria-label={`${p.name}, 1987`} className="h-full w-full" style={{ ...portraitCrop(scan, p.yb_box), aspectRatio: undefined }} data-testid="reunion-1987-portrait" />;
              const frame = "relative block aspect-[0.705] w-full overflow-hidden bg-muted shadow-md";
              return (
                <li key={p.name} className="flex flex-col items-center gap-1" data-testid="reunion-person">
                  {p.rip ? (
                    <button type="button" className={cn(frame, "yb-rip-reveal")} aria-label={`${p.name}, in memoriam`} aria-pressed={rip === p.name}
                      onClick={() => setRip((cur) => (cur === p.name ? null : p.name))} data-testid="reunion-person-rip">
                      {photo}
                      <span className="rip-text absolute inset-0 flex items-center justify-center text-4xl leading-none" style={rip === p.name ? { opacity: 1 } : undefined}>RIP</span>
                    </button>
                  ) : <div className={frame}>{photo}</div>}
                  <span className="text-center font-serif text-[13px] leading-tight">{p.name}</span>
                  {!p.src && <span className="-mt-0.5 text-[11px] text-muted-foreground">1987 portrait</span>}
                </li>
              );
            })}
          </ul>
        )}
        {(r || group.fromVideo) && (
          <p className="text-center text-[11px] leading-snug text-muted-foreground">
            {r ? r.credit.text : "Class photo from the video"} &ldquo;<a href={(r ?? PAST_REUNIONS[0]).credit.url} target="_blank" rel="noopener noreferrer" className="underline">{(r ?? PAST_REUNIONS[0]).credit.title}</a>&rdquo; by {(r ?? PAST_REUNIONS[0]).credit.by}.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
