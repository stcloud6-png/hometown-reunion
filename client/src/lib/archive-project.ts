// Class AI project (2026-12-26): a section of the Media page that collects yearbook pages and school newspapers.
// Separate from the main Media collection (own tables, own private bucket). No AI is involved yet.
import { shrinkImage, supabaseRpc, supabaseSignedUrls, supabaseUpload } from "@/lib/reunion";

type Opts = { stub: boolean; accessToken: string | null };
export const ARCHIVE_BUCKET = "class-archive";
export const ARCHIVE_BATCH = 20;
export const ARCHIVE_MAX_MB = 10;

export type NeedState = "needed" | "partly" | "have";
export type Way = "items" | "scan" | "names" | "test";
export interface ArchiveNeed { id: string; title: string; detail: string | null; state: NeedState; sort: number }
export interface ArchiveItem {
  id: string; need_id: string | null; kind: "file" | "link" | "promise"; title: string; pages: number; pending: boolean; mine: boolean;
  created_at: string; added_by: string | null; note: string | null; paths: string[]; url: string | null;
}
export interface ArchiveMe { ways: Way[]; leave_out: boolean; note: string | null }
export interface ArchiveData {
  can_approve: boolean; is_org: boolean; needs: ArchiveNeed[]; items: ArchiveItem[]; helpers: number; me: ArchiveMe | null;
  people: (ArchiveMe & { name: string })[] | null;
}

export const WAYS: { id: Way; label: string }[] = [
  { id: "items", label: "I have yearbooks, papers or clippings" },
  { id: "scan", label: "I can help scan" },
  { id: "names", label: "I can help put names to faces and captions" },
  { id: "test", label: "I'd like to try the AI when it's ready" },
];
export const STATE_LABEL: Record<NeedState, string> = { needed: "Still needed", partly: "Have some", have: "Got it" };

/** Why a file can't be sent, or null if it's fine. Pictures are resized before upload, so only PDFs have a size limit. */
export function fileProblem(f: { name: string; type: string; size: number }): string | null {
  const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  if (pdf) return f.size > ARCHIVE_MAX_MB * 1048576 ? `${f.name} is over ${ARCHIVE_MAX_MB} MB. Share it as a link instead.` : null;
  return f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name) ? null : `${f.name} isn't a picture or a PDF.`;
}
export function linkOk(v: string): boolean {
  try { return new URL(v.trim()).protocol === "https:" && !/\s/.test(v.trim()) && v.trim().length <= 500; } catch { return false; }
}
/** How far along the list is. "Have some" counts as half. */
export function progress(needs: ArchiveNeed[]): { have: number; partly: number; total: number; percent: number } {
  const have = needs.filter((n) => n.state === "have").length, partly = needs.filter((n) => n.state === "partly").length;
  return { have, partly, total: needs.length, percent: needs.length ? Math.round(((have + partly / 2) / needs.length) * 100) : 0 };
}

// ---------------------------------------------------------------- stub (harness)
let stub: ArchiveData = {
  can_approve: true, is_org: true, helpers: 3, me: null,
  needs: [
    { id: "n1", title: "Parrakeet, 1986–87 (senior year)", detail: "Any issue of the school newspaper, whole or just a page.", state: "needed", sort: 10 },
    { id: "n2", title: "Junior year yearbook (1985–86)", detail: "We have used some pages. A full, sharp copy is still needed.", state: "partly", sort: 20 },
    { id: "n3", title: "Demo item we have", detail: null, state: "have", sort: 30 },
  ],
  items: [
    { id: "i1", need_id: "n1", kind: "promise", title: "Four issues, bringing them to Panama", pages: 0, pending: false, mine: false, created_at: "2026-12-26T10:00:00Z", added_by: "Demo Classmate", note: null, paths: [], url: null },
    { id: "i2", need_id: "n2", kind: "file", title: "Pages 40 to 47", pages: 8, pending: true, mine: false, created_at: "2026-12-26T11:00:00Z", added_by: "Demo Classmate Two", note: "Flatbed scans", paths: ["x"], url: null },
  ],
  people: [{ name: "Demo Classmate", ways: ["items", "scan"], leave_out: false, note: null }, { name: "Demo Classmate Three", ways: [], leave_out: true, note: null }],
};
export function setStubArchiveOrg(v: boolean) { stub = { ...stub, can_approve: v, is_org: v }; }

// ---------------------------------------------------------------- data
export async function fetchArchive(o: Opts): Promise<ArchiveData | null> {
  if (o.stub) {
    const org = stub.is_org;
    return structuredClone({ ...stub, people: org ? stub.people : null, items: stub.items.filter((i) => org || !i.pending || i.mine) });
  }
  return o.accessToken ? supabaseRpc<ArchiveData | null>("archive_overview", {}, o.accessToken) : null;
}
export async function sendArchive(o: Opts, x: { kind: ArchiveItem["kind"]; need: string | null; title: string; note: string; files: File[]; url: string }, onProgress?: (n: number) => void): Promise<void> {
  if (o.stub) {
    stub = { ...stub, items: [{ id: crypto.randomUUID(), need_id: x.need, kind: x.kind, title: x.title.trim(), pages: x.kind === "file" ? x.files.length : 0, pending: !stub.can_approve,
      mine: true, created_at: new Date().toISOString(), added_by: "Me (demo)", note: x.note.trim() || null, paths: [], url: x.kind === "link" ? x.url.trim() : null }, ...stub.items] };
    return;
  }
  if (!o.accessToken) throw new Error("Please sign in first.");
  const paths: string[] = [];
  if (x.kind === "file") {
    for (const f of x.files.slice(0, ARCHIVE_BATCH)) {
      const bad = fileProblem(f);
      if (bad) throw new Error(bad);
      const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      // Kept larger than Media photos: small print has to stay readable.
      const blob = pdf ? new Blob([f], { type: "application/pdf" }) : await shrinkImage(f, 3600);
      const path = `project/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
      await supabaseUpload(ARCHIVE_BUCKET, path, blob, o.accessToken);
      paths.push(path); onProgress?.(paths.length);
    }
  }
  await supabaseRpc("archive_submit", { p_kind: x.kind, p_need: x.need, p_title: x.title, p_note: x.note, p_paths: paths, p_url: x.kind === "link" ? x.url.trim() : null }, o.accessToken);
}
export async function withdrawArchive(o: Opts, id: string): Promise<void> {
  if (o.stub) { stub = { ...stub, items: stub.items.filter((i) => i.id !== id) }; return; }
  await supabaseRpc("archive_withdraw", { p_id: id }, o.accessToken);
}
export async function saveArchiveMe(o: Opts, m: { ways: Way[]; leave_out: boolean; note: string }): Promise<void> {
  if (o.stub) { stub = { ...stub, me: { ways: m.leave_out ? [] : m.ways, leave_out: m.leave_out, note: m.note.trim() || null } }; return; }
  await supabaseRpc("archive_me_save", { p_ways: m.ways, p_leave_out: m.leave_out, p_note: m.note }, o.accessToken);
}
export async function reviewArchive(o: Opts, id: string, accept: boolean): Promise<void> {
  if (o.stub) { stub = { ...stub, items: accept ? stub.items.map((i) => (i.id === id ? { ...i, pending: false } : i)) : stub.items.filter((i) => i.id !== id) }; return; }
  await supabaseRpc("org_archive_review", { p_id: id, p_accept: accept }, o.accessToken);
}
export async function saveNeed(o: Opts, n: { id: string | null; title: string; detail: string; state: NeedState }, remove = false): Promise<void> {
  if (o.stub) {
    const row = { id: n.id ?? crypto.randomUUID(), title: n.title.trim(), detail: n.detail.trim() || null, state: n.state, sort: 99 };
    stub = { ...stub, needs: remove ? stub.needs.filter((x) => x.id !== n.id) : n.id ? stub.needs.map((x) => (x.id === n.id ? { ...row, sort: x.sort } : x)) : [...stub.needs, row] };
    return;
  }
  await supabaseRpc("org_archive_need_save", { p_id: n.id, p_title: n.title, p_detail: n.detail, p_state: n.state, p_delete: remove }, o.accessToken);
}
export async function archiveFileLinks(o: Opts, paths: string[]): Promise<string[]> {
  if (o.stub) return ["/yearbook/page-014.jpg"];
  const m = await supabaseSignedUrls(ARCHIVE_BUCKET, paths, o.accessToken);
  return paths.map((p) => m[p]).filter(Boolean);
}
