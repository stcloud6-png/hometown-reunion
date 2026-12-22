/**
 * Group dashboard, interest clusters (2026-12-22): organizers, and admins with Maintenance on, see a classmate's phone / WhatsApp
 * number on hover (tap on a phone), to help an event lead set up the WhatsApp group.
 * The database decides who may see numbers, from the verified sign-in. The Maintenance PIN alone never shows any: it is in the
 * public site code. Numbers are kept in memory only.
 */
import { supabaseRpc } from "@/lib/reunion";

export interface ClusterPhone { person_id: string; phone: string; whatsapp: boolean; shared: boolean }
export type PhoneMap = Map<string, ClusterPhone>;
type Opts = { stub: boolean; accessToken: string | null };

export function canSeePhones(w: { isOrganizer: boolean; isAdmin: boolean; unlocked: boolean }): boolean {
  return w.isOrganizer || (w.isAdmin && w.unlocked);
}
export function phoneNote(p: ClusterPhone | undefined): string {
  if (!p) return "No phone number on file.";
  return p.whatsapp ? "On WhatsApp" : "Not marked as on WhatsApp. Ask first.";
}
export async function fetchClusterPhones(o: Opts, demoIds: string[] = []): Promise<PhoneMap> {
  const rows = o.stub
    ? demoIds.slice(0, 6).filter((_, i) => i % 3 !== 2).map((person_id, i) => ({ person_id, phone: `+1 (555) 555-010${i}`, whatsapp: i % 2 === 0, shared: i !== 2 }))
    : (await supabaseRpc<ClusterPhone[]>("org_cluster_phones", {}, o.accessToken)) ?? [];
  return new Map(rows.map((r) => [r.person_id, r]));
}
