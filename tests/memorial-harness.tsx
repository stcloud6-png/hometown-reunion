// Stub-only harness (?view=memorial|memorial-page|memorial-empty|missing|yearbook): In Memory page, Missing photos window (RIP button), yearbook (90% zoom, page 33 links). ?view=memorial|missing|yearbook
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { MemorialDialog } from "@/components/memorial";
import { setStubRole } from "@/lib/memorial";
import { MediaDialog } from "@/components/media";
import { setStubMediaApprover } from "@/lib/media";
import { setStubArchiveOrg } from "@/lib/archive-project";
import { MissingPhotosDialog } from "@/components/missing-photos";
import YearbookViewer from "@/components/yearbook-viewer";
import { Toaster } from "@/components/ui/toaster";
import { MaintJulyStatus } from "@/components/maint-july-status";
import { PassingReviewDialog, ReportPassingDialog } from "@/components/passing-report";
import { VenueDialog } from "@/components/venue-dialog";
import { EventJoinPrompt, EventPageDialog, LeadProgressPanel } from "@/components/event-page";
const view = new URLSearchParams(window.location.search).get("view") ?? "memorial";
const opts = { stub: true, accessToken: null };
if (view === "memorial-classmate") setStubRole("classmate");
if (view === "media-classmate") { setStubMediaApprover(false); setStubArchiveOrg(false); }
const missing = async () => [
  { id: "a", display_name: "Demo Missing A", url: null, watermark: "2026", titles: [] },
  { id: "b", display_name: "Demo Missing (RIP)", url: null, watermark: null, titles: [], rip: true },
  { id: "c", display_name: "Demo Honorary", url: null, watermark: "2026", titles: [], honorary: true },
];
function App() {
  const [open, setOpen] = useState(true);
  if (view === "july") return <div className="mx-auto max-w-3xl p-4"><MaintJulyStatus isDemo /></div>;
  if (view === "missing") return <MissingPhotosDialog open={open} onOpenChange={setOpen} fetchPhotos={missing} showWatermarks showRip orgOpts={opts} />;
  if (view === "yearbook") return <YearbookViewer open={open} onOpenChange={setOpen} fetchOverlays={async () => [{ page: 14, box: [69.29, 10.41, 19.59, 21.45], watermark: null, honor: true, categories: [] }] as any} fetchMissingPhotos={missing} memorialOpts={opts} searchYearbook={async () => []} />;
  if (view === "event") return <EventPageDialog open={open} onOpenChange={setOpen} opts={opts} activityId="coronado" />;
  if (view === "event-prompt") return <EventJoinPrompt opts={opts} enabled onOpen={() => undefined} />;
  if (view === "lead-progress") return <div className="mx-auto max-w-xl p-4"><LeadProgressPanel opts={opts} /></div>;
  if (view === "venue") return <VenueDialog open={open} onOpenChange={setOpen} opts={opts} signedIn />;
  if (view === "venue-out") return <VenueDialog open={open} onOpenChange={setOpen} opts={opts} signedIn={false} onSignIn={() => undefined} />;
  if (view === "report") return <ReportPassingDialog open={open} onOpenChange={setOpen} opts={opts} signedIn />;
  if (view === "report-signedout") return <ReportPassingDialog open={open} onOpenChange={setOpen} opts={opts} signedIn={false} onSignIn={() => undefined} />;
  if (view === "review") return <PassingReviewDialog open={open} onOpenChange={setOpen} opts={opts} />;
  if (view === "memorial-page") return <MemorialDialog open={open} onOpenChange={setOpen} opts={opts} initialKey="yb:Demo Portrait" />;
  if (view === "media" || view === "media-classmate") return <MediaDialog open={open} onOpenChange={setOpen} opts={opts} canView onSignIn={() => undefined} />;
  if (view === "media-signedout") return <MediaDialog open={open} onOpenChange={setOpen} opts={opts} canView={false} onSignIn={() => undefined} />;
  if (view === "memorial-classmate") return <MemorialDialog open={open} onOpenChange={setOpen} opts={opts} initialKey="yb:Demo Portrait" />;
  if (view === "memorial-empty") return <MemorialDialog open={open} onOpenChange={setOpen} opts={opts} initialKey="r:demo-2" />;
  return <MemorialDialog open={open} onOpenChange={setOpen} opts={opts} />;
}
createRoot(document.getElementById("root")!).render(<><App /><Toaster /></>);
