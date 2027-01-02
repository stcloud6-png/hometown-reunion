import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { parseAuthHashFragment, saveSignIn, supabaseAuth } from "@/lib/reunion";
import { markSignInLinkFailed, takeReturn } from "@/lib/auth-return";

// Supabase's magic-link redirect lands on this site as
// `#access_token=...&refresh_token=...&...` (or, in this app's flow, as a
// `?token_hash=...` query string appended to the hash route). Either form
// must be resolved into a stored session BEFORE wouter's hash router reads
// `location.hash` as a path — otherwise it 404s on what looks like a bogus
// route instead of signing the visitor in.
// Opens the page they signed in from (e.g. the survey), or the front page; also drops ?next= from the address.
function goAfterSignIn() {
  const next = takeReturn(window.location.search);
  window.history.replaceState(null, "", next ? `/#/?${next}` : "/#/");
}

async function resolveAuthRedirect() {
  const hash = window.location.hash;

  // A link that is too old or already used comes back as #error=…; it used to end on "404 Page Not Found".
  if (/^#(error|error_code)=/.test(hash)) {
    markSignInLinkFailed();
    goAfterSignIn();
    return;
  }

  // Form 1: raw access_token/refresh_token straight in the fragment.
  if (hash.includes("access_token=")) {
    const { accessToken, refreshToken, email } = parseAuthHashFragment(hash);
    if (accessToken && refreshToken) {
      saveSignIn({ accessToken, refreshToken, email });
    }
    goAfterSignIn();
    return;
  }

  // Form 2: a token_hash query param tacked onto the route, e.g. #/?token_hash=...
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const tokenHash = new URLSearchParams(query).get("token_hash");
  if (tokenHash) {
    try {
      const result = await supabaseAuth.verifyMagicLink(tokenHash);
      const user = await supabaseAuth.getUser(result.access_token);
      saveSignIn({ accessToken: result.access_token, refreshToken: result.refresh_token, email: user.email });
    } catch {
      markSignInLinkFailed(); // shown in the sign-in box (linkError state)
    }
    goAfterSignIn();
  }
}

// Friendly direct links: bhs87.com/yearbook, /dashboard, /availability, ?tab=…,
// #tab=…, #?tab=…, #/tab=… all become the canonical #/?tab=… hash route.
const SHORT_TABS: Record<string, string> = { "missing-photos": "missing-photos", yearbook: "yearbook", dashboard: "dashboard", availability: "entry", entry: "entry", poll: "poll", polls: "poll" };
function normalizeDirectLink() {
  const { pathname, search, hash } = window.location;
  if (hash.includes("access_token=") || hash.includes("token_hash=") || /^#(error|error_code)=/.test(hash)) return; // auth redirects handled separately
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
