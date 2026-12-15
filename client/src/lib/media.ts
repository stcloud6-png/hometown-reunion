// Media page (2026-12-15): fun photos and videos of the past, for signed-in classmates only.
// Photos are stored (private bucket, uploads/media/); videos are links only (YouTube, Vimeo, Facebook).
// Derek (Media), Ralph, John and Frank post directly and approve everyone else's items.
import { shrinkImage, supabaseRpc, supabaseSignedUrls, supabaseUpload } from "@/lib/reunion";
import { PHOTO_BUCKET } from "@/lib/memorial";

type Opts = { stub: boolean; accessToken: string | null };

export interface MediaAlbum { id: string; title: string; description: string | null; sort: number }
export interface MediaItem {
  id: string; album_id: string | null; kind: "photo" | "video"; url: string | null; video_url: string | null;
  caption: string | null; era: string | null; people: string | null; pending: boolean; mine: boolean; created_at: string; added_by: string | null;
}
export interface MediaData { can_approve: boolean; albums: MediaAlbum[]; items: MediaItem[] }

export const MEDIA_PHOTO_BATCH = 10;

/** How a video link plays on the page, or null if it isn't a supported link. */
export function videoEmbed(link: string | null): { site: "YouTube" | "Vimeo" | "Facebook"; embed: string; thumb: string | null } | null {
  if (!link) return null;
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^(www|m)\./, "");
  const yt = (id: string | null | undefined) => (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)
    ? { site: "YouTube" as const, embed: `https://www.youtube-nocookie.com/embed/${id}`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } : null);
  if (host === "youtu.be") return yt(u.pathname.slice(1).split("/")[0]);
  if (host === "youtube.com") {
    if (u.pathname === "/watch") return yt(u.searchParams.get("v"));
    const m = u.pathname.match(/^\/(shorts|embed)\/([^/]+)/);
    return m ? yt(m[2]) : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.match(/(\d{5,12})/)?.[1];
    return id ? { site: "Vimeo", embed: `https://player.vimeo.com/video/${id}`, thumb: null } : null;
  }
  if (host === "facebook.com" || host === "fb.watch") {
    return { site: "Facebook", embed: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u.toString())}&show_text=false`, thumb: null };
  }
  return null;
}

// ---------------------------------------------------------------- stub (harness)
let stubAlbums: MediaAlbum[] = [
  { id: "a1", title: "Senior year, 1986–87", description: "Homecoming, prom, skip day", sort: 1 },
  { id: "a2", title: "Reunions", description: null, sort: 2 },
];
let stubItems: MediaItem[] = [
  { id: "m1", album_id: "a1", kind: "photo", url: "/yearbook/page-014.jpg", video_url: null, caption: "Demo homecoming photo", era: "1986", people: "Demo people", pending: false, mine: false, created_at: "2026-12-14T10:00:00Z", added_by: "Demo Media" },
  { id: "m2", album_id: "a1", kind: "video", url: null, video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", caption: "Demo video link", era: "1987", people: null, pending: false, mine: false, created_at: "2026-12-14T11:00:00Z", added_by: "Demo Media" },
  { id: "m3", album_id: null, kind: "photo", url: "/yearbook/page-027.jpg", video_url: null, caption: "Demo waiting photo", era: null, people: null, pending: true, mine: false, created_at: "2026-12-15T09:00:00Z", added_by: "Demo Classmate Two" },
];
let stubApprover = true;
export function setStubMediaApprover(v: boolean) { stubApprover = v; }

// ---------------------------------------------------------------- data
export async function fetchMedia(o: Opts): Promise<MediaData | null> {
  if (o.stub) {
    return structuredClone({
      can_approve: stubApprover, albums: stubAlbums,
      items: stubItems.filter((i) => stubApprover || !i.pending || i.mine).map((i) => (stubApprover ? i : { ...i, added_by: null })),
    });
  }
  if (!o.accessToken) return null;
  type Raw = { can_approve: boolean; albums: MediaAlbum[];
    items: (Omit<MediaItem, "url"> & { path: string | null })[] } | null;
  const r = await supabaseRpc<Raw>("media_list", {}, o.accessToken);
  if (!r) return null;
  const paths = r.items.map((i) => i.path).filter((p): p is string => !!p);
  const urls = paths.length ? await supabaseSignedUrls(PHOTO_BUCKET, paths, o.accessToken).catch(() => ({} as Record<string, string>)) : {};
  return {
    can_approve: r.can_approve, albums: r.albums,
    items: r.items.map(({ path, ...i }) => ({ ...i, url: path ? urls[path] ?? null : null })),
  };
}

export interface MediaDetails { album_id: string | null; caption: string; era: string; people: string }

export async function addMediaPhotos(o: Opts, files: File[], d: MediaDetails, canApprove: boolean): Promise<number> {
  let n = 0;
  for (const f of files.slice(0, MEDIA_PHOTO_BATCH)) {
    if (o.stub) {
      stubItems = [{ id: crypto.randomUUID(), album_id: d.album_id, kind: "photo", url: URL.createObjectURL(f), video_url: null, caption: d.caption.trim() || null,
        era: d.era.trim() || null, people: d.people.trim() || null, pending: !canApprove, mine: true, created_at: new Date().toISOString(), added_by: "Me (demo)" }, ...stubItems];
      n++; continue;
    }
    if (!o.accessToken) throw new Error("Please sign in to add photos.");
    const blob = await shrinkImage(f, 1600);
    const path = `uploads/media/${crypto.randomUUID()}.jpg`;
    await supabaseUpload(PHOTO_BUCKET, path, blob, o.accessToken);
    await supabaseRpc("media_submit", { p_kind: "photo", p_path: path, p_video_url: null, p_album: d.album_id, p_caption: d.caption, p_era: d.era, p_people: d.people }, o.accessToken);
    n++;
  }
  return n;
}

export async function addMediaVideo(o: Opts, link: string, d: MediaDetails, canApprove: boolean): Promise<void> {
  if (!videoEmbed(link.trim())) throw new Error("Please paste a YouTube, Vimeo or Facebook video link.");
  if (o.stub) {
    stubItems = [{ id: crypto.randomUUID(), album_id: d.album_id, kind: "video", url: null, video_url: link.trim(), caption: d.caption.trim() || null,
      era: d.era.trim() || null, people: d.people.trim() || null, pending: !canApprove, mine: true, created_at: new Date().toISOString(), added_by: "Me (demo)" }, ...stubItems];
    return;
  }
  await supabaseRpc("media_submit", { p_kind: "video", p_path: null, p_video_url: link.trim(), p_album: d.album_id, p_caption: d.caption, p_era: d.era, p_people: d.people }, o.accessToken);
}

export async function withdrawMedia(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubItems = stubItems.filter((i) => !(i.id === id && i.mine && i.pending)); return; }
  await supabaseRpc("media_withdraw", { p_id: id }, o.accessToken);
}
/** approve = true: approve a waiting item. false: turn it down, or remove a live one. */
export async function reviewMedia(o: Opts, id: string, approve: boolean): Promise<void> {
  if (o.stub) { stubItems = approve ? stubItems.map((i) => (i.id === id ? { ...i, pending: false } : i)) : stubItems.filter((i) => i.id !== id); return; }
  await supabaseRpc("org_media_review", { p_id: id, p_approve: approve }, o.accessToken);
}
export async function editMedia(o: Opts, id: string, d: MediaDetails): Promise<void> {
  if (o.stub) {
    stubItems = stubItems.map((i) => (i.id === id ? { ...i, album_id: d.album_id, caption: d.caption.trim() || null, era: d.era.trim() || null, people: d.people.trim() || null } : i));
    return;
  }
  await supabaseRpc("org_media_edit", { p_id: id, p_album: d.album_id, p_caption: d.caption, p_era: d.era, p_people: d.people }, o.accessToken);
}
export async function saveAlbum(o: Opts, id: string | null, title: string, description = "", remove = false): Promise<void> {
  if (o.stub) {
    if (remove) { stubAlbums = stubAlbums.filter((a) => a.id !== id); stubItems = stubItems.map((i) => (i.album_id === id ? { ...i, album_id: null } : i)); return; }
    if (id) stubAlbums = stubAlbums.map((a) => (a.id === id ? { ...a, title: title.trim(), description: description.trim() || null } : a));
    else stubAlbums = [...stubAlbums, { id: crypto.randomUUID(), title: title.trim(), description: description.trim() || null, sort: stubAlbums.length + 1 }];
    return;
  }
  await supabaseRpc("org_media_album_save", { p_id: id, p_title: title, p_description: description, p_sort: 0, p_delete: remove }, o.accessToken);
}
