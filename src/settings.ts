import type { SkinId } from "./skins";

export type BallSize = "S" | "M" | "L";

/** Everything the user can change. Stored as JSON in the app config dir. */
export interface Settings {
  skin: SkinId;
  size: BallSize;
  /** Multiplier on base gravity (0.3 – 2). */
  gravity: number;
  /** Fraction of speed kept after a bounce (0 – 0.95). */
  bounciness: number;
  /** Multiplier on the rope's spring strength (0.3 – 2.5). */
  ropeStiffness: number;
  /** Relaxed rope length in logical pixels. */
  ropeLength: number;
  ropeEnabled: boolean;
  ropeColor: string;
  windowCollisions: boolean;
  sounds: boolean;
  /** 0 – 1 */
  volume: number;
  /** Tauri accelerator string, e.g. "Alt+B". */
  hotkey: string;
  launchAtLogin: boolean;
  /** Rope anchor position as a fraction of the screen width (0 – 1). */
  anchorX: number;
}

export const DEFAULT_SETTINGS: Settings = {
  skin: "coral",
  size: "M",
  gravity: 1,
  bounciness: 0.62,
  ropeStiffness: 1,
  ropeLength: 260,
  ropeEnabled: true,
  ropeColor: "#e8e2d6",
  windowCollisions: true,
  sounds: true,
  volume: 0.5,
  hotkey: "Alt+B",
  launchAtLogin: false,
  anchorX: 0.72,
};

export const BALL_RADIUS: Record<BallSize, number> = { S: 14, M: 20, L: 28 };

/** Fill in missing keys and clamp numbers so a hand-edited file can't break the app. */
export function normalizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === "object" ? raw : {}) } as Settings;
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  s.gravity = num(s.gravity, DEFAULT_SETTINGS.gravity, 0.3, 2);
  s.bounciness = num(s.bounciness, DEFAULT_SETTINGS.bounciness, 0, 0.95);
  s.ropeStiffness = num(s.ropeStiffness, DEFAULT_SETTINGS.ropeStiffness, 0.3, 2.5);
  s.ropeLength = num(s.ropeLength, DEFAULT_SETTINGS.ropeLength, 80, 700);
  s.volume = num(s.volume, DEFAULT_SETTINGS.volume, 0, 1);
  s.anchorX = num(s.anchorX, DEFAULT_SETTINGS.anchorX, 0, 1);
  if (!(s.size in BALL_RADIUS)) s.size = DEFAULT_SETTINGS.size;
  return s;
}
