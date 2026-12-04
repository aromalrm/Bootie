/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// Two pages: the transparent overlay (index.html) and the settings window.
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        overlay: new URL("./index.html", import.meta.url).pathname,
        settings: new URL("./settings.html", import.meta.url).pathname,
      },
    },
  },
  test: { include: ["tests/**/*.test.ts"] },
});
