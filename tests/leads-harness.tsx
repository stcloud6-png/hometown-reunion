// Stub-only harness for the Lead dashboards (no database). ?view=lead|nudge|org|pay|paysignedout&step=0..3
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { LeadDashboard, LeadSignInNudge } from "@/components/lead-dashboard";
import { OrgLeadsTab } from "@/components/org-leads";
import { OrlandoPayDialog } from "@/components/orlando-pay-dialog";
import { Toaster } from "@/components/ui/toaster";
const q = new URLSearchParams(window.location.search);
const view = q.get("view") ?? "lead";
const opts = { stub: true, accessToken: null };
function App() {
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<number | null>(null);
  const [dash, setDash] = useState(false);
  if (view === "nudge") return <><LeadSignInNudge opts={opts} enabled={!dash} onOpen={(_, s) => { setStep(s ?? null); setDash(true); }} /><LeadDashboard open={dash} onOpenChange={setDash} opts={opts} startStep={step} /></>;
  if (view === "org") return <div className="mx-auto max-w-3xl p-4"><OrgLeadsTab opts={opts} search={async () => [{ kind: "roster", roster_id: "r9", name: "Demo Classmate Z", yearbook_name: null, page: null, status: "claimed", honorary: false, rip: false, reunions: {} }]} /></div>;
  if (view === "pay" || view === "paysignedout") return <OrlandoPayDialog open={open} onOpenChange={setOpen} stub accessToken={null} canView={view === "pay"} onSignIn={() => {}} />;
  return <LeadDashboard open={open} onOpenChange={setOpen} opts={opts} />;
}
createRoot(document.getElementById("root")!).render(<><App /><Toaster /></>);
