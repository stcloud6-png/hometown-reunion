/**
 * In Memory page (2026-12-09): every classmate marked RIP, with the year (or exact date) they passed as a watermark.
 * Photo, in order: a memorial photo added by an organizer → their Missing photos picture → their senior portrait
 * (cropped from the yearbook scan) → a placeholder.
 * Organizers add dates and photos; photos from Ralph, John, Frank (top level) or the Media organizer go live at once,
 * others wait for one of them. Data: private.memorials via memorial_list / org_memorial_* (no names in site code).
 */
import { shrinkImage, supabaseRpc, supabaseSignedUrls, supabaseUpload } from "@/lib/reunion";

export const PHOTO_BUCKET = "missing-photos";
const STATIC_PREFIX = "uploads/static/";

export interface Memorial {
  key: string; name: string; yearbook_name: string | null; page: number | null; box: [number, number, number, number] | null;
  photo_url: string | null; photo_pending: boolean; died_year: number | null; died_on: string | null;
}
export interface MemorialMe { can_edit: boolean; can_approve: boolean; pending_tributes?: number; pending_photos?: number }
type Opts = { stub: boolean; accessToken: string | null };

/** "2026" or "March 4, 2019". */
export function diedLabel(m: Pick<Memorial, "died_year" | "died_on">): string | null {
  if (m.died_on) return new Date(`${m.died_on}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return m.died_year ? String(m.died_year) : null;
}

/** CSS for showing one portrait out of a yearbook page scan (980×1268) given its box in % of the page. */
export function portraitCrop(box: [number, number, number, number]): { frame: { aspectRatio: string }; img: { width: string; left: string; top: string } } {
  const [l, t, w, h] = box;
  return {
    frame: { aspectRatio: `${(w * 980).toFixed(1)} / ${(h * 1268).toFixed(1)}` },
    img: { width: `${(10000 / w).toFixed(3)}%`, left: `${(-l / w * 100).toFixed(3)}%`, top: `${(-t / h * 100).toFixed(3)}%` },
  };
}
export const pageImage = (page: number) => `/yearbook/page-${String(page).padStart(3, "0")}.jpg`;

let stubRows: Memorial[] = [
  { key: "yb:Demo Portrait", name: "Demo Classmate (Married)", yearbook_name: "Demo Portrait", page: 14, box: [7.35, 12.46, 17.14, 18.53], photo_url: null, photo_pending: false, died_year: 2026, died_on: null },
  { key: "yb:Demo Lower Row", name: "Demo Lower Row", yearbook_name: "Demo Lower Row", page: 27, box: [11.02, 35.73, 19.8, 20.9], photo_url: null, photo_pending: false, died_year: null, died_on: null },
  { key: "r:demo-1", name: "Demo No Portrait", yearbook_name: null, page: null, box: null, photo_url: null, photo_pending: false, died_year: 2019, died_on: "2019-03-04" },
  { key: "r:demo-2", name: "Demo Unknown Date", yearbook_name: null, page: null, box: null, photo_url: null, photo_pending: false, died_year: null, died_on: null },
];

export async function fetchMemorials(o: Opts): Promise<Memorial[]> {
  if (o.stub) return structuredClone(stubRows);
  const rows = await supabaseRpc<{ key: string; name: string; yearbook_name: string | null; page: number | null; box: [number, number, number, number] | null;
    photo_path: string | null; missing_photo_path: string | null; died_year: number | null; died_on: string | null; photo_pending: boolean }[]>("memorial_list", {}, o.accessToken);
  const bucketPaths = rows.flatMap((r) => [r.photo_path, r.missing_photo_path]).filter((p): p is string => !!p && !p.startsWith(STATIC_PREFIX));
  const urls = await supabaseSignedUrls(PHOTO_BUCKET, Array.from(new Set(bucketPaths)), o.accessToken).catch(() => ({} as Record<string, string>));
  const url = (p: string | null) => !p ? null : p.startsWith(STATIC_PREFIX) ? `/missing/${p.slice(STATIC_PREFIX.length)}` : urls[p] ?? null;
  return rows.map((r) => ({
    key: r.key, name: r.name, yearbook_name: r.yearbook_name, page: r.page, box: r.box,
    photo_url: url(r.photo_path) ?? url(r.missing_photo_path), photo_pending: !!r.photo_pending, died_year: r.died_year, died_on: r.died_on,
  }));
}
export async function fetchMemorialMe(o: Opts): Promise<MemorialMe> {
  if (o.stub && stubRole === "classmate") return { can_edit: false, can_approve: false };
  if (o.stub) return { can_edit: true, can_approve: true, pending_tributes: stubTributes.filter((t) => t.status === "pending").length, pending_photos: stubPhotos.filter((p) => p.pending).length };
  if (!o.accessToken) return { can_edit: false, can_approve: false };
  return supabaseRpc<MemorialMe>("org_memorial_me", {}, o.accessToken).catch(() => ({ can_edit: false, can_approve: false }));
}
export async function saveMemorial(o: Opts, key: string, year: number | null, date: string | null, photo?: File | null): Promise<void> {
  if (o.stub) {
    const photo_url = photo ? URL.createObjectURL(photo) : undefined;
    stubRows = stubRows.map((r) => r.key === key ? { ...r, died_year: date ? Number(date.slice(0, 4)) : year, died_on: date, ...(photo_url ? { photo_url } : {}) } : r);
    return;
  }
  if (!o.accessToken) throw new Error("sign-in required");
  let path: string | null = null;
  if (photo) {
    const blob = await shrinkImage(photo);
    path = `uploads/memorial/${crypto.randomUUID()}.jpg`;
    await supabaseUpload(PHOTO_BUCKET, path, blob, o.accessToken);
  }
  await supabaseRpc("org_memorial_set", { p_key: key, p_year: year, p_date: date, p_photo_path: path, p_clear_photo: false }, o.accessToken);
}
export async function approveMemorialPhoto(o: Opts, key: string, approve: boolean): Promise<void> {
  if (o.stub) { stubRows = stubRows.map((r) => r.key === key ? { ...r, photo_pending: false, photo_url: approve ? r.photo_url : null } : r); return; }
  await supabaseRpc("org_memorial_approve_photo", { p_key: key, p_approve: approve }, o.accessToken);
}

/**
 * Organizer: add a photo on a "Photo coming soon" card in Missing photos (owner, 2026-12-11).
 * Goes live right away and is noted in the organizer log. `rosterId` is the card's id (cards without a photo use the roster id).
 */
export async function orgAddMissingPhoto(o: Opts, rosterId: string, photo: File): Promise<void> {
  if (o.stub) return;
  if (!o.accessToken) throw new Error("sign-in required");
  const blob = await shrinkImage(photo);
  const path = `uploads/organizer/${crypto.randomUUID()}.jpg`;
  await supabaseUpload(PHOTO_BUCKET, path, blob, o.accessToken);
  await supabaseRpc("org_add_missing_photo", { p_roster_id: rosterId, p_path: path }, o.accessToken);
}

// ================================================================ Memorial pages (2026-12-11)
/**
 * Life stories are drafted behind the scenes and posted together later (owner, 2026-12-11): "let's not post them
 * until we have several; for now classmates add their own words, but keep the reminder for organizers".
 * While false: organizers still see the Life Story section (marked as a draft), the "Story" marker and the
 * "pages still need a life story" prompt; classmates and visitors see no life stories. Flip to true to post them all.
 */
export const SHOW_LIFE_STORIES = false;
// Tap a classmate on the In Memory page → their own page: life story / obituary (any organizer writes it),
// a photo gallery (Media + top level go live at once, other organizers' photos wait), and "Say a few words"
// from signed-in classmates, shown only once an organizer approves. Everything approved is public (owner).

export interface GalleryPhoto { id: string; url: string | null; caption: string | null; pending: boolean; mine?: boolean; sent_by?: string | null }
export interface Tribute { id: string; author: string; body: string; created_at: string; status: "pending" | "approved" | "declined"; mine: boolean }
export interface MemorialPage extends Memorial {
  bio: string | null; bio_link: string | null; bio_by: string | null; bio_at: string | null;
  photos: GalleryPhoto[]; tributes: Tribute[]; can_write: boolean; slug?: string | null;
}
export interface PageCounts { has_bio: boolean; photos: number; tributes: number }
export interface QueueItem { id: string; key: string; name: string; author: string; body: string; created_at: string }

/** First name for friendly prompts ("Write Sandi's story"). */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}
/** Link to a classmate's memorial page: the public page bhs87.com/in-memory/<slug> (search engines and link
 *  previews read it) when the slug is known, otherwise the in-app view. */
export function memorialLink(key: string, slug?: string | null, origin = typeof window !== "undefined" ? window.location.origin : "https://bhs87.com"): string {
  const base = origin.includes("localhost") || origin.includes("127.0.0.1") ? "https://bhs87.com" : origin;
  return slug ? `${base}/in-memory/${slug}` : `${origin}/#/?tab=in-memory&person=${encodeURIComponent(key)}`;
}
/** Paragraphs from plain text (blank line = new paragraph). */
export function paragraphs(text: string | null): string[] {
  return (text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}
/** Only real https links become clickable. */
export function safeLink(url: string | null): string | null {
  if (!url) return null;
  try { const u = new URL(url); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
}

// ---- stub data (harness / preview without a database)
let stubBios: Record<string, { bio: string | null; bio_link: string | null; bio_by: string | null; bio_at: string | null }> = {
  "yb:Demo Portrait": { bio: "Demo life story paragraph one.\n\nDemo paragraph two, written by an organizer.", bio_link: "https://example.org/obituary", bio_by: "Demo Organizer", bio_at: "2026-12-11T12:00:00Z" },
};
let stubPhotos: (GalleryPhoto & { key: string })[] = [
  { id: "p1", key: "yb:Demo Portrait", url: "/yearbook/page-014.jpg", caption: "Demo caption", pending: false },
  { id: "p2", key: "yb:Demo Portrait", url: "/yearbook/page-027.jpg", caption: "From Demo Cousin", pending: true, sent_by: "Demo Classmate Two" },
];
/** Stub harness only: view the page as an organizer (default) or as a signed-in classmate. */
let stubRole: "organizer" | "classmate" = "organizer";
export function setStubRole(r: "organizer" | "classmate") { stubRole = r; }
let stubTributes: (Tribute & { key: string })[] = [
  { id: "t1", key: "yb:Demo Portrait", author: "Demo Classmate One", body: "Demo approved words.", created_at: "2026-12-10T12:00:00Z", status: "approved", mine: false },
  { id: "t2", key: "yb:Demo Portrait", author: "Demo Classmate Two", body: "Demo words waiting for an organizer.", created_at: "2026-12-11T09:00:00Z", status: "pending", mine: false },
  { id: "t3", key: "yb:Demo Portrait", author: "Me (demo)", body: "My own demo words, still waiting.", created_at: "2026-12-11T10:00:00Z", status: "pending", mine: true },
];

export async function fetchPageCounts(o: Opts): Promise<Record<string, PageCounts>> {
  if (o.stub) {
    const out: Record<string, PageCounts> = {};
    for (const r of stubRows) out[r.key] = { has_bio: !!stubBios[r.key]?.bio, photos: stubPhotos.filter((p) => p.key === r.key && !p.pending).length, tributes: stubTributes.filter((t) => t.key === r.key && t.status === "approved").length };
    return out;
  }
  const rows = await supabaseRpc<({ key: string } & PageCounts)[]>("memorial_page_counts", {}, o.accessToken);
  return Object.fromEntries(rows.map((r) => [r.key, { has_bio: r.has_bio, photos: r.photos, tributes: r.tributes }]));
}

export async function fetchMemorialPage(o: Opts, key: string): Promise<MemorialPage | null> {
  if (o.stub) {
    const base = stubRows.find((r) => r.key === key);
    if (!base) return null;
    return structuredClone({
      ...base, ...(stubBios[key] ?? { bio: null, bio_link: null, bio_by: null, bio_at: null }),
      photos: stubPhotos.filter((p) => p.key === key && (stubRole === "organizer" || !p.pending || p.mine))
        .map(({ key: _k, ...p }) => (stubRole === "organizer" ? p : { ...p, sent_by: null })),
      tributes: stubTributes.filter((t) => t.key === key).map(({ key: _k, ...t }) => t),
      can_write: true,
    });
  }
  type Raw = { key: string; name: string; yearbook_name: string | null; page: number | null; box: [number, number, number, number] | null;
    died_year: number | null; died_on: string | null; photo_path: string | null; missing_photo_path: string | null;
    bio: string | null; bio_link: string | null; bio_by: string | null; bio_at: string | null;
    photos: { id: string; path: string; caption: string | null; pending: boolean; mine?: boolean; sent_by?: string | null }[]; tributes: Tribute[]; can_write: boolean; slug?: string | null };
  const r = await supabaseRpc<Raw | null>("memorial_page", { p_key: key }, o.accessToken);
  if (!r) return null;
  const paths = [r.photo_path, r.missing_photo_path, ...r.photos.map((p) => p.path)].filter((p): p is string => !!p && !p.startsWith(STATIC_PREFIX));
  const urls = await supabaseSignedUrls(PHOTO_BUCKET, Array.from(new Set(paths)), o.accessToken).catch(() => ({} as Record<string, string>));
  const url = (p: string | null) => !p ? null : p.startsWith(STATIC_PREFIX) ? `/missing/${p.slice(STATIC_PREFIX.length)}` : urls[p] ?? null;
  return {
    key: r.key, name: r.name, yearbook_name: r.yearbook_name, page: r.page, box: r.box, died_year: r.died_year, died_on: r.died_on,
    photo_url: url(r.photo_path) ?? url(r.missing_photo_path), photo_pending: false,
    bio: r.bio, bio_link: r.bio_link, bio_by: r.bio_by, bio_at: r.bio_at,
    photos: r.photos.map((p) => ({ id: p.id, url: url(p.path), caption: p.caption, pending: p.pending, mine: !!p.mine, sent_by: p.sent_by ?? null })),
    tributes: r.tributes, can_write: r.can_write, slug: r.slug ?? null,
  };
}

export async function saveBio(o: Opts, key: string, bio: string, link: string): Promise<void> {
  if (o.stub) { stubBios = { ...stubBios, [key]: { bio: bio.trim() || null, bio_link: link.trim() || null, bio_by: "Demo Organizer", bio_at: new Date().toISOString() } }; return; }
  await supabaseRpc("org_memorial_bio_set", { p_key: key, p_bio: bio, p_link: link.trim() || null }, o.accessToken);
}

export async function addGalleryPhotos(o: Opts, key: string, files: File[], caption: string, canApprove: boolean): Promise<void> {
  for (const f of files) {
    if (o.stub) { stubPhotos = [...stubPhotos, { id: crypto.randomUUID(), key, url: URL.createObjectURL(f), caption: caption.trim() || null, pending: !canApprove }]; continue; }
    if (!o.accessToken) throw new Error("sign-in required");
    const blob = await shrinkImage(f, 1600);
    const path = `uploads/memorial/${crypto.randomUUID()}.jpg`;
    await supabaseUpload(PHOTO_BUCKET, path, blob, o.accessToken);
    await supabaseRpc("org_memorial_photo_add", { p_key: key, p_path: path, p_caption: caption.trim() || null }, o.accessToken);
  }
}
/** Classmates (claimed name) send photos; each waits for Derek (Media), Ralph, John or Frank (2026-12-15). */
export const CLASSMATE_PHOTO_BATCH = 5;
export async function sendGalleryPhotos(o: Opts, key: string, files: File[], caption: string): Promise<void> {
  for (const f of files.slice(0, CLASSMATE_PHOTO_BATCH)) {
    if (o.stub) { stubPhotos = [...stubPhotos, { id: crypto.randomUUID(), key, url: URL.createObjectURL(f), caption: caption.trim() || null, pending: true, mine: true }]; continue; }
    if (!o.accessToken) throw new Error("Please sign in to send photos.");
    const blob = await shrinkImage(f, 1600);
    const path = `uploads/memorial/${crypto.randomUUID()}.jpg`;
    await supabaseUpload(PHOTO_BUCKET, path, blob, o.accessToken);
    await supabaseRpc("memorial_photo_submit", { p_key: key, p_path: path, p_caption: caption.trim() || null }, o.accessToken);
  }
}
/** A classmate takes back one of their own waiting photos. */
export async function withdrawGalleryPhoto(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubPhotos = stubPhotos.filter((p) => !(p.id === id && p.mine && p.pending)); return; }
  await supabaseRpc("memorial_photo_withdraw", { p_id: id }, o.accessToken);
}
/** approve = true: approve a waiting photo. false: turn down a waiting photo, or remove a live one. */
export async function reviewGalleryPhoto(o: Opts, id: string, approve: boolean): Promise<void> {
  if (o.stub) { stubPhotos = approve ? stubPhotos.map((p) => p.id === id ? { ...p, pending: false } : p) : stubPhotos.filter((p) => p.id !== id); return; }
  await supabaseRpc("org_memorial_photo_review", { p_id: id, p_approve: approve }, o.accessToken);
}
export async function setGalleryCaption(o: Opts, id: string, caption: string): Promise<void> {
  if (o.stub) { stubPhotos = stubPhotos.map((p) => p.id === id ? { ...p, caption: caption.trim() || null } : p); return; }
  await supabaseRpc("org_memorial_photo_caption", { p_id: id, p_caption: caption }, o.accessToken);
}

export async function saveTribute(o: Opts, key: string, body: string, id?: string): Promise<void> {
  if (o.stub) {
    stubTributes = id
      ? stubTributes.map((t) => t.id === id ? { ...t, body: body.trim(), status: "pending" } : t)
      : [...stubTributes, { id: crypto.randomUUID(), key, author: "Me (demo)", body: body.trim(), created_at: new Date().toISOString(), status: "pending", mine: true }];
    return;
  }
  await supabaseRpc("memorial_tribute_save", { p_key: key, p_body: body, p_id: id ?? null }, o.accessToken);
}
export async function withdrawTribute(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubTributes = stubTributes.filter((t) => t.id !== id); return; }
  await supabaseRpc("memorial_tribute_withdraw", { p_id: id }, o.accessToken);
}
export async function reviewTribute(o: Opts, id: string, status: "approved" | "declined"): Promise<void> {
  if (o.stub) { stubTributes = stubTributes.map((t) => t.id === id ? { ...t, status } : t); return; }
  await supabaseRpc("org_memorial_tribute_review", { p_id: id, p_status: status }, o.accessToken);
}
export async function fetchQueue(o: Opts): Promise<{ tributes: QueueItem[]; photos: number }> {
  if (o.stub) {
    return {
      tributes: stubTributes.filter((t) => t.status === "pending").map((t) => ({ id: t.id, key: t.key, name: stubRows.find((r) => r.key === t.key)?.name ?? "", author: t.author, body: t.body, created_at: t.created_at })),
      photos: stubPhotos.filter((p) => p.pending).length,
    };
  }
  return supabaseRpc("org_memorial_queue", {}, o.accessToken);
}
