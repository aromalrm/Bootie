export interface Vec {
  x: number;
  y: number;
}

export const vec = (x = 0, y = 0): Vec => ({ x, y });
export const len = (x: number, y: number) => Math.hypot(x, y);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Axis-aligned rectangle in overlay-local logical pixels (y grows downward). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
