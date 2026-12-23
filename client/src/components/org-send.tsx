import { useEffect, useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { activityLabel } from "@/lib/leads";
import type { Activity } from "@/lib/reunion";
import { firstName } from "@/lib/messaging";
import { fetchSendOverview, ownDraft, sendEmail, sendError, suggestions, waitForResult, type Draft, type SendOverview, type SendPerson } from "@/lib/organizer-send";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** Organizers → Leads & roles, top level only: email one classmate from bhs87.com. Always read and edited before it goes. */
export function OrgSendPanel({ opts, activities }: { opts: { stub: boolean; accessToken: string | null }; activities?: Activity[] }) {
  const { toast } = useToast();
  const [data, setData] = useState<SendOverview | null>(null);
  const [q, setQ] = useState("");
  const [to, setTo] = useState<SendPerson | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => fetchSendOverview(opts).then(setData).catch(() => setData(null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [opts.accessToken]);
  const ideas = useMemo(() => (data ? suggestions(data, (id) => activityLabel(id, activities)) : []), [data, activities]);
  if (!data) return null;
  const found = q.trim().length < 2 ? [] : data.people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6);
  const start = (p: SendPerson, d: Draft) => { setTo(p); setDraft(d); setErr(null); setQ(""); };
  const close = () => { setTo(null); setDraft(null); setErr(null); };
  const send = async () => {
    if (!to || !draft) return;
    setBusy(true); setErr(null);
    try {
      const r = await waitForResult(opts, await sendEmail(opts, to, draft));
      if (r === "failed") { setErr("The email service didn't accept it, so it wasn't sent. Your message is still here. Please tell the site owner."); return; }
      toast({ title: r === "sent" ? `Sent to ${to.name}` : `On its way to ${to.name}`, description: "Replies go to your own email." });
      close();
    } catch (e) { setErr(sendError(e)); }
    finally { setBusy(false); void load(); }
  };
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="org-send">
      <h3 className="text-sm font-semibold">Email a classmate from bhs87.com</h3>
      {!data.ready ? <p className="text-xs text-muted-foreground" data-testid="org-send-not-ready">Sending from the site isn&rsquo;t set up yet.</p> : !to || !draft ? (
        <>
          <p className="text-xs text-muted-foreground">You read and edit every message before it goes. Replies come to your own email, so they&rsquo;ll see that address. {data.left_today} left today.</p>
          {ideas.length > 0 && (
            <ul className="divide-y rounded-md border text-sm">
              {ideas.map((s) => (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="min-w-0"><span className="font-medium">{s.person.name}</span> · {s.label}{s.person.last_emailed && <span className="text-xs text-muted-foreground"> (emailed {day(s.person.last_emailed)})</span>}</span>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => start(s.person, s.draft)} data-testid={`org-send-idea-${s.key}`}>Read &amp; send</Button>
                </li>
              ))}
            </ul>
          )}
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Or find any classmate by name" aria-label="Find a classmate to email" data-testid="org-send-search" />
          {found.map((p) => (
            <button key={p.roster_id} type="button" className="block w-full rounded-md border px-2.5 py-1.5 text-left text-sm hover:bg-muted" onClick={() => start(p, ownDraft(p))} data-testid={`org-send-person-${p.roster_id}`}>{p.name}</button>
          ))}
          {q.trim().length >= 2 && !found.length && <p className="text-xs text-muted-foreground">No one by that name with an email on file.</p>}
        </>
      ) : (
        <div className="space-y-2" data-testid="org-send-form">
          <p className="text-sm">To: <span className="font-medium">{to.name}</span></p>
          <div><Label htmlFor="org-send-subject" className="text-xs">Subject</Label>
            <Input id="org-send-subject" value={draft.subject} maxLength={150} disabled={busy} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} data-testid="org-send-subject" /></div>
          <div><Label htmlFor="org-send-body" className="text-xs">Message</Label>
            <Textarea id="org-send-body" value={draft.body} maxLength={5000} rows={12} disabled={busy} onChange={(e) => setDraft({ ...draft, body: e.target.value })} data-testid="org-send-body" /></div>
          {err && <p className="text-sm text-destructive" role="alert" data-testid="org-send-error">{err}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="gap-1.5" disabled={busy || draft.subject.trim().length < 3 || draft.body.trim().length < 20} onClick={() => void send()} data-testid="org-send-go">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {busy ? "Sending…" : `Send to ${firstName(to.name)}`}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={close} data-testid="org-send-cancel">Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
