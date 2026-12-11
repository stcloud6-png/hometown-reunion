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
export interface MemorialMe { can_edit: boolean; can_approve: boolean }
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
  if (o.stub) return { can_edit: true, can_approve: true };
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
