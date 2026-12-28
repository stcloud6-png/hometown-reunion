// Media page (2026-12-15): old photos and video links for classmates only. See lib/media.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock, Film, ImagePlus, Link2, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { ArchiveProject } from "@/components/archive-project";
import {
  MEDIA_PHOTO_BATCH, addMediaPhotos, addMediaVideo, editMedia, fetchMedia, reviewMedia, saveAlbum, videoEmbed, withdrawMedia,
  type MediaData, type MediaDetails, type MediaItem,
} from "@/lib/media";

type Opts = { stub: boolean; accessToken: string | null };
const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Supabase request failed \(\d+\): /, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1") : String(e));
const ALL = "all", NONE = "none", WAITING = "waiting";
const blank = (album: string | null): MediaDetails => ({ album_id: album, caption: "", era: "", people: "" });
const selectCls = "h-8 rounded-md border border-input bg-background px-2 text-xs";

function Tile({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const v = item.kind === "video" ? videoEmbed(item.video_url) : null;
  const [failed, setFailed] = useState(false);
  const img = failed ? null : item.kind === "photo" ? item.url : v?.thumb ?? null;
  return (
    <button type="button" onClick={onOpen} aria-label={item.caption ?? (item.kind === "video" ? "Video" : "Photo")}
      className="group relative block aspect-square w-full overflow-hidden rounded-md bg-zinc-800 shadow-sm" data-testid={`media-tile-${item.kind}`}>
      {img ? <img src={img} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
        : <span className="flex h-full w-full items-center justify-center text-zinc-300"><Film className="h-8 w-8" /></span>}
      {item.kind === "video" && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="rounded-full bg-black/60 p-2.5 text-white"><Play className="h-5 w-5 fill-white" /></span>
        </span>
      )}
      {item.pending && <span className="absolute left-1 top-1 rounded bg-amber-400 px-1 text-[10px] font-semibold text-amber-950">Waiting</span>}
      {item.era && <span className="absolute bottom-1 right-1 rounded bg-black/55 px-1 text-[10px] text-white">{item.era}</span>}
    </button>
  );
}

function DetailsFields({ d, set, data, compact }: { d: MediaDetails; set: (d: MediaDetails) => void; data: MediaData; compact?: boolean }) {
  return (
    <div className={compact ? "grid gap-1.5" : "grid gap-1.5 sm:grid-cols-2"}>
      {data.albums.length > 0 && (
        <select className={selectCls} value={d.album_id ?? ""} onChange={(e) => set({ ...d, album_id: e.target.value || null })} aria-label="Album" data-testid="media-album-select">
          <option value="">No album</option>
          {data.albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      )}
      <Input value={d.era} onChange={(e) => set({ ...d, era: e.target.value.slice(0, 40) })} placeholder="Year or era, e.g. 1986 or Junior year" className="h-8 text-xs" aria-label="Year or era" />
      <Input value={d.caption} onChange={(e) => set({ ...d, caption: e.target.value.slice(0, 300) })} placeholder="Caption, e.g. Homecoming float" className="h-8 text-xs sm:col-span-2" aria-label="Caption" data-testid="media-caption" />
      <Input value={d.people} onChange={(e) => set({ ...d, people: e.target.value.slice(0, 200) })} placeholder="Who's in it (optional)" className="h-8 text-xs sm:col-span-2" aria-label="Who's in it" />
    </div>
  );
}

function AddPanel({ opts, data, album, onDone }: { opts: Opts; data: MediaData; album: string | null; onDone: () => void }) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"photo" | "video">("photo");
  const [files, setFiles] = useState<File[]>([]);
  const [link, setLink] = useState("");
  const [d, setD] = useState<MediaDetails>(blank(album));
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setD((x) => ({ ...x, album_id: album })); }, [album]);
  const linkOk = !!videoEmbed(link.trim());
  const thanks = data.can_approve ? "Added." : "Thanks! Every photo and video is checked by an organizer to ensure it meets the guidelines.";
  const submit = async () => {
    setBusy(true);
    try {
      if (mode === "photo") { const n = await addMediaPhotos(opts, files, d, data.can_approve); toast({ title: n > 1 ? `${n} photos sent. ${thanks}` : thanks }); setFiles([]); }
      else { await addMediaVideo(opts, link, d, data.can_approve); toast({ title: thanks }); setLink(""); }
      setD(blank(album)); onDone();
    } catch (e) { toast({ title: "That didn't go through", description: errText(e), variant: "destructive" }); onDone(); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2 rounded-md border bg-white/70 p-3" data-testid="media-add">
      <div className="flex gap-1.5">
        <Button size="sm" variant={mode === "photo" ? "default" : "outline"} className="h-7 gap-1 text-xs" onClick={() => setMode("photo")} data-testid="media-mode-photo"><ImagePlus className="h-3.5 w-3.5" /> Photos</Button>
        <Button size="sm" variant={mode === "video" ? "default" : "outline"} className="h-7 gap-1 text-xs" onClick={() => setMode("video")} data-testid="media-mode-video"><Link2 className="h-3.5 w-3.5" /> Video link</Button>
      </div>
      {mode === "photo" ? (
        <>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="hidden" data-testid="media-file"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, MEDIA_PHOTO_BATCH))} />
          <Button size="sm" variant="outline" className="gap-1" onClick={() => input.current?.click()} data-testid="media-pick">
            <ImagePlus className="h-3.5 w-3.5" /> {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} chosen` : `Choose photos (up to ${MEDIA_PHOTO_BATCH})`}
          </Button>
        </>
      ) : (
        <div className="space-y-1">
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a YouTube, Vimeo or Facebook video link" className="h-8 text-xs" data-testid="media-link" />
          {link.trim() && !linkOk && <p className="text-[11px] text-red-700">That doesn&rsquo;t look like a YouTube, Vimeo or Facebook video link.</p>}
          <p className="text-[11px] text-muted-foreground">Videos stay on YouTube, Vimeo or Facebook and play here. On YouTube, &ldquo;Unlisted&rdquo; keeps a video out of search.</p>
        </div>
      )}
      <DetailsFields d={d} set={setD} data={data} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || (mode === "photo" ? files.length === 0 : !linkOk)} onClick={() => void submit()} data-testid="media-submit">
          {busy ? "Sending…" : data.can_approve ? "Add" : "Send for approval"}
        </Button>
        {!data.can_approve && <p className="text-[11px] text-muted-foreground">Every photo and video is checked by an organizer to ensure it meets the guidelines.</p>}
      </div>
    </div>
  );
}

function Viewer({ items, index, setIndex, data, opts, onChanged }: {
  items: MediaItem[]; index: number | null; setIndex: (i: number | null) => void; data: MediaData; opts: Opts; onChanged: () => void;
}) {
  const { toast } = useToast();
  const item = index === null ? null : items[index] ?? null;
  const [edit, setEdit] = useState<MediaDetails | null>(null);
  useEffect(() => setEdit(null), [index]);
  const v = item?.kind === "video" ? videoEmbed(item.video_url) : null;
  const act = async (fn: () => Promise<void>, close = false) => {
    try { await fn(); if (close) setIndex(null); onChanged(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); }
  };
  const album = item?.album_id ? data.albums.find((a) => a.id === item.album_id)?.title : null;
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && setIndex(null)}>
      <DialogContent className="max-h-[94vh] w-[calc(100vw-1rem)] max-w-4xl overflow-y-auto bg-zinc-950 p-2 text-white sm:p-3" data-testid="media-viewer">
        <DialogTitle className="sr-only">{item?.caption ?? "Media"}</DialogTitle>
        {item && (
          <div className="space-y-2">
            <div className="relative flex items-center justify-center">
              {item.kind === "photo" ? (
                item.url ? <img src={item.url} alt={item.caption ?? "Photo"} className="max-h-[70vh] w-auto object-contain" /> : <p className="p-10 text-sm text-zinc-400">Photo unavailable</p>
              ) : v ? (
                <div className="aspect-video w-full">
                  <iframe src={v.embed} title={item.caption ?? `${v.site} video`} className="h-full w-full rounded" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen referrerPolicy="strict-origin-when-cross-origin" data-testid="media-video-frame" />
                </div>
              ) : <p className="p-10 text-sm text-zinc-400">This video link can&rsquo;t be played here.</p>}
              {index! > 0 && (
                <button type="button" className="absolute left-0 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-1.5" onClick={() => setIndex(index! - 1)} aria-label="Previous"><ChevronLeft className="h-5 w-5" /></button>
              )}
              {index! < items.length - 1 && (
                <button type="button" className="absolute right-0 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-1.5" onClick={() => setIndex(index! + 1)} aria-label="Next"><ChevronRight className="h-5 w-5" /></button>
              )}
            </div>
            <div className="space-y-0.5 px-1 text-sm">
              {item.caption && <p className="font-medium">{item.caption}</p>}
              <p className="text-xs text-zinc-400">
                {[item.era, album, item.people ? `With ${item.people}` : null].filter(Boolean).join(" · ")}
                {item.kind === "video" && item.video_url && <> {(item.era || album || item.people) ? "· " : ""}<a href={item.video_url} target="_blank" rel="noopener noreferrer" className="underline">Open on {v?.site ?? "the web"}</a></>}
              </p>
              {data.can_approve && item.added_by && <p className="text-[11px] text-amber-300" data-testid="media-sender">Added by {item.added_by}</p>}
              {item.pending && <p className="flex items-center gap-1 text-[11px] text-amber-300"><Clock className="h-3 w-3" /> Waiting for approval</p>}
            </div>
            {data.can_approve && edit && (
              <div className="space-y-1.5 rounded bg-white p-2 text-zinc-900">
                <DetailsFields d={edit} set={setEdit} data={data} compact />
                <div className="flex gap-1.5">
                  <Button size="sm" className="h-7 text-xs" onClick={() => { const e = edit; setEdit(null); void act(() => editMedia(opts, item.id, e)); }}>Save</Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEdit(null)}>Cancel</Button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 px-1 pb-1">
              {data.can_approve && item.pending && (
                <Button size="sm" className="h-7 gap-1 bg-emerald-600 text-xs hover:bg-emerald-700" onClick={() => void act(() => reviewMedia(opts, item.id, true))} data-testid="media-approve"><Check className="h-3.5 w-3.5" /> Approve</Button>
              )}
              {data.can_approve && !edit && (
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={() => setEdit({ album_id: item.album_id, caption: item.caption ?? "", era: item.era ?? "", people: item.people ?? "" })}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
              )}
              {data.can_approve && (
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs text-red-700"
                  onClick={() => { if (window.confirm(item.pending ? "Turn this down?" : "Remove this from Media?")) void act(() => reviewMedia(opts, item.id, false), true); }} data-testid="media-remove">
                  <Trash2 className="h-3.5 w-3.5" /> {item.pending ? "Turn down" : "Remove"}
                </Button>
              )}
              {!data.can_approve && item.mine && item.pending && (
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs text-red-700"
                  onClick={() => { if (window.confirm("Take this back?")) void act(() => withdrawMedia(opts, item.id), true); }} data-testid="media-withdraw">
                  <Trash2 className="h-3.5 w-3.5" /> Take back
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The Media page (signed-in classmates). bhs87.com/#/?tab=media. The AI project section: bhs87.com/#/?tab=media&s=ai */
export function MediaDialog({ open, onOpenChange, opts, canView, onSignIn }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; canView: boolean; onSignIn: () => void;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<MediaData | null | undefined>(undefined);
  const [section, setSection] = useState<"memories" | "ai">(() => (/[?&]s=ai\b/.test(window.location.hash) ? "ai" : "memories"));
  const [filter, setFilter] = useState<string>(ALL);
  const [adding, setAdding] = useState(false);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [newAlbum, setNewAlbum] = useState<string | null>(null);
  const load = () => { fetchMedia(opts).then(setData).catch(() => setData(null)); };
  useEffect(() => {
    if (!open || !canView) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canView, opts.stub, opts.accessToken]);
  const waiting = data?.items.filter((i) => i.pending && (data.can_approve || i.mine)).length ?? 0;
  // Nothing left waiting (approved or taken back): go back to everything.
  useEffect(() => { if (filter === WAITING && data && waiting === 0) setFilter(ALL); }, [filter, data, waiting]);
  const shown = useMemo(() => (data?.items ?? []).filter((i) =>
    filter === ALL ? true : filter === NONE ? !i.album_id : filter === WAITING ? i.pending : i.album_id === filter), [data, filter]);
  const albumFor = filter !== ALL && filter !== NONE && filter !== WAITING ? filter : null;
  const current = data?.albums.find((a) => a.id === albumFor);
  const chip = (id: string, label: string, count?: number) => (
    <button key={id} type="button" onClick={() => setFilter(id)} data-testid={`media-filter-${id}`}
      className={`rounded-full border px-2.5 py-0.5 text-xs ${filter === id ? "border-primary bg-primary text-primary-foreground" : "bg-white/70 hover:bg-white"}`}>
      {label}{count !== undefined ? ` (${count})` : ""}
    </button>
  );
  const albumAct = async (fn: () => Promise<void>) => { try { await fn(); load(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); } };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6 [&>*]:min-w-0" data-testid="dialog-media">
        <DialogHeader>
          <DialogTitle>Media</DialogTitle>
          <DialogDescription>{section === "ai" ? "Help us collect yearbooks and school newspapers for the Class AI project." : <>Photos and videos from our Balboa High days. For classmates only; please don&rsquo;t share them outside the class.</>}</DialogDescription>
        </DialogHeader>
        {canView && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-200/70 p-1" role="group" aria-label="Media sections">
            {([["memories", "Class memories", "Our photos and videos"], ["ai", "Class AI project", "The fun part"]] as const).map(([id, label, sub]) => (
              <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)} data-testid={`media-section-${id}`}
                className={`rounded-md px-2 py-1.5 text-sm font-medium ${section === id ? (id === "ai" ? "bg-violet-800 text-white" : "bg-primary text-primary-foreground") : "text-zinc-800 hover:bg-white/70"}`}>
                {label}<span className="block text-xs font-normal">{sub}</span>
              </button>
            ))}
          </div>
        )}
        {!canView ? (
          <p className="text-sm" data-testid="media-signin">
            <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onSignIn}>Sign in with your class name</button> to see Media.
          </p>
        ) : section === "ai" ? (
          <ArchiveProject opts={opts} />
        ) : data === undefined ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : data === null ? (
          <p className="text-sm">Media is for classmates who have claimed their name. <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onSignIn}>Sign in</button></p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5" data-testid="media-filters">
              {chip(ALL, "All", data.items.length)}
              {data.albums.map((a) => chip(a.id, a.title, data.items.filter((i) => i.album_id === a.id).length))}
              {data.albums.length > 0 && data.items.some((i) => !i.album_id) && chip(NONE, "No album", data.items.filter((i) => !i.album_id).length)}
              {waiting > 0 && chip(WAITING, data.can_approve ? "Waiting for approval" : "Mine, waiting", waiting)}
              {data.can_approve && (newAlbum === null ? (
                <Button size="sm" variant="ghost" className="h-6 gap-0.5 px-1.5 text-xs" onClick={() => setNewAlbum("")} data-testid="media-new-album"><Plus className="h-3.5 w-3.5" /> Album</Button>
              ) : (
                <span className="flex items-center gap-1">
                  <Input value={newAlbum} onChange={(e) => setNewAlbum(e.target.value.slice(0, 80))} placeholder="Album name" className="h-7 w-40 text-xs" autoFocus data-testid="media-new-album-name" />
                  <Button size="sm" className="h-7 px-2" disabled={!newAlbum.trim()} onClick={() => { const t = newAlbum; setNewAlbum(null); void albumAct(() => saveAlbum(opts, null, t)); }} aria-label="Save album"><Check className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setNewAlbum(null)} aria-label="Cancel"><X className="h-3.5 w-3.5" /></Button>
                </span>
              ))}
            </div>
            {current && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {current.description && <span>{current.description}</span>}
                {data.can_approve && (
                  <>
                    <button type="button" className="underline" onClick={() => { const t = window.prompt("Album name", current.title); if (t && t.trim()) void albumAct(() => saveAlbum(opts, current.id, t, current.description ?? "")); }}>Rename</button>
                    <button type="button" className="text-red-700 underline" onClick={() => { if (window.confirm(`Remove the album "${current.title}"? Its photos and videos stay, under "No album".`)) { setFilter(ALL); void albumAct(() => saveAlbum(opts, current.id, current.title, "", true)); } }}>Remove album</button>
                  </>
                )}
              </div>
            )}
            {data.can_approve && waiting > 0 && filter !== WAITING && (
              <p className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900" data-testid="media-waiting-banner">
                {waiting} waiting for approval. <button type="button" className="font-medium underline" onClick={() => setFilter(WAITING)}>Review</button>
              </p>
            )}
            {adding ? (
              <AddPanel opts={opts} data={data} album={albumFor} onDone={() => { load(); }} />
            ) : (
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setAdding(true)} data-testid="media-open-add"><Plus className="h-3.5 w-3.5" /> Add photos or a video</Button>
            )}
            {shown.length === 0 ? (
              <p className="py-6 text-center text-sm italic text-muted-foreground" data-testid="media-empty">
                {data.items.length === 0 ? "Nothing here yet. Have an old photo or a video from back then? Add it above." : "Nothing in this view yet."}
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="media-grid">
                {shown.map((i, n) => <li key={i.id}><Tile item={i} onOpen={() => setViewIndex(n)} /></li>)}
              </ul>
            )}
            <Viewer items={shown} index={viewIndex} setIndex={setViewIndex} data={data} opts={opts} onChanged={load} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
