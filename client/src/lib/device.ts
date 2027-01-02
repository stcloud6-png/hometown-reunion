/**
 * "Is this your own device?" (owner, 2026-12-24). Asked once per sign-in on a device.
 * Own: stays signed in (localStorage). Shared or public: gone when the browser closes, or after 30 minutes without activity.
 * No imports from reunion.ts here: its storage helper uses this file.
 */
export type DeviceOwner = "own" | "shared";
export type DeviceType = "phone" | "tablet" | "computer";

export const IDLE_MINUTES = 30;
const ANSWER_KEY = "bhs87-device";
const ACTIVE_KEY = "bhs87-last-active";
/** Other keys on this browser that say something about the person; removed when they sign out of a shared device. */
export const SHARED_CLEANUP = ["czr-pending-claim", "bhs87-phone-code", "bhs87-status-code", "bhs87-missing-photo-later", "bhs87-my-week"];

interface Answer { kind: DeviceOwner; email: string }
// Used only when the browser blocks storage: the answer then lasts until the page is reloaded.
let memoryAnswer: Answer | null = null;
let memoryActive: number | null = null;

function parse(raw: string | null): Answer | null {
  try {
    const a = JSON.parse(raw ?? "null") as Answer | null;
    return a && (a.kind === "own" || a.kind === "shared") && typeof a.email === "string" ? a : null;
  } catch { return null; }
}
function readAnswer(): Answer | null {
  // Each store on its own: a browser may block one and allow the other.
  const read = (which: "sessionStorage" | "localStorage") => { try { return parse(window[which].getItem(ANSWER_KEY)); } catch { return null; } };
  // A shared answer belongs to this tab only and wins over an older "own" one.
  return read("sessionStorage") ?? read("localStorage") ?? memoryAnswer;
}

/** The answer given by this person on this device; someone else signing in is asked again. */
export function deviceAnswerFor(email: string | null | undefined): DeviceOwner | null {
  const a = readAnswer();
  return a && email && a.email === email.trim().toLowerCase() ? a.kind : null;
}
export function deviceIsOwn(): boolean { return readAnswer()?.kind === "own"; }

export function clearDeviceAnswer(): void {
  memoryAnswer = null;
  try { window.sessionStorage.removeItem(ANSWER_KEY); } catch { /* storage blocked */ }
  try { window.localStorage.removeItem(ANSWER_KEY); } catch { /* storage blocked */ }
}
export function writeDeviceAnswer(kind: DeviceOwner, email: string): void {
  clearDeviceAnswer();
  const a: Answer = { kind, email: email.trim().toLowerCase() };
  try { (kind === "own" ? window.localStorage : window.sessionStorage).setItem(ANSWER_KEY, JSON.stringify(a)); } catch { memoryAnswer = a; }
}

export function touchActivity(now = Date.now()): void {
  memoryActive = now;
  try { window.sessionStorage.setItem(ACTIVE_KEY, String(now)); } catch { /* storage blocked */ }
}
export function isIdle(lastActive: number | null, now: number): boolean {
  return lastActive !== null && now - lastActive >= IDLE_MINUTES * 60_000;
}
/** True when this person said the device is shared and nothing has happened for 30 minutes (also after reopening the browser). */
export function sharedAndIdle(email: string | null | undefined, now = Date.now()): boolean {
  if (deviceAnswerFor(email) !== "shared") return false;
  let last = memoryActive;
  try { last = Number(window.sessionStorage.getItem(ACTIVE_KEY)) || last; } catch { /* storage blocked */ }
  return isIdle(last, now);
}

/** Phone, tablet or computer; nothing more exact is looked at or kept. */
export function deviceType(ua: string, touchPoints = 0): DeviceType {
  if (/iPad|Tablet|PlayBook|Silk(?!.*Mobile)/i.test(ua)) return "tablet";
  if (/Macintosh/i.test(ua) && touchPoints > 1) return "tablet"; // iPads say they're a Mac
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return "tablet";
  return /Mobi|iPhone|iPod|Android/i.test(ua) ? "phone" : "computer";
}

export interface DeviceStat { device: DeviceType; own: boolean; total: number; last30: number }
/** Totals per kind of device, in a fixed order. */
export function deviceTable(rows: DeviceStat[]): { device: DeviceType; label: string; own: number; shared: number; last30: number }[] {
  const sum = (d: DeviceType, f: (r: DeviceStat) => number) => rows.filter((r) => r.device === d).reduce((n, r) => n + f(r), 0);
  return ([["phone", "Phone"], ["tablet", "Tablet"], ["computer", "Computer"]] as const).map(([device, label]) => ({
    device, label, own: sum(device, (r) => (r.own ? r.total : 0)), shared: sum(device, (r) => (r.own ? 0 : r.total)), last30: sum(device, (r) => r.last30),
  }));
}
