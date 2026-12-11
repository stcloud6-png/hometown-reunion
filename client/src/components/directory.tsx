import { normalizePhone, PHONE_HELP } from "@/lib/phone";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Mail, MessageCircle, Phone, Search } from "lucide-react";
import {
  dirPromptSeen, fetchDirMe, fetchDirectory, fetchOrgDirectory, formFrom, looksLikeEmail, matchesSearch, orgAssignEmail, orgSaveDir,
  phoneDigits, saveMyDir, whatsappLink, type DirEntry, type DirForm, type DirMe, type OpenEmail,
} from "@/lib/directory";
import { DirectoryMessaging } from "@/components/directory-messaging";

type Opts = { stub: boolean; accessToken: string | null };

/** One classmate's contact details (directory row, yearbook Contact card). */
export function ContactDetails({ e }: { e: DirEntry }) {
  const wa = e.whatsapp ? whatsappLink(e.phone) : null;
  return (
    <div className="space-y-1 text-sm" data-testid="contact-details">
      {e.spouse && <p className="text-muted-foreground">Spouse: {e.spouse}</p>}
      {e.hometown && <p className="text-muted-foreground">Hometown: {e.hometown}</p>}
      {e.phone && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <a className="inline-flex items-center gap-1 underline underline-offset-2" href={`tel:${phoneDigits(e.phone)}`}><Phone className="h-3.5 w-3.5" />{e.phone}</a>
          {wa && <a className="inline-flex items-center gap-1 text-emerald-700 underline underline-offset-2 dark:text-emerald-400" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
        </p>
      )}
      {e.email && (
        <p className="flex flex-wrap items-center gap-2">
          <a className="inline-flex items-center gap-1 break-all underline underline-offset-2" href={`mailto:${e.email}`}><Mail className="h-3.5 w-3.5 shrink-0" />{e.email}</a>
          {!e.email_confirmed && <span className="rounded bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">not yet confirmed</span>}
        </p>
      )}
      {!e.phone && !e.email && !e.hometown && <p className="text-muted-foreground">No details yet.</p>}
    </div>
  );
}

/** The editable fields, shared by "My info" (classmate) and the organizers' editor. */
function DirFields({ f, set, emails, forOrganizer }: { f: DirForm; set: (f: DirForm) => void; emails?: string[]; forOrganizer?: boolean }) {
  const [phoneWarn, setPhoneWarn] = useState(false);
  // Phone format (owner, 2026-12-11): tidy it when the box is left; explain if it can't be read.
  const [phoneErr, setPhoneErr] = useState<string | null>(null);
  const tidyPhone = () => {
    const p = normalizePhone(f.phone);
    if (p && typeof p === "object") { setPhoneErr(p.error); return; }
    setPhoneErr(null);
    if ((p ?? "") !== f.phone) set({ ...f, phone: p ?? "" });
  };
  const row = (label: string, el: React.ReactNode, sw?: React.ReactNode) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2"><label className="text-xs font-medium text-muted-foreground">{label}</label>{sw}</div>
      {el}
    </div>
  );
  const show = (on: boolean, onChange: (v: boolean) => void, testId: string) => (
    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      {on ? "Shown to classmates" : "Hidden"}
      <Switch checked={on} onCheckedChange={onChange} data-testid={testId} />
    </label>
  );
  return (
    <div className="space-y-3">
      {row("Email (always shown to classmates)", (
        <>
          <Input type="email" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} maxLength={120} data-testid="dir-email" />
          {emails && emails.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <span className="text-muted-foreground">Is one of these yours?</span>
              {emails.map((x) => <button key={x} type="button" className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => set({ ...f, email: x })}>{x}</button>)}
            </div>
          )}
        </>
      ))}
      {row("Phone", (
        <div className="flex items-center gap-3">
          <Input type="tel" value={f.phone} onChange={(e) => { set({ ...f, phone: e.target.value }); if (phoneErr) setPhoneErr(null); }} onBlur={tidyPhone}
            maxLength={40} placeholder="+1 (555) 123-4567" aria-invalid={!!phoneErr} aria-describedby="dir-phone-help" data-testid="dir-phone" />
          <label className="flex shrink-0 items-center gap-1.5 text-sm"><input type="checkbox" checked={f.whatsapp} onChange={(e) => set({ ...f, whatsapp: e.target.checked })} data-testid="dir-whatsapp" />On WhatsApp</label>
        </div>
      ), show(f.show_phone, (v) => { set({ ...f, show_phone: v }); setPhoneWarn(!v && !forOrganizer); }, "dir-show-phone"))}
      <p id="dir-phone-help" className={phoneErr ? "-mt-2 text-xs font-medium text-destructive" : "-mt-2 text-[11px] text-muted-foreground"} data-testid="dir-phone-help">
        {phoneErr ?? `Include the country code so WhatsApp works. ${PHONE_HELP}.`}
      </p>
      {phoneWarn && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="dir-phone-warning">
          Heads up: without your phone, meeting up with classmates during the reunion will be a lot harder. You can turn it back on any time.
        </p>
      )}
      {row("Hometown (where you live now)", <Input value={f.hometown} onChange={(e) => set({ ...f, hometown: e.target.value })} maxLength={80} placeholder="City, State / Country" data-testid="dir-hometown" />,
        show(f.show_hometown, (v) => set({ ...f, show_hometown: v }), "dir-show-hometown"))}
      {row("Spouse / partner (optional)", <Input value={f.spouse} onChange={(e) => set({ ...f, spouse: e.target.value })} maxLength={80} data-testid="dir-spouse" />,
        show(f.show_spouse, (v) => set({ ...f, show_spouse: v }), "dir-show-spouse"))}
    </div>
  );
}

/**
 * "My info": the classmate's own directory entry. Also the sign-in popup (asked once, then weekly
 * while incomplete; "Later" counts as a skip).
 */
export function MyInfoDialog({ open, onOpenChange, opts, asPrompt, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; asPrompt?: boolean; onSaved?: (m: DirMe) => void }) {
  const [me, setMe] = useState<DirMe | null>(null);
  const [f, setF] = useState<DirForm>(formFrom(null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    fetchDirMe(opts).then((m) => { setMe(m); setF(formFrom(m.entry)); }).catch(() => setErr("Couldn't load your info. Please try again."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opts.stub, opts.accessToken]);
  const close = (skipped: boolean) => {
    if (asPrompt) void dirPromptSeen(opts, skipped).catch(() => undefined);
    onOpenChange(false);
  };
  const save = async () => {
    if (!looksLikeEmail(f.email)) { setErr("Please add a valid email address."); return; }
    setBusy(true); setErr(null);
    try { const m = await saveMyDir(opts, f); setMe(m); onSaved?.(m); onOpenChange(false); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(true); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto p-4 sm:p-6" data-testid="dialog-my-info">
        <DialogHeader>
          <DialogTitle>{asPrompt ? "Update your Class Directory info" : "My directory info"}</DialogTitle>
          <DialogDescription>
            Only signed-in classmates see the Class Directory. Check your details below; you can hide your phone, hometown or spouse, but your email is always shown.
          </DialogDescription>
        </DialogHeader>
        {!me ? <p className="py-4 text-sm text-muted-foreground">{err ?? "Loading…"}</p> : (
          <>
            <p className="text-sm font-medium">{me.entry.name}</p>
            <DirFields f={f} set={setF} emails={me.suggested_emails} />
            {err && <p className="text-sm text-destructive">{err}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={() => close(true)} data-testid="dir-later">{asPrompt ? "Later" : "Cancel"}</Button>
              <Button onClick={() => void save()} disabled={busy} data-testid="dir-save">Save my info</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The Class Directory (signed-in classmates). */
export function DirectoryDialog({ open, onOpenChange, opts, canView, canMessage, onSignIn, onEditMine }: {
  open: boolean; onOpenChange: (v: boolean) => void; opts: Opts; canView: boolean; canMessage?: boolean; onSignIn: () => void; onEditMine: () => void;
}) {
  const [messaging, setMessaging] = useState(false);
  const [list, setList] = useState<DirEntry[] | null>(null);
  const [q, setQ] = useState("");
  const [onlyWithInfo, setOnlyWithInfo] = useState(true);
  useEffect(() => {
    if (!open || !canView) return;
    fetchDirectory(opts).then(setList).catch(() => setList([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canView, opts.stub, opts.accessToken]);
  const shown = useMemo(() => (list ?? []).filter((e) => matchesSearch(e, q) && (!onlyWithInfo || e.email || e.phone)), [list, q, onlyWithInfo]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6 [&>*]:min-w-0" data-testid="dialog-directory">
        <DialogHeader>
          <DialogTitle>Class Directory</DialogTitle>
          <DialogDescription>BHS Class of &rsquo;87, for classmates only. Please don&rsquo;t share it outside the class.</DialogDescription>
        </DialogHeader>
        {!canView ? (
          <p className="text-sm">
            <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={onSignIn}>Sign in with your class name</button> to see the directory.
          </p>
        ) : (
          <>
            {canMessage && open && <DirectoryMessaging opts={opts} onActiveChange={setMessaging} />}
            {!messaging && <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, hometown…" className="pl-8" data-testid="directory-search" />
              </div>
              <Button variant="outline" size="sm" onClick={onEditMine} data-testid="directory-edit-mine">Edit my info</Button>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={onlyWithInfo} onChange={(e) => setOnlyWithInfo(e.target.checked)} /> Only classmates with contact details
            </label>
            {list === null ? <p className="text-sm text-muted-foreground">Loading…</p> : (
              <ul className="divide-y" data-testid="directory-list">
                {shown.map((e) => (
                  <li key={e.roster_id} className="py-2.5" data-testid="directory-row">
                    <p className="font-medium">{e.name}{e.honorary && <span className="ml-2 rounded bg-muted px-1.5 text-[10px] font-semibold uppercase text-muted-foreground">Honorary &rsquo;87</span>}
                      {e.yearbook_name && e.yearbook_name !== e.name && <span className="ml-2 text-xs font-normal text-muted-foreground">(yearbook: {e.yearbook_name})</span>}</p>
                    <ContactDetails e={e} />
                  </li>
                ))}
                {shown.length === 0 && <li className="py-3 text-sm text-muted-foreground">No one matches.</li>}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{list ? `${list.filter((e) => e.email || e.phone).length} of ${list.length} classmates have contact details.` : ""} Missing someone? Organizers can add details.</p>
            </>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Contact card for one classmate (opened from a yearbook portrait). */
export function ContactCardDialog({ entry, onOpenChange, onReportPassing }: { entry: DirEntry | null; onOpenChange: (v: boolean) => void; onReportPassing?: (e: DirEntry) => void }) {
  return (
    <Dialog open={!!entry} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-sm p-4 sm:p-6" data-testid="dialog-contact-card">
        <DialogHeader>
          <DialogTitle>{entry?.name}</DialogTitle>
          <DialogDescription>Class Directory &middot; classmates only</DialogDescription>
        </DialogHeader>
        {entry && <ContactDetails e={entry} />}
        {entry && onReportPassing && (
          <button type="button" className="mt-1 text-left text-[11px] text-muted-foreground underline underline-offset-2" onClick={() => onReportPassing(entry)} data-testid="contact-report-passing">
            Heard that {entry.name.split(" ")[0]} has passed away? Let the organizers know
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Organizers → Directory: everyone (hidden fields included), edit any entry, sort out distribution-list addresses. */
export function OrgDirectoryTab({ opts, toast }: { opts: Opts; toast: (t: { title: string; description?: string; variant?: "destructive" }) => void }) {
  const [data, setData] = useState<{ entries: DirEntry[]; open_emails: OpenEmail[] } | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<DirEntry | null>(null);
  const [f, setF] = useState<DirForm>(formFrom(null));
  const [pick, setPick] = useState<Record<string, string>>({});
  const load = () => fetchOrgDirectory(opts).then(setData).catch(() => setData({ entries: [], open_emails: [] }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  if (!data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  const names = [...data.entries].sort((a, b) => a.name.localeCompare(b.name));
  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast({ title: ok }); await load(); }
    catch (e) { toast({ title: "That didn't save", description: e instanceof Error ? e.message : String(e), variant: "destructive" }); }
  };
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Class Directory (signed-in classmates only). You see hidden fields too. Emails from the distribution list are &ldquo;not yet confirmed&rdquo; until the classmate confirms them.</p>
      {data.open_emails.length > 0 && (
        <div className="space-y-2 rounded-md border p-3" data-testid="org-open-emails">
          <p className="text-sm font-semibold">Distribution-list addresses to sort out ({data.open_emails.length})</p>
          <ul className="divide-y text-sm">
            {data.open_emails.map((o) => {
              const sel = pick[o.email] ?? o.suggested_id ?? "";
              return (
                <li key={o.email} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 break-all">{o.email}{o.reason && <span className="block text-xs text-muted-foreground">{o.reason}</span>}</span>
                  <select value={sel} onChange={(e) => setPick((p) => ({ ...p, [o.email]: e.target.value }))} className="max-w-[14rem] rounded-md border bg-background px-2 py-1 text-xs">
                    <option value="">Choose a classmate…</option>
                    {[...(o.suggested_id ? [{ id: o.suggested_id, name: `${o.suggested} (best guess)` }] : []), ...o.alternatives].map((a) => <option key={`s-${a.id}`} value={a.id}>{a.name}</option>)}
                    <option disabled>──────────</option>
                    {names.map((n) => <option key={n.roster_id} value={n.roster_id}>{n.name}</option>)}
                  </select>
                  <Button size="sm" className="h-7 text-xs" disabled={!sel} onClick={() => void run(() => orgAssignEmail(opts, o.email, sel), "Linked")}>Link</Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void run(() => orgAssignEmail(opts, o.email, null, true), "Marked: not a classmate")}>Not a classmate</Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a classmate…" className="text-sm" />
      <ul className="divide-y text-sm">
        {names.filter((e) => matchesSearch(e, q)).map((e) => (
          <li key={e.roster_id} className="flex items-start justify-between gap-2 py-2">
            <div className="min-w-0"><p className="font-medium">{e.name}</p><ContactDetails e={e} /></div>
            <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => { setEditing(e); setF(formFrom(e)); }}>Edit</Button>
          </li>
        ))}
      </ul>
      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto p-4 sm:p-6">
          <DialogHeader><DialogTitle>Edit: {editing?.name}</DialogTitle><DialogDescription>Saved as &ldquo;not yet confirmed&rdquo; until the classmate confirms it.</DialogDescription></DialogHeader>
          <DirFields f={f} set={setF} forOrganizer />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => { const e = editing!; setEditing(null); void run(() => orgSaveDir(opts, e.roster_id, f), "Saved"); }}>Save</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
