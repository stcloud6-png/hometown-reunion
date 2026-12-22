import type { IncomingMessage } from "node:http";

export const DEMO_COOKIE = "bhs_demo";

export function cookieValue(header: string | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return /^[A-Za-z0-9]{1,100}$/.test(part.slice(i + 1).trim()) ? part.slice(i + 1).trim() : null;
  }
  return null;
}

/** The "code" field of the form, whether or not the host already parsed the body. */
export async function readCode(req: IncomingMessage): Promise<string> {
  const parsed = (req as IncomingMessage & { body?: unknown }).body;
  if (parsed && typeof parsed === "object" && !Buffer.isBuffer(parsed)) return String((parsed as Record<string, unknown>).code ?? "").slice(0, 40);
  let raw = typeof parsed === "string" || Buffer.isBuffer(parsed) ? String(parsed) : "";
  if (!raw) for await (const chunk of req) { raw += chunk; if (raw.length > 2000) break; }
  return (new URLSearchParams(raw).get("code") ?? "").slice(0, 40);
}

export async function callDemo<T>(fn: "demo_enter" | "demo_check", args: Record<string, string>): Promise<T> {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase settings are missing.");
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn} ${res.status}`);
  return (await res.json()) as T;
}
