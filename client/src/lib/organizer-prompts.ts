/**
 * "My prompts" (2026-12-08): every sign-in question an organizer has been asked, answered or not,
 * so a skipped or answered prompt can be acted on again later. Plus the organizer wish list / feedback box.
 * Data: private.organizer_questions + private.organizer_feedback (reviewed by the site owner).
 */
import { supabaseRpc } from "@/lib/reunion";

export interface OrgPrompt {
  key: string; intro?: string | null; question: string; options: string[]; actions?: { kind: string; label: string }[];
  input_label?: string | null; form?: "feedback" | null;
  answer?: string | null; note?: string | null; answered_at?: string | null; created_at?: string;
}
export interface OrgFeedback { id: number; wish: string | null; helps: string | null; created_at: string; status: string; review_note: string | null }

export const FEEDBACK_STATUS: Record<string, string> = {
  new: "Sent, waiting for review", reviewing: "Being reviewed", planned: "Planned", built: "Built", not_now: "Not for now",
};

type Opts = { stub: boolean; accessToken: string | null };

let stubPrompts: OrgPrompt[] = [
  { key: "poll-offer", intro: "New: you can now post a class poll or survey on bhs87.com.", question: "Do you already have a survey or poll you'd like to post?",
    options: ["No poll for now, don't ask me again"], actions: [{ kind: "poll-paste", label: "Yes, paste my survey" }, { kind: "poll-new", label: "No, build a new poll" }] },
  { key: "wishlist", intro: "We'd like bhs87.com to work for you.", question: "Is there anything more you'd like to see on the site, or a feature you'd like built? And is there anything else that would help you?",
    options: ["Nothing right now"], form: "feedback" },
  { key: "photos", question: "Do you have any recent photos of classmates to replace the old ones?", options: ["Yes", "Not right now"],
    actions: [{ kind: "missing-photos", label: "Open Missing photos" }], answer: "Not right now", answered_at: "2026-12-05T15:00:00Z" },
];
let stubFeedback: OrgFeedback[] = [];

export async function fetchOpenPrompts(o: Opts): Promise<OrgPrompt[]> {
  if (o.stub) return stubPrompts.filter((p) => !p.answer);
  return supabaseRpc<OrgPrompt[]>("org_my_questions", {}, o.accessToken);
}
export async function fetchAllPrompts(o: Opts): Promise<OrgPrompt[]> {
  if (o.stub) return [...stubPrompts].sort((a, b) => Number(!!a.answer) - Number(!!b.answer));
  return supabaseRpc<OrgPrompt[]>("org_my_questions_all", {}, o.accessToken);
}
export async function answerPrompt(o: Opts, key: string, answer: string, note: string | null): Promise<void> {
  if (o.stub) { stubPrompts = stubPrompts.map((p) => p.key === key ? { ...p, answer, note, answered_at: new Date().toISOString() } : p); return; }
  await supabaseRpc("org_answer_question", { p_key: key, p_answer: answer, p_note: note }, o.accessToken);
}
export async function reopenPrompt(o: Opts, key: string): Promise<void> {
  if (o.stub) { stubPrompts = stubPrompts.map((p) => p.key === key ? { ...p, answer: null, answered_at: null } : p); return; }
  await supabaseRpc("org_reopen_question", { p_key: key }, o.accessToken);
}
/** Sends ideas (either box may be empty, not both). With a prompt key and both empty: "Nothing right now". */
export async function sendFeedback(o: Opts, wish: string, helps: string, key: string | null): Promise<OrgFeedback[]> {
  if (o.stub) {
    if (wish.trim() || helps.trim()) stubFeedback = [{ id: stubFeedback.length + 1, wish: wish.trim() || null, helps: helps.trim() || null, created_at: new Date().toISOString(), status: "new", review_note: null }, ...stubFeedback];
    if (key) stubPrompts = stubPrompts.map((p) => p.key === key ? { ...p, answer: wish.trim() || helps.trim() ? "Sent ideas" : "Nothing right now", answered_at: new Date().toISOString() } : p);
    return stubFeedback;
  }
  return supabaseRpc<OrgFeedback[]>("org_feedback_submit", { p_wish: wish, p_helps: helps, p_key: key }, o.accessToken);
}
export async function fetchMyFeedback(o: Opts): Promise<OrgFeedback[]> {
  if (o.stub) return stubFeedback;
  return supabaseRpc<OrgFeedback[]>("org_feedback_mine", {}, o.accessToken);
}
