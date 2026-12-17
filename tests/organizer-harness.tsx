// Stub-only harness for the organizer screens (no database). Built by tests/build-organizer-qa.mjs.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { useOrganizer } from "@/lib/organizer";
import { useTshirts } from "@/lib/tshirts";
import { OrganizerNotices, OrganizerPanel } from "@/components/organizer-panel";
import { PaidListDialog } from "@/components/paid-list-dialog";

function Harness() {
  const org = useOrganizer({ stub: true, accessToken: null, sessionEmail: "organizer@example.test" });
  const tshirts = useTshirts({ stub: true, accessToken: null, sessionEmail: "organizer@example.test" });
  const [open, setOpen] = useState(false);
  // ?paid=1 shows the classmates' "Who's paid" list instead (?paid=out: signed out).
  const paid = new URLSearchParams(window.location.search).get("paid");
  if (paid) return <><Toaster /><PaidListDialog open onOpenChange={() => {}} stub accessToken={null} canView={paid !== "out"} isOrganizer={paid === "org"} /></>;
  return (
    <div className="p-6">
      <Toaster />
      <p className="mb-3 text-sm">Organizer: {String(org.status.is_organizer)}</p>
      {org.status.is_organizer && <Button onClick={() => setOpen(true)} data-testid="nav-organizers">Organizers</Button>}
      <OrganizerNotices org={org} onReviewAttendance={() => setOpen(true)} />
      <OrganizerPanel stub org={org} tshirts={tshirts} shirtRequests={{ jan2027: 2 }} open={open} onOpenChange={setOpen} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Harness />);
