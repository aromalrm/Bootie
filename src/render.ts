import type { World } from "./physics/world";
import type { Rect } from "./physics/vec";
import type { Skin } from "./skins";

export interface RenderOptions {
  skin: Skin;
  radius: number;
  ropeEnabled: boolean;
  ropeColor: string;
  /** Show the anchor knob (when hovered or dragging it). */
  showAnchor: boolean;
  /** Browser preview only: draw the fake windows. */
  debugRects?: Rect[];
}

export function render(ctx: CanvasRenderingContext2D, w: World, o: RenderOptions) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (o.debugRects) drawDebugWindows(ctx, o.debugRects);

  if (o.ropeEnabled) drawRope(ctx, w, o);

  const b = w.ball;
  ctx.save();
  ctx.translate(b.pos.x, b.pos.y);

  // Soft drop shadow.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = o.radius * 0.6;
  ctx.shadowOffsetY = o.radius * 0.18;
  ctx.fillStyle = "rgba(0,0,0,0.01)";
  ctx.beginPath();
  ctx.arc(0, 0, o.radius * 0.96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Squash along the impact normal, stretch across it.
  if (b.squash > 0.005) {
    ctx.rotate(b.squashAngle);
    ctx.scale(1 - b.squash, 1 + b.squash * 0.8);
    ctx.rotate(-b.squashAngle);
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, o.radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(b.angle);
  o.skin.draw(ctx, o.radius);
  ctx.restore();

  // Fixed highlight on top (doesn't rotate) so it reads as a sphere.
  const hl = ctx.createRadialGradient(-o.radius * 0.4, -o.radius * 0.45, 0, -o.radius * 0.4, -o.radius * 0.45, o.radius * 0.7);
  hl.addColorStop(0, "rgba(255,255,255,0.55)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.beginPath();
  ctx.arc(0, 0, o.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRope(ctx: CanvasRenderingContext2D, w: World, o: RenderOptions) {
  const pts = w.rope.pts;
  if (pts.length < 2) return;
  const taut = Math.min(1, w.stretch() / (o.radius * 6));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = o.ropeColor;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 3;
  ctx.lineWidth = 2.4 - taut * 0.9; // thins as it stretches
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();

  // Anchor knob.
  const a = pts[0];
  ctx.shadowBlur = 4;
  ctx.fillStyle = o.showAnchor ? "#ffffff" : o.ropeColor;
  ctx.beginPath();
  ctx.arc(a.x, a.y, o.showAnchor ? 6 : 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDebugWindows(ctx: CanvasRenderingContext2D, rects: Rect[]) {
  ctx.save();
  // Back to front so the front-most window draws last.
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i];
    ctx.fillStyle = "#1e2230";
    ctx.strokeStyle = "#39405a";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#2a3044";
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, 28, [10, 10, 0, 0]);
    ctx.fill();
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, k) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(r.x + 16 + k * 18, r.y + 14, 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.restore();
}
