import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Check, Copy, Mail, MessageCircle, Search, Send } from "lucide-react";
import { matchesSearch, type DirEntry } from "@/lib/directory";
import { activityLabel } from "@/lib/leads";
import {
  fetchMsgList, logMessage, mailtoBatches, personalize, reachable, templates, whatsappChat,
  type Channel, type MsgList, type MsgPerson,
} from "@/lib/messaging";

type Opts = { stub: boolean; accessToken: string | null };

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); const ok = document.execCommand("copy"); t.remove(); return ok;
    } catch { return false; }
  }
}

const asEntry = (p: MsgPerson): DirEntry => ({
  roster_id: p.roster_id, name: p.name, yearbook_name: null, honorary: false, claimed: true, email: null, email_confirmed: false,
  spouse: null, phone: null, whatsapp: false, hometown: null, show_spouse: true, show_phone: true, show_hometown: true, confirmed_at: null, updated_at: null,
});

/**
 * Directory → "Let's email" / "Let's WhatsApp" (organizers and event leads only).
 * Pick classmates (checkboxes, All/None) → Ready to draft message → ready-made or own message →
 * open the sender's email (BCC, in batches) or one WhatsApp chat per person.
 */
export function DirectoryMessaging({ opts, onActiveChange }: { opts: Opts; onActiveChange: (active: boolean) => void }) {
  const { toast } = useToast();
  const [data, setData] = useState<MsgList | null>(null);
  const [failed, setFailed] = useState(false);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [event, setEvent] = useState<string>("");
  const [drafting, setDrafting] = useState(false);
  const [tpl, setTpl] = useState("reminder");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [logged, setLogged] = useState(false);

  useEffect(() => {
    fetchMsgList(opts).then((d) => { setData(d); if (d.role === "lead" && d.my_events.length === 1) setEvent(d.my_events[0].activity_id); }).catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.accessToken]);
  useEffect(() => { onActiveChange(channel !== null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [channel]);

  const events = useMemo(() => {
    if (!data) return [] as string[];
    if (data.role === "lead") return data.my_events.map((e) => e.activity_id);
    return Array.from(new Set(data.people.flatMap((p) => p.events))).sort((a, b) => activityLabel(a).localeCompare(activityLabel(b)));
  }, [data]);
  const chatLink = (event && (data?.chat_links?.[event] ?? data?.my_events.find((e) => e.activity_id === event)?.chat_link)) || null;
  const tpls = useMemo(() => templates({ eventLabel: event ? activityLabel(event) : null, chatLink }), [event, chatLink]);
  const pickable = useMemo(() => (channel && data ? data.people.filter((p) => reachable(p, channel) && (!event || p.events.includes(event))) : []), [data, channel, event]);
  const shown = useMemo(() => pickable.filter((p) => matchesSearch(asEntry(p), q)), [pickable, q]);
  const chosen = useMemo(() => pickable.filter((p) => picked.has(p.roster_id)), [pickable, picked]);

  if (failed) return null;
  if (!data) return null;

  const start = (c: Channel) => { setChannel(c); setPicked(new Set()); setDrafting(false); setSent(new Set()); setLogged(false); };
  const stop = () => { setChannel(null); setDrafting(false); setPicked(new Set()); };
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShownPicked = shown.length > 0 && shown.every((p) => picked.has(p.roster_id));
  const setAll = (on: boolean) => setPicked((s) => { const n = new Set(s); shown.forEach((p) => (on ? n.add(p.roster_id) : n.delete(p.roster_id))); return n; });
  const applyTemplate = (id: string) => {
    const t = tpls.find((x) => x.id === id) ?? tpls[0];
    setTpl(t.id); setSubject(t.subject); setBody(t.body);
  };
  const toDraft = () => { applyTemplate(tpls.some((t) => t.id === tpl) ? tpl : tpls[0].id); setDrafting(true); };
  const topic = tpls.find((t) => t.id === tpl)?.label ?? "Own message";
  const noteSent = () => {
    if (logged || !channel) return;
    setLogged(true);
    void logMessage(opts, channel, chosen.length, topic).catch(() => undefined);
  };
  const copy = async (text: string, what: string) => toast({ title: (await copyText(text)) ? `${what} copied.` : "Couldn't copy; select the text and copy it instead." });

  const readyButton = (where: string) => (
    <Button size="sm" disabled={chosen.length === 0} onClick={toDraft} data-testid={`button-ready-draft-${where}`}>
      <Send className="mr-1 h-4 w-4" />Ready to draft message{chosen.length ? ` (${chosen.length})` : ""}
    </Button>
  );

  // --- not started: the two buttons --------------------------------------------
  if (!channel) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2" data-testid="dir-messaging">
        <span className="text-xs text-muted-foreground">{data.role === "lead" ? "Event lead:" : "Organizer:"}</span>
        <Button size="sm" variant="outline" onClick={() => start("email")} data-testid="button-lets-email"><Mail className="mr-1 h-4 w-4" />Let&rsquo;s send email</Button>
        <Button size="sm" variant="outline" onClick={() => start("whatsapp")} data-testid="button-lets-whatsapp"><MessageCircle className="mr-1 h-4 w-4" />Let&rsquo;s WhatsApp</Button>
      </div>
    );
  }

  const eventPicker = events.length > 0 && (
    <select value={event} onChange={(e) => setEvent(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-xs" aria-label="Event" data-testid="msg-event">
      {data.role === "organizer" && <option value="">Everyone</option>}
      {events.map((id) => <option key={id} value={id}>{activityLabel(id)}</option>)}
    </select>
  );

  // --- draft ------------------------------------------------------------------
  if (drafting) {
    const batches = channel === "email" ? mailtoBatches(chosen.map((p) => p.email!), subject, body) : [];
    return (
      <div className="space-y-3 rounded-md border p-3" data-testid="msg-draft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{channel === "email" ? `Email to ${chosen.length} classmate${chosen.length === 1 ? "" : "s"} (BCC)` : `WhatsApp to ${chosen.length} classmate${chosen.length === 1 ? "" : "s"}`}</p>
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setDrafting(false)}>&larr; Back to the list</Button>
        </div>
        <label className="block space-y-1 text-xs text-muted-foreground">Message
          <select value={tpl} onChange={(e) => applyTemplate(e.target.value)} className="block w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground" data-testid="msg-template">
            {tpls.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        {channel === "email" && <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} aria-label="Subject" className="text-sm" data-testid="msg-subject" />}
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} maxLength={3000} className="text-sm" aria-label="Message" data-testid="msg-body" />
        <p className="text-[11px] text-muted-foreground">
          {channel === "email" ? "“{first}” becomes “everyone” in a group email." : "“{first}” becomes each classmate’s first name."} Nothing is sent from the site: your own {channel === "email" ? "email app" : "WhatsApp"} opens and you press Send.
        </p>

        {channel === "email" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {batches.map((href, i) => (
                <Button key={i} size="sm" asChild onClick={noteSent}>
                  <a href={href} data-testid={`msg-open-email-${i}`}><Mail className="mr-1 h-4 w-4" />{batches.length > 1 ? `Open email ${i + 1} of ${batches.length}` : "Open my email"}</a>
                </Button>
              ))}
            </div>
            {batches.length > 1 && <p className="text-xs text-muted-foreground">Your list is long, so it&rsquo;s split into {batches.length} emails. Open and send each one.</p>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { noteSent(); void copy(chosen.map((p) => p.email).join(", "), "Addresses"); }} data-testid="msg-copy-addresses"><Copy className="mr-1 h-3.5 w-3.5" />Copy addresses (paste into BCC)</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void copy(personalize(body, null), "Message")}><Copy className="mr-1 h-3.5 w-3.5" />Copy message</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {chatLink && <p className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100">Tip: for news everyone in {activityLabel(event)} should see, post it in your WhatsApp group instead. <a className="underline" href={chatLink} target="_blank" rel="noopener noreferrer">Open the group</a></p>}
            <p className="text-xs text-muted-foreground">WhatsApp can&rsquo;t message several people at once, so open each chat, press Send, and come back for the next one. ({sent.size} of {chosen.length} done)</p>
            <ul className="divide-y rounded-md border text-sm" data-testid="msg-wa-list">
              {chosen.map((p) => {
                const href = whatsappChat(p.whatsapp!, personalize(body, p.name));
                const done = sent.has(p.roster_id);
                return (
                  <li key={p.roster_id} className="flex items-center justify-between gap-2 px-2 py-1.5">
                    <span className={cn(done && "text-muted-foreground line-through")}>{p.name}</span>
                    {href ? (
                      <Button size="sm" variant={done ? "ghost" : "outline"} className="h-7 text-xs" asChild
                        onClick={() => { noteSent(); setSent((s) => new Set(s).add(p.roster_id)); }}>
                        <a href={href} target="_blank" rel="noopener noreferrer" data-testid="msg-open-chat">{done ? <><Check className="mr-1 h-3.5 w-3.5" />Opened</> : <><MessageCircle className="mr-1 h-3.5 w-3.5" />Open chat</>}</a>
                      </Button>
                    ) : <span className="text-xs text-muted-foreground">number looks incomplete</span>}
                  </li>
                );
              })}
            </ul>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void copy(personalize(body, null), "Message")}><Copy className="mr-1 h-3.5 w-3.5" />Copy message</Button>
          </div>
        )}
        <div className="flex justify-end"><Button size="sm" variant="ghost" onClick={stop} data-testid="msg-done">Done</Button></div>
      </div>
    );
  }

  // --- picking ------------------------------------------------------------------
  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="msg-pick">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{channel === "email" ? "Let's send email" : "Let's WhatsApp"}</span>
        {readyButton("top")}
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={stop}>Cancel</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {data.role === "lead" ? "Classmates who picked your event" : "Everyone"} with {channel === "email" ? "an email address" : "WhatsApp"} on file
        {data.role === "organizer" && channel === "whatsapp" ? " (including phones hidden from classmates)" : ""}: {pickable.length}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="pl-8 text-sm" />
        </div>
        {eventPicker}
      </div>
      <ul className="divide-y rounded-md border text-sm" data-testid="msg-list">
        <li className="flex items-center gap-2 bg-muted/50 px-2 py-1.5">
          <input type="checkbox" checked={allShownPicked} onChange={(e) => setAll(e.target.checked)} aria-label="All / None" data-testid="msg-all" />
          <span className="text-xs font-medium">All / None</span>
          <span className="ml-auto text-xs text-muted-foreground">{chosen.length} selected</span>
        </li>
        {shown.map((p) => (
          <li key={p.roster_id}>
            <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-muted/40">
              <input type="checkbox" checked={picked.has(p.roster_id)} onChange={() => toggle(p.roster_id)} data-testid="msg-person" />
              <span>{p.name}</span>
              {p.events.length > 0 && data.role === "organizer" && !event && <span className="ml-auto hidden truncate text-[11px] text-muted-foreground sm:inline">{p.events.map((e) => activityLabel(e)).join(", ")}</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2 py-2 text-xs text-muted-foreground">No one here has {channel === "email" ? "an email address" : "WhatsApp"} on file yet.</li>}
      </ul>
      <div className="flex justify-end">{readyButton("bottom")}</div>
    </div>
  );
}
