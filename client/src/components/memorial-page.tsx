import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clock, ExternalLink, ImagePlus, Link2, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  CLASSMATE_PHOTO_BATCH, SHOW_LIFE_STORIES, addGalleryPhotos, sendGalleryPhotos, withdrawGalleryPhoto, diedLabel, fetchMemorialPage, firstNameOf, memorialLink, paragraphs, reviewGalleryPhoto, reviewTribute,
  safeLink, saveBio, saveTribute, setGalleryCaption, withdrawTribute,
  type GalleryPhoto, type MemorialMe, type MemorialPage, type Tribute,
} from "@/lib/memorial";

type Opts = { stub: boolean; accessToken: string | null };
const TRIBUTE_MAX = 1500;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Supabase request failed \(\d+\): /, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1") : String(e));

/** Life story / obituary. Any organizer writes or edits it; while it's empty, organizers are invited to start it. */
function LifeStory({ page, opts, me, onSaved }: { page: MemorialPage; opts: Opts; me: MemorialMe; onSaved: () => void }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(page.bio ?? "");
  const [link, setLink] = useState(page.bio_link ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBio(page.bio ?? ""); setLink(page.bio_link ?? ""); }, [page.bio, page.bio_link]);
  const first = firstNameOf(page.name);
  const href = safeLink(page.bio_link);
  const save = async () => {
    if (link.trim() && !/^https:\/\/\S{4,}$/.test(link.trim())) { toast({ title: "The link should start with https://", variant: "destructive" }); return; }
    setBusy(true);
    try { await saveBio(opts, page.key, bio, link); toast({ title: "Life story saved." }); setEditing(false); onSaved(); }
    catch (e) { toast({ title: "That didn't save", description: errText(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  if (editing) {
    return (
      <div className="space-y-2" data-testid="memorial-bio-edit">
        <Textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 20000))} rows={10} className="bg-white font-serif text-[15px] leading-relaxed"
          placeholder={`${first}'s life since Balboa: family, work, where life took them, what they loved, how classmates remember them. Leave a blank line between paragraphs. You can paste an obituary here (with the family's blessing).`}
          data-testid="memorial-bio-input" />
        <label className="block text-xs text-muted-foreground">Link to an online obituary or tribute page (optional)
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className="mt-1 h-8 bg-white text-sm" data-testid="memorial-bio-link" />
        </label>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{bio.length.toLocaleString()} / 20,000 · shows on the page as soon as you save</span>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setBio(page.bio ?? ""); setLink(page.bio_link ?? ""); }}>Cancel</Button>
            <Button size="sm" disabled={busy} onClick={() => void save()} data-testid="memorial-bio-save">Save life story</Button>
          </div>
        </div>
      </div>
    );
  }
  const paras = paragraphs(page.bio);
  return (
    <div className="space-y-3" data-testid="memorial-bio">
      {paras.length > 0 ? (
        <div className="space-y-3 font-serif text-[15px] leading-relaxed text-zinc-800">
          {paras.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
        </div>
      ) : (
        <p className="font-serif italic text-muted-foreground" data-testid="memorial-bio-empty">{first}&rsquo;s story hasn&rsquo;t been written yet.</p>
      )}
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-sm font-medium text-[#2d5242] underline underline-offset-2" data-testid="memorial-bio-obit">
          Read the obituary <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {page.bio && page.bio_by && <p className="text-[11px] text-muted-foreground">Written by {page.bio_by}{page.bio_at ? ` · updated ${when(page.bio_at)}` : ""}</p>}
      {me.can_edit && (
        paras.length === 0 ? (
          <div className="rounded-md border border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-950" data-testid="memorial-bio-invite">
            <p className="font-medium">Organizers: this page is waiting for {first}&rsquo;s story.</p>
            <p className="mt-0.5 text-xs">Derek leads memorial pages, and every organizer is welcome to start one. A few lines are a fine start. Others can add to it later.</p>
            <Button size="sm" className="mt-2 gap-1" onClick={() => setEditing(true)} data-testid="memorial-bio-start"><Pencil className="h-3.5 w-3.5" /> Write {first}&rsquo;s story</Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing(true)} data-testid="memorial-bio-edit-open"><Pencil className="h-3.5 w-3.5" /> Edit life story</Button>
        )
      )}
    </div>
  );
}

/** Photo gallery: Derek (Media) and Ralph/John/Frank's photos go live at once; other organizers' photos wait for one of them. */
function Gallery({ page, opts, me, onChanged }: { page: MemorialPage; opts: Opts; me: MemorialMe; onChanged: () => void }) {
  const { toast } = useToast();
  const [view, setView] = useState<GalleryPhoto | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [editCap, setEditCap] = useState<{ id: string; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Organizers use their own path (top level / Media approve at once); classmates' photos always wait.
  const classmate = !me.can_edit && page.can_write;
  const canAdd = me.can_edit || classmate;
  const upload = async () => {
    setBusy(true);
    try {
      if (classmate) await sendGalleryPhotos(opts, page.key, files, caption);
      else await addGalleryPhotos(opts, page.key, files, caption, me.can_approve);
      toast({ title: me.can_approve ? `${files.length === 1 ? "Photo" : `${files.length} photos`} added.` : "Thanks! The photos show once Derek (Media), Ralph, John or Frank approves them." });
      setFiles([]); setCaption(""); onChanged();
    } catch (e) { toast({ title: "Upload didn't finish", description: errText(e), variant: "destructive" }); onChanged(); }
    finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<void>) => { try { await fn(); onChanged(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); } };
  if (page.photos.length === 0 && !canAdd) return null;
  return (
    <section className="space-y-2" data-testid="memorial-gallery">
      <h3 className="font-serif text-lg font-semibold">Photos</h3>
      {page.photos.length === 0 ? (
        <p className="text-sm italic text-muted-foreground">No photos yet.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {page.photos.map((p) => (
            <li key={p.id} className="space-y-1" data-testid="memorial-gallery-photo">
              <button type="button" onClick={() => setView(p)} className="relative block aspect-square w-full overflow-hidden rounded bg-muted shadow-sm">
                {p.url ? <img src={p.url} alt={p.caption ?? `Photo of ${page.name}`} loading="lazy" className="h-full w-full object-cover" /> : <span className="text-xs text-muted-foreground">Photo</span>}
                {p.pending && <span className="absolute left-1 top-1 rounded bg-amber-400 px-1 text-[10px] font-semibold text-amber-950">Waiting</span>}
              </button>
              {p.caption && editCap?.id !== p.id && <p className="line-clamp-2 text-[11px] leading-tight text-muted-foreground">{p.caption}</p>}
              {me.can_edit && p.sent_by && <p className="text-[10px] leading-tight text-amber-800" data-testid="memorial-photo-sender">Sent by {p.sent_by}</p>}
              {!me.can_edit && p.mine && p.pending && (
                <Button size="sm" variant="ghost" className="h-6 gap-0.5 px-1.5 text-[10px] text-red-700"
                  onClick={() => { if (window.confirm("Take back this photo?")) void act(() => withdrawGalleryPhoto(opts, p.id)); }} data-testid="memorial-photo-withdraw">
                  <Trash2 className="h-3 w-3" /> Take back
                </Button>
              )}
              {me.can_edit && editCap?.id === p.id && (
                <div className="flex gap-1">
                  <Input value={editCap.text} onChange={(e) => setEditCap({ id: p.id, text: e.target.value.slice(0, 300) })} className="h-6 px-1 text-[11px]" />
                  <Button size="sm" className="h-6 px-1.5" onClick={() => { const c = editCap; setEditCap(null); void act(() => setGalleryCaption(opts, c.id, c.text)); }}><Check className="h-3 w-3" /></Button>
                </div>
              )}
              {me.can_edit && (
                <div className="flex flex-wrap gap-1">
                  {p.pending && me.can_approve && (
                    <Button size="sm" className="h-6 gap-0.5 px-1.5 text-[10px]" onClick={() => void act(() => reviewGalleryPhoto(opts, p.id, true))} data-testid="memorial-photo-approve"><Check className="h-3 w-3" /> Approve</Button>
                  )}
                  {editCap?.id !== p.id && (
                    <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" title="Caption" onClick={() => setEditCap({ id: p.id, text: p.caption ?? "" })}><Pencil className="h-3 w-3" /></Button>
                  )}
                  {(me.can_approve || p.pending) && (
                    <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px] text-red-700" title={p.pending ? "Turn down" : "Remove"}
                      onClick={() => { if (window.confirm(p.pending ? "Turn down this photo?" : "Remove this photo from the page?")) void act(() => reviewGalleryPhoto(opts, p.id, false)); }}
                      data-testid="memorial-photo-remove"><Trash2 className="h-3 w-3" /></Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="space-y-1.5 rounded-md border bg-white/70 p-2" data-testid="memorial-gallery-add">
          {classmate && <p className="text-xs text-zinc-700">Have a photo of {firstNameOf(page.name)}? Add up to {CLASSMATE_PHOTO_BATCH} at a time. Family and friends can send theirs through you: say who it's from in the caption.</p>}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="hidden"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, classmate ? CLASSMATE_PHOTO_BATCH : 20))} />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" className="gap-1" onClick={() => input.current?.click()} data-testid="memorial-gallery-pick">
              <ImagePlus className="h-3.5 w-3.5" /> {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} chosen` : "Add photos"}
            </Button>
            {files.length > 0 && (
              <>
                <Input value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 300))} placeholder={classmate ? `Caption, e.g. Senior prom, 1987 · From Jane, ${firstNameOf(page.name)}'s cousin` : "Caption (optional), e.g. Senior prom, 1987"}
                  maxLength={classmate ? 200 : 300} className="h-8 min-w-[12rem] flex-1 text-xs" data-testid="memorial-gallery-caption" />
                <Button size="sm" disabled={busy} onClick={() => void upload()} data-testid="memorial-gallery-upload">{busy ? "Uploading…" : "Upload"}</Button>
              </>
            )}
          </div>
          {!me.can_approve && <p className="text-[11px] text-muted-foreground">Every photo is checked by Derek (Media), Ralph, John or Frank before anyone else sees it. Only you see yours until then.</p>}
        </div>
      )}
      <Dialog open={!!view} onOpenChange={(v) => !v && setView(null)}>
        <DialogContent className="max-w-4xl bg-black p-2" data-testid="memorial-photo-viewer">
          <DialogTitle className="sr-only">Photo of {page.name}</DialogTitle>
          {view?.url && <img src={view.url} alt={view.caption ?? `Photo of ${page.name}`} className="mx-auto max-h-[80vh] w-auto object-contain" />}
          {view?.caption && <p className="px-2 pb-1 text-center text-sm text-white/90">{view.caption}</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TributeCard({ t, children }: { t: Tribute; children?: React.ReactNode }) {
  return (
    <li className={t.status === "approved" ? "rounded-md bg-white/80 p-3 shadow-sm" : "rounded-md border border-dashed border-amber-400 bg-amber-50/80 p-3"} data-testid={`memorial-tribute-${t.status}`}>
      <p className="whitespace-pre-line font-serif text-[15px] leading-relaxed text-zinc-800">{t.body}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">— {t.author} · {when(t.created_at)}</p>
      {children}
    </li>
  );
}

/** "Say a few words": any signed-in classmate writes; any organizer approves before it shows. */
function Tributes({ page, opts, me, onChanged }: { page: MemorialPage; opts: Opts; me: MemorialMe; onChanged: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = firstNameOf(page.name);
  const approved = page.tributes.filter((t) => t.status === "approved");
  const mineWaiting = page.tributes.filter((t) => t.mine && t.status !== "approved");
  const othersWaiting = me.can_edit ? page.tributes.filter((t) => !t.mine && t.status === "pending") : [];
  const send = async () => {
    setBusy(true);
    try {
      await saveTribute(opts, page.key, text, editId ?? undefined);
      toast({ title: "Thank you. An organizer will read it before it shows on the page." });
      setText(""); setEditId(null); onChanged();
    } catch (e) { toast({ title: "That didn't send", description: errText(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<void>) => { try { await fn(); onChanged(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); } };
  return (
    <section className="space-y-3" data-testid="memorial-tributes">
      <h3 className="font-serif text-lg font-semibold">Remembering {first}</h3>
      {approved.length === 0 && <p className="text-sm italic text-muted-foreground">No messages yet.</p>}
      <ul className="space-y-2">
        {approved.map((t) => (
          <TributeCard key={t.id} t={t}>
            {(me.can_edit || t.mine) && (
              <div className="mt-1 flex justify-end gap-1">
                {t.mine && <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => { setEditId(t.id); setText(t.body); }}>Edit</Button>}
                {me.can_edit && !t.mine && (
                  <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px] text-red-700" onClick={() => { if (window.confirm("Take these words off the page?")) void act(() => reviewTribute(opts, t.id, "declined")); }}>Take down</Button>
                )}
                {t.mine && <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px] text-red-700" onClick={() => { if (window.confirm("Delete your message?")) void act(() => withdrawTribute(opts, t.id)); }}>Delete</Button>}
              </div>
            )}
          </TributeCard>
        ))}
      </ul>

      {othersWaiting.length > 0 && (
        <div className="space-y-2" data-testid="memorial-tributes-queue">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-amber-900"><Clock className="h-3.5 w-3.5" /> Waiting for an organizer ({othersWaiting.length})</p>
          <ul className="space-y-2">
            {othersWaiting.map((t) => (
              <TributeCard key={t.id} t={t}>
                <div className="mt-2 flex justify-end gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => void act(() => reviewTribute(opts, t.id, "declined"))} data-testid="memorial-tribute-decline"><X className="h-3 w-3" /> Don&rsquo;t post</Button>
                  <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => void act(() => reviewTribute(opts, t.id, "approved"))} data-testid="memorial-tribute-approve"><Check className="h-3 w-3" /> Approve</Button>
                </div>
              </TributeCard>
            ))}
          </ul>
        </div>
      )}

      {mineWaiting.length > 0 && (
        <ul className="space-y-2" data-testid="memorial-tributes-mine">
          {mineWaiting.map((t) => (
            <TributeCard key={t.id} t={t}>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-amber-900">{t.status === "pending" ? "Only you and the organizers can see this until it's approved." : "The organizers didn't post this one. You can edit and send it again."}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => { setEditId(t.id); setText(t.body); }}>Edit</Button>
                  <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px] text-red-700" onClick={() => void act(() => withdrawTribute(opts, t.id))}>Delete</Button>
                </span>
              </div>
            </TributeCard>
          ))}
        </ul>
      )}

      <p className="rounded-md border border-dashed border-zinc-300 bg-white/50 p-3 text-sm text-zinc-700" data-testid="memorial-tribute-anyone">
        <span className="font-medium">Did you know {first}?</span> Family and friends are welcome to share a memory too. If you&rsquo;re not in the Balboa High Class of &rsquo;87,
        ask any classmate you know to post your words here for you, with your name.
      </p>
      {page.can_write ? (
        <div className="space-y-1.5 rounded-md border bg-white/80 p-3" data-testid="memorial-tribute-form">
          <label className="block text-sm font-medium" htmlFor="memorial-tribute-text">{editId ? "Edit your message" : `Say a few words about ${first}`}</label>
          <Textarea id="memorial-tribute-text" value={text} onChange={(e) => setText(e.target.value.slice(0, TRIBUTE_MAX))} rows={4} className="bg-white font-serif"
            placeholder="A memory, a story from Balboa, or simply what they meant to you." data-testid="memorial-tribute-input" />
          <p className="text-[11px] text-muted-foreground" data-testid="memorial-tribute-behalf-tip">
            Posting for a family member or friend who isn&rsquo;t in the class? Start with their name and how they knew {first}, e.g. &ldquo;From Jane, {first}&rsquo;s cousin: …&rdquo;
          </p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">{text.length} / {TRIBUTE_MAX} · an organizer reads each message before it&rsquo;s posted</span>
            <span className="flex gap-1.5">
              {editId && <Button size="sm" variant="ghost" onClick={() => { setEditId(null); setText(""); }}>Cancel</Button>}
              <Button size="sm" disabled={busy || !text.trim()} onClick={() => void send()} data-testid="memorial-tribute-send">{editId ? "Send again" : "Send for approval"}</Button>
            </span>
          </div>
        </div>
      ) : (
        <p className="rounded-md bg-white/60 p-3 text-sm text-muted-foreground" data-testid="memorial-tribute-signin">Classmates: sign in to bhs87.com to add your own words.</p>
      )}
    </section>
  );
}

/** One classmate's memorial page, shown inside the In Memory window. */
export function MemorialPageView({ memorialKey, opts, me, portrait, onBack, onChanged }: {
  memorialKey: string; opts: Opts; me: MemorialMe; portrait: (m: MemorialPage) => React.ReactNode; onBack: () => void; onChanged: () => void;
}) {
  const { toast } = useToast();
  const [page, setPage] = useState<MemorialPage | null | undefined>(undefined);
  const load = () => fetchMemorialPage(opts, memorialKey).then(setPage).catch(() => setPage(null));
  useEffect(() => { setPage(undefined); void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [memorialKey, opts.accessToken]);
  const changed = () => { void load(); onChanged(); };
  const label = page ? diedLabel(page) : null;
  return (
    <div className="space-y-5" data-testid="memorial-page">
      <Button size="sm" variant="ghost" className="-ml-2 gap-1" onClick={onBack} data-testid="memorial-page-back"><ArrowLeft className="h-4 w-4" /> In Memory of</Button>
      {page === undefined ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
      ) : page === null ? (
        <p className="py-10 text-center text-sm text-muted-foreground">This page isn&rsquo;t available.</p>
      ) : (
        <>
          <header className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-end sm:text-left">
            <div className="aspect-[4/5] w-36 shrink-0 overflow-hidden shadow-md grayscale-[35%] sm:w-40">{portrait(page)}</div>
            <div className="space-y-1">
              <h2 className="font-serif text-3xl font-semibold leading-tight" data-testid="memorial-page-name">{page.name}</h2>
              {page.yearbook_name && page.yearbook_name !== page.name && <p className="text-sm text-muted-foreground">Yearbook: {page.yearbook_name}</p>}
              <p className="font-serif text-lg text-zinc-700">Balboa High School, Class of &rsquo;87{label ? ` · RIP ${label}` : ""}</p>
              <Button size="sm" variant="ghost" className="-ml-2 h-7 gap-1 text-xs text-muted-foreground"
                onClick={() => { void navigator.clipboard?.writeText(memorialLink(page.key, page.slug)).then(() => toast({ title: "Link copied" })).catch(() => undefined); }} data-testid="memorial-page-copy-link">
                <Link2 className="h-3.5 w-3.5" /> Copy link to this page
              </Button>
            </div>
          </header>
          {(SHOW_LIFE_STORIES || me.can_edit) && (
            <section className={SHOW_LIFE_STORIES ? "space-y-2" : "space-y-2 rounded-md border border-dashed border-zinc-400 p-3"} data-testid="memorial-life-story">
              <h3 className="font-serif text-lg font-semibold">Life story</h3>
              {!SHOW_LIFE_STORIES && (
                <p className="text-xs font-medium text-amber-900" data-testid="memorial-bio-draft-note">
                  Draft: only organizers see this. Life stories will be posted together once several are ready.
                </p>
              )}
              <LifeStory page={page} opts={opts} me={me} onSaved={changed} />
            </section>
          )}
          <Gallery page={page} opts={opts} me={me} onChanged={changed} />
          <Tributes page={page} opts={opts} me={me} onChanged={changed} />
        </>
      )}
    </div>
  );
}
