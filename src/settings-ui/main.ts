import { createBridge } from "../bridge";
import { DEFAULT_SETTINGS, type BallSize, type Settings } from "../settings";
import { SKINS, skinById } from "../skins";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const isMac = navigator.userAgent.includes("Mac");

async function main() {
  const bridge = await createBridge();
  let s = await bridge.loadSettings();

  const save = async (patch: Partial<Settings>) => {
    const prev = s;
    s = { ...s, ...patch };
    try {
      await bridge.saveSettings(s);
    } catch (err) {
      s = prev; // e.g. the shortcut is taken by another app
      alert(String(err));
    }
    paint();
  };

  // Skins grid.
  const skinsEl = $("skins");
  for (const skin of SKINS) {
    const b = document.createElement("button");
    b.className = "skin";
    b.dataset.v = skin.id;
    b.setAttribute("role", "radio");
    const c = document.createElement("canvas");
    c.width = c.height = 72;
    drawBall(c, skin.id, 30);
    const label = document.createElement("span");
    label.textContent = skin.name;
    b.append(c, label);
    b.onclick = () => save({ skin: skin.id });
    skinsEl.append(b);
  }

  $("size").querySelectorAll("button").forEach((b) => {
    b.onclick = () => save({ size: b.dataset.v as BallSize });
  });

  const ranges = ["gravity", "bounciness", "ropeLength", "ropeStiffness", "volume"] as const;
  // Sliders save once they pause for a moment, not on every pixel of a drag.
  const rangeTimers: Record<string, number> = {};
  for (const k of ranges) {
    const el = $<HTMLInputElement>(k);
    el.oninput = () => {
      clearTimeout(rangeTimers[k]);
      rangeTimers[k] = window.setTimeout(() => save({ [k]: Number(el.value) } as Partial<Settings>), 120);
    };
  }
  const checks = ["windowCollisions", "ropeEnabled", "sounds", "launchAtLogin"] as const;
  for (const k of checks) {
    const el = $<HTMLInputElement>(k);
    el.onchange = () => save({ [k]: el.checked } as Partial<Settings>);
  }
  const color = $<HTMLInputElement>("ropeColor");
  color.oninput = () => save({ ropeColor: color.value });

  // Shortcut recorder.
  const hk = $<HTMLButtonElement>("hotkey");
  let recording = false;
  hk.onclick = (e) => {
    e.preventDefault();
    recording = !recording;
    paint();
  };
  addEventListener("keydown", (e) => {
    if (!recording) return;
    e.preventDefault();
    if (e.key === "Escape") {
      recording = false;
      return paint();
    }
    const accel = toAccelerator(e);
    if (!accel) return; // wait for a real key with a modifier
    recording = false;
    void save({ hotkey: accel });
  });

  $("reset").onclick = async () => {
    if (bridge.isTauri) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("reset_ball");
    }
  };
  $("defaults").onclick = () => save({ ...DEFAULT_SETTINGS, launchAtLogin: s.launchAtLogin });

  bridge.onSettings((n) => {
    s = n;
    paint();
  });

  function paint() {
    skinsEl.querySelectorAll<HTMLButtonElement>(".skin").forEach((b) => {
      const on = b.dataset.v === s.skin;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    $("size").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === s.size));
    for (const k of ranges) $<HTMLInputElement>(k).value = String(s[k]);
    for (const k of checks) $<HTMLInputElement>(k).checked = s[k];
    color.value = s.ropeColor;
    hk.textContent = recording ? "Press keys…" : prettyHotkey(s.hotkey);
    hk.classList.toggle("rec", recording);
    drawBall($("preview") as HTMLCanvasElement, s.skin, 30);
  }
  paint();
}

function drawBall(c: HTMLCanvasElement, skin: string, r: number) {
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  skinById(skin).draw(ctx, r);
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.15)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c.width / 2, c.height / 2, r - 1, 0, Math.PI * 2);
  ctx.stroke();
}

/** KeyboardEvent → Tauri accelerator string such as "Alt+B" or "Super+Shift+K". */
export function toAccelerator(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.metaKey) mods.push("Super");
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(e.code)) key = e.code;
  else if (e.code === "Space") key = "Space";
  if (!key || mods.length === 0) return null;
  return [...mods, key].join("+");
}

function prettyHotkey(h: string) {
  if (!isMac) return h.replace("Super", "Win");
  const map: Record<string, string> = { Super: "⌘", Ctrl: "⌃", Alt: "⌥", Shift: "⇧" };
  return h
    .split("+")
    .map((p) => map[p] ?? p)
    .join("");
}

void main();
