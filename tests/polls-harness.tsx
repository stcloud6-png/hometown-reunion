// Stub-only harness for Class polls + My prompts (no database). ?view=classmate|signedout|org|paste|builder|prompts|feedback
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { PollsDialog, OrgPollsTab, PollBuilder } from "@/components/polls";
import { MyPromptsTab, FeedbackForm } from "@/components/organizer-prompts";
import { Toaster } from "@/components/ui/toaster";
const view = new URLSearchParams(window.location.search).get("view") ?? "classmate";
const opts = { stub: true, accessToken: null };
function App() {
  const [open, setOpen] = useState(true);
  if (view === "classmate" || view === "signedout") return <PollsDialog open={open} onOpenChange={setOpen} opts={opts} canView={view === "classmate"} focusCode="demo01" onSignIn={() => {}} />;
  const box = (el: JSX.Element) => <div className="mx-auto max-w-2xl p-4">{el}</div>;
  if (view === "org") return box(<OrgPollsTab opts={opts} />);
  if (view === "paste") return box(<OrgPollsTab opts={opts} start="paste" />);
  if (view === "builder") return box(<PollBuilder opts={opts} start="new" isApprover={false} onDone={() => {}} onCancel={() => {}} />);
  if (view === "prompts") return box(<MyPromptsTab opts={opts} onAction={() => {}} />);
  return box(<div className="rounded-lg border p-4"><p className="mb-2 font-semibold">When you have a few minutes</p><FeedbackForm opts={opts} promptKey="wishlist" onLater={() => {}} /></div>);
}
createRoot(document.getElementById("root")!).render(<><App /><Toaster /></>);
