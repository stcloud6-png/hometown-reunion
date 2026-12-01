// Stub-only harness for the organizer screens (no database). Built by tests/build-organizer-qa.mjs.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { useOrganizer } from "@/lib/organizer";
import { useTshirts } from "@/lib/tshirts";
import { OrganizerNotices, OrganizerPanel } from "@/components/organizer-panel";

function Harness() {
  const org = useOrganizer({ stub: true, accessToken: null, sessionEmail: "organizer@example.test" });
  const tshirts = useTshirts({ stub: true, accessToken: null, sessionEmail: "organizer@example.test" });
  const [open, setOpen] = useState(false);
  return (
    <div className="p-6">
      <Toaster />
      <p className="mb-3 text-sm">Organizer: {String(org.status.is_organizer)}</p>
      {org.status.is_organizer && <Button onClick={() => setOpen(true)} data-testid="nav-organizers">Organizers</Button>}
      <OrganizerNotices org={org} onReviewAttendance={() => setOpen(true)} />
      <OrganizerPanel org={org} tshirts={tshirts} open={open} onOpenChange={setOpen} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Harness />);
