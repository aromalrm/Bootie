import { Rope } from "./rope";
import { ballVsSegment, visibleTopEdges, type Segment } from "./collide";
import { clamp, type Rect, type Vec } from "./vec";

export const BASE_GRAVITY = 2200; // px/s²
const BASE_SPRING = 60; // px/s² of pull per px of stretch
const MAX_STRETCH = 2.6; // rope can stretch to this × its length while dragging
const MAX_THROW = 4200; // px/s
const REST_SPEED = 55; // below this a bounce stops instead of jittering

export interface WorldParams {
  radius: number;
  gravity: number; // multiplier
  bounciness: number;
  ropeStiffness: number; // multiplier
  ropeLength: number;
  ropeEnabled: boolean;
  windowCollisions: boolean;
}

/** Playable area in overlay-local logical pixels. */
export interface Bounds {
  width: number;
  height: number;
  /** Top of the usable area (below the menu bar). */
  top: number;
  /** Bottom of the usable area (above the Dock / taskbar). */
  floor: number;
}

export interface Ball {
  pos: Vec;
  vel: Vec;
  angle: number;
  spin: number;
  /** 0 – 0.35, decays; used for squash & stretch when drawing. */
  squash: number;
  squashAngle: number;
}

export class World {
  ball: Ball = { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, angle: 0, spin: 0, squash: 0, squashAngle: 0 };
  anchor: Vec = { x: 0, y: 0 };
  rope = new Rope();
  platforms: Segment[] = [];
  bounds: Bounds = { width: 800, height: 600, top: 0, floor: 600 };
  dragging = false;
  grounded = false;
  onImpact: (speed: number) => void = () => {};
  private dragTarget: Vec = { x: 0, y: 0 };

  constructor(public p: WorldParams) {}

  setBounds(b: Bounds) {
    this.bounds = b;
  }

  setWindows(rects: Rect[]) {
    this.platforms = this.p.windowCollisions ? visibleTopEdges(rects) : [];
  }

  /** Put the ball back under the anchor, at rest. */
  reset() {
    const b = this.ball;
    b.pos = { x: this.anchor.x, y: Math.min(this.anchor.y + this.p.ropeLength, this.bounds.floor - this.p.radius) };
    b.vel = { x: 0, y: 0 };
    b.spin = 0;
    b.squash = 0;
    this.rope.reset(this.anchor, b.pos);
  }

  grab() {
    this.dragging = true;
    this.dragTarget = { ...this.ball.pos };
  }

  dragTo(p: Vec) {
    this.dragTarget = { ...p };
  }

  release(vel: Vec) {
    this.dragging = false;
    const s = Math.hypot(vel.x, vel.y);
    const k = s > MAX_THROW ? MAX_THROW / s : 1;
    this.ball.vel = { x: vel.x * k, y: vel.y * k };
    this.ball.spin = this.ball.vel.x / this.p.radius;
  }

  /** How far the rope is currently stretched past its length (0 when slack). */
  stretch(): number {
    if (!this.p.ropeEnabled) return 0;
    const d = Math.hypot(this.ball.pos.x - this.anchor.x, this.ball.pos.y - this.anchor.y);
    return Math.max(0, d - this.p.ropeLength);
  }

  step(dt: number) {
    dt = Math.min(dt, 1 / 20); // don't explode after a stall
    const sub = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / sub;
    for (let i = 0; i < sub; i++) this.substep(h);
    const g = BASE_GRAVITY * this.p.gravity;
    if (this.p.ropeEnabled) this.rope.step(dt, this.anchor, this.ball.pos, this.p.ropeLength, g * 0.6);
    const b = this.ball;
    b.squash *= Math.exp(-14 * dt);
    b.angle += b.spin * dt;
  }

  private substep(h: number) {
    const b = this.ball;
    const { radius: r, ropeEnabled, ropeLength } = this.p;

    if (this.dragging) {
      let t = { ...this.dragTarget };
      if (ropeEnabled) {
        const dx = t.x - this.anchor.x;
        const dy = t.y - this.anchor.y;
        const d = Math.hypot(dx, dy);
        const max = ropeLength * MAX_STRETCH;
        if (d > max) t = { x: this.anchor.x + (dx / d) * max, y: this.anchor.y + (dy / d) * max };
      }
      t.x = clamp(t.x, r, this.bounds.width - r);
      t.y = clamp(t.y, this.bounds.top + r, this.bounds.floor - r);
      b.vel = { x: (t.x - b.pos.x) / h, y: (t.y - b.pos.y) / h };
      b.pos = t;
      b.spin *= 0.9;
      this.grounded = false;
      return;
    }

    let ax = 0;
    let ay = BASE_GRAVITY * this.p.gravity;

    if (ropeEnabled) {
      const dx = b.pos.x - this.anchor.x;
      const dy = b.pos.y - this.anchor.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      const over = d - ropeLength;
      if (over > 0) {
        const k = BASE_SPRING * this.p.ropeStiffness;
        const ux = dx / d;
        const uy = dy / d;
        const along = b.vel.x * ux + b.vel.y * uy; // speed away from anchor
        const c = 2 * Math.sqrt(k) * 0.12; // light damping keeps the bungee lively
        const f = -k * over - c * along;
        ax += f * ux;
        ay += f * uy;
      }
    }

    // Semi-implicit Euler + a touch of air drag.
    const drag = Math.exp(-0.25 * h);
    b.vel.x = (b.vel.x + ax * h) * drag;
    b.vel.y = (b.vel.y + ay * h) * drag;
    const prevY = b.pos.y;
    b.pos.x += b.vel.x * h;
    b.pos.y += b.vel.y * h;

    this.grounded = false;
    const e = this.p.bounciness;

    // Screen edges.
    const { width, top, floor } = this.bounds;
    if (b.pos.x < r) this.hit(1, 0, r - b.pos.x, e);
    if (b.pos.x > width - r) this.hit(-1, 0, b.pos.x - (width - r), e);
    if (b.pos.y < top + r) this.hit(0, 1, top + r - b.pos.y, e);
    if (b.pos.y > floor - r) this.hit(0, -1, b.pos.y - (floor - r), e);

    // Window top edges.
    for (const s of this.platforms) {
      const c = ballVsSegment(b.pos.x, b.pos.y, prevY, r, s);
      if (c) this.hit(c.nx, c.ny, c.depth, e);
    }

    if (this.grounded) {
      // Rolling: friction slows it and the spin matches the ground speed.
      b.vel.x *= Math.exp(-1.1 * h);
      if (Math.abs(b.vel.x) < 4) b.vel.x = 0;
      b.spin = b.vel.x / r;
    } else {
      b.spin *= Math.exp(-0.4 * h);
    }
  }

  /** Resolve a contact with outward normal (nx, ny). */
  private hit(nx: number, ny: number, depth: number, e: number) {
    const b = this.ball;
    b.pos.x += nx * depth;
    b.pos.y += ny * depth;
    const vn = b.vel.x * nx + b.vel.y * ny;
    if (ny < -0.5) this.grounded = true;
    if (vn >= 0) return; // already separating
    const speed = -vn;
    const keep = speed < REST_SPEED ? 0 : e;
    b.vel.x -= (1 + keep) * vn * nx;
    b.vel.y -= (1 + keep) * vn * ny;
    if (speed > 140) {
      b.squash = Math.max(b.squash, Math.min(0.35, speed / 6000));
      b.squashAngle = Math.atan2(ny, nx);
      this.onImpact(speed);
    }
  }

  /** True when nothing visible is moving, so the frame loop can sleep. */
  atRest(): boolean {
    if (this.dragging) return false;
    const v = this.ball.vel;
    return Math.hypot(v.x, v.y) < 3 && this.ball.squash < 0.01 && (!this.p.ropeEnabled || this.rope.motion() < 0.05);
  }
}
