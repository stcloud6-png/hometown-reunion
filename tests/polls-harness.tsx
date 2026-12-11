// Stub-only harness for Class polls + My prompts (no database). ?view=classmate|signedout|org|paste|builder|prompts|feedback|walk|awards|signin
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { PollsDialog, OrgPollsTab, PollBuilder, PollSigninPrompt } from "@/components/polls";
import { MyPromptsTab, FeedbackForm } from "@/components/organizer-prompts";
import { PollWalkthrough } from "@/components/poll-walkthrough";
import { Toaster } from "@/components/ui/toaster";
const view = new URLSearchParams(window.location.search).get("view") ?? "classmate";
const opts = { stub: true, accessToken: null };
function App() {
  const [open, setOpen] = useState(true);
  if (view === "awards") return <PollsDialog open={open} onOpenChange={setOpen} opts={opts} canView focusCode="demo03" onSignIn={() => {}} />;
  if (view === "signin") return <PollSigninPrompt due={open ? { id: "p3", code: "demo03", title: "Demo awards survey: tell us about YOU", intro: "This is about you, not a vote.", questions: 12, created_by: "Demo Organizer" } : null}
    opts={opts} onClose={() => setOpen(false)} onTake={(c) => { document.body.dataset.took = c; }} />;
  if (view === "classmate" || view === "signedout") return <PollsDialog open={open} onOpenChange={setOpen} opts={opts} canView={view === "classmate"} focusCode="demo01" onSignIn={() => {}} />;
  if (view === "walk") return <PollWalkthrough opts={opts} onFinish={() => { document.body.dataset.finished = "1"; }}
    poll={{ key: "poll-offer", intro: "New: you can now post a class poll or survey on bhs87.com.", question: "Do you already have a survey or poll you'd like to post?", options: ["No poll for now, don't ask me again"] }}
    photos={{ key: "review-missing-photos", question: "Do you have any recent photos of classmates to replace the old ones on the Missing photos page?", options: ["Yes, I have some", "Not right now"], actions: [{ kind: "missing-photos", label: "Open Missing photos" }] }}
    ideas={{ key: "wishlist", form: "feedback", intro: "We'd like bhs87.com to work for you.", question: "Is there anything more you'd like to see on the site, or a feature you'd like built? And is there anything else that would help you?", options: ["Nothing right now"] }} />;
  const box = (el: JSX.Element) => <div className="mx-auto max-w-2xl p-4">{el}</div>;
  if (view === "org") return box(<OrgPollsTab opts={opts} />);
  if (view === "paste") return box(<OrgPollsTab opts={opts} start="paste" />);
  if (view === "builder") return box(<PollBuilder opts={opts} start="new" isApprover={false} onDone={() => {}} onCancel={() => {}} />);
  if (view === "prompts") return box(<MyPromptsTab opts={opts} onAction={() => {}} />);
  return box(<div className="rounded-lg border p-4"><p className="mb-2 font-semibold">When you have a few minutes</p><FeedbackForm opts={opts} promptKey="wishlist" onLater={() => {}} /></div>);
}
createRoot(document.getElementById("root")!).render(<><App /><Toaster /></>);
