import type { Rect } from "./vec";

/** A horizontal one-way platform: the visible part of a window's top edge. */
export interface Segment {
  y: number;
  x1: number;
  x2: number;
}

/**
 * Turn window rects (front-most first) into the visible parts of their top edges.
 * An edge is hidden where a window in front of it covers that line.
 */
export function visibleTopEdges(rects: Rect[], minWidth = 6): Segment[] {
  const out: Segment[] = [];
  rects.forEach((r, i) => {
    let pieces: [number, number][] = [[r.x, r.x + r.w]];
    for (let j = 0; j < i && pieces.length; j++) {
      const f = rects[j];
      if (r.y < f.y || r.y > f.y + f.h) continue;
      const fx1 = f.x;
      const fx2 = f.x + f.w;
      const next: [number, number][] = [];
      for (const [a, b] of pieces) {
        if (fx2 <= a || fx1 >= b) {
          next.push([a, b]);
          continue;
        }
        if (fx1 > a) next.push([a, fx1]);
        if (fx2 < b) next.push([fx2, b]);
      }
      pieces = next;
    }
    for (const [a, b] of pieces) if (b - a >= minWidth) out.push({ y: r.y, x1: a, x2: b });
  });
  return out;
}

export interface Contact {
  /** Unit normal pointing from the surface toward the ball. */
  nx: number;
  ny: number;
  depth: number;
}

/**
 * One-way platform test for a ball at (x, y) with radius r that was at prevY.
 * Lands on the flat top, or on a rounded end so balls roll off edges.
 */
export function ballVsSegment(x: number, y: number, prevY: number, r: number, s: Segment): Contact | null {
  // Only when coming from above: the ball centre was above the edge last step.
  if (prevY > s.y + 0.5) return null;
  if (x >= s.x1 && x <= s.x2) {
    const depth = y + r - s.y;
    if (depth > 0 && y <= s.y) return { nx: 0, ny: -1, depth };
    return null;
  }
  const cx = x < s.x1 ? s.x1 : s.x2;
  const dx = x - cx;
  const dy = y - s.y;
  const d = Math.hypot(dx, dy);
  if (d >= r || d < 1e-6 || dy > 0) return null;
  return { nx: dx / d, ny: dy / d, depth: r - d };
}
