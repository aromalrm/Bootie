import { defineConfig } from "vite";

// The website (landing page + playable demo), deployed to Vercel.
export default defineConfig({
  root: "web",
  publicDir: "public",
  build: { outDir: "../dist-web", emptyOutDir: true, target: "es2022" },
  server: { port: 1430 },
  preview: { port: 1431 },
});
