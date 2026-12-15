// Images for the public memorial pages:
//   /in-memory/<slug>/portrait.jpg   portrait (uploaded photo, Missing photo, or cropped from the '87 yearbook page)
//   /in-memory/<slug>/share.jpg      1200×630 link-preview card (portrait on the class green)
//   /in-memory/<slug>/photo/<id>.jpg an approved gallery photo
// Only what memorial_public_pages returns (approved items) can be served.
import type { IncomingMessage, ServerResponse } from "node:http";
import sharp from "sharp";
import { fetchBytes, fetchPhotoBytes, fetchPublicMemorials, pageImageUrl, slugFrom, type PublicMemorial } from "./_lib/memorial-site.js";

async function portraitBytes(m: PublicMemorial): Promise<Buffer | null> {
  const path = m.photo_path ?? m.missing_photo_path;
  if (path) return fetchPhotoBytes(path);
  if (m.page && m.box) {
    const scan = await fetchBytes(pageImageUrl(m.page));
    if (!scan) return null;
    const meta = await sharp(scan).metadata();
    const W = meta.width ?? 980, H = meta.height ?? 1268;
    const [l, t, w, h] = m.box;
    const left = Math.max(0, Math.round((l / 100) * W)), top = Math.max(0, Math.round((t / 100) * H));
    const width = Math.min(W - left, Math.round((w / 100) * W)), height = Math.min(H - top, Math.round((h / 100) * H));
    return sharp(scan).extract({ left, top, width, height }).jpeg({ quality: 90 }).toBuffer();
  }
  return null;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const u = new URL(req.url ?? "/", "https://x");
  const slug = slugFrom(req.url);
  const v = u.searchParams.get("v") ?? (u.pathname.endsWith("/share.jpg") ? "share" : u.pathname.includes("/photo/") ? "photo" : "portrait");
  const id = u.searchParams.get("id") ?? u.pathname.match(/\/photo\/([0-9a-f-]{36})\.jpg$/)?.[1] ?? null;
  const fail = (code: number) => { res.statusCode = code; res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60"); res.end(); };
  try {
    if (!slug) return fail(404);
    const m = (await fetchPublicMemorials()).find((x) => x.slug === slug);
    if (!m) return fail(404);
    let out: Buffer | null = null;
    if (v === "photo") {
      const p = m.photos.find((x) => x.id === id);
      const raw = p ? await fetchPhotoBytes(p.path) : null;
      out = raw ? await sharp(raw).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer() : null;
    } else {
      const raw = await portraitBytes(m);
      if (!raw && v === "share") {
        res.statusCode = 302; res.setHeader("Location", "/og-image.jpg"); res.setHeader("Cache-Control", "public, max-age=0, s-maxage=600"); res.end(); return;
      }
      if (raw && v === "share") {
        const face = await sharp(raw).rotate().resize({ height: 560, width: 700, fit: "inside" }).jpeg({ quality: 90 }).toBuffer();
        const fm = await sharp(face).metadata();
        const fw = fm.width ?? 448, fh = fm.height ?? 560;
        const frame = await sharp({ create: { width: fw + 16, height: fh + 16, channels: 3, background: "#e8dfcb" } })
          .composite([{ input: face, left: 8, top: 8 }]).jpeg().toBuffer();
        out = await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#2d5242" } })
          .composite([{ input: frame, left: Math.round((1200 - fw - 16) / 2), top: Math.round((630 - fh - 16) / 2) }])
          .jpeg({ quality: 85 }).toBuffer();
      } else if (raw) {
        out = await sharp(raw).rotate().resize({ width: 480, height: 600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      }
    }
    if (!out) return fail(404);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    res.end(out);
  } catch {
    fail(503);
  }
}
