/**
 * Back to where they were after signing in (owner, 2027-01-01): someone who opens bhs87.com/poll?p=CODE signed out
 * lands on that survey again when they tap the emailed link, also when the email opens in another browser
 * (the page travels in the link as ?next=…, and is kept on this browser for 2 hours as a spare).
 * Only this site's own #/?tab=… pages are ever accepted.
 */
const KEY = "bhs87-after-sign-in";
const KEEP_MS = 2 * 60 * 60_000;
const SAFE = /^tab=[a-z-]{2,30}(&[a-z]{1,10}=[A-Za-z0-9_-]{1,60}){0,3}$/;

/** "tab=poll&p=abc123" or null. */
export function safeNext(v: string | null | undefined): string | null {
  return v && SAFE.test(v) && !/^tab=(entry|dashboard|availability)\b/.test(v) ? v : null;
}
export function nextFromHash(hash: string): string | null {
  return hash.startsWith("#/?") ? safeNext(hash.slice(3)) : null;
}
/** Called when the sign-in email is asked for. Returns the address the email should lead back to, or null for the front page as before. */
export function rememberReturn(loc: { hash: string; origin: string }, now = Date.now()): string | null {
  const next = nextFromHash(loc.hash);
  try {
    if (next) window.localStorage.setItem(KEY, JSON.stringify({ next, at: now })); else window.localStorage.removeItem(KEY);
  } catch { /* storage blocked: the link still carries it */ }
  return next ? `${loc.origin}/?next=${encodeURIComponent(next)}` : null;
}
/** Called once when a sign-in link lands: the page to open. */
export function takeReturn(search: string, now = Date.now()): string | null {
  let kept: string | null = null;
  try {
    const k = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { next?: string; at?: number } | null;
    window.localStorage.removeItem(KEY);
    if (k && typeof k.at === "number" && now - k.at < KEEP_MS) kept = safeNext(k.next);
  } catch { /* storage blocked */ }
  return safeNext(new URLSearchParams(search).get("next")) ?? kept;
}

let failed = false;
export function markSignInLinkFailed(): void { failed = true; }
/** True on a page opened by a sign-in link that was too old or already used. */
export function signInLinkFailed(): boolean { return failed; }
export const LINK_FAILED_TEXT = "That sign-in link has expired or was already used. Enter your name and email for a new one, and use the newest email only.";
