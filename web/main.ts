import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource/jetbrains-mono/400.css";
import "./style.css";

import { startBall } from "../src/ball-app";
import { browserBridge } from "../src/bridge";
import type { Rect } from "../src/physics/vec";
import type { Settings } from "../src/settings";
import { SKINS, skinById } from "../src/skins";

const desk = document.getElementById("desk")!;
const canvas = document.getElementById("ball") as HTMLCanvasElement;
const dock = document.getElementById("dock")!;
const narrow = matchMedia("(max-width: 860px)").matches;

/** Every [data-platform] element is something the ball can land on, front-most first. */
function platforms(): Rect[] {
  const origin = canvas.getBoundingClientRect();
  return [...document.querySelectorAll<HTMLElement>("[data-platform]")]
    .sort((a, b) => Number(b.dataset.z ?? 0) - Number(a.dataset.z ?? 0))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    });
}

const bridge = browserBridge({
  storageKey: "bootie.web",
  getSize: () => {
    const r = canvas.getBoundingClientRect();
    return { width: r.width, height: r.height };
  },
  demoWindows: platforms,
  drawWindows: false, // the page draws its own windows
  initialSettings: narrow
    ? { size: "M", anchorX: 0.8, ropeLength: 80, volume: 0.35 }
    : { size: "L", anchorX: 0.5, ropeLength: 230, volume: 0.35 },
});

const ball = await startBall(canvas, bridge, { eventTarget: desk });

// On touch screens, a drag that starts on the ball moves the ball, not the page.
desk.addEventListener(
  "touchstart",
  (e) => {
    const t = e.touches[0];
    const o = canvas.getBoundingClientRect();
    const b = ball.world.ball.pos;
    if (Math.hypot(t.clientX - o.left - b.x, t.clientY - o.top - b.y) <= ball.radius() * 1.5 + 6) e.preventDefault();
  },
  { passive: false },
);

// Re-measure the landing spots when fonts load or the layout changes.
void document.fonts.ready.then(() => bridge.refresh?.());
new ResizeObserver(() => bridge.refresh?.()).observe(desk);

// ---- Skin picker (the Dock) -------------------------------------------------
let settings: Settings = await bridge.loadSettings();
for (const skin of SKINS) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.skin = skin.id;
  b.title = skin.name;
  b.setAttribute("aria-label", `${skin.name} ball`);
  const c = document.createElement("canvas");
  c.width = c.height = 72;
  const ctx = c.getContext("2d")!;
  ctx.translate(36, 36);
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, Math.PI * 2);
  ctx.clip();
  skinById(skin.id).draw(ctx, 32);
  b.append(c);
  b.addEventListener("click", () => void bridge.saveSettings({ ...settings, skin: skin.id }));
  dock.append(b);
}
const paintDock = () =>
  dock.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.skin === settings.skin)));
bridge.onSettings((s) => {
  settings = s;
  paintDock();
});
paintDock();

// ---- Put the visitor's own OS first ----------------------------------------
if (/Windows/.test(navigator.userAgent)) {
  const [mac, win] = [...document.querySelectorAll<HTMLAnchorElement>("#downloads .btn")];
  mac.classList.remove("btn-primary");
  win.classList.add("btn-primary");
  win.after(mac);
}

// ---- The agent in the terminal is always thinking --------------------------
const thinking = document.getElementById("thinking")!;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const frames = ["◐", "◓", "◑", "◒"];
  let s = 38;
  let i = 0;
  setInterval(() => {
    i++;
    if (i % 4 === 0) s++;
    thinking.textContent = `${frames[i % 4]} Thinking… ${s}s`;
  }, 250);
}
