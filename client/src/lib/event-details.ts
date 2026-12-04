/**
 * July 2027 event details (2026-12-04): Hospitality Suite and Class Special Night.
 * Times are public; locations are returned only to signed-in classmates.
 * Data: private.event_details via jul_event_public / jul_event_details / org_event_detail_set.
 */
import { supabaseRpc } from "@/lib/reunion";

export const EVENT_KEYS = ["jul2027-suite", "jul2027-night"] as const;
export type EventKey = (typeof EVENT_KEYS)[number];
export type EventDetails = Partial<Record<EventKey, { label: string; time: string | null; location: string | null; updated_at: string }>>;

export async function fetchEventDetails(accessToken: string | null): Promise<EventDetails> {
  return supabaseRpc<EventDetails>("jul_event_details", {}, accessToken);
}

export async function setEventDetail(accessToken: string | null, key: EventKey, time: string, location: string): Promise<EventDetails> {
  return supabaseRpc<EventDetails>("org_event_detail_set", { p_key: key, p_time: time, p_location: location }, accessToken);
}

/** One-line location text for a signed-in classmate. */
export function locationLine(d: EventDetails | null, key: EventKey): string {
  return d?.[key]?.location?.trim() || "Location to be announced";
}
