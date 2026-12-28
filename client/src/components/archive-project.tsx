// "Class AI project" section of the Media page (2026-12-26). See lib/archive-project.ts.
import { useEffect, useRef, useState } from "react";
import { Check, FileUp, HandHeart, Link2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  ARCHIVE_BATCH, STATE_LABEL, WAYS, archiveFileLinks, fetchArchive, fileProblem, linkOk, progress, reviewArchive, saveArchiveMe, saveNeed, sendArchive, withdrawArchive,
  type ArchiveData, type ArchiveItem, type NeedState, type Way,
} from "@/lib/archive-project";

type Opts = { stub: boolean; accessToken: string | null };
const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Supabase request failed \(\d+\): /, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1") : String(e));
const box = "rounded-lg border bg-white/80 p-3";
const field = "w-full rounded-md border border-input bg-background px-2 py-2 text-sm";
const stateCls: Record<NeedState, string> = { needed: "bg-amber-100 text-amber-950", partly: "bg-sky-100 text-sky-950", have: "bg-emerald-100 text-emerald-950" };

function HelpPanel({ data, opts, reload }: { data: ArchiveData; opts: Opts; reload: () => void }) {
  const { toast } = useToast();
  const [ways, setWays] = useState<Way[]>(data.me?.ways ?? []);
  const [out, setOut] = useState(data.me?.leave_out ?? false);
  const [note, setNote] = useState(data.me?.note ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await saveArchiveMe(opts, { ways, leave_out: out, note }); toast({ title: out ? "Noted. We'll leave you out of the AI." : ways.length ? "Thank you! You're on the list." : "Saved." }); reload(); }
    catch (e) { toast({ title: errText(e), variant: "destructive" }); } finally { setBusy(false); }
  };
  return (
    <section className={`${box} space-y-2`} aria-labelledby="ap-help" data-testid="archive-help">
      <h3 id="ap-help" className="font-semibold">Want to be part of it?</h3>
      {data.helpers > 0 && <p className="text-sm text-muted-foreground">{data.helpers} classmate{data.helpers === 1 ? " is" : "s are"} in so far.</p>}
      {WAYS.map((w) => (
        <label key={w.id} className={`flex min-h-9 items-center gap-2 text-sm ${out ? "opacity-50" : ""}`}>
          <input type="checkbox" className="h-5 w-5 shrink-0" disabled={out} checked={!out && ways.includes(w.id)} data-testid={`archive-way-${w.id}`}
            onChange={(e) => setWays(e.target.checked ? [...ways, w.id] : ways.filter((x) => x !== w.id))} />
          {w.label}
        </label>
      ))}
      <label className="flex min-h-9 items-center gap-2 border-t pt-2 text-sm">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={out} onChange={(e) => setOut(e.target.checked)} data-testid="archive-leave-out" />
        Leave me out: I don&rsquo;t want the AI to answer questions about me
      </label>
      <textarea className={field} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add? (optional)" aria-label="Note for the organizers" />
      <Button size="sm" disabled={busy} onClick={() => void save()} data-testid="archive-help-save">{busy ? "Saving…" : "Save"}</Button>
      <p className="text-xs text-muted-foreground">Only the organizers see your answers and note.</p>
    </section>
  );
}

function SendPanel({ data, opts, need, setNeed, reload }: { data: ArchiveData; opts: Opts; need: string; setNeed: (v: string) => void; reload: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<ArchiveItem["kind"]>("file");
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const bad = files.map(fileProblem).find(Boolean) ?? null;
  const ready = !!title.trim() && (kind === "file" ? files.length > 0 && !bad : kind === "link" ? linkOk(url) : true);
  const send = async () => {
    setBusy("Sending…");
    try {
      await sendArchive(opts, { kind, need: need || null, title, note, files, url }, (n) => setBusy(`Sent ${n} of ${files.length}…`));
      toast({ title: data.can_approve ? "Added." : "Thank you! An organizer will check it, then it shows on the list." });
      setFiles([]); setUrl(""); setTitle(""); setNote(""); reload();
    } catch (e) { toast({ title: "That didn't go through", description: errText(e), variant: "destructive" }); }
    finally { setBusy(null); }
  };
  const tab = (k: ArchiveItem["kind"], icon: JSX.Element, label: string) => (
    <Button size="sm" variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} className="gap-1" onClick={() => setKind(k)} data-testid={`archive-kind-${k}`}>{icon} {label}</Button>
  );
  return (
    <section className={`${box} space-y-2`} aria-labelledby="ap-send" id="archive-send" data-testid="archive-send">
      <h3 id="ap-send" className="font-semibold">Send something for the project</h3>
      <div className="flex flex-wrap gap-1.5">
        {tab("file", <FileUp className="h-4 w-4" />, "Upload")}
        {tab("link", <Link2 className="h-4 w-4" />, "Share a link")}
        {tab("promise", <HandHeart className="h-4 w-4" />, "I have it on paper")}
      </div>
      {kind === "file" && (
        <>
          <input ref={input} type="file" multiple accept="image/*,application/pdf,.heic,.heif" className="hidden" data-testid="archive-file"
            onChange={(e) => { setFiles(Array.from(e.target.files ?? []).slice(0, ARCHIVE_BATCH)); e.target.value = ""; }} />
          <Button size="sm" variant="outline" onClick={() => input.current?.click()}>{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : `Choose pictures or PDFs (up to ${ARCHIVE_BATCH})`}</Button>
          {bad ? <p className="text-sm text-red-700" role="alert">{bad}</p>
            : <p className="text-xs text-muted-foreground">Phone pictures are fine: lay the page flat in good light, fill the frame, one page per picture.</p>}
        </>
      )}
      {kind === "link" && (
        <>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (Google Drive, Dropbox, a web page)" aria-label="Link" data-testid="archive-link" />
          {url.trim() && !linkOk(url) && <p className="text-sm text-red-700">The link should start with https://</p>}
          <p className="text-xs text-muted-foreground">Best for a whole yearbook or a big file. Make sure anyone with the link can open it.</p>
        </>
      )}
      {kind === "promise" && <p className="text-sm">Tell us what you have. You can scan it later, or bring it to Panama or Orlando and we&rsquo;ll scan it there and hand it back.</p>}
      <select className={field} value={need} onChange={(e) => setNeed(e.target.value)} aria-label="Which item on the list?" data-testid="archive-need">
        <option value="">Something else, not on the list</option>
        {data.needs.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
      </select>
      <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="What is it? e.g. Parrakeet, March 1986, all 8 pages" aria-label="What is it?" data-testid="archive-title" />
      <textarea className={field} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the organizers (optional)" aria-label="Note for the organizers" />
      <Button size="sm" disabled={!ready || !!busy} onClick={() => void send()} data-testid="archive-submit">{busy ?? "Send"}</Button>
      <p className="text-xs text-muted-foreground">Signed-in classmates see the title and your name on the list. Only the organizers can open the files, links and notes.</p>
    </section>
  );
}

function ItemRow({ i, data, opts, reload }: { i: ArchiveItem; data: ArchiveData; opts: Opts; reload: () => void }) {
  const { toast } = useToast();
  const [links, setLinks] = useState<string[] | null>(null);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); reload(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); } };
  const what = i.kind === "file" ? `${i.pages} file${i.pages === 1 ? "" : "s"}` : i.kind === "link" ? "Link" : "On paper";
  return (
    <li className="text-sm" data-testid="archive-item">
      <span className="font-medium">{i.title}</span> <span className="text-muted-foreground">· {what}{i.added_by ? ` · ${i.added_by}` : ""}</span>
      {i.pending && <span className="ml-1 rounded bg-amber-200 px-1 text-xs text-amber-950">Being checked</span>}
      {i.note && <span className="block text-xs text-muted-foreground">{i.note}</span>}
      {(i.mine || data.is_org) && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {i.kind === "file" && !links && <button type="button" className="underline" onClick={() => void archiveFileLinks(opts, i.paths).then((l) => { setLinks(l); if (!l.length) toast({ title: "Those files can't be opened right now." }); })}>Open files</button>}
          {links?.map((l, n) => <a key={l} href={l} target="_blank" rel="noopener noreferrer" className="underline">File {n + 1}</a>)}
          {i.url && <a href={i.url} target="_blank" rel="noopener noreferrer" className="underline">Open link</a>}
          {data.can_approve && i.pending && <button type="button" className="flex items-center gap-0.5 font-medium text-emerald-800 underline" onClick={() => void act(() => reviewArchive(opts, i.id, true))} data-testid="archive-accept"><Check className="h-3 w-3" /> Accept</button>}
          {data.can_approve ? <button type="button" className="text-red-700 underline" onClick={() => { if (window.confirm("Remove this from the project?")) void act(() => reviewArchive(opts, i.id, false)); }}>Remove</button>
            : i.mine && <button type="button" className="text-red-700 underline" onClick={() => { if (window.confirm("Take this back?")) void act(() => withdrawArchive(opts, i.id)); }} data-testid="archive-withdraw">Take back</button>}
        </span>
      )}
    </li>
  );
}

function NeedEditor({ opts, need, done }: { opts: Opts; need: { id: string | null; title: string; detail: string; state: NeedState }; done: () => void }) {
  const { toast } = useToast();
  const [n, setN] = useState(need);
  const act = async (remove: boolean) => { try { await saveNeed(opts, n, remove); done(); } catch (e) { toast({ title: errText(e), variant: "destructive" }); } };
  return (
    <div className="space-y-1.5 rounded border bg-white p-2">
      <Input value={n.title} maxLength={80} onChange={(e) => setN({ ...n, title: e.target.value })} placeholder="What's needed" aria-label="What's needed" data-testid="archive-need-title" />
      <Input value={n.detail} maxLength={300} onChange={(e) => setN({ ...n, detail: e.target.value })} placeholder="Details (optional)" aria-label="Details" />
      <select className={field} value={n.state} onChange={(e) => setN({ ...n, state: e.target.value as NeedState })} aria-label="Status" data-testid="archive-need-state">
        {(Object.keys(STATE_LABEL) as NeedState[]).map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
      </select>
      <div className="flex gap-1.5">
        <Button size="sm" disabled={!n.title.trim()} onClick={() => void act(false)} data-testid="archive-need-save">Save</Button>
        <Button size="sm" variant="ghost" onClick={done}>Cancel</Button>
        {n.id && <Button size="sm" variant="ghost" className="text-red-700" onClick={() => { if (window.confirm("Remove this from the list? Anything sent for it stays, under Other material.")) void act(true); }} aria-label="Remove from the list"><Trash2 className="h-4 w-4" /></Button>}
      </div>
    </div>
  );
}

export function ArchiveProject({ opts }: { opts: Opts }) {
  const [data, setData] = useState<ArchiveData | null | undefined>(undefined);
  const [need, setNeed] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const load = () => { fetchArchive(opts).then(setData).catch(() => setData(null)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [opts.stub, opts.accessToken]);
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <p className="text-sm">The project page didn&rsquo;t load. Please try again in a little while.</p>;
  const p = progress(data.needs), waiting = data.items.filter((i) => i.pending).length;
  const other = data.items.filter((i) => !data.needs.some((n) => n.id === i.need_id));
  const have = (id: string) => { setNeed(id); document.getElementById("archive-send")?.scrollIntoView({ behavior: "smooth" }); };
  return (
    <div className="space-y-3 rounded-lg bg-violet-50 p-3 text-zinc-900" data-testid="archive-project">
      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-violet-950"><Sparkles className="h-5 w-5" /> The Class AI project</h2>
        <p className="text-sm">Imagine asking, &ldquo;What did the paper say about our homecoming game?&rdquo; and getting the answer with the page it came from. We&rsquo;d like to build that for the class, from our yearbooks and school newspapers.</p>
        <p className="text-sm"><strong>First we need the material.</strong> The AI isn&rsquo;t built yet, and nothing you send here goes to an AI until we&rsquo;ve told the class how it will work.</p>
        <p className="rounded-md border border-violet-300 bg-white px-2 py-1.5 text-sm" data-testid="archive-separate"><strong>This is the fun part, kept separate.</strong> Photos and videos to remember our past belong in <strong>Class memories</strong>. What you send here is only for the AI project and doesn&rsquo;t appear there.</p>
      </section>
      <section className={`${box} space-y-2`} aria-labelledby="ap-list" data-testid="archive-list">
        <h3 id="ap-list" className="font-semibold">What we have and what we need</h3>
        <div className="h-2.5 overflow-hidden rounded-full bg-zinc-200" role="img" aria-label={`${p.percent}% collected`}><div className="h-full bg-violet-700" style={{ width: `${p.percent}%` }} /></div>
        <p className="text-sm text-muted-foreground">{p.have} of {p.total} complete{p.partly ? `, ${p.partly} started` : ""}</p>
        {data.can_approve && waiting > 0 && <p className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-950">{waiting} waiting for you to check. Look for &ldquo;Being checked&rdquo; below.</p>}
        <ul className="divide-y">
          {data.needs.map((n) => (
            <li key={n.id} className="space-y-1 py-2" data-testid="archive-need-row">
              {edit === n.id ? <NeedEditor opts={opts} need={{ id: n.id, title: n.title, detail: n.detail ?? "", state: n.state }} done={() => { setEdit(null); load(); }} /> : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium">{n.title}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${stateCls[n.state]}`}>{STATE_LABEL[n.state]}</span>
                  </div>
                  {n.detail && <p className="text-xs text-muted-foreground">{n.detail}</p>}
                  <ul className="space-y-1 border-l-2 border-violet-200 pl-2 empty:hidden">{data.items.filter((i) => i.need_id === n.id).map((i) => <ItemRow key={i.id} i={i} data={data} opts={opts} reload={load} />)}</ul>
                  <div className="flex gap-3 text-sm">
                    {n.state !== "have" && <button type="button" className="py-1 font-medium text-violet-900 underline" onClick={() => have(n.id)} data-testid="archive-i-have">I have this</button>}
                    {data.can_approve && <button type="button" className="flex items-center gap-1 py-1 underline" onClick={() => setEdit(n.id)} data-testid="archive-need-edit"><Pencil className="h-3 w-3" /> Edit</button>}
                  </div>
                </>
              )}
            </li>
          ))}
          {other.length > 0 && <li className="space-y-1 py-2"><span className="text-sm font-medium">Other material</span><ul className="space-y-1 border-l-2 border-violet-200 pl-2">{other.map((i) => <ItemRow key={i.id} i={i} data={data} opts={opts} reload={load} />)}</ul></li>}
        </ul>
        {data.can_approve && (edit === "new" ? <NeedEditor opts={opts} need={{ id: null, title: "", detail: "", state: "needed" }} done={() => { setEdit(null); load(); }} />
          : <Button size="sm" variant="outline" className="gap-1" onClick={() => setEdit("new")} data-testid="archive-need-new"><Plus className="h-4 w-4" /> Add to the list</Button>)}
      </section>
      <SendPanel data={data} opts={opts} need={need} setNeed={setNeed} reload={load} />
      <HelpPanel data={data} opts={opts} reload={load} />
      {data.people && data.people.length > 0 && (
        <details className={box} data-testid="archive-people">
          <summary className="cursor-pointer text-sm font-semibold">Organizers: who answered ({data.people.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {data.people.map((x) => <li key={x.name}><span className="font-medium">{x.name}</span>: {x.leave_out ? <strong>leave out of the AI</strong> : x.ways.map((w) => ({ items: "has material", scan: "can scan", names: "names and captions", test: "wants to try it" })[w]).join(", ") || "note only"}{x.note ? ` · ${x.note}` : ""}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
