/**
 * Names on the reunion class photos (owner, 2026-12-18). Organizers tap a person and pick the name; signed-in classmates
 * see it on hover or tap. People place every tag: no face recognition. Spouses and guests are just "Guest".
 */
import { supabaseRpc } from "@/lib/reunion";
import { searchClassmates } from "@/lib/passing";

export interface PhotoTag { id: string; x: number; y: number; name: string; guest: boolean; /** In Memory: a small RIP under the name. */ rip?: boolean }
export interface PhotoTags { can_tag: boolean; tags: PhotoTag[] }
export interface TagChoice { roster_id: string | null; yearbook_name: string | null; name: string; note: string | null }
export type TagOpts = { stub: boolean; accessToken: string | null };

/** The tag nearest to a point on the photo, if it's close enough. Distances are in screen pixels. */
export function nearestTag(tags: PhotoTag[], px: number, py: number, width: number, height: number, reach: number): PhotoTag | null {
  let best: PhotoTag | null = null, d = reach;
  for (const t of tags) {
    const k = Math.hypot((t.x / 100) * width - px, (t.y / 100) * height - py);
    if (k <= d) { best = t; d = k; }
  }
  return best;
}

let stub: Record<string, PhotoTag[]> = {}, stubId = 0;
export async function fetchPhotoTags(o: TagOpts, photo: string): Promise<PhotoTags | null> {
  if (o.stub) return { can_tag: true, tags: [...(stub[photo] ?? [])] };
  if (!o.accessToken) return null;
  // Not a classmate (or the sign-in ran out): the photo simply has no names.
  return supabaseRpc<PhotoTags>("group_photo_tags", { p_photo: photo }, o.accessToken).catch(() => null);
}
export async function saveTag(o: TagOpts, photo: string, x: number, y: number, who: TagChoice | null): Promise<void> {
  if (o.stub) {
    const list = stub[photo] ?? [];
    if (who && list.some((t) => t.name === who.name)) throw new Error("already tagged");
    stub = { ...stub, [photo]: [...list, { id: `demo-${++stubId}`, x, y, name: who?.name ?? "Guest", guest: !who, rip: who?.name === "Demo Teammate" }] };
    return;
  }
  await supabaseRpc("org_group_tag_save", { p_photo: photo, p_x: x, p_y: y, p_roster_id: who?.roster_id ?? null, p_yearbook_name: who?.yearbook_name ?? null }, o.accessToken);
}
export async function deleteTag(o: TagOpts, photo: string, id: string): Promise<void> {
  if (o.stub) { stub = { ...stub, [photo]: (stub[photo] ?? []).filter((t) => t.id !== id) }; return; }
  await supabaseRpc("org_group_tag_delete", { p_id: id }, o.accessToken);
}
export async function searchTagNames(o: TagOpts, q: string): Promise<TagChoice[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  if (o.stub) return ["Demo Classmate", "Demo Friend", "Demo Teammate"].filter((n) => n.toLowerCase().includes(term.toLowerCase())).map((name) => ({ roster_id: name, yearbook_name: null, name, note: null }));
  const rows = await supabaseRpc<{ kind: string; roster_id: string | null; name: string; yearbook_name: string | null }[]>("org_roster_search", { q: term }, o.accessToken);
  return rows.map((r) => ({
    roster_id: r.roster_id, yearbook_name: r.roster_id ? null : r.yearbook_name, name: r.name,
    note: r.yearbook_name && r.yearbook_name !== r.name ? `yearbook: ${r.yearbook_name}` : null,
  }));
}

// ---------------------------------------------------------------------------
// Suggestions (owner, 2026-12-21): any signed-in classmate can name a face; an organizer approves it before it shows.
// ---------------------------------------------------------------------------
export interface MySuggestion { id: string; x: number; y: number; name: string }
export interface OrgSuggestion { id: string; photo: string; x: number; y: number; name: string; by: string; at: string }

let stubMine: (MySuggestion & { photo: string })[] = [];
let stubQueue: OrgSuggestion[] = [
  { id: "q1", photo: "groups/2007-5390b4402abd0ccf.jpg", x: 21.02, y: 9.73, name: "Demo Classmate", by: "Demo Friend", at: "2026-12-21T12:00:00Z" },
];

export async function fetchMySuggestions(o: TagOpts, photo: string): Promise<MySuggestion[]> {
  if (o.stub) return stubMine.filter((s) => s.photo === photo);
  if (!o.accessToken) return [];
  return supabaseRpc<MySuggestion[]>("group_photo_my_suggestions", { p_photo: photo }, o.accessToken).catch(() => []);
}
export async function suggestTag(o: TagOpts, photo: string, x: number, y: number, who: TagChoice): Promise<void> {
  if (o.stub) { stubMine = [...stubMine, { id: `s-${++stubId}`, photo, x, y, name: who.name }]; return; }
  await supabaseRpc("group_photo_suggest", { p_photo: photo, p_x: x, p_y: y, p_roster_id: who.roster_id, p_yearbook_name: who.roster_id ? null : who.yearbook_name }, o.accessToken);
}
export async function undoSuggestion(o: TagOpts, id: string): Promise<void> {
  if (o.stub) { stubMine = stubMine.filter((s) => s.id !== id); return; }
  await supabaseRpc("group_photo_unsuggest", { p_id: id }, o.accessToken);
}
/** Name search for classmates (organizers use searchTagNames). In Memory classmates can be named too. */
export async function searchSuggestNames(o: TagOpts, q: string): Promise<TagChoice[]> {
  if (o.stub) return searchTagNames(o, q);
  return (await searchClassmates(o, q)).map((r) => ({
    roster_id: r.roster_id, yearbook_name: r.roster_id ? null : r.yearbook_name ?? r.name, name: r.name,
    note: r.yearbook_name && r.yearbook_name !== r.name ? `yearbook: ${r.yearbook_name}` : null,
  }));
}
export async function fetchSuggestionQueue(o: TagOpts): Promise<OrgSuggestion[]> {
  if (o.stub) return [...stubQueue];
  return supabaseRpc<OrgSuggestion[]>("org_group_suggestions", {}, o.accessToken);
}
export async function reviewSuggestion(o: TagOpts, id: string, approve: boolean): Promise<void> {
  if (o.stub) { stubQueue = stubQueue.filter((s) => s.id !== id); return; }
  await supabaseRpc("org_group_suggestion_review", { p_id: id, p_approve: approve }, o.accessToken);
}

/** Background position for a square close-up around a point: the photo drawn `scale` px wide in a `size` px box, kept inside its edges. */
export function closeUp(x: number, y: number, width: number, height: number, size = 144, scale = 1100): { left: number; top: number; w: number; h: number; dotX: number; dotY: number } {
  const h = (scale * height) / width;
  const px = (x / 100) * scale, py = (y / 100) * h;
  const left = Math.min(Math.max(px - size / 2, 0), scale - size), top = Math.min(Math.max(py - size / 2, 0), h - size);
  return { left, top, w: scale, h, dotX: px - left, dotY: py - top };
}
