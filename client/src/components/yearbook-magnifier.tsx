import { useRef, useState } from "react";

/**
 * Magnifying lens over the yearbook (owner, 2026-12-11): like a shop's product zoom or a phone's accessibility
 * magnifier, so the small print in the 1987 scans is easy to read. While it's on, this layer sits over the book
 * (so dragging doesn't turn pages): move the mouse, or drag a finger, and a round lens shows that spot enlarged.
 * On touch screens the lens floats above the finger so the finger doesn't cover what's being read.
 */
export function YearbookMagnifier({ zoom, onDone }: { zoom: number; onDone?: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<{ x: number; y: number; src: string; photos: { src: string; l: number; t: number; w: number; h: number }[]; w: number; h: number; px: number; py: number; touch: boolean } | null>(null);

  const update = (clientX: number, clientY: number, touch: boolean) => {
    const host = layer.current;
    if (!host) return;
    // Find the page scan under the pointer by position (the book's pages ignore pointer events, so
    // elementsFromPoint can't see them). Only pages on show have a size; the last match is the top one.
    const scope = host.parentElement ?? document;
    const img = Array.from(scope.querySelectorAll<HTMLImageElement>(".yearbook-page img[data-yb-scan]"))
      .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom; })
      .pop();
    if (!img) { setLens(null); return; }
    const r = img.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    // Past-reunion photos lying over the scan are enlarged with it.
    const photos = Array.from(img.parentElement?.querySelectorAll<HTMLImageElement>("img[data-yb-reunion]") ?? []).map((el) => {
      const b = el.getBoundingClientRect();
      return { src: el.currentSrc || el.src, l: b.left - r.left, t: b.top - r.top, w: b.width, h: b.height };
    });
    setLens({ x: clientX - hr.left, y: clientY - hr.top, src: img.currentSrc || img.src, photos, w: r.width, h: r.height, px: clientX - r.left, py: clientY - r.top, touch });
  };

  const size = lens?.touch ? 150 : 190;
  const half = size / 2;
  // Touch: lens sits above the finger; mouse: centred on the pointer.
  const top = lens ? (lens.touch ? lens.y - size - 24 : lens.y - half) : 0;
  return (
    <div
      ref={layer}
      className="absolute inset-0 z-30 cursor-zoom-in touch-none"
      data-testid="yearbook-magnifier"
      onPointerMove={(e) => update(e.clientX, e.clientY, e.pointerType !== "mouse")}
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); update(e.clientX, e.clientY, e.pointerType !== "mouse"); }}
      onPointerUp={(e) => { if (e.pointerType !== "mouse") setLens(null); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") setLens(null); }}
      onDoubleClick={onDone}
    >
      {lens && (
        <div
          className="pointer-events-none absolute overflow-hidden rounded-full border-4 border-white shadow-[0_6px_24px_rgba(0,0,0,.45)] ring-1 ring-black/30"
          data-testid="yearbook-magnifier-lens"
          style={{
            width: size, height: size, left: lens.x - half, top: Math.max(4, top),
            backgroundColor: "#f4ecd8",
            backgroundImage: `url("${lens.src}")`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${lens.w * zoom}px ${lens.h * zoom}px`,
            backgroundPosition: `${-(lens.px * zoom - half)}px ${-(lens.py * zoom - half)}px`,
          }}
        >
          {lens.photos.map((p) => (
            <img key={p.src} src={p.src} alt="" className="absolute max-w-none object-cover"
              style={{ left: p.l * zoom - (lens.px * zoom - half), top: p.t * zoom - (lens.py * zoom - half), width: p.w * zoom, height: p.h * zoom }} />
          ))}
        </div>
      )}
    </div>
  );
}
