import { describe, expect, it } from "vitest";
import { ballVsSegment, visibleTopEdges } from "../src/physics/collide";
import { Rope } from "../src/physics/rope";
import { World, type WorldParams } from "../src/physics/world";
import { normalizeSettings, DEFAULT_SETTINGS } from "../src/settings";
import { VelocityTracker } from "../src/input";

const params = (o: Partial<WorldParams> = {}): WorldParams => ({
  radius: 20,
  gravity: 1,
  bounciness: 0.6,
  ropeStiffness: 1,
  ropeLength: 200,
  ropeEnabled: true,
  windowCollisions: true,
  ...o,
});

const makeWorld = (o: Partial<WorldParams> = {}) => {
  const w = new World(params(o));
  w.setBounds({ width: 1000, height: 800, top: 25, floor: 760 });
  w.anchor = { x: 500, y: 30 };
  w.reset();
  return w;
};

const run = (w: World, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) w.step(1 / 60);
};

describe("visibleTopEdges", () => {
  it("keeps a lone window's whole top edge", () => {
    expect(visibleTopEdges([{ x: 10, y: 100, w: 200, h: 100 }])).toEqual([{ y: 100, x1: 10, x2: 210 }]);
  });

  it("cuts the part of an edge hidden behind a front window", () => {
    const front = { x: 100, y: 50, w: 100, h: 200 };
    const back = { x: 0, y: 100, w: 400, h: 100 };
    expect(visibleTopEdges([front, back])).toEqual([
      { y: 50, x1: 100, x2: 200 },
      { y: 100, x1: 0, x2: 100 },
      { y: 100, x1: 200, x2: 400 },
    ]);
  });

  it("drops edges that are fully hidden", () => {
    const front = { x: 0, y: 0, w: 500, h: 500 };
    const back = { x: 50, y: 100, w: 100, h: 50 };
    expect(visibleTopEdges([front, back])).toEqual([{ y: 0, x1: 0, x2: 500 }]);
  });
});

describe("ballVsSegment", () => {
  const seg = { y: 300, x1: 100, x2: 400 };
  it("lands on the top when falling from above", () => {
    const c = ballVsSegment(200, 290, 270, 20, seg);
    expect(c).toMatchObject({ nx: 0, ny: -1 });
    expect(c!.depth).toBeCloseTo(10);
  });
  it("ignores a ball coming from below (one-way)", () => {
    expect(ballVsSegment(200, 290, 320, 20, seg)).toBeNull();
  });
  it("rolls off a corner with a sideways normal", () => {
    const c = ballVsSegment(410, 290, 285, 20, seg)!;
    expect(c.nx).toBeGreaterThan(0);
    expect(c.ny).toBeLessThan(0);
  });
});

describe("World", () => {
  it("hangs the ball under the anchor and settles", () => {
    const w = makeWorld();
    run(w, 15);
    expect(Math.abs(w.ball.pos.x - 500)).toBeLessThan(2);
    // Hangs a little past the relaxed length because the rope stretches.
    expect(w.ball.pos.y).toBeGreaterThan(30 + 200);
    expect(w.ball.pos.y).toBeLessThan(30 + 200 + 80);
    expect(w.atRest()).toBe(true);
  });

  it("never leaves the screen, even when thrown hard", () => {
    const w = makeWorld({ ropeEnabled: false });
    w.grab();
    w.dragTo({ x: 500, y: 400 });
    w.step(1 / 60);
    w.release({ x: 9000, y: -9000 });
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60);
      const { x, y } = w.ball.pos;
      expect(x).toBeGreaterThanOrEqual(19.9);
      expect(x).toBeLessThanOrEqual(980.1);
      expect(y).toBeGreaterThanOrEqual(44.9);
      expect(y).toBeLessThanOrEqual(740.1);
    }
  });

  it("free ball comes to rest on a window top", () => {
    const w = makeWorld({ ropeEnabled: false });
    w.setWindows([{ x: 300, y: 500, w: 400, h: 200 }]);
    w.ball.pos = { x: 500, y: 100 };
    w.ball.vel = { x: 0, y: 0 };
    run(w, 6);
    expect(w.ball.pos.y).toBeCloseTo(480, 0);
    expect(w.grounded).toBe(true);
  });

  it("falls through when window collisions are off", () => {
    const w = makeWorld({ ropeEnabled: false, windowCollisions: false });
    w.setWindows([{ x: 300, y: 500, w: 400, h: 200 }]);
    w.ball.pos = { x: 500, y: 100 };
    run(w, 6);
    expect(w.ball.pos.y).toBeCloseTo(740, 0);
  });

  it("slingshot: a stretched rope launches the ball back past the anchor", () => {
    const w = makeWorld();
    w.grab();
    w.dragTo({ x: 500, y: 700 });
    run(w, 0.2);
    expect(w.stretch()).toBeGreaterThan(300);
    w.release({ x: 0, y: 0 });
    let minY = Infinity;
    for (let i = 0; i < 60; i++) {
      w.step(1 / 60);
      minY = Math.min(minY, w.ball.pos.y);
    }
    expect(minY).toBeLessThan(30 + 200); // flew up past its resting length
  });

  it("limits how far the rope stretches while dragging", () => {
    const w = makeWorld({ ropeLength: 100 });
    w.grab();
    w.dragTo({ x: 990, y: 750 });
    w.step(1 / 60);
    const d = Math.hypot(w.ball.pos.x - 500, w.ball.pos.y - 30);
    expect(d).toBeLessThanOrEqual(100 * 2.6 + 0.01);
  });
});

describe("Rope", () => {
  it("is never longer than needed between its ends", () => {
    const r = new Rope(10);
    const a = { x: 0, y: 0 };
    const b = { x: 300, y: 0 };
    r.reset(a, b);
    for (let i = 0; i < 120; i++) r.step(1 / 60, a, b, 100, 1000);
    for (let i = 0; i < 10; i++) {
      const d = Math.hypot(r.pts[i + 1].x - r.pts[i].x, r.pts[i + 1].y - r.pts[i].y);
      expect(d).toBeLessThan(30 * 1.05);
    }
  });
});

describe("settings", () => {
  it("fills defaults and clamps bad values", () => {
    const s = normalizeSettings({ gravity: 99, size: "XL", volume: "loud" });
    expect(s.gravity).toBe(2);
    expect(s.size).toBe(DEFAULT_SETTINGS.size);
    expect(s.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("VelocityTracker", () => {
  it("measures throw speed and ignores a held-still release", () => {
    const t = new VelocityTracker();
    t.add(0, 0, 0);
    t.add(50, 100, 0);
    expect(t.velocity(55).x).toBeCloseTo(2000);
    expect(t.velocity(200)).toEqual({ x: 0, y: 0 });
  });
});
