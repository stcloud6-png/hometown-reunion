// demo.bhs87.com (also /demo): a tour of the site with a made-up class, opened with an access code.
// No classmate data is read here: the only database calls check the code (demo_enter, demo_check).
import type { IncomingMessage, ServerResponse } from "node:http";
import { renderGate, renderTour } from "./_lib/demo-page.js";
import { callDemo, cookieValue, readCode, DEMO_COOKIE } from "./_lib/demo-access.js";

// Preview builds only, never the live site: lets the owner review before the database part exists.
const PREVIEW_CODE = "PREVIEW";
const isPreview = () => process.env.VERCEL_ENV === "preview";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  const html = (status: number, body: string) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(body);
  };
  const query = new URL(req.url ?? "/", "http://demo.invalid").searchParams;
  const checking = query.has("check");
  try {
    if (req.method === "POST") {
      const code = await readCode(req);
      const token = isPreview() && code.trim().toUpperCase() === PREVIEW_CODE ? PREVIEW_CODE : await callDemo<string | null>("demo_enter", { p_code: code });
      if (!token) return html(401, renderGate("That code didn't work. It may have ended, or have a typo."));
      res.setHeader("Set-Cookie", `${DEMO_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
      res.statusCode = 303;
      res.setHeader("Location", "/demo");
      return res.end();
    }
    const token = cookieValue(req.headers.cookie, DEMO_COOKIE);
    const screen = (query.get("check") || "welcome").slice(0, 20);
    const ok = !!token && ((isPreview() && token === PREVIEW_CODE) || (await callDemo<boolean>("demo_check", { p_token: token, p_screen: screen })) === true);
    if (checking) {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ ok }));
    }
    return html(200, ok ? renderTour() : renderGate(token ? "Your visit has ended. Enter your code again, or ask for a new one." : null));
  } catch {
    if (checking) { res.statusCode = 503; return res.end("{}"); }
    return html(503, renderGate("We couldn't check the code just now. Please try again in a minute."));
  }
}
