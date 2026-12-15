// Public memorial pages: bhs87.com/in-memory and bhs87.com/in-memory/<slug> (owner-approved 2026-12-15).
// Plain HTML built on the server from public data only (database call memorial_public_pages: approved
// photos and words, authors as initials ("D.M."; full names only when signed in), never life stories), so search engines and link previews
// (Facebook, WhatsApp, texts) see the real page. Same look as /class-of-1987.

export const SITE = "https://bhs87.com";
export const PHOTO_BUCKET = "missing-photos";
export const STATIC_PREFIX = "uploads/static/";

export type Box = [number, number, number, number];
export interface PublicTribute { id: string; author: string; body: string; created_at: string }
export interface PublicPhoto { id: string; path: string; caption: string | null }
export interface PublicMemorial {
  slug: string; key: string; name: string; page: number | null; box: Box | null;
  died_year: number | null; died_on: string | null;
  photo_path: string | null; missing_photo_path: string | null;
  photos: PublicPhoto[]; tributes: PublicTribute[]; updated_at: string | null;
}

// ---------------------------------------------------------------- data
function supabaseEnv(): { url: string; key: string } {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase settings are missing.");
  return { url, key };
}

export async function fetchPublicMemorials(): Promise<PublicMemorial[]> {
  const { url, key } = supabaseEnv();
  const res = await fetch(`${url}/rest/v1/rpc/memorial_public_pages`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: "{}",
  });
  if (!res.ok) throw new Error(`memorial_public_pages ${res.status}`);
  return (await res.json()) as PublicMemorial[];
}

/** Bytes of a stored photo (approved ones only can be signed with the public key) or a static file on bhs87.com. */
export async function fetchPhotoBytes(path: string): Promise<Buffer | null> {
  if (path.startsWith(STATIC_PREFIX)) return fetchBytes(`${SITE}/missing/${path.slice(STATIC_PREFIX.length)}`);
  const { url, key } = supabaseEnv();
  const res = await fetch(`${url}/storage/v1/object/sign/${PHOTO_BUCKET}`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 120, paths: [path] }),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as { signedURL?: string | null; error?: string | null }[];
  const signed = rows[0]?.signedURL;
  return signed ? fetchBytes(`${url}/storage/v1${signed}`) : null;
}
export async function fetchBytes(u: string): Promise<Buffer | null> {
  const res = await fetch(u);
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
export const pageImageUrl = (page: number) => `${SITE}/yearbook/page-${String(page).padStart(3, "0")}.jpg`;

// ---------------------------------------------------------------- words
export function hasPortrait(m: Pick<PublicMemorial, "photo_path" | "missing_photo_path" | "page" | "box">): boolean {
  return !!(m.photo_path || m.missing_photo_path || (m.page && m.box));
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function dateLabel(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
export function diedLabel(m: Pick<PublicMemorial, "died_year" | "died_on">): string | null {
  return m.died_on ? dateLabel(m.died_on) : m.died_year ? String(m.died_year) : null;
}
export function pageTitle(name: string): string {
  const options = [`${name} · In Memory | Balboa High Class of 1987`, `${name} · In Memory | BHS Class of '87`, `${name} | In Memory, BHS '87`, `${name} | BHS '87`];
  return options.find((t) => t.length <= 60) ?? name.slice(0, 60);
}
/** 120–155 characters (site rule since PR #56). */
export function pageDescription(m: Pick<PublicMemorial, "name" | "died_year" | "died_on">): string {
  const died = diedLabel(m);
  const head = `Remembering ${m.name}, Balboa High School Class of 1987, Panama Canal Zone.`;
  const tails = [
    died ? ` Passed away ${died}. Read and share memories from classmates.` : " Read and share memories and words from classmates on bhs87.com.",
    " Read and share memories from classmates.",
    " Memories from classmates.",
    "",
  ];
  for (const t of tails) {
    const s = head + t;
    if (s.length <= 155) return s.length >= 120 ? s : (s + " The BHS '87 class remembers.").slice(0, 155);
  }
  return head.slice(0, 152) + "…";
}
export const INDEX_TITLE = "In Memory | Balboa High School Class of 1987, Canal Zone";
export const INDEX_DESCRIPTION = "Remembering the classmates we've lost from the Balboa High School Class of 1987, Panama Canal Zone: portraits, photos and words from the class.";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const jsonLd = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");
const paragraphs = (t: string) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
export const memorialUrl = (slug: string) => `${SITE}/in-memory/${slug}`;
export const appUrl = (key: string) => `/#/?tab=in-memory&person=${encodeURIComponent(key)}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// ---------------------------------------------------------------- shared shell
const STYLE = `
:root { --bg: hsl(42 30% 96%); --fg: hsl(30 14% 13%); --card: hsl(43 40% 99%); --border: hsl(40 13% 85%); --muted: hsl(30 8% 40%);
  --primary: hsl(156 30% 25%); --primary-fg: hsl(42 38% 98%); --accent: hsl(38 34% 89%); --frame: #e8dfcb; }
@media (prefers-color-scheme: dark) { :root { --bg: hsl(30 10% 9%); --fg: hsl(40 20% 92%); --card: hsl(30 9% 12%); --border: hsl(30 8% 22%);
  --muted: hsl(40 8% 66%); --primary: hsl(156 30% 52%); --primary-fg: hsl(30 10% 9%); --accent: hsl(30 9% 17%); --frame: hsl(35 15% 22%); } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 "Switzer", system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: var(--primary); }
.wrap { max-width: 860px; margin: 0 auto; padding: 0 20px; }
header.top { border-bottom: 1px solid var(--border); }
header.top .wrap { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 14px; padding-bottom: 14px; }
.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--fg); font-weight: 600; font-size: 14px; }
.brand img { width: 36px; height: 36px; border-radius: 50%; object-fit: cover; }
.btn { display: inline-block; background: var(--primary); color: var(--primary-fg); text-decoration: none; font-weight: 600; border-radius: 999px; padding: 12px 28px; }
.btn.small { padding: 7px 16px; font-size: 14px; }
.btn.ghost { background: transparent; color: var(--primary); border: 1px solid var(--primary); }
h1, h2, h3 { font-family: "Boska", Georgia, serif; line-height: 1.2; }
h1 { font-size: clamp(30px, 5vw, 44px); margin: 0 0 8px; }
h2 { font-size: 26px; margin: 0 0 16px; }
.hero { text-align: center; padding: 40px 0 28px; }
.kicker { text-transform: uppercase; letter-spacing: .12em; font-size: 12px; color: var(--muted); margin: 18px 0 6px; }
.lede { font-size: 18px; color: var(--muted); max-width: 640px; margin: 0 auto 22px; }
.note { font-size: 13px; color: var(--muted); margin-top: 10px; }
.portrait { width: 200px; aspect-ratio: 4 / 5; margin: 0 auto; border-radius: 14px; overflow: hidden; background: var(--frame); box-shadow: 0 4px 16px rgb(0 0 0 / .15); }
.portrait img { width: 100%; height: 100%; object-fit: cover; display: block; }
.portrait.empty { display: flex; align-items: center; justify-content: center; font-family: "Boska", Georgia, serif; font-size: 56px; color: hsl(38 25% 45%); }
section { padding: 28px 0; border-top: 1px solid var(--border); }
.gallery { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); }
.gallery figure { margin: 0; }
.gallery a { display: block; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--frame); }
.gallery img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gallery figcaption { font-size: 13px; color: var(--muted); margin-top: 4px; }
.words { display: grid; gap: 12px; }
.word { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; }
.word p { margin: 0 0 8px; } .word .by { font-size: 14px; color: var(--muted); margin: 0; }
.people { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); list-style: none; padding: 0; margin: 0; }
.people a { display: block; text-decoration: none; color: var(--fg); }
.people .portrait { width: 100%; box-shadow: none; border: 1px solid var(--border); }
.people .nm { display: block; font-weight: 600; margin-top: 8px; line-height: 1.3; }
.people .yr { display: block; font-size: 13px; color: var(--muted); }
.others { display: flex; flex-wrap: wrap; gap: 8px 16px; padding: 0; margin: 0; list-style: none; }
.cta { text-align: center; background: var(--accent); border-radius: 16px; padding: 28px 20px; margin: 12px 0 36px; border: none; }
footer { border-top: 1px solid var(--border); padding: 22px 0; text-align: center; font-size: 13px; color: var(--muted); }`;

function shell(o: { title: string; description: string; canonical: string; ogImage: string; ogImageAlt: string; ld: unknown; body: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(o.title)}</title>
  <meta name="description" content="${esc(o.description)}" />
  <link rel="canonical" href="${esc(o.canonical)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#2d5242" />
  <meta property="og:type" content="profile" />
  <meta property="og:site_name" content="BHS87 · Balboa High School Class of 1987" />
  <meta property="og:url" content="${esc(o.canonical)}" />
  <meta property="og:title" content="${esc(o.title)}" />
  <meta property="og:description" content="${esc(o.description)}" />
  <meta property="og:image" content="${esc(o.ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${esc(o.ogImageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(o.title)}" />
  <meta name="twitter:description" content="${esc(o.description)}" />
  <meta name="twitter:image" content="${esc(o.ogImage)}" />
  <link rel="icon" type="image/png" href="/favicon.png" />
  <link rel="apple-touch-icon" href="/reunion-logo.jpg" />
  <link rel="preconnect" href="https://api.fontshare.com" />
  <link href="https://api.fontshare.com/v2/css?f[]=boska@500,600&f[]=switzer@400,500,600&display=swap" rel="stylesheet" />
  <script type="application/ld+json">${jsonLd(o.ld)}</script>
  <style>${STYLE}</style>
</head>
<body>
  <header class="top">
    <div class="wrap">
      <a class="brand" href="/"><img src="/reunion-logo.jpg" alt="" width="36" height="36" />BHS87 · Class of 1987</a>
      <a class="btn small" href="/in-memory">In Memory</a>
    </div>
  </header>
  <main class="wrap">
${o.body}
  </main>
  <footer>
    <div class="wrap">
      BHS87 · Balboa High School Class of 1987 · Canal Zone ·
      <a href="/">Planner</a> · <a href="/class-of-1987">Class of 1987</a> · <a href="/in-memory">In Memory</a> · <a href="/about">About &amp; FAQ</a> · <a href="/yearbook">Yearbook</a>
    </div>
  </footer>
</body>
</html>
`;
}

const SCHOOL = { "@type": "HighSchool", "@id": `${SITE}/#school`, name: "Balboa High School",
  address: { "@type": "PostalAddress", addressLocality: "Balboa", addressRegion: "Panama Canal Zone", addressCountry: "PA" } };

function portraitHtml(m: PublicMemorial, cls = "portrait"): string {
  return hasPortrait(m)
    ? `<div class="${cls}"><img src="/in-memory/${esc(m.slug)}/portrait.jpg" alt="${esc(m.name)}, Balboa High School Class of 1987" loading="lazy" /></div>`
    : `<div class="${cls} empty" aria-hidden="true">${esc(firstName(m.name).slice(0, 1))}</div>`;
}

// ---------------------------------------------------------------- one classmate
export function renderMemorialPage(m: PublicMemorial, all: PublicMemorial[]): string {
  const url = memorialUrl(m.slug);
  const died = diedLabel(m);
  const first = firstName(m.name);
  const ogImage = hasPortrait(m) ? `${url}/share.jpg` : `${SITE}/og-image.jpg`;
  const deathDate = m.died_on ?? (m.died_year ? String(m.died_year) : undefined);
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "ProfilePage", "@id": `${url}#webpage`, url, name: pageTitle(m.name), inLanguage: "en",
      isPartOf: { "@id": `${SITE}/#website` }, ...(m.updated_at ? { dateModified: m.updated_at } : {}),
      mainEntity: { "@type": "Person", "@id": `${url}#person`, name: m.name, ...(deathDate ? { deathDate } : {}),
        ...(hasPortrait(m) ? { image: `${url}/portrait.jpg` } : {}), alumniOf: SCHOOL },
      ...(m.tributes.length ? { comment: m.tributes.map((t) => ({ "@type": "Comment", text: t.body, dateCreated: t.created_at, author: { "@type": "Person", name: t.author } })) } : {}) },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "bhs87.com", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "In Memory", item: `${SITE}/in-memory` },
      { "@type": "ListItem", position: 3, name: m.name, item: url } ] },
  ] };
  const gallery = m.photos.length ? `
    <section aria-labelledby="photos">
      <h2 id="photos">Photos</h2>
      <div class="gallery">${m.photos.map((p) => `
        <figure><a href="/in-memory/${esc(m.slug)}/photo/${esc(p.id)}.jpg"><img src="/in-memory/${esc(m.slug)}/photo/${esc(p.id)}.jpg" alt="${esc(p.caption ?? `Photo of ${m.name}`)}" loading="lazy" /></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`).join("")}
      </div>
    </section>` : "";
  const words = m.tributes.length
    ? `<div class="words">${m.tributes.map((t) => `
        <article class="word">${paragraphs(t.body).map((p) => `<p>${esc(p)}</p>`).join("")}<p class="by">${esc(t.author)} · ${esc(dateLabel(t.created_at))}</p></article>`).join("")}
      </div>`
    : `<p>No words yet. Did you know ${esc(first)}? Be the first to share a memory.</p>`;
  const others = all.filter((o) => o.slug !== m.slug);
  const body = `
    <div class="hero">
      ${portraitHtml(m)}
      <p class="kicker">In Memory · Balboa High School Class of 1987</p>
      <h1>${esc(m.name)}</h1>
      ${died ? `<p class="lede">Passed away ${esc(died)}</p>` : ""}
      <p class="lede">Remembered by the Balboa High School Class of 1987, Balboa, Panama Canal Zone.</p>
      <a class="btn" href="${esc(appUrl(m.key))}">Share a memory of ${esc(first)}</a>
      <p class="note">Classmates sign in on bhs87.com to post; an organizer reads every message before it appears. Family and friends: ask a classmate to share your words.</p>
    </div>
    ${gallery}
    <section aria-labelledby="words">
      <h2 id="words">Words from classmates</h2>
      ${words}
    </section>
    ${others.length ? `<section aria-labelledby="others">
      <h2 id="others">We also remember</h2>
      <ul class="others">${others.map((o) => `<li><a href="/in-memory/${esc(o.slug)}">${esc(o.name)}</a></li>`).join("")}</ul>
    </section>` : ""}
    <section class="cta">
      <h2>Know of a classmate we've lost?</h2>
      <a class="btn ghost" href="/#/?tab=report-passing">Let the organizers know</a>
    </section>`;
  return shell({ title: pageTitle(m.name), description: pageDescription(m), canonical: url, ogImage, ogImageAlt: `${m.name}, Balboa High School Class of 1987`, ld, body });
}

// ---------------------------------------------------------------- index
export function renderIndexPage(all: PublicMemorial[]): string {
  const url = `${SITE}/in-memory`;
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${url}#webpage`, url, name: INDEX_TITLE, description: INDEX_DESCRIPTION, inLanguage: "en",
      isPartOf: { "@id": `${SITE}/#website` }, about: SCHOOL,
      mainEntity: { "@type": "ItemList", numberOfItems: all.length,
        itemListElement: all.map((m, i) => ({ "@type": "ListItem", position: i + 1, url: memorialUrl(m.slug), name: m.name })) } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "bhs87.com", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "In Memory", item: url } ] },
  ] };
  const body = `
    <div class="hero">
      <p class="kicker">Balboa High School · Class of 1987 · Canal Zone</p>
      <h1>In Memory</h1>
      <p class="lede">The classmates we've lost from the Balboa High School Class of 1987. Each page holds their portrait, photos, and words from the class.</p>
    </div>
    <section aria-label="Classmates">
      <ul class="people">${all.map((m) => {
        const d = diedLabel(m);
        return `
        <li><a href="/in-memory/${esc(m.slug)}">${portraitHtml(m)}<span class="nm">${esc(m.name)}</span>${d ? `<span class="yr">${esc(d)}</span>` : ""}</a></li>`;
      }).join("")}
      </ul>
    </section>
    <section class="cta">
      <h2>Know of a classmate we've lost?</h2>
      <a class="btn ghost" href="/#/?tab=report-passing">Let the organizers know</a>
      <p class="note">Classmates can share memories on each page after signing in to bhs87.com.</p>
    </section>`;
  return shell({ title: INDEX_TITLE, description: INDEX_DESCRIPTION, canonical: url, ogImage: `${SITE}/og-image.jpg`, ogImageAlt: "Balboa High School, The Class of 1987, 40th Reunion logo", ld, body });
}

export function renderNotFound(): string {
  return shell({ title: "Not found | In Memory, BHS '87", description: INDEX_DESCRIPTION, canonical: `${SITE}/in-memory`, ogImage: `${SITE}/og-image.jpg`,
    ogImageAlt: "Balboa High School, The Class of 1987, 40th Reunion logo", ld: {},
    body: `<div class="hero"><h1>Page not found</h1><p class="lede">That page isn't here. See everyone on the <a href="/in-memory">In Memory</a> page.</p></div>` })
    .replace('content="index, follow, max-image-preview:large"', 'content="noindex"');
}

export function renderSitemap(all: PublicMemorial[]): string {
  const day = (s: string | null) => (s ?? "").slice(0, 10);
  const latest = all.map((m) => day(m.updated_at)).filter(Boolean).sort().pop();
  const entry = (loc: string, lastmod: string | undefined, pri: string) =>
    `  <url>\n    <loc>${esc(loc)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ""}    <changefreq>weekly</changefreq>\n    <priority>${pri}</priority>\n  </url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    entry(`${SITE}/in-memory`, latest, "0.7"),
    ...all.map((m) => entry(memorialUrl(m.slug), day(m.updated_at) || undefined, "0.6")),
  ].join("\n")}\n</urlset>\n`;
}

/** Slug from the request: ?slug=… (rewrite) or /in-memory/<slug>/… (original path). */
export function slugFrom(reqUrl: string | undefined): string | null {
  const u = new URL(reqUrl ?? "/", "https://x");
  const q = u.searchParams.get("slug");
  const s = q ?? u.pathname.match(/^\/in-memory\/([a-z0-9-]+)/)?.[1] ?? null;
  return s && /^[a-z0-9-]{1,80}$/.test(s) ? s : null;
}
