// bhs87.com/in-memory (index) and bhs87.com/in-memory/<slug> (one classmate). See api/_lib/memorial-site.ts.
import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchPublicMemorials, renderIndexPage, renderMemorialPage, renderNotFound, slugFrom } from "./_lib/memorial-site.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try {
    const all = await fetchPublicMemorials();
    const slug = slugFrom(req.url);
    if (!slug) {
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=600, stale-while-revalidate=86400");
      res.end(renderIndexPage(all));
      return;
    }
    const m = all.find((x) => x.slug === slug);
    if (!m) {
      res.statusCode = 404;
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
      res.end(renderNotFound());
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=600, stale-while-revalidate=86400");
    res.end(renderMemorialPage(m, all));
  } catch {
    res.statusCode = 503;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", "60");
    res.end("<!doctype html><title>Try again shortly</title><p>This page couldn't load just now. Please try again in a minute.</p>");
  }
}
