import { useEffect, useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { PAST_REUNIONS, portraitCrop, reunionByCode, type ReunionPerson } from "@/lib/yearbook-reunions";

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
  const r = reunionByCode(code) ?? PAST_REUNIONS[0];
  const people = lists[r.code];
  const tabs = useMemo(() => PAST_REUNIONS.filter((x) => x.code === r.code || (lists[x.code]?.length ?? 0) > 0), [lists, r.code]);
  const [rip, setRip] = useState<string | null>(null);
  useEffect(() => setRip(null), [code, open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto bg-[#f4ecd8]" data-testid="dialog-reunion-page">
        <DialogTitle className="pr-10 font-serif text-2xl">Class of &rsquo;87 &mdash; {r.label}, {r.year}</DialogTitle>
        <DialogDescription>{people ? `${r.who(people.length)}.` : "Loading…"}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((x) => (
            <Button key={x.code} size="sm" variant={x.code === r.code ? "default" : "outline"} className="h-8" aria-pressed={x.code === r.code} onClick={() => onCode(x.code)} data-testid={`reunion-page-tab-${x.code}`}>
              {x.label}
            </Button>
          ))}
          <Button size="sm" variant="outline" className="ml-auto h-8 gap-1.5" onClick={() => onOpenYearbook(r.code)} data-testid="button-reunion-page-yearbook">
            <BookOpen className="h-4 w-4" /> See it in the yearbook
          </Button>
        </div>
        {!people ? (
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
        <p className="text-center text-[11px] leading-snug text-muted-foreground">
          {r.credit.text} &ldquo;<a href={r.credit.url} target="_blank" rel="noopener noreferrer" className="underline">{r.credit.title}</a>&rdquo; by {r.credit.by}. To change or remove yours, ask an organizer.
        </p>
      </DialogContent>
    </Dialog>
  );
}
