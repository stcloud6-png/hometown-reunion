import { useEffect, useRef, useState } from "react";
import { BookOpen, Camera, Check, Images, ImagePlus, MessageSquare, Pencil, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  SHOW_LIFE_STORIES, approveMemorialPhoto, diedLabel, fetchMemorialMe, fetchMemorials, fetchPageCounts, fetchQueue, pageImage, portraitCrop, reviewTribute, saveMemorial,
  type Memorial, type MemorialMe, type PageCounts, type QueueItem,
} from "@/lib/memorial";
import { MemorialPageView } from "@/components/memorial-page";
import { PassingReviewDialog, ReportPassingDialog } from "@/components/passing-report";
import { fetchOrgReports } from "@/lib/passing";

type Opts = { stub: boolean; accessToken: string | null };

export function Portrait({ m }: { m: Memorial }) {
  if (m.photo_url) return <img src={m.photo_url} alt={m.name} className="h-full w-full object-cover" loading="lazy" />;
  if (m.page && m.box) {
    // The crop frame has the portrait's own shape (so % offsets line up with the scan), centred in the card;
    // without it, portraits lower on a page showed the names printed under the row above.
    const c = portraitCrop(m.box);
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#e8dfcb]">
        <div className="relative h-full max-w-full overflow-hidden" style={c.frame} data-testid="memorial-crop">
          <img src={pageImage(m.page)} alt={m.name} loading="lazy" className="absolute max-w-none" style={{ ...c.img, height: "auto" }} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#e8dfcb] text-[#8a7a5c]" data-testid="memorial-placeholder">
      <Camera className="h-8 w-8" />
      <span className="text-[11px] font-medium">Photo welcome</span>
    </div>
  );
}

function EditRow({ m, opts, me, onSaved, onClose }: { m: Memorial; opts: Opts; me: MemorialMe; onSaved: () => void; onClose: () => void }) {
  const { toast } = useToast();
  const [year, setYear] = useState(m.died_year ? String(m.died_year) : "");
  const [date, setDate] = useState(m.died_on ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const save = async () => {
    setBusy(true);
    try {
      await saveMemorial(opts, m.key, year ? Number(year) : null, date || null, file);
      toast({ title: file && !me.can_approve ? "Saved. The photo shows once Ralph, John, Frank or the Media organizer approves it." : "Saved." });
      onSaved(); onClose();
    } catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <div className="w-full space-y-1.5 rounded-md border bg-background/80 p-2 text-left" data-testid="memorial-edit">
      <div className="grid grid-cols-2 gap-1.5">
        <label className="text-[11px] text-muted-foreground">Year
          <Input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="e.g. 2015" className="h-7 text-xs" data-testid="memorial-year" />
        </label>
        <label className="text-[11px] text-muted-foreground">Exact date (if known)
          <Input type="date" min="1987-01-01" max={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} className="h-7 px-1 text-xs" data-testid="memorial-date" />
        </label>
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <Button size="sm" variant="outline" className="h-7 w-full gap-1 text-xs" onClick={() => input.current?.click()}>
        <ImagePlus className="h-3.5 w-3.5" /> {file ? file.name.slice(0, 22) : m.photo_url ? "Replace photo" : "Add a photo"}
      </Button>
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onClose}>Cancel</Button>
        <Button size="sm" className="h-7 text-xs" disabled={busy} onClick={() => void save()} data-testid="memorial-save">Save</Button>
      </div>
    </div>
  );
}

/**
 * Yearbook → "In Memory of": classmates we've lost, each with the year (or date) as a soft watermark.
 * Organizers see a pencil on each card to add the year/date and a photo.
 */
export function MemorialDialog({ open, onOpenChange, opts, initialKey = null }: { open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; initialKey?: string | null }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Memorial[] | null>(null);
  const [me, setMe] = useState<MemorialMe>({ can_edit: false, can_approve: false });
  const [editing, setEditing] = useState<string | null>(null);
  // Memorial pages (2026-12-11): tap a card → that classmate's page; organizers can open the list of messages waiting.
  const [person, setPerson] = useState<string | null>(initialKey);
  useEffect(() => { if (initialKey) setPerson(initialKey); }, [initialKey]);
  const [showQueue, setShowQueue] = useState(false);
  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [counts, setCounts] = useState<Record<string, PageCounts>>({});
  // Report a classmate's passing (2026-12-11): any signed-in classmate; organizers review.
  const [reportOpen, setReportOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [openReports, setOpenReports] = useState(0);
  useEffect(() => {
    if (!open || !me.can_edit) { setOpenReports(0); return; }
    fetchOrgReports(opts).then((d) => setOpenReports(d.open)).catch(() => setOpenReports(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, me.can_edit, reviewOpen]);
  const scroller = useRef<HTMLDivElement>(null);
  const loadMe = () => fetchMemorialMe(opts).then(setMe).catch(() => undefined);
  const load = () => {
    void fetchPageCounts(opts).then(setCounts).catch(() => undefined);
    return fetchMemorials(opts).then(setRows).catch(() => setRows([]));
  };
  const loadQueue = () => fetchQueue(opts).then((q) => setQueue(q.tributes)).catch(() => setQueue([]));
  useEffect(() => {
    if (!open) return;
    setRows(null); void load(); void loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opts.accessToken]);
  useEffect(() => { if (showQueue) { setQueue(null); void loadQueue(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [showQueue]);
  const openPerson = (k: string | null) => { setPerson(k); setShowQueue(false); scroller.current?.scrollTo({ top: 0 }); };
  const missingDates = (rows ?? []).filter((r) => !r.died_year).length;
  const waiting = (me.pending_tributes ?? 0) + (me.can_approve ? me.pending_photos ?? 0 : 0);
  const emptyPages = (rows ?? []).filter((r) => !counts[r.key]?.has_bio).length;
  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) { setPerson(null); setShowQueue(false); } }}>
      <DialogContent ref={scroller} className="max-h-[90vh] max-w-3xl overflow-y-auto bg-[#f1ede4]" data-testid="dialog-memorial">
        {person ? (
          <>
            <DialogTitle className="sr-only">Memorial page</DialogTitle>
            <MemorialPageView memorialKey={person} opts={opts} me={me} portrait={(m) => <Portrait m={m} />} onBack={() => openPerson(null)}
              onChanged={() => { void load(); void loadMe(); }} />
          </>
        ) : showQueue ? (
          <>
            <DialogTitle className="font-serif text-xl">Classmates&rsquo; words waiting for approval</DialogTitle>
            <DialogDescription>Any organizer can approve. Approved words show on the classmate&rsquo;s memorial page for everyone.</DialogDescription>
            <Button size="sm" variant="ghost" className="-ml-2 w-fit" onClick={() => setShowQueue(false)}>&larr; In Memory of</Button>
            {queue === null ? <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p> : queue.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing waiting. Thank you!</p>
            ) : (
              <ul className="space-y-2" data-testid="memorial-queue">
                {queue.map((q) => (
                  <li key={q.id} className="rounded-md border border-amber-300 bg-white/80 p-3">
                    <p className="text-xs font-semibold text-muted-foreground">For <button type="button" className="underline" onClick={() => openPerson(q.key)}>{q.name}</button> · from {q.author}</p>
                    <p className="mt-1 whitespace-pre-line font-serif">{q.body}</p>
                    <div className="mt-2 flex justify-end gap-1.5">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={async () => { await reviewTribute(opts, q.id, "declined").catch((e) => toast({ title: String(e), variant: "destructive" })); void loadQueue(); void loadMe(); }}>Don&rsquo;t post</Button>
                      <Button size="sm" className="h-7 gap-1 text-xs" onClick={async () => { await reviewTribute(opts, q.id, "approved").catch((e) => toast({ title: String(e), variant: "destructive" })); void loadQueue(); void loadMe(); void load(); }} data-testid="memorial-queue-approve"><Check className="h-3 w-3" /> Approve</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {me.can_approve && (me.pending_photos ?? 0) > 0 && <p className="text-xs text-muted-foreground">{me.pending_photos} gallery photo{me.pending_photos === 1 ? "" : "s"} also waiting. Look for &ldquo;Waiting&rdquo; on the classmates&rsquo; pages.</p>}
          </>
        ) : (
        <>
        <DialogTitle className="text-center font-serif text-2xl">In Memory of</DialogTitle>
        <DialogDescription className="text-center font-serif">
          Balboa High School, Class of &rsquo;87. Forever part of our class.
        </DialogDescription>
        {me.can_edit && rows && missingDates > 0 && (
          <p className="rounded-md bg-amber-50 p-2 text-center text-xs text-amber-950" data-testid="memorial-organizer-note">
            Organizers: {missingDates} of {rows.length} still need a year. Tap the pencil on a card to add the year or date, or a photo.
          </p>
        )}
        {me.can_edit && openReports > 0 && (
          <div className="flex items-center justify-center gap-2 rounded-md border border-zinc-300 bg-white/70 p-2 text-center text-xs" data-testid="memorial-reports-banner">
            <span>{openReports} report{openReports === 1 ? "" : "s"} of a classmate&rsquo;s passing to look at.</span>
            <Button size="sm" className="h-7 text-xs" onClick={() => setReviewOpen(true)} data-testid="memorial-open-reports">Review</Button>
          </div>
        )}
        {me.can_edit && rows && (waiting > 0 || emptyPages > 0) && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-md bg-amber-50 p-2 text-center text-xs text-amber-950" data-testid="memorial-organizer-pages">
            {emptyPages > 0 && <span>{emptyPages} memorial page{emptyPages === 1 ? "" : "s"} still need a life story. Tap a classmate to start one{SHOW_LIFE_STORIES ? "" : " (drafts stay private until they're posted together)"}.</span>}
            {(me.pending_tributes ?? 0) > 0 && (
              <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setShowQueue(true)} data-testid="memorial-open-queue">
                <MessageSquare className="h-3.5 w-3.5" /> {me.pending_tributes} message{me.pending_tributes === 1 ? "" : "s"} waiting for approval
              </Button>
            )}
          </div>
        )}
        {rows === null ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No one listed.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3" data-testid="list-memorial">
            {rows.map((m) => {
              // Watermark: always "RIP", with the year or date beside it once known (owner, 2026-12-10).
              const when = diedLabel(m);
              return (
                <li key={m.key} className="flex flex-col items-center gap-1.5" data-testid="memorial-card">
                  <div className="group relative aspect-[4/5] w-full overflow-hidden bg-muted shadow-md grayscale-[35%] transition hover:grayscale-0 hover:shadow-lg">
                    <button type="button" className="absolute inset-0 block h-full w-full cursor-pointer" onClick={() => openPerson(m.key)}
                      aria-label={`Open ${m.name}'s memorial page`} data-testid="memorial-card-open">
                      <Portrait m={m} />
                    </button>
                    <div className="pointer-events-none absolute inset-x-1 bottom-[8%] flex select-none flex-wrap items-baseline justify-center gap-x-1.5 font-serif font-semibold leading-none text-white/80 [text-shadow:0_1px_3px_rgba(0,0,0,.85)]"
                      data-testid="memorial-watermark">
                      <span style={{ fontSize: "clamp(22px, 6.5vw, 38px)" }}>RIP</span>
                      {when && <span style={{ fontSize: m.died_on ? "clamp(11px, 3vw, 16px)" : "clamp(16px, 4.5vw, 26px)" }}>{when}</span>}
                    </div>
                    {m.photo_pending && me.can_edit && (
                      <span className="absolute left-1 top-1 rounded bg-amber-400 px-1 text-[10px] font-semibold text-amber-950">Photo waiting</span>
                    )}
                    {me.can_edit && editing !== m.key && (
                      <button type="button" onClick={() => setEditing(m.key)} title="Add the year, date or a photo" data-testid="memorial-edit-open"
                        className="absolute right-1 top-1 rounded-full bg-white/85 p-1 text-zinc-700 shadow hover:bg-white">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button type="button" className="text-center font-serif text-sm hover:underline" onClick={() => openPerson(m.key)}>{m.name}</button>
                  {counts[m.key] && (((SHOW_LIFE_STORIES || me.can_edit) && counts[m.key].has_bio) || counts[m.key].photos > 0 || counts[m.key].tributes > 0) && (
                    <span className="-mt-1 flex items-center gap-2 text-[11px] text-muted-foreground" data-testid="memorial-card-counts">
                      {(SHOW_LIFE_STORIES || me.can_edit) && counts[m.key].has_bio && <span className="inline-flex items-center gap-0.5" title={SHOW_LIFE_STORIES ? "Life story" : "Life story (draft, organizers only)"}><BookOpen className="h-3 w-3" /> Story</span>}
                      {counts[m.key].photos > 0 && <span className="inline-flex items-center gap-0.5" title="Photos"><Images className="h-3 w-3" /> {counts[m.key].photos}</span>}
                      {counts[m.key].tributes > 0 && <span className="inline-flex items-center gap-0.5" title="Messages"><MessageSquare className="h-3 w-3" /> {counts[m.key].tributes}</span>}
                    </span>
                  )}
                  {m.yearbook_name && m.yearbook_name !== m.name && <span className="-mt-1 text-center text-[11px] text-muted-foreground">yearbook: {m.yearbook_name}</span>}
                  {m.photo_pending && me.can_approve && (
                    <div className="flex gap-1">
                      <Button size="sm" className="h-6 gap-1 px-2 text-[11px]" onClick={async () => { await approveMemorialPhoto(opts, m.key, true).catch((e) => toast({ title: String(e), variant: "destructive" })); void load(); }}><Check className="h-3 w-3" /> Approve photo</Button>
                      <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={async () => { await approveMemorialPhoto(opts, m.key, false).catch(() => undefined); void load(); }}><X className="h-3 w-3" /></Button>
                    </div>
                  )}
                  {editing === m.key && <EditRow m={m} opts={opts} me={me} onSaved={load} onClose={() => setEditing(null)} />}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-center text-xs text-muted-foreground">Tap a classmate to open their memorial page and leave a few words.</p>
        <p className="text-center text-xs text-muted-foreground">
          Have you heard that a classmate passed away?{" "}
          <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setReportOpen(true)} data-testid="memorial-report-passing">Let the organizers know</button>
        </p>
        </>
        )}
      </DialogContent>
      <ReportPassingDialog open={reportOpen} onOpenChange={setReportOpen} opts={opts} signedIn={opts.stub || !!opts.accessToken} />
      {me.can_edit && <PassingReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} opts={opts} onChanged={() => { void load(); }} />}
    </Dialog>
  );
}
