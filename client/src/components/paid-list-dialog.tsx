import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { fetchPaidList, myShirtLine, type PaidList } from "@/lib/paid-list";

/**
 * "Who's paid": confirmed attendees and paid T-shirt orders, for signed-in classmates only.
 * Signed-out visitors (e.g. someone opening a shared link) are asked to sign in.
 */
export function PaidListDialog({ open, onOpenChange, stub, accessToken, canView }: {
  open: boolean; onOpenChange: (v: boolean) => void; stub: boolean; accessToken: string | null; canView: boolean;
}) {
  const [list, setList] = useState<PaidList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [reunion, setReunion] = useState<"jan2027" | "jul2027">(() => (new Date() > new Date("2027-01-25T00:00:00") ? "jul2027" : "jan2027"));
  useEffect(() => {
    if (!open || !canView) return;
    setError(null); setList(null);
    fetchPaidList({ stub, accessToken }, reunion).then(setList).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, canView, stub, accessToken, reunion]);

  const term = q.trim().toLowerCase();
  const att = useMemo(() => (list?.attending ?? []).filter((n) => !term || n.toLowerCase().includes(term)), [list, term]);
  const shirts = useMemo(() => (list?.shirts ?? []).filter((s) => !term || s.name.toLowerCase().includes(term)), [list, term]);
  const shirtTotal = (list?.shirts ?? []).reduce((n, s) => n + s.shirts, 0);
  const meAtt = list?.me.attending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6 [&>*]:min-w-0" data-testid="dialog-paid-list">
        <DialogHeader>
          <DialogTitle>Who&rsquo;s paid: {list?.label ?? "Jan 2027"}</DialogTitle>
          <DialogDescription>Live list for classmates: who&rsquo;s confirmed to attend and whose T-shirt is paid.</DialogDescription>
        </DialogHeader>
        <div className="inline-flex w-fit overflow-hidden rounded-md border text-xs" role="radiogroup" data-testid="paid-list-reunion">
          {([["jan2027", "Jan 2027 · Panama"], ["jul2027", "Jul 2027 · Orlando"]] as const).map(([code, label]) => (
            <button key={code} type="button" role="radio" aria-checked={reunion === code} onClick={() => setReunion(code)}
              className={reunion === code ? "bg-primary px-3 py-1 text-primary-foreground" : "px-3 py-1 hover:bg-muted"} data-testid={`paid-list-reunion-${code}`}>
              {label}
            </button>
          ))}
        </div>
        {!canView ? (
          <p className="py-4 text-sm" data-testid="text-paid-list-signin">Sign in with your class name to see this list.</p>
        ) : error ? (
          <p className="py-4 text-sm text-destructive">Couldn&rsquo;t load the list. Please try again in a moment.</p>
        ) : !list ? (
          <p className="py-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/40 p-3 text-sm" data-testid="paid-list-me">
              <p className="font-medium">You ({list.me.name})</p>
              <p>
                {meAtt === "yes" ? "Confirmed attending." : meAtt === "no" ? "Marked as not attending." : "Attendance not confirmed yet."}
              </p>
              <p>{myShirtLine(list.me.shirts)}</p>
              <p className="mt-1 text-xs text-muted-foreground">Something wrong? Contact the class treasurer or an organizer.</p>
            </div>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a name" className="h-8 text-sm" data-testid="paid-list-find" />
            <Tabs defaultValue="attending">
              <TabsList>
                <TabsTrigger value="attending" data-testid="tab-paid-attending">Attending ({list.attending.length})</TabsTrigger>
                <TabsTrigger value="shirts" data-testid="tab-paid-shirts">T-shirts paid ({list.shirts.length})</TabsTrigger>
              </TabsList>
              <TabsContent value="attending">
                {list.attending.length === 0 ? (
                  <p className="py-3 text-sm text-muted-foreground">The organizers are still confirming who&rsquo;s coming. Check back soon.</p>
                ) : (
                  <ul className="max-h-[45vh] columns-1 overflow-y-auto text-sm sm:columns-2" data-testid="list-paid-attending">
                    {att.map((n) => <li key={n} className="py-0.5">{n}</li>)}
                  </ul>
                )}
              </TabsContent>
              <TabsContent value="shirts">
                <p className="mb-1 text-xs text-muted-foreground">{list.shirts.length} classmates, {shirtTotal} shirts paid. &ldquo;Shirt only&rdquo; = buying a shirt but not coming.</p>
                <ul className="max-h-[45vh] divide-y overflow-y-auto text-sm" data-testid="list-paid-shirts">
                  {shirts.map((s) => (
                    <li key={s.name} className="flex items-baseline justify-between gap-2 py-1">
                      <span>{s.name}{s.shirt_only && <span className="ml-1.5 rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-900">Shirt only</span>}</span>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">{s.sizes}</span>
                    </li>
                  ))}
                </ul>
              </TabsContent>
            </Tabs>
            {list.updated_at && (
              <p className="text-[11px] text-muted-foreground">
                Last change {new Date(list.updated_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET.
                Share with classmates: bhs87.com/#/?tab=paid-list
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
