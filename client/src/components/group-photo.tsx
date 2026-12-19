import { useEffect, useRef, useState } from "react";
import { Tag, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { reunionPhotoUrl } from "@/lib/reunion";
import { deleteTag, fetchPhotoTags, nearestTag, saveTag, searchTagNames, type PhotoTag, type PhotoTags, type TagChoice, type TagOpts } from "@/lib/photo-tags";

const ZOOMS = [1, 2, 3];

/** One class photo, with names for signed-in classmates and tap-to-tag for organizers. */
export function GroupPhoto({ photo, caption, opts, maxWidth = "max-w-3xl", testId }: {
  photo: { path: string; width: number; height: number; alt: string };
  caption: string;
  opts?: TagOpts;
  maxWidth?: string;
  testId: string;
}) {
  const src = reunionPhotoUrl(photo.path);
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<PhotoTags | null>(null);
  const [reload, setReload] = useState(0);
  const [tagging, setTagging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [active, setActive] = useState<string | null>(null);          // tag whose name is showing
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null); // new tag being placed
  const [q, setQ] = useState("");
  const [choices, setChoices] = useState<TagChoice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stub = !!opts?.stub, token = opts?.accessToken ?? null;
  useEffect(() => {
    if (!opts || (!stub && !token)) { setData(null); return; }
    let cancelled = false;
    fetchPhotoTags({ stub, accessToken: token }, photo.path).then((d) => { if (!cancelled) setData(d); });
    return () => { cancelled = true; };
  }, [photo.path, stub, token, reload]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!spot || !opts || q.trim().length < 2) { setChoices(null); return; }
    let cancelled = false;
    const t = window.setTimeout(() => {
      searchTagNames(opts, q).then((r) => { if (!cancelled) setChoices(r); }).catch(() => { if (!cancelled) setChoices([]); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [q, spot]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return null;
  const tags = data?.tags ?? [];
  const canTag = !!data?.can_tag;
  const interactive = tags.length > 0 || canTag;
  const shown = tags.find((t) => t.id === active) ?? null;
  const names = Array.from(new Set(tags.filter((t) => !t.guest).map((t) => t.name))).sort((a, b) => a.localeCompare(b));
  const guests = tags.filter((t) => t.guest).length;

  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top, w: r.width, h: r.height };
  };
  const near = (e: { clientX: number; clientY: number }, share: number): PhotoTag | null => {
    const p = at(e);
    return nearestTag(tags, p.px, p.py, p.w, p.h, Math.max(14, p.w * share));
  };
  const closeSpot = () => { setSpot(null); setQ(""); setChoices(null); setError(null); };
  const onTap = (e: React.MouseEvent) => {
    if (!tagging) { const t = near(e, 0.045); setActive((cur) => (t && t.id !== cur ? t.id : t ? cur : null)); return; }
    const hit = near(e, 0.012); // right on a dot: that tag; anywhere else: a new one
    if (hit) { closeSpot(); setActive(hit.id); return; }
    const p = at(e);
    setActive(null); setError(null); setQ(""); setSpot({ x: (p.px / p.w) * 100, y: (p.py / p.h) * 100 });
  };
  const place = async (who: TagChoice | null) => {
    if (!spot || !opts) return;
    setBusy(true); setError(null);
    try { await saveTag(opts, photo.path, spot.x, spot.y, who); closeSpot(); setReload((n) => n + 1); } catch (e) {
      setError(/already tagged/i.test(e instanceof Error ? e.message : "") ? `${who?.name ?? "That person"} is already tagged in this photo. Remove the first tag to move it.` : "Couldn't save that tag. Please try again.");
    } finally { setBusy(false); }
  };
  const remove = async (t: PhotoTag) => {
    if (!opts) return;
    setBusy(true); setError(null);
    try { await deleteTag(opts, photo.path, t.id); setActive(null); setReload((n) => n + 1); } catch { setError("Couldn't remove that tag. Please try again."); } finally { setBusy(false); }
  };

  return (
    <figure className="space-y-1.5" data-testid={testId}>
      {interactive && (
        <div className={cn("mx-auto flex flex-wrap items-center gap-1.5", maxWidth)}>
          {canTag && (
            <Button size="sm" variant={tagging ? "default" : "outline"} className="h-8 gap-1 px-2.5 text-xs" aria-pressed={tagging}
              onClick={() => { setTagging((v) => !v); closeSpot(); setActive(null); }} data-testid="button-tag-people">
              <Tag className="h-3.5 w-3.5" /> {tagging ? "Done tagging" : "Tag people"}
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1" role="group" aria-label="Photo size">
            {ZOOMS.map((z) => (
              <Button key={z} size="sm" variant={zoom === z ? "default" : "outline"} className="h-8 px-2 text-xs" aria-pressed={zoom === z} onClick={() => setZoom(z)} data-testid={`button-photo-zoom-${z}`}>{z}×</Button>
            ))}
          </div>
        </div>
      )}
      <div className={cn("mx-auto overflow-auto bg-muted shadow-md", maxWidth, zoom > 1 && "max-h-[65vh]")}>
        <div ref={box} className={cn("relative select-none", tagging ? "cursor-crosshair" : interactive && "cursor-pointer")} style={{ width: `${zoom * 100}%` }}
          onClick={interactive ? onTap : undefined}
          onPointerMove={interactive && !tagging ? (e) => { if (e.pointerType === "mouse") setActive(near(e, 0.045)?.id ?? null); } : undefined}
          onPointerLeave={(e) => { if (e.pointerType === "mouse" && !tagging) setActive(null); }} data-testid="group-photo-area">
          <img src={src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" draggable={false} className="block h-auto w-full" onError={() => setFailed(true)} />
          {tagging && tags.map((t) => (
            <span key={t.id} className={cn("pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow", t.guest ? "bg-zinc-500" : "bg-[#2d5242]", t.id === active && "ring-2 ring-amber-400")}
              style={{ left: `${t.x}%`, top: `${t.y}%` }} data-testid="photo-tag-dot" />
          ))}
          {spot && <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-[3px] border-amber-400" style={{ left: `${spot.x}%`, top: `${spot.y}%` }} />}
          {shown && (
            <span className="pointer-events-none absolute z-10 w-max max-w-[45%] rounded bg-black/80 px-2 py-1 text-center text-xs font-medium text-white"
              style={{ left: `${Math.min(88, Math.max(12, shown.x))}%`, top: `${shown.y}%`, transform: shown.y < 14 ? "translate(-50%, 14px)" : "translate(-50%, calc(-100% - 14px))" }} data-testid="photo-tag-name">
              {shown.name}{shown.rip && <span className="rip-text block text-base leading-tight" data-testid="photo-tag-rip">RIP</span>}
            </span>
          )}
        </div>
      </div>
      {tagging && (
        <div className={cn("mx-auto rounded-md border bg-background p-2.5 text-sm", maxWidth)} data-testid="photo-tag-panel">
          {spot ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Who is this? Type part of a name…" className="h-9" data-testid="input-tag-name" />
                <Button size="sm" variant="outline" className="h-9 shrink-0" disabled={busy} onClick={() => void place(null)} data-testid="button-tag-guest">Guest</Button>
                <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Cancel" onClick={closeSpot}><X className="h-4 w-4" /></Button>
              </div>
              {choices && choices.length === 0 && <p className="text-xs text-muted-foreground">No one found by that name.</p>}
              {choices && choices.length > 0 && (
                <ul className="max-h-48 divide-y overflow-y-auto" data-testid="list-tag-choices">
                  {choices.map((c) => (
                    <li key={`${c.roster_id ?? "y"}-${c.name}`}>
                      <button type="button" disabled={busy} onClick={() => void place(c)} className="w-full py-2 text-left hover:bg-muted">
                        {c.name}{c.note && <span className="text-xs text-muted-foreground"> · {c.note}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : shown ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{shown.name}</span>
              <Button size="sm" variant="outline" className="h-8 gap-1" disabled={busy} onClick={() => void remove(shown)} data-testid="button-tag-remove"><Trash2 className="h-3.5 w-3.5" /> Remove tag</Button>
            </div>
          ) : (
            <p className="text-muted-foreground">Tap a face to add a name. Tap a dot to check or remove it. Use 2× or 3× for small faces.</p>
          )}
          {error && <p className="mt-1.5 text-xs text-destructive" data-testid="text-tag-error">{error}</p>}
        </div>
      )}
      <figcaption className="text-center text-xs text-muted-foreground">
        {caption}{names.length > 0 && !tagging && " Point at someone, or tap them, to see their name."} <a href={src} target="_blank" rel="noopener noreferrer" className="underline">Open full size</a>
      </figcaption>
      {names.length > 0 && (
        <p className={cn("mx-auto text-center text-xs text-muted-foreground", maxWidth)} data-testid="photo-tag-names">
          <span className="font-medium">Named so far ({names.length}):</span> {names.join(", ")}{guests > 0 && `, and ${guests} guest${guests === 1 ? "" : "s"}`}
        </p>
      )}
    </figure>
  );
}
