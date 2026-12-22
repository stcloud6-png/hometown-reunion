import { useRef, useState } from "react";
import { SiWhatsapp } from "react-icons/si";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Visitors see that an event has a WhatsApp group; the link itself opens once they're signed in with a confirmed name (owner, 2026-12-22). */
export function GroupBadge({ activityId, waiting }: { activityId: string; waiting: boolean }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  const hover = (v: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(v), v ? 100 : 200);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" onPointerEnter={hover(true)} onPointerLeave={hover(false)}
          className="mt-1 inline-flex items-center gap-1.5 rounded-md border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground" data-testid={`group-badge-${activityId}`}>
          <SiWhatsapp className="h-4 w-4 text-[hsl(142_70%_32%)]" aria-hidden /> WhatsApp group available
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-3 text-xs" side="top" onOpenAutoFocus={(e) => e.preventDefault()} data-testid="group-badge-note">
        {waiting ? "The link to join opens as soon as an organizer confirms it's you." : "Sign in to join. The group link opens once you're signed in with your class name."}
      </PopoverContent>
    </Popover>
  );
}
