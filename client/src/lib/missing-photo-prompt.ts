/**
 * Sign-in: a classmate with no senior portrait is taken to the Missing Photos page to add a photo (owner, 2026-12-22).
 * The photo waits for approval like any other. "Not now" asks again after 3 days, like the class photo question.
 */
import type { MyMissingPhoto, MyRoster } from "@/lib/use-reunion-data";

export const MISSING_LATER_DAYS = 3;
const KEY = "bhs87-missing-photo-later";

/** Their own upload box: no portrait, and no open "Is this you?" yearbook question. */
export function canAddMissingPhoto(roster: Pick<MyRoster, "yearbook_name" | "yearbook_confirmed"> | null, mine: MyMissingPhoto | null): boolean {
  return !!roster && !!mine?.eligible && !(roster.yearbook_name && !roster.yearbook_confirmed);
}
/** Nothing sent yet: a photo that's waiting or approved is never asked for again. */
export function needsMissingPhoto(roster: Pick<MyRoster, "yearbook_name" | "yearbook_confirmed"> | null, mine: MyMissingPhoto | null): boolean {
  return canAddMissingPhoto(roster, mine) && !mine?.status;
}
export function snoozed(saved: string | null, rosterId: string, now: number): boolean {
  const [id, at] = (saved ?? "").split("|");
  const age = now - Number(at);
  return id === rosterId && !!at && age >= 0 && age < MISSING_LATER_DAYS * 86_400_000;
}
export function readSnoozed(rosterId: string): boolean {
  try { return snoozed(window.localStorage.getItem(KEY), rosterId, Date.now()); } catch { return false; }
}
export function saveSnooze(rosterId: string): void {
  try { window.localStorage.setItem(KEY, `${rosterId}|${Date.now()}`); } catch { /* storage blocked */ }
}
