import type { Bridge, HitRegions } from "./bridge";
import { VelocityTracker } from "./input";
import { World, type Bounds } from "./physics/world";
import type { Rect } from "./physics/vec";
import { render } from "./render";
import { BALL_RADIUS, type Settings } from "./settings";
import { skinById } from "./skins";
import { Sounds } from "./sound";

export interface BallHandle {
  world: World;
  isRunning(): boolean;
  /** Restart the frame loop if it's sleeping. */
  wake(): void;
  /** Current ball radius in CSS pixels. */
  radius(): number;
}

/** Runs the ball on a canvas. Used by the desktop overlay and the web demo. */
export async function startBall(
  canvas: HTMLCanvasElement,
  bridge: Bridge,
  opts: { /** Element that receives pointer events (default: the canvas). */ eventTarget?: HTMLElement } = {},
): Promise<BallHandle> {
  const ctx = canvas.getContext("2d")!;
  const target = opts.eventTarget ?? canvas;
  let settings = await bridge.loadSettings();
  const sounds = new Sounds();
  let rects: Rect[] = [];

  // Frame-loop state (declared first: settings and events can wake the loop).
  let running = false;
  let last = 0;
  let quietFor = 0;
  let lastHit = "";

  const world = new World(paramsFrom(settings));
  world.onImpact = (speed) => sounds.impact(speed);

  const applySettings = (s: Settings) => {
    const lengthChanged = s.ropeLength !== settings.ropeLength || s.ropeEnabled !== settings.ropeEnabled;
    settings = s;
    world.p = paramsFrom(s);
    world.setWindows(rects);
    sounds.enabled = s.sounds;
    sounds.volume = s.volume;
    placeAnchor();
    if (lengthChanged) world.rope.reset(world.anchor, world.ball.pos);
    wake();
  };

  const placeAnchor = () => {
    world.anchor = { x: settings.anchorX * world.bounds.width, y: world.bounds.top + 6 };
  };

  let first = true;
  bridge.onBounds((b: Bounds) => {
    world.setBounds(b);
    resizeCanvas(canvas, b.width, b.height);
    placeAnchor();
    if (first) {
      first = false;
      world.reset();
    }
    wake();
  });
  bridge.onWindows((r) => {
    rects = r;
    world.setWindows(r);
    wake(); // a window moved: the ball may need to fall
  });
  bridge.onSettings(applySettings);
  bridge.onReset(() => {
    world.reset();
    wake();
  });
  applySettings(settings);

  // ---- Pointer input -------------------------------------------------------
  const tracker = new VelocityTracker();
  let mode: "none" | "ball" | "anchor" = "none";
  let hoverAnchor = false;
  const radius = () => BALL_RADIUS[settings.size];
  const local = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const nearBall = (x: number, y: number) =>
    Math.hypot(x - world.ball.pos.x, y - world.ball.pos.y) <= radius() * 1.25 + 4;
  const nearAnchor = (x: number, y: number) =>
    settings.ropeEnabled && Math.hypot(x - world.anchor.x, y - world.anchor.y) <= 12;

  target.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const p = local(e);
    if (nearBall(p.x, p.y)) {
      mode = "ball";
      world.grab();
      world.dragTo(p);
      tracker.reset();
      tracker.add(e.timeStamp, p.x, p.y);
    } else if (nearAnchor(p.x, p.y)) {
      mode = "anchor";
    } else {
      return;
    }
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    target.style.cursor = "grabbing";
    wake();
  });

  target.addEventListener("pointermove", (e) => {
    const p = local(e);
    if (mode === "ball") {
      world.dragTo(p);
      tracker.add(e.timeStamp, p.x, p.y);
      wake();
    } else if (mode === "anchor") {
      settings = { ...settings, anchorX: Math.min(1, Math.max(0, p.x / world.bounds.width)) };
      placeAnchor();
      wake();
    } else {
      const overBall = nearBall(p.x, p.y);
      const overAnchor = nearAnchor(p.x, p.y);
      target.style.cursor = overBall || overAnchor ? "grab" : "default";
      if (overAnchor !== hoverAnchor) {
        hoverAnchor = overAnchor;
        wake();
      }
    }
  });

  // Hidden mid-drag (shortcut): no pointerup will come, so let go here.
  bridge.onHidden?.(() => {
    if (mode === "ball") world.release({ x: 0, y: 0 });
    mode = "none";
    wake();
  });

  const endDrag = (e: PointerEvent) => {
    if (mode === "ball") world.release(tracker.velocity(e.timeStamp));
    if (mode === "anchor") void bridge.saveSettings(settings);
    mode = "none";
    const p = local(e);
    target.style.cursor = nearBall(p.x, p.y) ? "grab" : "default";
    wake();
  };
  target.addEventListener("pointerup", endDrag);
  target.addEventListener("pointercancel", endDrag);
  target.addEventListener("dblclick", (e) => {
    const p = local(e);
    if (nearBall(p.x, p.y)) {
      world.reset();
      wake();
    }
  });

  // ---- Frame loop (sleeps when nothing moves) ------------------------------

  const sendHits = () => {
    const h: HitRegions = {
      ball: { x: round(world.ball.pos.x), y: round(world.ball.pos.y), r: radius() * 1.25 + 6 },
      anchor: settings.ropeEnabled ? { x: round(world.anchor.x), y: round(world.anchor.y), r: 14 } : null,
      dragging: mode !== "none",
    };
    const key = JSON.stringify(h);
    if (key !== lastHit) {
      lastHit = key;
      bridge.setHitRegions(h);
    }
  };

  function frame(t: number) {
    const dt = last ? (t - last) / 1000 : 1 / 60;
    last = t;
    world.step(dt);
    render(ctx, world, {
      skin: skinById(settings.skin),
      radius: radius(),
      ropeEnabled: settings.ropeEnabled,
      ropeColor: settings.ropeColor,
      showAnchor: hoverAnchor || mode === "anchor",
      debugRects: bridge.isTauri ? undefined : bridge.demoRects,
    });
    sendHits();
    quietFor = world.atRest() ? quietFor + dt : 0;
    if (quietFor > 0.5) {
      running = false; // sleep until something wakes us
      return;
    }
    requestAnimationFrame(frame);
  }

  function wake() {
    quietFor = 0;
    if (running) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }

  const handle: BallHandle = { world, isRunning: () => running, wake, radius };
  // Debug handle for tests and the browser preview.
  (window as unknown as { bootie: unknown }).bootie = handle;

  await bridge.ready();
  wake();
  return handle;
}

function paramsFrom(s: Settings) {
  return {
    radius: BALL_RADIUS[s.size],
    gravity: s.gravity,
    bounciness: s.bounciness,
    ropeStiffness: s.ropeStiffness,
    ropeLength: s.ropeLength,
    ropeEnabled: s.ropeEnabled,
    windowCollisions: s.windowCollisions,
  };
}

function resizeCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
}

const round = (v: number) => Math.round(v);
