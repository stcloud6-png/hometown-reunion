// Stub-only harness for the Class Directory screens (no database). ?view=list|myinfo|prompt|org|card|message
import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/ui/toaster";
import { ContactCardDialog, DirectoryDialog, MyInfoDialog, OrgDirectoryTab } from "@/components/directory";
const view = new URLSearchParams(window.location.search).get("view") ?? "list";
const opts = { stub: true, accessToken: null };
const toast = () => {};
const demo = { roster_id: "r0", name: "Demo Classmate", yearbook_name: "Demo Classmate", honorary: false, claimed: true, email: "person0@example.invalid", email_confirmed: true,
  spouse: "Demo Spouse", phone: "+1 555 0100", whatsapp: true, hometown: "Demo Town, FL", show_spouse: true, show_phone: true, show_hometown: true, confirmed_at: null, updated_at: null };
createRoot(document.getElementById("root")!).render(<>{
  view === "message" ? <DirectoryDialog open onOpenChange={() => {}} opts={opts} canView canMessage onSignIn={() => {}} onEditMine={() => {}} />
  : view === "org" ? <div className="mx-auto max-w-2xl p-4"><OrgDirectoryTab opts={opts} toast={toast} /></div>
  : view === "card" ? <ContactCardDialog entry={demo} onOpenChange={() => {}} />
  : view === "myinfo" || view === "prompt" ? <MyInfoDialog open onOpenChange={() => {}} opts={opts} asPrompt={view === "prompt"} />
  : <DirectoryDialog open onOpenChange={() => {}} opts={opts} canView onSignIn={() => {}} onEditMine={() => {}} />
}<Toaster /></>);
