import { useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { phoneNote, type ClusterPhone } from "@/lib/cluster-phones";
import { whatsappChat } from "@/lib/messaging";

const PILL = "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground";

/** A classmate's name in an interest cluster. `phones` on (organizers / admins): hover, tap or keyboard shows the number. */
export function ClusterPerson({ name, showPhone, phone }: { name: string; showPhone: boolean; phone?: ClusterPhone }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  const { toast } = useToast();
  if (!showPhone) return <span className={PILL}>{name}</span>;
  // Mouse only: on a touch screen the tap itself opens and closes it. The short delay lets the mouse reach the buttons.
  const hover = (v: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(v), v ? 120 : 250);
  };
  const chat = phone?.whatsapp ? whatsappChat(phone.phone, "") : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`${PILL} hover:bg-muted-foreground/20 ${phone?.whatsapp ? "ring-1 ring-[hsl(142_70%_32%)]" : ""}`}
          onPointerEnter={hover(true)} onPointerLeave={hover(false)}
          onClick={(e) => { e.preventDefault(); window.clearTimeout(timer.current); setOpen((o) => (e.nativeEvent as PointerEvent).pointerType === "mouse" ? true : !o); }}
          data-testid="cluster-person">{name}</button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-2 p-3 text-sm" side="top" onOpenAutoFocus={(e) => e.preventDefault()} onPointerEnter={hover(true)} onPointerLeave={hover(false)} data-testid="cluster-person-phone">
        <div>
          <p className="font-semibold">{name}</p>
          {phone && <p className="select-all text-base tabular-nums" data-testid="cluster-phone-number">{phone.phone}</p>}
          <p className="text-xs text-muted-foreground">{phoneNote(phone)}</p>
          {phone && !phone.shared && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Hidden from classmates. Please don&rsquo;t pass it on.</p>}
        </div>
        {phone && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => {
              navigator.clipboard.writeText(phone.phone).then(() => toast({ title: "Number copied" }), () => toast({ title: "Couldn't copy. Select the number and copy it." }));
            }} data-testid="cluster-phone-copy">Copy</Button>
            {chat && <Button asChild size="sm" className="h-7 gap-1 bg-[hsl(142_70%_32%)] text-xs text-white hover:bg-[hsl(142_70%_28%)]"><a href={chat} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" /> Open chat</a></Button>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
