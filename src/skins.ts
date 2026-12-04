/** Built-in ball skins, all drawn in code. Each draws a ball of radius r at the origin. */
export type SkinId = "coral" | "mint" | "midnight" | "duck" | "terminal" | "beach" | "tennis" | "eight";

export interface Skin {
  id: SkinId;
  name: string;
  /** Main color, used for previews and the settings swatch. */
  color: string;
  /** Draw the ball's pattern (rotates with the ball). */
  draw(ctx: CanvasRenderingContext2D, r: number): void;
}

const solid = (base: string, light: string) => (ctx: CanvasRenderingContext2D, r: number) => {
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, light);
  g.addColorStop(1, base);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
};

export const SKINS: Skin[] = [
  { id: "coral", name: "Coral", color: "#ff6b57", draw: solid("#e8483a", "#ff9a7d") },
  { id: "mint", name: "Mint", color: "#3ccf9a", draw: solid("#1fae7c", "#8ef0c8") },
  { id: "midnight", name: "Midnight", color: "#5b6cff", draw: solid("#2b33a8", "#8f9bff") },
  { id: "duck", name: "Rubber duck", color: "#ffd23f", draw: solid("#f2b705", "#fff09a") },
  {
    id: "terminal",
    name: "Terminal",
    color: "#1c1f1c",
    draw(ctx, r) {
      solid("#121412", "#3a403a")(ctx, r);
      ctx.fillStyle = "#39ff7a";
      ctx.font = `bold ${Math.round(r * 0.85)}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(">_", 0, r * 0.05);
    },
  },
  {
    id: "beach",
    name: "Beach",
    color: "#ffffff",
    draw(ctx, r) {
      const cols = ["#ff5a5f", "#ffffff", "#2ec4ff", "#ffffff", "#ffd23f", "#ffffff"];
      cols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
        ctx.fill();
      });
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "tennis",
    name: "Tennis",
    color: "#d7f542",
    draw(ctx, r) {
      solid("#b8d92b", "#ecff8a")(ctx, r);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(1.5, r * 0.1);
      ctx.beginPath();
      ctx.arc(-r * 1.15, 0, r * 0.85, -0.9, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 1.15, 0, r * 0.85, Math.PI - 0.9, Math.PI + 0.9);
      ctx.stroke();
    },
  },
  {
    id: "eight",
    name: "Eight ball",
    color: "#151515",
    draw(ctx, r) {
      solid("#0d0d0d", "#4a4a4a")(ctx, r);
      ctx.fillStyle = "#fafafa";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111";
      ctx.font = `bold ${Math.round(r * 0.55)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("8", 0, r * 0.04);
    },
  },
];

export const skinById = (id: string): Skin => SKINS.find((s) => s.id === id) ?? SKINS[0];
