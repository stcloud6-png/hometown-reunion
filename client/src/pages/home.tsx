import { useCallback, useMemo, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown, Filter, Moon, Sun } from "lucide-react";
import EntryForm from "@/components/entry-form";
import Dashboard from "@/components/dashboard";
import RollCallBar from "@/components/roll-call-bar";
import { SignInHere } from "@/components/sign-in-here";
import SettingsPopover from "@/components/settings-popover";
import YearbookViewer from "@/components/yearbook-viewer";
import { AdminMissingPhotos, MissingPhotosDialog } from "@/components/missing-photos";
import { TicketWatchCard, TicketWatchMobile } from "@/components/ticket-watch";
import { WeatherCorner } from "@/components/weather-corner";
import WhyJoin from "@/components/why-join";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useReunionData } from "@/lib/use-reunion-data";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { readMyIdentity, logVisit, ZELLE_PHONE, type MyIdentity } from "@/lib/reunion";
import { PhoneCodeBox } from "@/components/phone-code-box";
import { canSeePhones, codeBoxOpen, codeRefused, fetchClusterPhones, fetchPhonesByCode, savedPhoneCode, savePhoneCode, saveStatusCode, type PhoneMap } from "@/lib/cluster-phones";
import { useOrganizer } from "@/lib/organizer";
import { useTshirts } from "@/lib/tshirts";
import { PaidListDialog } from "@/components/paid-list-dialog";
import { ShirtRequestsNotice } from "@/components/shirt-requests";
import { fetchPendingCounts } from "@/lib/shirt-requests";
import { ClipboardCheck } from "lucide-react";
import { OrganizerNotices, OrganizerPanel, OrganizerQuestions } from "@/components/organizer-panel";
import { LeadDashboard, LeadSignInNudge } from "@/components/lead-dashboard";
import { Crown, ShieldCheck } from "lucide-react";
import { OrlandoPayDialog } from "@/components/orlando-pay-dialog";
import { JulyPlannerDialog } from "@/components/july-planner-dialog";
import { ContactCardDialog, DirectoryDialog, MyInfoDialog } from "@/components/directory";
import { MediaDialog } from "@/components/media";
import { signInLinkFailed } from "@/lib/auth-return";
import { reunionCodeFromHash } from "@/lib/yearbook-reunions";
import { fetchDirMe, fetchDirYearbook, fetchDirectory, type DirEntry, type YearbookLink } from "@/lib/directory";
import { buildClassEvents, effectiveYacht } from "@/lib/class-events";
import { PhotoTagReviewDialog, PhotoTagReviewNotice } from "@/components/photo-tag-review";
import { VenueDialog } from "@/components/venue-dialog";
import { MyWeekDialog } from "@/components/my-week";
import { PhotoShootDialog, PhotoShootNotice, PhotoShootProvider } from "@/components/photo-shoot";
import { PhotoShootAsk, PhotoShootOrgNotice, type TodoItem } from "@/components/photo-shoot-ask";
import { DeviceAsk, useSharedIdleSignOut } from "@/components/device-ask";
import { deviceAnswerFor } from "@/lib/device";
import { canAddMissingPhoto, needsMissingPhoto, readSnoozed, saveSnooze } from "@/lib/missing-photo-prompt";
import { fetchPhotoMine, savePhotoAnswer, type PhotoMine } from "@/lib/photo-shoot";
import { EventJoinPrompt, EventPageDialog, LeadNudgeNotice } from "@/components/event-page";
import { PassingOutcomeNotice, PassingReportNotice, PassingReviewDialog, ReportPassingDialog } from "@/components/passing-report";
import type { ClassmatePick } from "@/lib/passing";
import { PollApprovalNotice, PollHomeCard, PollSigninPrompt, PollsDialog } from "@/components/polls";
import { fetchDuePoll, fetchPolls, type DuePoll, type Poll } from "@/lib/polls";
import { fetchJulPlan, isJulSlot, needsPayReminder, dinnerTotal, treasurerName, type JulPlan, type JulSlot } from "@/lib/july-plan";

const STUB = import.meta.env.VITE_STUB_DATA === "true";

// Reads the `tab` query param from the hash URL (e.g. #/?tab=dashboard or
// #/?tab=yearbook) so a direct link can land members straight on the Group
// dashboard, or straight into the flipbook yearbook viewer, without them
// needing to click a nav button first.
function tabParamFromUrl(): "entry" | "dashboard" | "yearbook" | "missing-photos" | "paid-list" | "orlando-pay" | "july" | "directory" | "poll" | "lead" | "in-memory" | "report-passing" | "venue" | "photo" | "event" | "media" | "reunions" | "week" | null {
  const query = window.location.hash.split("?")[1] ?? "";
  const value = new URLSearchParams(query).get("tab");
  return value === "dashboard" || value === "yearbook" || value === "entry" || value === "missing-photos" || value === "paid-list" || value === "orlando-pay" || value === "july" || value === "directory" || value === "poll" || value === "lead" || value === "in-memory" || value === "report-passing" || value === "venue" || value === "photo" || value === "event" || value === "media" || value === "reunions" || value === "week" ? value : null;
}

/** Memorial page link: #/?tab=in-memory&person=<key> (2026-12-11). */
function memorialPersonFromUrl(): string | null {
  const query = window.location.hash.split("?")[1] ?? "";
  const v = new URLSearchParams(query).get("person");
  return v && /^(yb|r):.{1,120}$/.test(v) ? v : null;
}

/** Event page link: #/?tab=event&a=<activity id>. */
function eventIdFromUrl(): string | null {
  const v = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("a");
  return v && /^[a-z0-9_-]{2,40}$/i.test(v) ? v : null;
}

function initialTabFromUrl(): "entry" | "dashboard" {
  return tabParamFromUrl() === "dashboard" ? "dashboard" : "entry";
}

// Visitors who arrive on a direct link (yearbook / dashboard) shouldn't get the
// ticket popup on top of what they came for.
// Read at render time: after an emailed sign-in link the page to open is only known once the app starts.
function directLinkFromUrl(): boolean {
  return tabParamFromUrl() === "yearbook" || tabParamFromUrl() === "dashboard" || tabParamFromUrl() === "missing-photos" || tabParamFromUrl() === "paid-list" || tabParamFromUrl() === "orlando-pay" || tabParamFromUrl() === "july" || tabParamFromUrl() === "directory" || tabParamFromUrl() === "poll" || tabParamFromUrl() === "media" || tabParamFromUrl() === "reunions" || tabParamFromUrl() === "photo" || tabParamFromUrl() === "week";
}
// bhs87.com/missing-photos opens the yearbook with the Missing photos pop-up on top.
// Read at render time: the path form (/missing-photos) is turned into the hash route after this module loads.
function missingPhotosLinkFromUrl(): boolean {
  return tabParamFromUrl() === "missing-photos";
}

// bhs87.com/#/?tab=july&slot=thu-night opens the July planner at that time slot.
function julySlotFromUrl(): JulSlot | null {
  const v = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("slot");
  return isJulSlot(v) ? v : null;
}

// bhs87.com/poll?p=CODE (or #/?tab=poll&p=CODE) opens that class poll.
function pollCodeFromUrl(): string | null {
  const v = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("p");
  return v && /^[a-z0-9]{4,12}$/i.test(v) ? v.toLowerCase() : null;
}

function initialYearbookOpenFromUrl(): boolean {
  return tabParamFromUrl() === "yearbook" || tabParamFromUrl() === "missing-photos" || tabParamFromUrl() === "in-memory" || tabParamFromUrl() === "reunions";
}

export default function Home() {
  const [chosenTab, setTab] = useState<"entry" | "dashboard">(initialTabFromUrl);
  const { dark, toggle } = useDarkMode();
  const data = useReunionData({ stub: STUB });
  // "Is this your own device?" (owner, 2026-12-24): first thing after signing in on a device, before every other pop-up.
  const [deviceDone, setDeviceDone] = useState<string | null>(null); // closed without an answer: asks again next visit
  const deviceAsk = !!data.sessionEmail && deviceDone !== data.sessionEmail && !deviceAnswerFor(data.sessionEmail);
  useEffect(() => { if (!data.sessionEmail) setDeviceDone(null); }, [data.sessionEmail]);
  useSharedIdleSignOut(data.sessionEmail, data.signOut);
  const [showPills, setShowPills] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  // Not signed in and no Maintenance PIN (owner, 2026-12-22): no "My availability" or "Group dashboard", just "Sign-in Here".
  const visitor = !data.sessionEmail && !unlocked;
  const tab = visitor ? "entry" : chosenTab;
  // Opens by itself for a dashboard link, or when an emailed link didn't work.
  const [peek, setPeek] = useState(false); // the Group dashboard, opened from the link near the end of the front page
  const [signInOpen, setSignInOpen] = useState(() => visitor && (chosenTab === "dashboard" || signInLinkFailed()));
  const [arrivedViaDirectLink] = useState(directLinkFromUrl);
  useEffect(() => { if (data.linkError) setSignInOpen(true); }, [data.linkError]);
  useEffect(() => { if (!visitor) setSignInOpen(false); }, [visitor]);
  const [curtainOpen, setCurtainOpen] = useState(false);
  const [myIdentity, setMyIdentity] = useState<MyIdentity | null>(() => readMyIdentity());
  const [yearbookOpen, setYearbookOpen] = useState(initialYearbookOpenFromUrl);
  const [missingPhotosLink] = useState(missingPhotosLinkFromUrl);
  // Reunion pages (2026-12-18): bhs87.com/#/?tab=reunions&r=2012
  const [reunionsLink, setReunionsLink] = useState<string | null>(() => (tabParamFromUrl() === "reunions" ? reunionCodeFromHash(window.location.hash) : null));
  // In Memory page: bhs87.com/#/?tab=in-memory, or the organizers' sign-in prompt button.
  const [memorialLink, setMemorialLink] = useState(() => tabParamFromUrl() === "in-memory");
  const org = useOrganizer({ stub: STUB, accessToken: data.accessToken, sessionEmail: data.sessionEmail });
  // Interest clusters: numbers for organizers and signed-in admins (Maintenance on). The database checks again.
  const [phones, setPhones] = useState<PhoneMap | null>(null);
  const phonesOk = tab === "dashboard" && canSeePhones({ isOrganizer: org.status.is_organizer, isAdmin: data.isAdmin, unlocked });
  useEffect(() => {
    if (!phonesOk) { setPhones(null); return; }
    let cancelled = false;
    fetchClusterPhones({ stub: STUB, accessToken: data.accessToken }, data.people.flatMap((p) => (p.id ? [p.id] : [])))
      .then((m) => { if (!cancelled) setPhones(m); }).catch(() => { if (!cancelled) setPhones(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phonesOk, data.accessToken, data.people.length]);
  // Kickoff exception: Maintenance on + the private temporary code, no sign-in.
  const [codePhones, setCodePhones] = useState<{ until: string; phones: PhoneMap } | null>(null);
  const codeOk = tab === "dashboard" && unlocked && !phonesOk && codeBoxOpen(Date.now());
  const loadByCode = async (code: string) => {
    const r = await fetchPhonesByCode({ stub: STUB, accessToken: data.accessToken }, code, data.people.flatMap((p) => (p.id ? [p.id] : [])));
    savePhoneCode(code); saveStatusCode(code); setCodePhones(r);
  };
  useEffect(() => {
    const saved = codeOk ? savedPhoneCode() : null;
    if (!saved) { if (!codeOk) setCodePhones(null); return; }
    loadByCode(saved).catch((e) => { setCodePhones(null); if (codeRefused(e)) savePhoneCode(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeOk, data.people.length]);
  const tshirts = useTshirts({ stub: STUB, accessToken: data.accessToken, sessionEmail: data.sessionEmail });
  const [organizerOpen, setOrganizerOpen] = useState(false);
  const [organizerTab, setOrganizerTab] = useState<string | undefined>(undefined);
  const [yearbookReload, setYearbookReload] = useState(0);
  // Treasurer: T-shirt requests waiting for an answer, per reunion.
  const [shirtRequests, setShirtRequests] = useState<Record<string, number>>({});
  const managesShirts = tshirts.reunions.length > 0;
  const loadShirtRequests = () => fetchPendingCounts({ stub: STUB, accessToken: data.accessToken }).then((c) => setShirtRequests(c ?? {})).catch(() => setShirtRequests({}));
  useEffect(() => {
    if (managesShirts) void loadShirtRequests(); else setShirtRequests({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managesShirts, data.accessToken]);
  const shirtRequestCount = Object.values(shirtRequests).reduce((a, b) => a + b, 0);
  // "Classmate Status" (was "Who's paid"; signed-in classmates only); also opens from the link bhs87.com/#/?tab=paid-list
  const [paidListOpen, setPaidListOpen] = useState(() => tabParamFromUrl() === "paid-list");
  const canSeePaidList = STUB ? !!data.sessionEmail : data.myRoster?.status === "claimed";
  // Orlando 40th (July 2027) payment details: bhs87.com/#/?tab=orlando-pay, linked from /orlando-2027
  const [orlandoPayOpen, setOrlandoPayOpen] = useState(() => tabParamFromUrl() === "orlando-pay");
  // July 2027 class planner: bhs87.com/#/?tab=july[&slot=...], linked from each yellow line on /orlando-2027
  const [julyOpen, setJulyOpen] = useState(() => tabParamFromUrl() === "july");
  const [julySlot] = useState(julySlotFromUrl);
  const [julyPlan, setJulyPlan] = useState<JulPlan | null>(null);
  const [julyNagHidden, setJulyNagHidden] = useState(() => { try { return sessionStorage.getItem("jul-pay-nag") === "1"; } catch { return false; } });
  useEffect(() => {
    if (!canSeePaidList) { setJulyPlan(null); return; }
    fetchJulPlan({ stub: STUB, accessToken: data.accessToken }).then(setJulyPlan).catch(() => setJulyPlan(null));
  }, [canSeePaidList, data.accessToken]);
  // Class Directory (2026-12-04): signed-in classmates; one-time sign-in popup, then weekly while incomplete.
  const [directoryOpen, setDirectoryOpen] = useState(() => tabParamFromUrl() === "directory");
  // Media (2026-12-15): old photos and video links, classmates only. bhs87.com/#/?tab=media
  const [mediaOpen, setMediaOpen] = useState(() => tabParamFromUrl() === "media");
  const [myInfoOpen, setMyInfoOpen] = useState(false);
  const [myInfoPrompt, setMyInfoPrompt] = useState(false);
  const [orgQuestionShowing, setOrgQuestionShowing] = useState(false);
  // Event-lead dashboard (2026-12-09): anyone leading an event; also opens from bhs87.com/#/?tab=lead
  const [leadOpen, setLeadOpen] = useState(() => tabParamFromUrl() === "lead");
  const [leadFocus, setLeadFocus] = useState<string | null>(null);
  const [leadStep, setLeadStep] = useState<number | null>(null);
  const isLead = (data.ledActivityIds?.length ?? 0) > 0;
  // Class polls (2026-12-08): header button + home card for signed-in classmates; organizers draft, approvers (database list) post.
  const [pollsOpen, setPollsOpen] = useState(() => tabParamFromUrl() === "poll" && !signInLinkFailed());
  const [pollCode, setPollCode] = useState<string | null>(pollCodeFromUrl);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [pollStart, setPollStart] = useState<"paste" | "new" | null>(null);
  const [dirPromptDue, setDirPromptDue] = useState(false);
  // Surveys marked "ask at sign-in" (2026-12-11): shown after the directory popup, when nothing else is open.
  const [duePoll, setDuePoll] = useState<DuePoll | null>(null);
  const [duePollShow, setDuePollShow] = useState(false);
  const [dirEntries, setDirEntries] = useState<Map<string, DirEntry>>(new Map());
  const [dirLinks, setDirLinks] = useState<YearbookLink[]>([]);
  const [contactEntry, setContactEntry] = useState<DirEntry | null>(null);
  // Report a classmate's passing (2026-12-11): bhs87.com/#/?tab=report-passing (About page), contact cards, In Memory.
  const [reportOpen, setReportOpen] = useState(() => tabParamFromUrl() === "report-passing");
  const [reportPrefill, setReportPrefill] = useState<ClassmatePick | null>(null);
  const [passingReviewOpen, setPassingReviewOpen] = useState(false);
  // Dinner/Dance venue + gate words (signed in): bhs87.com/#/?tab=venue (class-of-1987 FAQ), and the Dinner/Dance card.
  const [venueOpen, setVenueOpen] = useState(() => tabParamFromUrl() === "venue");
  // Their own schedule: bhs87.com/#/?tab=week
  const [weekOpen, setWeekOpen] = useState(() => tabParamFromUrl() === "week" && !signInLinkFailed());
  // Class photo (2026-12-21): bhs87.com/#/?tab=photo, and every class-photo notice. Time and place come from the database after sign-in.
  const [photoOpen, setPhotoOpen] = useState(() => tabParamFromUrl() === "photo");
  const openPhoto = useCallback(() => setPhotoOpen(true), []);
  // Event page (part 4, 2026-12-11): bhs87.com/#/?tab=event&a=<activity id>, the dashboard cards, the join reminder.
  const [eventId, setEventId] = useState<string | null>(() => (tabParamFromUrl() === "event" ? eventIdFromUrl() : null));
  const dirOpts = { stub: STUB, accessToken: data.accessToken };
  useEffect(() => {
    if (!canSeePaidList) { setPolls([]); return; }
    fetchPolls(dirOpts).then(setPolls).catch(() => setPolls([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeePaidList, data.accessToken, pollsOpen, organizerOpen]);
  // Sign-in prompts and "My prompts" buttons: open the right place (reopening the Organizers window on the right tab).
  const promptAction = (kind: string) => {
    if (kind === "missing-photos") { window.location.href = "/missing-photos"; return; }
    if (kind === "class-photos") { setReunionsLink(null); window.setTimeout(() => { setReunionsLink("r2007"); setYearbookOpen(true); }, 60); return; } // the 20th has the most faces without a name
    if (kind === "memorial") { setOrganizerOpen(false); setMemorialLink(false); window.setTimeout(() => { setMemorialLink(true); setYearbookOpen(true); }, 60); return; }
    if (kind === "poll-paste" || kind === "poll-new") { setPollStart(kind === "poll-paste" ? "paste" : "new"); setOrganizerTab("polls"); }
    else if (kind === "classmates") setOrganizerTab("classmates");
    else return;
    setOrganizerOpen(false);
    window.setTimeout(() => setOrganizerOpen(true), 60);
  };
  useEffect(() => {
    if (!canSeePaidList) { setDirPromptDue(false); return; }
    fetchDirMe(dirOpts).then((m) => setDirPromptDue(m.prompt_due)).catch(() => setDirPromptDue(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeePaidList, data.accessToken]);
  // Class photo question at sign-in (2026-12-21): asked before the directory and survey prompts.
  const [photoMine, setPhotoMine] = useState<PhotoMine | null>(null);
  const [photoLoading, setPhotoLoading] = useState(true);
  const [photoAsk, setPhotoAsk] = useState(false);
  useEffect(() => {
    if (!canSeePaidList) { setPhotoMine(null); setPhotoAsk(false); setPhotoLoading(false); return; }
    setPhotoLoading(true);
    fetchPhotoMine(dirOpts).then(setPhotoMine).catch(() => setPhotoMine(null)).finally(() => setPhotoLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeePaidList, data.accessToken]);
  const [tagReviewOpen, setTagReviewOpen] = useState(false);
  const photoCtx = useMemo(() => ({ details: photoMine?.details ?? null, open: openPhoto }), [photoMine?.details, openPhoto]);
  // No senior portrait and no photo sent yet (owner, 2026-12-22): sign-in takes them to the Missing Photos page to add one.
  // Comes right after the class photo question, before the to-do list and the directory and survey pop-ups.
  const [missingAsk, setMissingAsk] = useState(false);
  const [missingThenTodos, setMissingThenTodos] = useState(false);
  const [askTodosOnly, setAskTodosOnly] = useState(false);
  const [missingLater, setMissingLater] = useState(false);
  const myRosterId = data.myRoster?.id ?? null;
  useEffect(() => { setMissingLater(!!myRosterId && readSnoozed(myRosterId)); }, [myRosterId]);
  const needsPhoto = canSeePaidList && needsMissingPhoto(data.myRoster, data.myMissingPhoto);
  const missingDue = needsPhoto && !missingLater && !(!!myRosterId && readSnoozed(myRosterId));
  const myMissingBox = canSeePaidList && canAddMissingPhoto(data.myRoster, data.myMissingPhoto) ? data.myMissingPhoto : null;
  const closeMissingAsk = () => {
    if (myRosterId && needsPhoto) saveSnooze(myRosterId);
    setMissingLater(true); setMissingAsk(false);
    if (missingThenTodos) { setMissingThenTodos(false); setAskTodosOnly(true); setPhotoAsk(true); }
  };
  const photoQuestionFirst = photoLoading || photoAsk || photoOpen || !!(photoMine?.due && photoMine.details);
  const photoFirst = photoQuestionFirst || missingDue || missingAsk;
  const otherPopupOpen = deviceAsk || weekOpen || leadOpen || organizerOpen || julyOpen || yearbookOpen || paidListOpen || orlandoPayOpen || directoryOpen || pollsOpen || orgQuestionShowing
    || (org.status.is_organizer && (org.status.welcome_due || !!org.status.unseen?.length || org.reminder.due));
  useEffect(() => {
    if (!canSeePaidList) { setDuePoll(null); return; }
    fetchDuePoll(dirOpts).then(setDuePoll).catch(() => setDuePoll(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeePaidList, data.accessToken]);
  useEffect(() => {
    if (!duePoll || duePollShow || photoFirst || dirPromptDue || otherPopupOpen || myInfoOpen) return;
    const t = window.setTimeout(() => setDuePollShow(true), 1500);
    return () => window.clearTimeout(t);
  }, [duePoll, duePollShow, photoFirst, dirPromptDue, otherPopupOpen, myInfoOpen]);
  useEffect(() => {
    if (!dirPromptDue || photoFirst || otherPopupOpen || myInfoOpen) return;
    const t = window.setTimeout(() => { setMyInfoPrompt(true); setMyInfoOpen(true); setDirPromptDue(false); }, 1200);
    return () => window.clearTimeout(t);
  }, [dirPromptDue, photoFirst, otherPopupOpen, myInfoOpen]);
  useEffect(() => {
    if (!photoMine?.due || !photoMine.details || photoAsk || missingAsk || photoOpen || otherPopupOpen || myInfoOpen || venueOpen || reportOpen || eventId) return;
    const t = window.setTimeout(() => setPhotoAsk(true), 800);
    return () => window.clearTimeout(t);
  }, [photoMine, photoAsk, missingAsk, photoOpen, otherPopupOpen, myInfoOpen, venueOpen, reportOpen, eventId]);
  useEffect(() => {
    if (!missingDue || missingAsk || photoQuestionFirst || otherPopupOpen || myInfoOpen || venueOpen || reportOpen || mediaOpen || eventId) return;
    const t = window.setTimeout(() => setMissingAsk(true), 800);
    return () => window.clearTimeout(t);
  }, [missingDue, missingAsk, photoQuestionFirst, otherPopupOpen, myInfoOpen, venueOpen, reportOpen, mediaOpen, eventId]);
  useEffect(() => {
    if (!yearbookOpen || !canSeePaidList) return;
    Promise.all([fetchDirYearbook(dirOpts), fetchDirectory(dirOpts)]).then(([links, list]) => {
      const byId = new Map(list.map((e) => [e.roster_id, e]));
      setDirEntries(byId);
      setDirLinks(links.filter((l) => { const e = byId.get(l.roster_id); return !!(e && (e.email || e.phone)); }));
    }).catch(() => setDirLinks([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearbookOpen, canSeePaidList, data.accessToken]);
  // The short wait lets a window that is closing finish first.
  const goSignIn = () => { setTab("entry"); if (visitor) { window.setTimeout(() => setSignInOpen(true), 250); return; } setTimeout(() => document.getElementById("entry-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  // What's left for this classmate to do, listed after the class photo question. Only things the site already knows about.
  const myEntry = data.myPerson(data.sessionEmail);
  const weekCatalog = useMemo(() => buildClassEvents(data.tickets), [data.tickets]);
  const signInTodos: TodoItem[] = canSeePaidList ? [
    // Not right after they said "Not now" on the page itself.
    ...(needsPhoto && !askTodosOnly ? [{ key: "missing-photo", label: "Add your photo to the Missing Photos page", detail: "You don't have a portrait in the yearbook.", onGo: () => setMissingAsk(true) }] : []),
    ...(data.myEntryReady && !(data.isAdmin && !data.isTestAccount) && !myEntry ? [{ key: "planner", label: "Fill in your week in Panama", detail: "Your dates, the events you want, and when you're free. About two minutes.", onGo: goSignIn }] : []),
    ...(myEntry && effectiveYacht(myEntry) === "planning" ? [{ key: "dinner", label: "Pay for the January Dinner/Dance", detail: "Already paid? Mark it in your plan.", onGo: goSignIn }] : []),
    ...(myEntry && !effectiveYacht(myEntry) ? [{ key: "dinner", label: "Tell us if you're coming to the January Dinner/Dance", onGo: goSignIn }] : []),
    ...(dirPromptDue ? [{ key: "directory", label: "Check your Class Directory details", detail: "So classmates can reach you.", onGo: () => { setMyInfoPrompt(true); setMyInfoOpen(true); } }] : []),
    ...polls.filter((p) => p.status === "live" && !p.answered).map((p) => ({ key: `poll-${p.code}`, label: `Answer: ${p.title}`, onGo: () => { setPollCode(p.code); setPollsOpen(true); } })),
    ...(needsPayReminder(julyPlan) ? [{ key: "july", label: "Pay for July's Class Special Night in Orlando", detail: "Separate from January's payment. Already paid? Mark it in your July plan.", onGo: () => setJulyOpen(true) }] : []),
    { key: "class-photos", label: "Help us name the faces in our past class photos", detail: "Start with the 20th Reunion, then try the other years.", onGo: () => promptAction("class-photos") },
    // Last and most important (owner, 2026-12-21).
    { key: "memorial", label: "Share a few words for the classmates we've lost", detail: "Visit their In Memory pages. A sentence or two means a lot.", onGo: () => promptAction("memorial") },
  ] : [];

  // Log one anonymous page-visit per browser per day (Maintenance-mode traffic
  // indicator only) — never during stubbed/local QA runs.
  useEffect(() => {
    if (!STUB) logVisit();
  }, []);

  return (
    <PhotoShootProvider value={photoCtx}>
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}reunion-logo.jpg`} alt="CZR BHS87 Reunion" className="h-10 w-10 rounded-full object-cover" />
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="cursor-help" data-testid="header-title-tooltip-trigger">
                  <p className="text-sm font-semibold leading-tight">CZR BHS87 Reunion</p>
                  <p className="text-xs text-muted-foreground">Jan 17 – 24, 2027</p>
                </div>
              </TooltipTrigger>
              <TooltipContent className="max-w-[240px] text-xs">
                {data.sessionEmail
                  ? `$30 for t-shirts and Dinner Ticket $50/$40-plus-one (January, Panama; memo "January"), Zelle ${ZELLE_PHONE}, and mailing address provided via text. Orlando in July is a separate payment ($40/$30 guest).`
                  : "$30 for t-shirts and Dinner Ticket $50/$40-plus-one (January, Panama). Orlando in July is a separate payment ($40/$30 guest). Sign in to see how to pay."}
              </TooltipContent>
            </Tooltip>
            <div className="flex items-center gap-1.5 border-l pl-2.5" data-testid="header-partner-logos">
              <a
                href="https://canalzonereunion.com/"
                target="_blank"
                rel="noopener noreferrer"
                title="Canal Zone Reunion site"
                data-testid="link-czr-logo"
                className="block h-8 w-8 overflow-hidden rounded-md bg-background ring-1 ring-border transition-transform hover:scale-105"
              >
                <img src={`${import.meta.env.BASE_URL}czr-logo.jpg`} alt="Canal Zone Reunion" className="h-full w-full object-cover" />
              </a>
              <a
                href="https://www.mieventos.com/event-multiple-detail/czr-2027"
                target="_blank"
                rel="noopener noreferrer"
                title="MiEvento tickets"
                data-testid="link-mievento-logo"
                className="block h-8 w-8 overflow-hidden rounded-md bg-white ring-1 ring-border transition-transform hover:scale-105"
              >
                <img src={`${import.meta.env.BASE_URL}mievento-logo.jpg`} alt="MiEvento" className="h-full w-full object-contain p-1" />
              </a>
              <a
                href="https://pancanalsociety.org/reunion/"
                target="_blank"
                rel="noopener noreferrer"
                title="Panama Canal Society reunion site"
                data-testid="link-pcs-logo"
                className="block h-8 w-8 overflow-hidden rounded-md bg-background ring-1 ring-border transition-transform hover:scale-105"
              >
                <img src={`${import.meta.env.BASE_URL}pcs-logo.png`} alt="Panama Canal Society" className="h-full w-full object-contain" />
              </a>
              <button
                type="button"
                onClick={() => setYearbookOpen(true)}
                title="Flip through the Yearbook"
                data-testid="button-yearbook-logo"
                className="block h-8 w-8 overflow-hidden rounded-md bg-background ring-1 ring-border transition-transform hover:scale-105"
              >
                <img src={`${import.meta.env.BASE_URL}yearbook-logo.jpg`} alt="Yearbook" className="h-full w-full object-cover" />
              </button>
            </div>
          </div>
          {/* Wraps on phones (owner, 2026-12-11): a too-wide row made phones zoom out, which pushed pop-ups off-centre. */}
          <nav className="flex max-w-full flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 border-amber-400" onClick={() => setJulyOpen(true)} data-testid="nav-july">
              Plan July
            </Button>
            {myEntry && (
              <Button variant="outline" size="sm" className="gap-1.5 border-primary" onClick={() => setWeekOpen(true)} data-testid="nav-week">My week</Button>
            )}
            {canSeePaidList && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setDirectoryOpen(true)} data-testid="nav-directory">Directory</Button>
            )}
            {canSeePaidList && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setMediaOpen(true)} data-testid="nav-media">Media</Button>
            )}
            {canSeePaidList && polls.length > 0 && (
              <Button variant="outline" size="sm" className="relative gap-1.5" onClick={() => { setPollCode(null); setPollsOpen(true); }} data-testid="nav-polls">
                Polls
                {polls.some((p) => p.status === "live" && !p.answered) && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500" aria-label="New poll" />}
              </Button>
            )}
            {canSeePaidList && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPaidListOpen(true)} data-testid="nav-paid-list">
                <ClipboardCheck className="h-4 w-4" /> Classmate Status
              </Button>
            )}
            {isLead && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setLeadFocus(null); setLeadOpen(true); }} data-testid="nav-lead">
                <Crown className="h-4 w-4" /> My event{(data.ledActivityIds?.length ?? 0) > 1 ? "s" : ""}
              </Button>
            )}
            {(org.status.is_organizer || tshirts.reunions.length > 0) && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setOrganizerTab(undefined); setOrganizerOpen(true); }} data-testid="nav-organizers">
                <ShieldCheck className="h-4 w-4" /> Organizers{shirtRequestCount > 0 && <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-semibold text-amber-950" title="T-shirt requests waiting" data-testid="badge-shirt-requests">{shirtRequestCount}</span>}
              </Button>
            )}
            {visitor ? (
              <SignInHere open={signInOpen} onOpenChange={setSignInOpen} roster={data.roster} onSendSignInLink={data.sendSignInLink} linkError={data.linkError} />
            ) : (
              <>
                <Button variant={tab === "entry" ? "default" : "ghost"} size="sm" onClick={() => setTab("entry")} data-testid="nav-entry">
                  My availability
                </Button>
                <Button variant={tab === "dashboard" ? "default" : "ghost"} size="sm" onClick={() => setTab("dashboard")} data-testid="nav-dashboard">
                  Group dashboard
                </Button>
              </>
            )}
            {tab === "dashboard" && showPills && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCurtainOpen(true)} data-testid="button-curtain-header">
                    <Filter className="h-4 w-4" /> Filter
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="max-w-[220px] text-xs">
                  Filter by interest anytime — use Filter button or hover the left edge of the screen.
                </TooltipContent>
              </Tooltip>
            )}
            <SettingsPopover
              showPills={showPills}
              onShowPillsChange={setShowPills}
              unlocked={unlocked}
              onUnlockedChange={setUnlocked}
              thresholds={data.appSettings}
              onThresholdsChange={data.updateAppSettings}
              isAdmin={data.isAdmin}
              isTestAccount={data.isTestAccount}
              sessionEmail={data.sessionEmail}
              onSendSignInLink={data.sendSignInLink}
              onSignOut={data.signOut}
              onFetchMemberDirectory={data.fetchMemberDirectory}
              onSetMemberHidden={data.setMemberHidden}
              onTestSignIn={data.signInTestAccount}
              ticketHealth={data.ticketHealth}
              ticketRun={data.ticketRun}
            />
            <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={toggle} data-testid="button-dark-mode">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </nav>
        </div>
      </header>

      {data.isTestAccount && (
        <div className="border-b border-dashed bg-muted/60 px-4 py-2 text-center text-xs text-muted-foreground" data-testid="banner-test-account">
          Test account — your entries are private and left out of everyone else's results.{" "}
          <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={data.signOut} data-testid="button-banner-test-sign-out">
            Sign out
          </button>
        </div>
      )}

      {tab === "dashboard" && (
        <RollCallBar
          accessToken={data.accessToken}
          people={data.people}
          isDemo={data.isDemo}
          sessionEmail={data.sessionEmail}
          myPerson={data.myPerson(data.sessionEmail)}
          onSendSignInLink={data.sendSignInLink}
          onConfirmYachtPaid={(paid) => data.updateMyPerson({ yacht_paid: paid })}
          onSaveMieventoTicketStatus={(status) => data.updateMyPerson({ mievento_ticket_status: status })}
          variant="header"
          showVolunteerNames={unlocked}
          activities={data.activities}
          clusterLeads={data.clusterLeads}
          onSignIn={goSignIn}
        />
      )}

      <main className={cn("mx-auto max-w-5xl px-4 py-8", tab === "entry" && data.tickets.length > 0 && "pb-24 lg:pb-8")}>
        {tab === "entry" ? (
          <>
            {/* Hero row: the side frame is pinned to the hero's height (list scrolls inside it),
                so the sign-in / availability form always starts right below the button. */}
            <div className={cn("mb-8", data.tickets.length > 0 && "lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8")}>
            <div className={cn("relative flex flex-col items-center gap-3 text-center", data.tickets.length > 0 && "lg:min-h-[480px] lg:justify-center")}>
              {/* Small weather icon in the top-left corner of the splash. */}
              <WeatherCorner rows={data.weather} className="absolute left-0 top-0" />
              <img src={`${import.meta.env.BASE_URL}reunion-logo.jpg`} alt="CZR BHS87 Reunion" className="h-20 w-20 rounded-full object-cover shadow-md" />
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground" data-testid="text-hero-kicker">Balboa High School &middot; Class of 1987 &middot; 40th Reunion</p>
              <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">CZR BHS87</h1>
              <p className="font-serif text-lg italic text-muted-foreground">The Meetup &amp; Planning Organizer</p>
              <p className="rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium" data-testid="text-hero-planner-scope">
                This planner is for our week in Panama &middot; CZR, January 17&ndash;24, 2027
              </p>
              <p className="max-w-xl text-muted-foreground">
                Tell the group when you're around and what you're up for
                &mdash; we'll find the times that work for the most of us.
              </p>
              {!(data.isAdmin && !data.isTestAccount) && (
                <>
                  <Button
                    size="lg"
                    className="mt-2 rounded-full px-8"
                    onClick={goSignIn}
                    data-testid="button-mark-availability"
                  >
                    Find my name &amp; plan my week
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Takes about two minutes &middot;{" "}
                    <a href="/about" className="underline underline-offset-2 hover:text-foreground" data-testid="link-why-sign-up">Why sign up?</a>
                  </p>
                </>
              )}
              <PhotoShootNotice full className="mt-3 max-w-xl" testId="photo-notice-home" />
              <a
                href="/orlando-2027"
                className="mt-3 flex items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left shadow-sm transition-colors hover:bg-muted/60"
                data-testid="link-orlando-teaser"
              >
                <img src={`${import.meta.env.BASE_URL}pcs-logo.png`} alt="" className="h-12 w-12 shrink-0 rounded-full object-contain" />
                <img src={`${import.meta.env.BASE_URL}orlando-2027-flyer-thumb.jpg`} alt="BHS Class of 1987 40th Reunion flyer, Orlando" width={40} height={60} className="h-[60px] w-10 shrink-0 rounded-sm object-cover shadow-sm ring-1 ring-border" data-testid="img-orlando-flyer-thumb" />
                <span className="text-sm">
                  <span className="block font-semibold">Next: our 40th in Orlando</span>
                  <span className="block text-xs text-muted-foreground">July 14&ndash;18, 2027 &middot; Panama Canal Society reunion &middot; See the schedule &rarr;</span>
                </span>
              </a>
              {canSeePaidList && <PollHomeCard polls={polls} onOpen={(c) => { setPollCode(c); setPollsOpen(true); }} />}
            </div>
            {data.tickets.length > 0 && (
              <aside className="hidden lg:relative lg:block" data-testid="aside-ticket-watch">
                <div className="lg:absolute lg:inset-0">
                  <TicketWatchCard tickets={data.tickets} run={data.ticketRun} fitHeight />
                </div>
              </aside>
            )}
            </div>
            <TicketWatchMobile
              autoOpen={!yearbookOpen && !arrivedViaDirectLink && !signInOpen}
              tickets={data.tickets}
              run={data.ticketRun}
              onRegister={data.isAdmin && !data.isTestAccount ? undefined : goSignIn}
            />
            <div id="entry-form" className="scroll-mt-20" />
            {visitor ? null : data.isAdmin && !data.isTestAccount ? (
              <>
              <div className="mx-auto max-w-xl rounded-lg border border-dashed bg-muted/40 p-5 text-center" data-testid="notice-admin-no-entry">
                <p className="font-semibold">You're signed in with an admin account</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Admin accounts don't take part in availability, so there's no entry form here and
                  nothing you do as admin is counted in the group results.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button size="sm" onClick={() => setTab("dashboard")} data-testid="button-admin-go-dashboard">Go to Group Dashboard</Button>
                  <Button size="sm" variant="outline" onClick={data.signOut} data-testid="button-admin-sign-out">Sign out of admin</Button>
                </div>
              </div>
              <AdminMissingPhotos roster={data.roster} fetchAll={data.fetchAdminMissingPhotos} onAdd={data.adminAddMissingPhoto} onReview={data.adminReviewMissingPhoto} />
              </>
            ) : data.sessionEmail && !data.myEntryReady ? (
              // Signed in, but their own entry hasn't arrived yet (or couldn't be fetched).
              // Never show a blank "new person" form here: it looked like their data was gone.
              <div className="mx-auto max-w-xl rounded-lg border bg-muted/40 p-5 text-center" data-testid="notice-entry-loading">
                {data.myEntryFailed && !data.loading ? (
                  <>
                    <p className="font-semibold">We couldn't load your saved entry just now</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Nothing is lost: your entry is safe. This is usually a brief connection hiccup.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => void data.refresh()} data-testid="button-entry-retry">Try again</Button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Loading your entry…</p>
                )}
              </div>
            ) : (
            <EntryForm
              onVenue={() => setVenueOpen(true)}
              photoAnswer={photoMine?.answer ?? null}
              onPhotoAnswer={data.accessToken && canSeePaidList ? async (answer) => {
                await savePhotoAnswer(dirOpts, answer);
                setPhotoMine((m) => m && ({ ...m, answer, due: false }));
              } : undefined}
              // Remount when the signed-in person or their entry changes, so the form starts from their saved answers.
              key={`${data.sessionEmail ?? "guest"}:${data.myPerson(data.sessionEmail)?.id ?? "new"}`}
              initial={data.myPerson(data.sessionEmail)}
              activities={data.activities}
              eventPlans={data.eventPlans}
              tickets={data.tickets}
              onSave={async (person) => {
                await data.savePerson(person);
                setMyIdentity({ name: person.name, email: person.email ?? "" });
              }}
              onSuggestActivity={data.suggestActivity}
              onGoToDashboard={() => setTab("dashboard")}
              people={data.people}
              isDemo={data.isDemo}
              sessionEmail={data.sessionEmail}
              onSendSignInLink={data.sendSignInLink}
              onConfirmYachtPaid={(paid) => data.updateMyPerson({ yacht_paid: paid })}
              onSaveMieventoIntents={(intents) => data.updateMyPerson({ mievento_intents: intents })}
              onSaveMieventoTicketStatus={(status) => data.updateMyPerson({ mievento_ticket_status: status })}
              myIdentity={myIdentity}
              onSignOut={data.signOut}
              linkError={data.linkError}
              onCheckEmailTaken={data.entryEmailTaken}
              roster={data.roster}
              myRoster={data.myRoster}
              claimError={data.claimError}
              onConfirmYearbook={data.confirmMyYearbook}
              myMissingPhoto={data.myMissingPhoto}
              onUploadMissingPhoto={data.uploadMyMissingPhoto}
            />
            )}
            {!(data.isAdmin && !data.isTestAccount) && <WhyJoin />}
            {/* Visitors can still look, but only after reading down the page (owner, 2026-12-22). */}
            {visitor && (
              <section className="mt-8" data-testid="section-dashboard-peek">
                <div className="text-center">
                  <button type="button" aria-expanded={peek} aria-controls="dashboard-peek" onClick={() => setPeek((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-2" data-testid="link-dashboard-peek">
                    {peek ? "Hide the Group Dashboard" : "Curious what the class is planning? See the Group Dashboard"}
                    <ChevronDown className={cn("h-4 w-4 transition-transform", peek && "rotate-180")} aria-hidden="true" />
                  </button>
                </div>
                {peek && (
                  <div id="dashboard-peek" className="mt-6">
                    <Dashboard
                      people={data.people}
                      activities={data.activities}
                      clusterResources={data.clusterResources}
                      clusterLeads={data.clusterLeads}
                      eventPlans={data.eventPlans}
                      isDemo={data.isDemo}
                      sessionEmail={null}
                      myPerson={null}
                      myIdentity={null}
                      showPills={false}
                      unlocked={false}
                      curtainOpen={false}
                      onCurtainOpenChange={() => {}}
                      thresholds={data.appSettings}
                      onSuggestResource={data.suggestResource}
                      onVolunteerLead={data.volunteerLead}
                      onSaveEventPlan={data.saveEventPlan}
                      onBackToAvailability={goSignIn}
                      onSignIn={goSignIn}
                    />
                  </div>
                )}
              </section>
            )}
          </>
        ) : (
          <Dashboard
            people={data.people}
            activities={data.activities}
            clusterResources={data.clusterResources}
            clusterLeads={data.clusterLeads}
            eventPlans={data.eventPlans}
            isDemo={data.isDemo}
            sessionEmail={data.sessionEmail}
            myPerson={data.myPerson(data.sessionEmail)}
            myIdentity={myIdentity}
            showPills={showPills}
            unlocked={unlocked}
            curtainOpen={curtainOpen}
            onCurtainOpenChange={setCurtainOpen}
            thresholds={data.appSettings}
            isAdmin={data.isAdmin}
            ledActivityIds={data.ledActivityIds}
            onSaveChatLink={data.saveChatLink}
            onOpenEvent={(STUB ? !!data.sessionEmail : !!data.accessToken) ? (id) => setEventId(id) : undefined}
            onFetchMemberDirectory={data.fetchMemberDirectory}
            phones={phones ?? (codeOk ? codePhones?.phones : null) ?? null}
            isClassmate={canSeePaidList}
            phoneCodeBox={codeOk ? <PhoneCodeBox until={codePhones?.until ?? null} onSubmit={loadByCode} onForget={() => { savePhoneCode(null); setCodePhones(null); }} /> : unlocked && !data.isAdmin && !org.status.is_organizer
              ? <p className="mb-3 text-xs text-muted-foreground">To see WhatsApp numbers, use Admin sign-in in Maintenance settings.</p> : null}
            onSuggestResource={data.suggestResource}
            onVolunteerLead={data.volunteerLead}
            onSaveEventPlan={data.saveEventPlan}
            onBackToAvailability={() => setTab("entry")}
            onSignIn={goSignIn}
          />
        )}
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        CZR &middot; BHS 87 Reunion &middot; Balboa High School Class of 1987, Canal Zone &middot; Jan 9 &ndash; 30, 2027 &middot; Mark once, meet more.
        {" "}&middot;{" "}
        <a href="/about" className="underline underline-offset-2 hover:text-foreground" data-testid="link-footer-about">About &amp; FAQ</a>
        {" "}&middot;{" "}
        <a href="/class-of-1987" className="underline underline-offset-2 hover:text-foreground" data-testid="link-footer-class">Class of 1987</a>
        {" "}&middot;{" "}
        <a href="/share" className="underline underline-offset-2 hover:text-foreground" data-testid="link-footer-share">Spread the word</a>
        {" "}&middot;{" "}
        <a href="/orlando-2027" className="underline underline-offset-2 hover:text-foreground" data-testid="link-footer-orlando">Orlando, July 2027</a>
      </footer>

      <OrlandoPayDialog
        open={orlandoPayOpen}
        onOpenChange={setOrlandoPayOpen}
        stub={STUB}
        accessToken={data.accessToken}
        canView={canSeePaidList}
        onSignIn={() => { setOrlandoPayOpen(false); goSignIn(); }}
      />
      <JulyPlannerDialog
        open={julyOpen}
        onOpenChange={setJulyOpen}
        stub={STUB}
        accessToken={data.accessToken}
        canEdit={canSeePaidList}
        focusSlot={julySlot}
        onSignIn={() => { setJulyOpen(false); goSignIn(); }}
        onHowToPay={() => setOrlandoPayOpen(true)}
        onSaved={setJulyPlan}
      />
      {needsPayReminder(julyPlan) && !julyNagHidden && !julyOpen && !photoFirst && (
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg dark:bg-amber-950/80 dark:text-amber-50" data-testid="july-pay-reminder">
          <p className="font-semibold">Orlando Class Special Night &middot; Fri, Jul 16</p>
          <p>Don&rsquo;t forget: ${julyPlan ? dinnerTotal(julyPlan.guests) : 40} to {treasurerName(julyPlan)} ($40 per classmate, $30 per guest; separate from January&rsquo;s payment, memo &ldquo;July&rdquo;). Already sent it? Tap &ldquo;I&rsquo;ve paid&rdquo;.</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" className="h-7 text-xs" onClick={() => setJulyOpen(true)} data-testid="july-reminder-open">Update my July plan</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setJulyNagHidden(true); try { sessionStorage.setItem("jul-pay-nag", "1"); } catch { /* ignore */ } }}>Later</Button>
          </div>
        </div>
      )}
      <PaidListDialog open={paidListOpen} onOpenChange={setPaidListOpen} stub={STUB} accessToken={data.accessToken} canView={canSeePaidList} isOrganizer={org.status.is_organizer || managesShirts} />
      <MediaDialog open={mediaOpen} onOpenChange={setMediaOpen} opts={dirOpts} canView={canSeePaidList} onSignIn={() => { setMediaOpen(false); goSignIn(); }} />
      <DirectoryDialog open={directoryOpen} onOpenChange={setDirectoryOpen} opts={dirOpts} canView={canSeePaidList} canMessage={canSeePaidList && (org.status.is_organizer || isLead)}
        onSignIn={() => { setDirectoryOpen(false); goSignIn(); }} onEditMine={() => { setMyInfoPrompt(false); setMyInfoOpen(true); }} />
      <MyInfoDialog open={myInfoOpen} onOpenChange={setMyInfoOpen} opts={dirOpts} asPrompt={myInfoPrompt} />
      <ContactCardDialog entry={contactEntry} onOpenChange={(v) => { if (!v) setContactEntry(null); }}
        onReportPassing={(e) => { setContactEntry(null); setReportPrefill({ roster_id: e.roster_id, yearbook_name: e.yearbook_name, name: e.name, page: null, already_rip: false }); setReportOpen(true); }} />
      <ReportPassingDialog open={reportOpen} onOpenChange={(v) => { setReportOpen(v); if (!v) setReportPrefill(null); }} opts={dirOpts}
        signedIn={STUB ? !!data.sessionEmail : !!data.accessToken} prefill={reportPrefill} onSignIn={goSignIn} />
      <EventPageDialog open={!!eventId} onOpenChange={(v) => { if (!v) setEventId(null); }} opts={dirOpts} activityId={eventId} activities={data.activities}
        onOpenLead={() => { setLeadFocus(eventId); setLeadOpen(true); }} />
      <EventJoinPrompt opts={dirOpts} activities={data.activities} onOpen={(id) => setEventId(id)}
        enabled={!STUB && !!data.accessToken && !otherPopupOpen && !myInfoOpen && !reportOpen && !eventId && !venueOpen && !photoFirst} />
      <LeadNudgeNotice opts={dirOpts} enabled={!STUB && org.status.is_organizer && !otherPopupOpen && !myInfoOpen && !eventId}
        onReview={() => { setOrganizerTab("leads"); setOrganizerOpen(true); }} />
      <PhotoShootAsk open={photoAsk} opts={dirOpts} onDetails={() => { setPhotoAsk(false); setPhotoOpen(true); }}
        todos={signInTodos}
        startAtTodos={askTodosOnly}
        beforeTodos={missingDue ? () => { setPhotoAsk(false); setMissingThenTodos(true); setMissingAsk(true); } : undefined}
        onAnswered={(answer) => setPhotoMine((m) => m && ({ ...m, answer: answer ?? m.answer, due: false }))}
        // They've just seen the to-do list: don't follow it with the directory and survey pop-ups for the same things.
        onClose={(sawTodos) => { setPhotoAsk(false); setAskTodosOnly(false); if (sawTodos) { setDirPromptDue(false); setDuePoll(null); setJulyNagHidden(true); } }} />
      <MissingPhotosDialog open={missingAsk} onOpenChange={(v) => { if (!v) closeMissingAsk(); }} fetchPhotos={data.fetchMissingPhotos} showWatermarks={false}
        mine={myMissingBox} onUploadMine={data.uploadMyMissingPhoto} atSignIn />
      <PhotoShootOrgNotice opts={dirOpts} enabled={!STUB && !!org.status.top_level && !otherPopupOpen && !myInfoOpen && !photoFirst && !dirPromptDue && !duePollShow}
        onReview={() => { setOrganizerTab("leads"); setOrganizerOpen(true); }} />
      <PhotoShootDialog open={photoOpen} onOpenChange={setPhotoOpen} opts={dirOpts} signedIn={STUB ? !!data.sessionEmail : !!data.accessToken} onSignIn={goSignIn} />
      <MyWeekDialog open={weekOpen && !deviceAsk} onOpenChange={setWeekOpen} person={myEntry} catalog={weekCatalog} activities={data.activities} eventPlans={data.eventPlans}
        photo={photoMine?.details ?? null} signedIn={STUB ? true : !!data.sessionEmail} loading={!data.myEntryReady} onSignIn={() => { setWeekOpen(false); goSignIn(); }} onPlan={() => { setWeekOpen(false); goSignIn(); }} />
      <VenueDialog open={venueOpen} onOpenChange={setVenueOpen} opts={dirOpts} signedIn={STUB ? !!data.sessionEmail : !!data.accessToken} onSignIn={goSignIn} />
      <PhotoTagReviewDialog open={tagReviewOpen} onOpenChange={setTagReviewOpen} opts={dirOpts} />
      <PhotoTagReviewNotice opts={dirOpts} enabled={!STUB && org.status.is_organizer && !otherPopupOpen && !myInfoOpen && !photoFirst && !dirPromptDue && !duePollShow && !tagReviewOpen} onReview={() => setTagReviewOpen(true)} />
      <PassingReviewDialog open={passingReviewOpen} onOpenChange={setPassingReviewOpen} opts={dirOpts} onChanged={() => setYearbookReload((n) => n + 1)} />
      <PassingReportNotice opts={dirOpts} enabled={!STUB && org.status.is_organizer && !otherPopupOpen && !myInfoOpen && !reportOpen && !passingReviewOpen}
        onReview={() => setPassingReviewOpen(true)} />
      <PassingOutcomeNotice opts={dirOpts} enabled={!STUB && !!data.accessToken && !otherPopupOpen && !myInfoOpen && !reportOpen}
        onOpen={() => setReportOpen(true)} />
      <OrganizerQuestions
        onActive={setOrgQuestionShowing}
        accessToken={data.accessToken}
        // wait until the welcome, "since your last visit" and attendance notices are closed
        enabled={!STUB && !deviceAsk && org.status.is_organizer && !org.status.welcome_due && !(org.status.unseen?.length) && !org.reminder.due && !organizerOpen && !julyOpen && !yearbookOpen}
        onAction={promptAction}
      />
      <LeadSignInNudge opts={dirOpts} activities={data.activities}
        enabled={!STUB && isLead && !otherPopupOpen && !myInfoOpen && !photoFirst}
        onOpen={(id, step) => { setLeadFocus(id); setLeadStep(step ?? null); setLeadOpen(true); }} onSaved={() => void data.refresh()} />
      <LeadDashboard open={leadOpen} onOpenChange={(v) => { setLeadOpen(v); if (!v) setLeadStep(null); }} startStep={leadStep} opts={dirOpts} activities={data.activities} focus={leadFocus} onChanged={() => void data.refresh()} />
      <DeviceAsk open={deviceAsk} email={data.sessionEmail} opts={dirOpts} onDone={() => setDeviceDone(data.sessionEmail)} />
      {!deviceAsk && <OrganizerNotices org={org} onReviewAttendance={() => { setOrganizerTab("attendance"); setOrganizerOpen(true); }} />}
      <PollsDialog open={pollsOpen && !deviceAsk} signedIn={!!data.sessionEmail} loading={data.loading} onOpenChange={setPollsOpen} opts={dirOpts} canView={canSeePaidList} focusCode={pollCode} onLoaded={setPolls}
        onSignIn={() => { setPollsOpen(false); goSignIn(); }} />
      <PollSigninPrompt due={duePollShow ? duePoll : null} opts={dirOpts} onClose={() => { setDuePollShow(false); setDuePoll(null); }}
        onTake={(c) => { setPollCode(c); setPollsOpen(true); }} />
      <PollApprovalNotice opts={dirOpts} enabled={!STUB && org.status.is_organizer && !otherPopupOpen && !myInfoOpen}
        onReview={() => { setOrganizerTab("polls"); setOrganizerOpen(true); }} />
      <ShirtRequestsNotice count={shirtRequestCount} enabled={managesShirts && !otherPopupOpen && !myInfoOpen}
        onReview={() => { const first = tshirts.reunions.find((r) => shirtRequests[r.code]); if (first) { setOrganizerTab(`tshirts-${first.code}`); setOrganizerOpen(true); } }} />
      <OrganizerPanel shirtRequests={shirtRequests} onShirtRequestDecided={() => void loadShirtRequests()} org={org} tshirts={tshirts} accessToken={data.accessToken} stub={STUB} activities={data.activities} initialTab={organizerTab} open={organizerOpen}
        pollStart={pollStart} onPollStartUsed={() => setPollStart(null)} onPromptAction={promptAction} onOpenChange={(v) => { setOrganizerOpen(v); if (!v) setYearbookReload((n) => n + 1); }} />
      <YearbookViewer open={yearbookOpen} onOpenChange={setYearbookOpen} fetchOverlays={data.fetchYearbookOverlays} fetchReunionPeople={data.fetchReunionPeople} initialReunionPage={reunionsLink} fetchMissingPhotos={data.fetchMissingPhotos} myMissingPhoto={myMissingBox} onUploadMissingPhoto={data.uploadMyMissingPhoto} searchYearbook={data.searchYearbook} initialMissingOpen={missingPhotosLink} reloadKey={yearbookReload}
        memorialOpts={dirOpts} initialMemorialOpen={memorialLink} initialMemorialKey={memorialLink ? memorialPersonFromUrl() : null}
        contacts={canSeePaidList ? dirLinks : undefined} onContact={canSeePaidList ? (id) => setContactEntry(dirEntries.get(id) ?? null) : undefined} />
    </div>
    </PhotoShootProvider>
  );
}
