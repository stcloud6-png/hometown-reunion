/**
 * Class polls (2026-12-08). Organizers draft; organizers with release authority (listed only in the database) approve.
 * Signed-in classmates vote and see totals; organizers also see who answered what.
 * Data: private.polls / poll_questions / poll_answers via poll_* and org_poll_* functions. No names in site code.
 */
import { supabaseRpc } from "@/lib/reunion";

export type PollKind = "single" | "multi" | "text" | "number" | "year" | "month" | "yesno";
export type AwardRule = "most" | "fewest" | "latest" | "earliest" | "yes" | "judge";
export interface Award { label: string; rule: AwardRule }
export interface PollAnswerValue { choices: number[]; text: string | null; number?: number | null; month?: string | null }
export type PollStatus = "draft" | "pending" | "live" | "closed" | "declined";
export interface PollQuestion {
  id: string; prompt: string; kind: PollKind; options: string[]; counts: number[]; responses: number | null;
  detail_label?: string | null; awards?: Award[];
  mine: PollAnswerValue | null;
  answers?: (PollAnswerValue & { name: string })[] | null;
}
export interface Poll {
  id: string; code: string; title: string; intro: string | null; status: PollStatus; show_on_site: boolean;
  closes_at: string | null; created_at: string; created_by: string; respondents: number; answered: boolean; questions: PollQuestion[];
  results_private?: boolean; ask_at_signin?: boolean;
  org?: {
    raw_status: PollStatus; source_text: string | null; decline_note: string | null; submitted_at: string | null;
    approved_by: string | null; approved_at: string | null; mine: boolean;
    can_edit: boolean; can_release: boolean; can_close: boolean; can_delete: boolean; can_settings?: boolean;
  } | null;
}
export interface OrgPolls { is_approver: boolean; approvers: string[]; pending: number; polls: Poll[] }
export interface DraftQuestion { prompt: string; kind: PollKind; options: string[]; detail_label?: string | null; awards?: Award[] }
export interface PollDraft { title: string; intro: string; questions: DraftQuestion[] }
export interface PublicPoll { code: string; title: string; intro: string | null; status: PollStatus; closes_at: string | null }

export const STATUS_LABEL: Record<PollStatus, string> = {
  draft: "Draft", pending: "Waiting for approval", live: "Live", closed: "Closed", declined: "Sent back",
};
export const KIND_LABEL: Record<PollKind, string> = {
  single: "Pick one", multi: "Pick any", text: "Write-in", number: "Number", year: "Year", month: "Month and year", yesno: "Yes / no",
};
export const RULE_LABEL: Record<AwardRule, string> = {
  most: "Highest number wins", fewest: "Lowest number wins", latest: "Most recent wins", earliest: "Earliest wins", yes: "Everyone who says yes", judge: "Organizers decide",
};
/** Question types whose answers are choices (they need a list of options in the builder). */
export const hasChoices = (k: PollKind) => k === "single" || k === "multi";

// ---------------------------------------------------------------- paste parser
const QNUM = /^\s*(?:q(?:uestion)?\s*)?\d{1,2}\s*[.):-]\s+(.*)$/i;
const OPT = /^\s*(?:[a-l]\s*[.)]|\(\s*[a-l]\s*\)|[-*•○◦□☐▪]|\[\s*\]|\(\s*\)|o\s)\s*(.+)$/i;
const MULTI_HINT = /\((?:select|check|choose|pick|mark)\s+(?:all|any|as many)[^)]*\)|\b(?:select|check|choose|pick|mark) all that apply\b/i;
const TEXT_HINT = /\((?:write[- ]?in|comments?|open|free text|your answer)\)\s*$/i;

function cleanPrompt(s: string): string {
  return s.replace(MULTI_HINT, "").replace(TEXT_HINT, "").replace(/\s+/g, " ").trim();
}

/** "Will you come? Yes / No / Maybe" -> prompt + inline choices. */
function splitInline(line: string): { prompt: string; options: string[] } | null {
  const i = line.indexOf("?");
  if (i < 0 || i === line.length - 1) return null;
  const rest = line.slice(i + 1).trim();
  const parts = rest.split(/\s*(?:\/|\||,|\bor\b)\s*/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || parts.some((p) => p.length > 60)) return null;
  return { prompt: line.slice(0, i + 1).trim(), options: parts };
}

/**
 * Turns a pasted survey (from an email, Word or Google Forms) into an editable poll draft.
 * - Numbered lines ("1.", "Q2)") or lines ending in "?" start a question.
 * - Lettered / bulleted lines, or plain lines right under a question, are its choices.
 * - "(check all that apply)" makes it pick-any; no choices makes it a write-in.
 * - Text before the first question: first line = title, the rest = intro.
 */
export function parseSurvey(raw: string): PollDraft {
  const lines = raw.replace(/\r/g, "").split("\n").map((l) => l.replace(/\t/g, " ").trimEnd());
  const pre: string[] = [];
  const qs: (DraftQuestion & { hint: boolean })[] = [];
  let cur: (DraftQuestion & { hint: boolean }) | null = null;
  const start = (text: string) => {
    const inline = splitInline(text);
    const multi = MULTI_HINT.test(text);
    const isText = TEXT_HINT.test(text);
    cur = { prompt: cleanPrompt(inline?.prompt ?? text), kind: isText ? "text" : multi ? "multi" : "single", options: inline?.options ?? [], hint: multi || isText };
    qs.push(cur);
  };
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const num = t.match(QNUM);
    const opt = t.match(OPT);
    if (num) { start(num[1]); continue; }
    if (cur && opt) { (cur as DraftQuestion).options.push(opt[1].trim()); continue; }
    if (t.endsWith("?") || splitInline(t) || (!cur && TEXT_HINT.test(t))) { start(t); continue; }
    if (cur) {
      const c = cur as DraftQuestion & { hint: boolean };
      if (c.kind !== "text" && t.length <= 120) c.options.push(t.replace(/^[-*]\s*/, ""));
      else c.prompt = `${c.prompt} ${t}`.slice(0, 300);
      continue;
    }
    pre.push(t);
  }
  const questions: DraftQuestion[] = qs.map(({ hint: _h, ...q }) => {
    const options = Array.from(new Set(q.options.map((o) => o.slice(0, 120)))).slice(0, 12);
    if (q.kind === "text" || options.length < 2) return { prompt: q.prompt.slice(0, 300), kind: "text", options: [] };
    return { prompt: q.prompt.slice(0, 300), kind: q.kind, options };
  });
  const title = (pre[0] ?? (questions[0] ? "Class poll" : "")).slice(0, 120);
  return { title, intro: pre.slice(1).join(" ").slice(0, 1000), questions };
}

// ---------------------------------------------------------------- checks + share text
export function draftProblems(d: PollDraft, closesAt: string | null, now = new Date()): string[] {
  const out: string[] = [];
  if (d.title.trim().length < 3) out.push("Give the poll a title.");
  if (d.questions.length === 0) out.push("Add at least one question.");
  if (d.questions.length > 15) out.push("Keep it to 15 questions or fewer.");
  d.questions.forEach((q, i) => {
    if (!q.prompt.trim()) out.push(`Question ${i + 1} is empty.`);
    const n = q.options.filter((o) => o.trim()).length;
    if (hasChoices(q.kind) && (n < 2 || n > 12)) out.push(`Question ${i + 1} needs 2 to 12 choices.`);
  });
  if (closesAt && new Date(closesAt) <= now) out.push("The closing date has already passed.");
  return out;
}

export function pollLink(code: string): string {
  return `https://bhs87.com/poll?p=${code}`;
}

function closeLine(closesAt: string | null): string {
  if (!closesAt) return "";
  const d = new Date(closesAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" });
  return ` The poll closes ${d}.`;
}

/** Plain-text message for an organizer to paste into their own email (no amounts, few links: friendlier to spam filters). */
export function pollEmail(p: Pick<Poll, "title" | "intro" | "code" | "closes_at" | "questions"> & { results_private?: boolean }): { subject: string; body: string } {
  const n = p.questions.length;
  const body = [
    "Hi everyone,",
    "",
    `We'd love your input on a quick class poll: "${p.title}".${p.intro ? ` ${p.intro}` : ""}`,
    "",
    `It's ${n} question${n === 1 ? "" : "s"} and takes about ${n > 5 ? "2 minutes" : "a minute"}. Sign in with your email address and you'll go straight to it:`,
    pollLink(p.code),
    "",
    `${p.results_private ? "Only the organizers see the answers" : "Everyone who's signed in can see the totals as they come in"}, and you can change your answer until the poll closes.${closeLine(p.closes_at)}`,
    "",
    "Thanks!",
    "BHS '87 organizers",
  ].join("\n");
  return { subject: `BHS '87 class poll: ${p.title}`.slice(0, 120), body };
}

/** Short version for WhatsApp or a text message. */
export function pollText(p: Pick<Poll, "title" | "code" | "closes_at">): string {
  return `BHS '87 class poll: "${p.title}". Takes a minute. Sign in and vote: ${pollLink(p.code)}${closeLine(p.closes_at)}`;
}

export function percent(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

// ---------------------------------------------------------------- data
type Opts = { stub: boolean; accessToken: string | null };

let stubPolls: Poll[] = [{
  id: "p1", code: "demo01", title: "Friday daytime in Orlando", intro: "Help us plan Friday, July 16 before the Class Special Night.", status: "live",
  show_on_site: true, closes_at: null, created_at: "2026-12-08T12:00:00Z", created_by: "Demo Organizer", respondents: 3, answered: false,
  questions: [
    { id: "q1", prompt: "What should we do Friday daytime?", kind: "single", options: ["Kennedy Space Center", "Disney Springs", "Pool and hospitality suite"], counts: [1, 0, 2], responses: 3, mine: null,
      answers: [{ name: "Demo Classmate A", choices: [0], text: null }, { name: "Demo Classmate B", choices: [2], text: null }, { name: "Demo Classmate C", choices: [2], text: null }] },
    { id: "q2", prompt: "Which nights work for a night out?", kind: "multi", options: ["Wednesday", "Thursday"], counts: [2, 3], responses: 3, mine: null, answers: [] },
    { id: "q3", prompt: "Any other ideas?", kind: "text", options: [], counts: [], responses: 1, mine: null, answers: [{ name: "Demo Classmate A", choices: [], text: "A boat tour" }] },
  ],
  org: { raw_status: "live", source_text: null, decline_note: null, submitted_at: null, approved_by: "Demo Approver", approved_at: "2026-12-08T12:00:00Z", mine: true,
    can_edit: false, can_release: false, can_close: true, can_delete: true },
}, {
  id: "p3", code: "demo03", title: "Demo awards survey: tell us about YOU", intro: "This is about you, not a vote.", status: "live", show_on_site: true, closes_at: null,
  created_at: "2026-12-09T12:00:00Z", created_by: "Demo Organizer", respondents: 4, answered: false, results_private: true, ask_at_signin: true,
  questions: [
    { id: "a1", prompt: "When did you marry your current spouse?", kind: "month", options: [], counts: [], responses: 3, mine: null,
      awards: [{ label: "Married the Longest", rule: "earliest" }, { label: "Newest Newlyweds", rule: "latest" }],
      answers: [{ name: "Demo Classmate A", choices: [], text: null, month: "1990-06" }, { name: "Demo Classmate B", choices: [], text: null, month: "1990-06" }, { name: "Demo Classmate C", choices: [], text: null, month: "2024-02" }] },
    { id: "a2", prompt: "How many grandchildren do you have?", kind: "number", options: [], counts: [], responses: 4, mine: null, awards: [{ label: "Most Grandkids", rule: "most" }],
      answers: [{ name: "Demo Classmate A", choices: [], text: null, number: 5 }, { name: "Demo Classmate B", choices: [], text: null, number: 2 }, { name: "Demo Classmate C", choices: [], text: null, number: 0 }, { name: "Demo Classmate D", choices: [], text: null, number: 3 }] },
    { id: "a3", prompt: "If you're retired, what year did you retire?", kind: "year", options: [], counts: [], responses: 1, mine: null, awards: [{ label: "First to Retire", rule: "earliest" }],
      answers: [{ name: "Demo Classmate D", choices: [], text: null, number: 2015 }] },
    { id: "a4", prompt: "Have you served in the military?", kind: "yesno", options: ["Yes", "No"], counts: [2, 1], responses: 3, mine: null, detail_label: "Which branch?",
      awards: [{ label: "Service Member", rule: "yes" }],
      answers: [{ name: "Demo Classmate A", choices: [0], text: "Navy" }, { name: "Demo Classmate B", choices: [1], text: null }, { name: "Demo Classmate D", choices: [0], text: null }] },
    { id: "a5", prompt: "Where will you be traveling from for the reunion?", kind: "text", options: [], counts: [], responses: 2, mine: null, awards: [{ label: "Farthest Traveled", rule: "judge" }],
      answers: [{ name: "Demo Classmate A", choices: [], text: "Seoul, Korea" }, { name: "Demo Classmate C", choices: [], text: "Tampa, FL" }] },
  ],
  org: { raw_status: "live", source_text: null, decline_note: null, submitted_at: null, approved_by: "Demo Approver", approved_at: "2026-12-09T12:00:00Z", mine: true,
    can_edit: false, can_release: false, can_close: true, can_delete: true, can_settings: true },
}, {
  id: "p2", code: "demo02", title: "Class shirt color for July", intro: null, status: "pending", show_on_site: true, closes_at: null, created_at: "2026-12-08T13:00:00Z",
  created_by: "Demo Organizer Two", respondents: 0, answered: false,
  questions: [{ id: "q4", prompt: "Which color?", kind: "single", options: ["Blue", "White", "Gold"], counts: [0, 0, 0], responses: 0, mine: null, answers: [] }],
  org: { raw_status: "pending", source_text: null, decline_note: null, submitted_at: "2026-12-08T13:00:00Z", approved_by: null, approved_at: null, mine: false,
    can_edit: true, can_release: true, can_close: false, can_delete: true },
}];

const pub = (p: Poll): Poll => ({
  ...p, org: null,
  questions: p.questions.map((q) => ({ ...q, answers: null, ...(p.results_private ? { counts: [], responses: null } : {}) })),
});

export async function fetchPolls(o: Opts): Promise<Poll[]> {
  if (o.stub) return stubPolls.filter((p) => p.status === "live" || p.status === "closed").map(pub);
  return supabaseRpc<Poll[]>("poll_list", {}, o.accessToken);
}
export async function fetchPublicPoll(o: Opts, code: string): Promise<PublicPoll | null> {
  if (o.stub) { const p = stubPolls.find((x) => x.code === code); return p ? { code: p.code, title: p.title, intro: p.intro, status: p.status, closes_at: p.closes_at } : null; }
  return supabaseRpc<PublicPoll | null>("poll_public", { p_code: code }, null);
}
export type VoteAnswer = { question_id: string; choices?: number[]; text?: string; number?: string; month?: string };
export async function votePoll(o: Opts, pollId: string, answers: VoteAnswer[]): Promise<Poll> {
  if (o.stub) {
    stubPolls = stubPolls.map((p) => p.id !== pollId ? p : {
      ...p, answered: true, respondents: p.answered ? p.respondents : p.respondents + 1,
      questions: p.questions.map((q) => {
        const a = answers.find((x) => x.question_id === q.id);
        const counts = q.counts.map((c, i) => c - (q.mine?.choices.includes(i) ? 1 : 0) + (a?.choices?.includes(i) ? 1 : 0));
        const given = a && ((a.choices?.length ?? 0) > 0 || !!a.text?.trim() || !!a.number?.trim() || !!a.month?.trim());
        return { ...q, counts, mine: given ? { choices: a!.choices ?? [], text: a!.text?.trim() || null, number: a!.number?.trim() ? Number(a!.number) : null, month: a!.month?.trim() || null } : null };
      }),
    });
    return pub(stubPolls.find((p) => p.id === pollId)!);
  }
  return supabaseRpc<Poll>("poll_vote", { p_poll: pollId, p_answers: answers }, o.accessToken);
}
export async function fetchOrgPolls(o: Opts): Promise<OrgPolls> {
  if (o.stub) return { is_approver: true, approvers: ["Demo Approver"], pending: stubPolls.filter((p) => p.status === "pending").length, polls: stubPolls };
  return supabaseRpc<OrgPolls>("org_poll_list", {}, o.accessToken);
}
export async function savePoll(o: Opts, id: string | null, d: PollDraft, closesAt: string | null, showOnSite: boolean, source: string | null, submit: boolean): Promise<Poll> {
  const questions = d.questions.map((q) => ({
    prompt: q.prompt.trim(), kind: q.kind,
    options: q.kind === "yesno" ? ["Yes", "No"] : hasChoices(q.kind) ? q.options.map((x) => x.trim()).filter(Boolean) : [],
    detail_label: q.kind === "yesno" ? (q.detail_label ?? "").trim() || null : null,
    awards: (q.awards ?? []).filter((a) => a.label.trim()).map((a) => ({ label: a.label.trim(), rule: a.rule })),
  }));
  if (o.stub) {
    const base: Poll = {
      id: id ?? `p${Date.now()}`, code: "demo99", title: d.title, intro: d.intro || null, status: submit ? "pending" : "draft", show_on_site: showOnSite, closes_at: closesAt,
      created_at: new Date().toISOString(), created_by: "Demo Organizer", respondents: 0, answered: false,
      questions: questions.map((q, i) => ({ ...q, id: `n${i}`, counts: q.options.map(() => 0), responses: 0, mine: null, answers: [] })),
      org: { raw_status: submit ? "pending" : "draft", source_text: source, decline_note: null, submitted_at: null, approved_by: null, approved_at: null, mine: true,
        can_edit: true, can_release: true, can_close: false, can_delete: true },
    };
    stubPolls = [base, ...stubPolls.filter((p) => p.id !== base.id)];
    return base;
  }
  return supabaseRpc<Poll>("org_poll_save", {
    p_id: id, p_title: d.title, p_intro: d.intro, p_closes_at: closesAt, p_show: showOnSite, p_questions: questions, p_source: source, p_submit: submit,
  }, o.accessToken);
}
const stubSet = (id: string, status: PollStatus) => {
  stubPolls = stubPolls.map((p) => p.id === id ? { ...p, status, org: p.org ? { ...p.org, raw_status: status, can_release: false, can_edit: status !== "live" && status !== "closed", can_close: status === "live" } : p.org } : p);
};
export async function releasePoll(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubSet(id, "live"); return; }
  await supabaseRpc("org_poll_release", { p_id: id }, o.accessToken);
}
export async function declinePoll(o: Opts, id: string, note: string): Promise<void> {
  if (o.stub) { stubSet(id, "declined"); return; }
  await supabaseRpc("org_poll_decline", { p_id: id, p_note: note }, o.accessToken);
}
export async function closePoll(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubSet(id, "closed"); return; }
  await supabaseRpc("org_poll_close", { p_id: id }, o.accessToken);
}
export async function deletePoll(o: Opts, id: string): Promise<void> {
  if (o.stub) { stubPolls = stubPolls.filter((p) => p.id !== id); return; }
  await supabaseRpc("org_poll_delete", { p_id: id }, o.accessToken);
}

export async function setPollSettings(o: Opts, id: string, resultsPrivate: boolean | null, askAtSignin: boolean | null): Promise<void> {
  if (o.stub) {
    stubPolls = stubPolls.map((p) => p.id !== id ? p : { ...p, results_private: resultsPrivate ?? p.results_private, ask_at_signin: askAtSignin ?? p.ask_at_signin });
    return;
  }
  await supabaseRpc("org_poll_settings", { p_id: id, p_results_private: resultsPrivate, p_ask_at_signin: askAtSignin }, o.accessToken);
}

// ---------------------------------------------------------------- sign-in prompt (classmates)
export interface DuePoll { id: string; code: string; title: string; intro: string | null; questions: number; created_by: string | null }
let stubPromptDone = false;
export async function fetchDuePoll(o: Opts): Promise<DuePoll | null> {
  if (o.stub) {
    const p = stubPolls.find((x) => x.ask_at_signin && x.status === "live" && !x.answered);
    return p && !stubPromptDone ? { id: p.id, code: p.code, title: p.title, intro: p.intro, questions: p.questions.length, created_by: p.created_by } : null;
  }
  return supabaseRpc<DuePoll | null>("poll_prompt_due", {}, o.accessToken);
}
/** "Later" (asks again in a week) or "Don't ask again". */
export async function dismissDuePoll(o: Opts, id: string, never: boolean): Promise<void> {
  if (o.stub) { stubPromptDone = true; return; }
  await supabaseRpc("poll_prompt_seen", { p_poll: id, p_never: never }, o.accessToken);
}

// ---------------------------------------------------------------- awards board
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function showMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo >= 1 && mo <= 12 ? `${MONTHS[mo - 1]} ${y}` : m;
}
/** One answer as plain text, for results lists and the awards board. */
export function answerText(q: Pick<PollQuestion, "kind" | "options">, a: PollAnswerValue): string {
  if (q.kind === "month") return a.month ? showMonth(a.month) : "";
  if (q.kind === "number" || q.kind === "year") return a.number != null ? String(a.number) : "";
  if (q.kind === "text") return a.text ?? "";
  const picked = a.choices.map((i) => q.options[i]).filter(Boolean).join(", ");
  return q.kind === "yesno" && a.text ? `${picked} (${a.text})` : picked;
}

export interface AwardEntry { name: string; value: string }
export interface AwardResult {
  label: string; rule: AwardRule; question: string;
  /** Winners (or everyone who said yes / every answer for "judge"). */
  leaders: AwardEntry[];
  runnersUp: AwardEntry[];
  /** More than one leader on a ranked award. */
  tie: boolean;
  answered: number;
}

/** Works out who leads each award from organizers' view of the answers. */
export function computeAwards(poll: Pick<Poll, "questions">): AwardResult[] {
  const out: AwardResult[] = [];
  for (const q of poll.questions) {
    const answers = q.answers ?? [];
    for (const aw of q.awards ?? []) {
      const base = { label: aw.label, rule: aw.rule, question: q.prompt };
      if (aw.rule === "yes") {
        const yes = answers.filter((a) => a.choices.includes(0)).map((a) => ({ name: a.name, value: a.text ?? "" }));
        out.push({ ...base, leaders: yes, runnersUp: [], tie: false, answered: answers.length });
        continue;
      }
      if (aw.rule === "judge") {
        const all = answers.map((a) => ({ name: a.name, value: answerText(q, a) })).filter((e) => e.value);
        out.push({ ...base, leaders: all, runnersUp: [], tie: false, answered: all.length });
        continue;
      }
      // Ranked: a sortable key per answer.
      const keyed = answers.map((a) => {
        const key = q.kind === "month" ? a.month ?? null : a.number ?? null;
        return { name: a.name, value: answerText(q, a), key };
      }).filter((e) => e.key !== null && e.key !== "" && !(aw.rule === "most" && e.key === 0)) as { name: string; value: string; key: string | number }[];
      const higherWins = aw.rule === "most" || aw.rule === "latest";
      keyed.sort((x, y) => (x.key === y.key ? x.name.localeCompare(y.name) : (x.key > y.key) === higherWins ? -1 : 1));
      const top = keyed.length ? keyed[0].key : null;
      const leaders = keyed.filter((e) => e.key === top).map(({ name, value }) => ({ name, value }));
      const rest = keyed.filter((e) => e.key !== top);
      const second = rest.length ? rest[0].key : null;
      const runnersUp = rest.filter((e) => e.key === second).map(({ name, value }) => ({ name, value }));
      out.push({ ...base, leaders, runnersUp, tie: leaders.length > 1, answered: keyed.length });
    }
  }
  return out;
}

/** Draft of a class vote for every tied award (tied names as the choices, at most 12). */
export function tiebreakDraft(surveyTitle: string, results: AwardResult[]): PollDraft | null {
  const tied = results.filter((r) => r.tie);
  if (tied.length === 0) return null;
  return {
    title: "Class Awards: tie-break vote",
    intro: `These awards from "${surveyTitle}" ended in a tie. Pick who you think should win each one.`.slice(0, 1000),
    questions: tied.slice(0, 15).map((r) => ({
      prompt: `${r.label}: tied at ${r.leaders[0]?.value ?? ""}. Who should win?`.slice(0, 300),
      kind: "single" as PollKind,
      options: r.leaders.slice(0, 12).map((e) => e.name),
    })),
  };
}
