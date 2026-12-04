// Stub-only harness for the July planner (no database). Built by tests/build-july-qa.mjs.
// ?out=1 shows the signed-out view; ?slot=thu-night focuses that slot.
import { createRoot } from "react-dom/client";
import { JulyPlannerDialog } from "@/components/july-planner-dialog";
import { isJulSlot } from "@/lib/july-plan";

const q = new URLSearchParams(window.location.search);
const slot = q.get("slot");
createRoot(document.getElementById("root")!).render(
  <JulyPlannerDialog open onOpenChange={() => {}} stub accessToken={null} canEdit={q.get("out") !== "1"}
    focusSlot={isJulSlot(slot) ? slot : null} onSignIn={() => {}} onHowToPay={() => {}} />,
);
