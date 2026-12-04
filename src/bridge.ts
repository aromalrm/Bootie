import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "./settings";
import type { Bounds } from "./physics/world";
import type { Rect } from "./physics/vec";

/** Interactive areas, in overlay-local logical pixels. Rust uses these for click-through. */
export interface HitRegions {
  ball: { x: number; y: number; r: number };
  anchor: { x: number; y: number; r: number } | null;
  dragging: boolean;
}

export interface Bridge {
  isTauri: boolean;
  loadSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  onSettings(cb: (s: Settings) => void): void;
  onWindows(cb: (rects: Rect[]) => void): void;
  onBounds(cb: (b: Bounds) => void): void;
  onReset(cb: () => void): void;
  setHitRegions(h: HitRegions): void;
  /** Ask the host for the current bounds and windows. */
  ready(): Promise<void>;
  /** Browser preview only: fake windows to draw. */
  demoRects?: Rect[];
}

export const inTauri = () => "__TAURI_INTERNALS__" in window;

export async function createBridge(): Promise<Bridge> {
  return inTauri() ? tauriBridge() : browserBridge();
}

async function tauriBridge(): Promise<Bridge> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  let boundsCb: (b: Bounds) => void = () => {};
  let windowsCb: (r: Rect[]) => void = () => {};
  return {
    isTauri: true,
    loadSettings: async () => normalizeSettings(await invoke("get_settings")),
    saveSettings: (s) => invoke("save_settings", { settings: s }),
    onSettings: (cb) => void listen<unknown>("settings-changed", (e) => cb(normalizeSettings(e.payload))),
    onWindows: (cb) => {
      windowsCb = cb;
      void listen<Rect[]>("window-rects", (e) => cb(e.payload));
    },
    onBounds: (cb) => {
      boundsCb = cb;
      void listen<Bounds>("bounds", (e) => cb(e.payload));
    },
    onReset: (cb) => void listen("reset-ball", () => cb()),
    setHitRegions: (h) => void invoke("set_hit_regions", { hit: h }).catch(() => {}),
    ready: async () => {
      const r = await invoke<{ bounds: Bounds; windows: Rect[] }>("overlay_ready");
      boundsCb(r.bounds);
      windowsCb(r.windows);
    },
  };
}

/** Runs in a normal browser tab (npm run dev) with fake windows, for testing the physics. */
function browserBridge(): Bridge {
  const KEY = "bootie.settings";
  const params = new URLSearchParams(location.search);
  const withWindows = !params.has("nowindows");
  const listeners: ((s: Settings) => void)[] = [];
  let boundsCb: (b: Bounds) => void = () => {};
  let windowsCb: (r: Rect[]) => void = () => {};

  const demo = (): Rect[] => {
    const W = innerWidth;
    const H = innerHeight;
    if (!withWindows) return [];
    // Front-most first, like the real window list.
    return [
      { x: W * 0.08, y: H * 0.42, w: W * 0.4, h: H * 0.42 },
      { x: W * 0.36, y: H * 0.58, w: W * 0.5, h: H * 0.3 },
      { x: W * 0.55, y: H * 0.3, w: W * 0.32, h: H * 0.5 },
    ];
  };

  const bridge: Bridge = {
    isTauri: false,
    loadSettings: async () => {
      try {
        return normalizeSettings(JSON.parse(localStorage.getItem(KEY) ?? "null"));
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    },
    saveSettings: async (s) => {
      localStorage.setItem(KEY, JSON.stringify(s));
      listeners.forEach((l) => l(s));
    },
    onSettings: (cb) => {
      listeners.push(cb);
      addEventListener("storage", (e) => e.key === KEY && cb(normalizeSettings(JSON.parse(e.newValue ?? "null"))));
    },
    onWindows: (cb) => (windowsCb = cb),
    onBounds: (cb) => (boundsCb = cb),
    onReset: (cb) => addEventListener("keydown", (e) => e.key === "r" && cb()),
    setHitRegions: () => {},
    ready: async () => {
      const push = () => {
        bridge.demoRects = demo();
        boundsCb({ width: innerWidth, height: innerHeight, top: 0, floor: innerHeight });
        windowsCb(bridge.demoRects);
      };
      push();
      addEventListener("resize", push);
    },
  };
  return bridge;
}
