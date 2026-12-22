/**
 * BHS '87 class photo, before the Dinner/Dance (owner, 2026-12-21).
 * Owner rule: the time and place are shown only after sign-in. This repo and the built site are public, so they are NOT in
 * the code: photo_shoot_my() returns them from private.class_notes to classmates with a claimed name. Never write them here,
 * in a test, or in a migration. The preview photo and clip are in a private storage bucket for the same reason.
 * It is a reminder, not a booking: it never takes a timeslot, so an earlier event can still be picked.
 */
import { supabaseRpc, supabaseSignedUrls, type Period } from "@/lib/reunion";
import { parseTimeRange } from "@/lib/ticket-watch";

export interface PhotoDetails {
  /** YYYY-MM-DD */
  date: string;
  /** Local start hour, e.g. 9.5 = 9:30 AM. */
  start_hour: number;
  day_label: string;
  time_label: string;
  place: string;
  place_long: string;
  maps_query: string;
  maps_label: string;
}

/** Timeslot the photo falls in (same boundaries as the calendar). */
export function photoPeriod(d: PhotoDetails): Period {
  return d.start_hour < 12 ? "m" : d.start_hour < 17 ? "a" : "e";
}

export interface PhotoNote { tone: "miss" | "tight"; text: string }

/** What an event on the photo's day means for it, from the event's own clock times. Null = no problem, times unknown, or not signed in. */
export function photoShootNote(d: PhotoDetails | null, date: string, timeLabel: string | null | undefined): PhotoNote | null {
  if (!d || date !== d.date) return null;
  const r = parseTimeRange(timeLabel);
  if (!r || r.start >= d.start_hour + 1) return null; // starts after the photo
  const ends = timeLabel?.split(/[-–]/)[1]?.trim();
  if (r.end >= d.start_hour) return { tone: "miss", text: `Ends ${ends ?? "too late"}: you'd likely miss the ${d.time_label} class photo.` };
  if (r.end >= d.start_hour - 1) return { tone: "tight", text: `Ends ${ends ?? "close to it"}: head straight to the ${d.place} for the ${d.time_label} class photo.` };
  return null;
}

const BUCKET = "class-private";
const FILES = { photo: "photo-shoot/preview.jpg", clip: "photo-shoot/clip.mp4", poster: "photo-shoot/clip-poster.jpg" };
export interface PhotoMedia { photo?: string; clip?: string; poster?: string }

/** One-hour links to the preview photo and clip (claimed classmates only; the storage rule checks). */
export async function fetchPhotoMedia(o: Opts): Promise<PhotoMedia> {
  if (o.stub || !o.accessToken) return {};
  const urls = await supabaseSignedUrls(BUCKET, Object.values(FILES), o.accessToken);
  return { photo: urls[FILES.photo], clip: urls[FILES.clip], poster: urls[FILES.poster] };
}

// ---------------------------------------------------------------------------
// "Do you plan to be there?" (sign-in question). Only "yes" shows by name in the events list;
// the other answers and all notes go to the top-level organizers only (database: photo_shoot_*).
// ---------------------------------------------------------------------------

type Opts = { stub: boolean; accessToken: string | null };
export type PhotoAnswer = "yes" | "difficult" | "no";
export interface PhotoMine { answer: PhotoAnswer | null; note: string | null; due: boolean; details: PhotoDetails | null }
export interface PhotoOverview { yes: number; difficult: number; no: number; answers: { name: string; answer: PhotoAnswer; note: string | null; at: string | null }[] }

/** Made-up details for demo mode: not the real time or place. */
export const DEMO_PHOTO_DETAILS: PhotoDetails = {
  date: "2027-01-20", start_hour: 14, day_label: "Wed Jan 20", time_label: "2:00 PM", place: "Demo Place",
  place_long: "Demo Place, by the demo fountain", maps_query: "Panama City, Panama", maps_label: "Demo map",
};
let stubMine: PhotoMine = { answer: null, note: null, due: true, details: DEMO_PHOTO_DETAILS };
const stubOverview: PhotoOverview = {
  yes: 2, difficult: 1, no: 1,
  answers: [
    { name: "Demo Classmate A", answer: "difficult", note: "Demo note from a classmate.", at: "2026-12-21T12:00:00Z" },
    { name: "Demo Classmate B", answer: "no", note: null, at: "2026-12-21T12:00:00Z" },
    { name: "Demo Classmate C", answer: "yes", note: null, at: "2026-12-21T12:00:00Z" },
    { name: "Demo Classmate D", answer: "yes", note: null, at: "2026-12-21T12:00:00Z" },
  ],
};

export async function fetchPhotoMine(o: Opts): Promise<PhotoMine | null> {
  if (o.stub) return { ...stubMine };
  if (!o.accessToken) return null;
  return supabaseRpc<PhotoMine | null>("photo_shoot_my", {}, o.accessToken);
}
export async function savePhotoAnswer(o: Opts, answer: PhotoAnswer | null, note = ""): Promise<void> {
  if (o.stub) { stubMine = { ...stubMine, answer, note: note || null, due: false }; return; }
  await supabaseRpc("photo_shoot_answer", { p_answer: answer, p_note: note.trim() || null }, o.accessToken);
}
export async function photoAskLater(o: Opts): Promise<void> {
  if (o.stub) { stubMine = { ...stubMine, due: false }; return; }
  await supabaseRpc("photo_shoot_later", {}, o.accessToken);
}
export async function fetchPhotoOverview(o: Opts): Promise<PhotoOverview> {
  if (o.stub) return structuredClone(stubOverview);
  return supabaseRpc<PhotoOverview>("photo_shoot_overview", {}, o.accessToken);
}

/** What saving the planner should tell the database, given the tick and the last known answer. undefined = nothing changed. */
export function answerForTick(ticked: boolean, known: PhotoAnswer | null): PhotoAnswer | null | undefined {
  if (ticked) return known === "yes" ? undefined : "yes";
  return known === "yes" ? null : undefined;
}
