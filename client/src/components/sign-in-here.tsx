import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RosterClaim } from "@/components/roster-claim";
import type { RosterEntry } from "@/lib/use-reunion-data";

/** Header button for anyone not signed in (owner, 2026-12-22): drops down to "find your name" and the emailed sign-in link. */
export function SignInHere({ open, onOpenChange, roster, onSendSignInLink, linkError }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roster: RosterEntry[];
  onSendSignInLink: (email: string) => Promise<void>;
  linkError?: string | null;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button size="sm" className="gap-1.5" data-testid="nav-sign-in"><LogIn className="h-4 w-4" /> Sign-in Here</Button>
      </PopoverTrigger>
      {/* Focus moving back from a window that just closed must not close this again. */}
      <PopoverContent align="end" collisionPadding={12} aria-label="Sign in" onFocusOutside={(e) => e.preventDefault()}
        className="max-h-[var(--radix-popover-content-available-height)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto p-0" data-testid="sign-in-panel">
        <RosterClaim compact roster={roster} onSendSignInLink={onSendSignInLink} linkError={linkError} />
      </PopoverContent>
    </Popover>
  );
}
