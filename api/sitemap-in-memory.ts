// bhs87.com/sitemap-in-memory.xml: the In Memory pages, listed in robots.txt next to the main sitemap.
import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchPublicMemorials, renderSitemap } from "./_lib/memorial-site.js";

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  try {
    const xml = renderSitemap(await fetchPublicMemorials());
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
    res.end(xml);
  } catch {
    res.statusCode = 503;
    res.setHeader("Cache-Control", "no-store");
    res.end();
  }
}
