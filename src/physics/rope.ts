import type { Vec } from "./vec";

/**
 * Visual rope: a Verlet particle chain pinned at both ends.
 * The pull on the ball is computed separately (see world.ts); this only
 * decides how the rope looks (droops when slack, straight when taut).
 */
export class Rope {
  pts: Vec[] = [];
  prev: Vec[] = [];

  constructor(readonly segments = 16) {}

  reset(a: Vec, b: Vec) {
    this.pts = [];
    for (let i = 0; i <= this.segments; i++) {
      const t = i / this.segments;
      this.pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    this.prev = this.pts.map((p) => ({ ...p }));
  }

  step(dt: number, a: Vec, b: Vec, length: number, gravity: number) {
    const n = this.segments;
    if (this.pts.length !== n + 1) this.reset(a, b);
    const damp = 0.985;
    for (let i = 1; i < n; i++) {
      const p = this.pts[i];
      const q = this.prev[i];
      const vx = (p.x - q.x) * damp;
      const vy = (p.y - q.y) * damp;
      q.x = p.x;
      q.y = p.y;
      p.x += vx;
      p.y += vy + gravity * dt * dt;
    }
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    const rest = Math.max(length, span) / n;
    for (let iter = 0; iter < 14; iter++) {
      this.pts[0].x = a.x;
      this.pts[0].y = a.y;
      this.pts[n].x = b.x;
      this.pts[n].y = b.y;
      for (let i = 0; i < n; i++) {
        const p = this.pts[i];
        const q = this.pts[i + 1];
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d <= rest) continue; // a rope can't push
        const diff = (d - rest) / d;
        const pinnedP = i === 0;
        const pinnedQ = i + 1 === n;
        const wp = pinnedP ? 0 : pinnedQ ? 1 : 0.5;
        const wq = pinnedQ ? 0 : pinnedP ? 1 : 0.5;
        p.x += dx * diff * wp;
        p.y += dy * diff * wp;
        q.x -= dx * diff * wq;
        q.y -= dy * diff * wq;
      }
    }
  }

  /** Largest distance a free rope point moved last step (for idle detection). */
  motion(): number {
    let m = 0;
    for (let i = 1; i < this.pts.length - 1; i++) {
      m = Math.max(m, Math.abs(this.pts[i].x - this.prev[i].x) + Math.abs(this.pts[i].y - this.prev[i].y));
    }
    return m;
  }
}
