import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { STORAGE_KEYS, parseAuthHashFragment, storage, supabaseAuth } from "@/lib/reunion";

// Supabase's magic-link redirect lands on this site as
// `#access_token=...&refresh_token=...&...` (or, in this app's flow, as a
// `?token_hash=...` query string appended to the hash route). Either form
// must be resolved into a stored session BEFORE wouter's hash router reads
// `location.hash` as a path — otherwise it 404s on what looks like a bogus
// route instead of signing the visitor in.
async function resolveAuthRedirect() {
  const hash = window.location.hash;

  // Form 1: raw access_token/refresh_token straight in the fragment.
  if (hash.includes("access_token=")) {
    const { accessToken, refreshToken, email } = parseAuthHashFragment(hash);
    if (accessToken && refreshToken) {
      storage.set(STORAGE_KEYS.accessToken, accessToken);
      storage.set(STORAGE_KEYS.refreshToken, refreshToken);
      if (email) storage.set(STORAGE_KEYS.email, email);
    }
    window.location.hash = "#/";
    return;
  }

  // Form 2: a token_hash query param tacked onto the route, e.g. #/?token_hash=...
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const tokenHash = new URLSearchParams(query).get("token_hash");
  if (tokenHash) {
    try {
      const result = await supabaseAuth.verifyMagicLink(tokenHash);
      const user = await supabaseAuth.getUser(result.access_token);
      storage.set(STORAGE_KEYS.accessToken, result.access_token);
      storage.set(STORAGE_KEYS.refreshToken, result.refresh_token);
      if (user.email) storage.set(STORAGE_KEYS.email, user.email);
    } catch {
      // Leave the error to be surfaced by the page itself (linkError state).
    }
    window.location.hash = "#/";
  }
}

// Friendly direct links: bhs87.com/yearbook, /dashboard, /availability, ?tab=…,
// #tab=…, #?tab=…, #/tab=… all become the canonical #/?tab=… hash route.
const SHORT_TABS: Record<string, string> = { "missing-photos": "missing-photos", yearbook: "yearbook", dashboard: "dashboard", availability: "entry", entry: "entry", poll: "poll", polls: "poll" };
function normalizeDirectLink() {
  const { pathname, search, hash } = window.location;
  if (hash.includes("access_token=") || hash.includes("token_hash=")) return; // auth redirects handled separately
  // bhs87.com/weather is its own page (#/weather), not a tab.
  if (/^\/weather\/?$/i.test(pathname)) {
    window.history.replaceState(null, "", "/#/weather");
    return;
  }
  const pathTab = SHORT_TABS[pathname.replace(/^\/+|\/+$/g, "").toLowerCase()];
  const searchTab = new URLSearchParams(search).get("tab");
  const hashMatch = hash.match(/^#\/?\??tab=([a-z-]+)/i);
  const tab = pathTab ?? (searchTab && SHORT_TABS[searchTab.toLowerCase()]) ?? (hashMatch && SHORT_TABS[hashMatch[1].toLowerCase()]);
  if (!tab) return;
  // keep a poll's code: bhs87.com/poll?p=abc123 -> #/?tab=poll&p=abc123
  const code = tab === "poll" ? (new URLSearchParams(search).get("p") ?? new URLSearchParams(hash.split("?")[1] ?? "").get("p")) : null;
  window.history.replaceState(null, "", `/#/?tab=${tab}${code && /^[a-z0-9]{4,12}$/i.test(code) ? `&p=${code.toLowerCase()}` : ""}`);
}

async function boot() {
  normalizeDirectLink();
  await resolveAuthRedirect();
  if (!window.location.hash) {
    window.location.hash = "#/";
  }
  createRoot(document.getElementById("root")!).render(<App />);
}

boot();
