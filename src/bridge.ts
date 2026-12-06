import { normalizeSettings, type Settings } from "./settings";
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
  /** Desktop only: the overlay was hidden (e.g. mid-drag). */
  onHidden?(cb: () => void): void;
  setHitRegions(h: HitRegions): void;
  /** Ask the host for the current bounds and windows. */
  ready(): Promise<void>;
  /** Browser only: fake windows to draw. */
  demoRects?: Rect[];
  /** Browser only: re-measure the play area and fake windows (after layout changes). */
  refresh?: () => void;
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
    onHidden: (cb) => void listen("overlay-hidden", () => cb()),
    setHitRegions: (h) => void invoke("set_hit_regions", { hit: h }).catch(() => {}),
    ready: async () => {
      const r = await invoke<{ bounds: Bounds; windows: Rect[] }>("overlay_ready");
      boundsCb(r.bounds);
      windowsCb(r.windows);
    },
  };
}

export interface BrowserBridgeOptions {
  /** Size of the play area in CSS pixels. Defaults to the whole window. */
  getSize?: () => { width: number; height: number };
  /** Fake windows to bounce on, front-most first. */
  demoWindows?: (width: number, height: number) => Rect[];
  /** localStorage key for settings. */
  storageKey?: string;
  /** Settings used when nothing is stored yet. */
  initialSettings?: Partial<Settings>;
  /** Draw the fake windows on the canvas (off when the page draws them itself). */
  drawWindows?: boolean;
}

const defaultDemoWindows = (W: number, H: number): Rect[] => [
  { x: W * 0.08, y: H * 0.42, w: W * 0.4, h: H * 0.42 },
  { x: W * 0.36, y: H * 0.58, w: W * 0.5, h: H * 0.3 },
  { x: W * 0.55, y: H * 0.3, w: W * 0.32, h: H * 0.5 },
];

/** Runs in a normal browser tab (npm run dev, or the website demo) with fake windows. */
export function browserBridge(opts: BrowserBridgeOptions = {}): Bridge {
  const KEY = opts.storageKey ?? "bootie.settings";
  const getSize = opts.getSize ?? (() => ({ width: innerWidth, height: innerHeight }));
  const params = new URLSearchParams(location.search);
  const windows = params.has("nowindows") ? () => [] : (opts.demoWindows ?? defaultDemoWindows);
  const listeners: ((s: Settings) => void)[] = [];
  let boundsCb: (b: Bounds) => void = () => {};
  let windowsCb: (r: Rect[]) => void = () => {};

  const bridge: Bridge = {
    isTauri: false,
    loadSettings: async () => {
      try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? "null");
        return normalizeSettings(stored ?? opts.initialSettings);
      } catch {
        return normalizeSettings(opts.initialSettings);
      }
    },
    saveSettings: async (s) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch {
        /* private mode: keep settings in memory only */
      }
      listeners.forEach((l) => l(s));
    },
    onSettings: (cb) => {
      listeners.push(cb);
      // Keep other tabs (e.g. settings.html in the dev preview) in sync.
      addEventListener("storage", (e) => {
        if (e.key === KEY && e.newValue) cb(normalizeSettings(JSON.parse(e.newValue)));
      });
    },
    onWindows: (cb) => (windowsCb = cb),
    onBounds: (cb) => (boundsCb = cb),
    // R resets the ball, but only in the full-window dev preview, not when embedded in a page.
    onReset: (cb) => {
      if (!opts.getSize) addEventListener("keydown", (e) => e.key === "r" && !(e.target instanceof HTMLInputElement) && cb());
    },
    setHitRegions: () => {},
    ready: async () => {
      let lastKey = "";
      const push = (force = false) => {
        const { width, height } = getSize();
        const rects = windows(width, height);
        const key = JSON.stringify([Math.round(width), Math.round(height), rects]);
        if (key === lastKey && !force) return;
        lastKey = key;
        bridge.demoRects = opts.drawWindows === false ? undefined : rects;
        boundsCb({ width, height, top: 0, floor: height });
        windowsCb(rects);
      };
      bridge.refresh = () => push();
      push(true);
      addEventListener("resize", () => push());
    },
  };
  return bridge;
}
