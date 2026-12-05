# Bootie

A ball on a rope that lives on your desktop, for the minutes while Claude Code, Codex or Cursor is working.
Grab it, throw it, slingshot it, and watch it bounce off your windows. It never gets in the way of your editor.

## Features

| | |
|---|---|
| Physics toy | Ball on an elastic rope: drag, throw, slingshot. Turn the rope off for a free ball. |
| Bounces off real windows | Lands on the top edges of your app windows, rolls off their corners and rests on the Dock / taskbar. |
| Click-through | Clicks only hit the ball and the rope's anchor. Everywhere else they go to the app underneath. |
| Show / hide | Global shortcut (default **Alt/Option+B**) or the menu bar / tray icon. |
| Skins & settings | 8 skins, 3 sizes, gravity, bounciness, rope length / stiffness / color, sounds, launch at login. |
| Private | No account, no network calls, no telemetry. Only window *positions* are read, never titles or contents. |

**Tips:** drag the small knob at the top of the rope to move where Bootie hangs. Double-click the ball to reset it.

## Download

Get the latest installers from [Releases](https://github.com/aromalrm/Bootie/releases/latest):
`Bootie-mac.dmg` for macOS and `Bootie-windows-setup.exe` for Windows.

## Website

`web/` is the landing page with a playable ball that bounces off the page's own windows.
It is deployed on Vercel (`vercel.json`: build `npm run build:web`, output `dist-web`).

```bash
npm run dev:web
```

## Platforms

macOS 11+ and Windows 10/11. Built with [Tauri 2](https://tauri.app) (Rust) and a TypeScript + Canvas frontend.

## Develop

Needs Node 22+ and Rust (stable).

```bash
npm install
```

Run the physics in a normal browser tab, with fake windows to bounce on (press `r` to reset, add `?nowindows` for an empty desk):

```bash
npm run dev
```

Run the real desktop app:

```bash
npm run tauri dev
```

Tests:

```bash
npm test
```

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

Build installers (`.dmg` on macOS, `.msi` / `.exe` on Windows):

```bash
npm run tauri build
```

CI (`.github/workflows/build.yml`) runs the tests and builds unsigned installers for both platforms on every push.

## How it works

| Part | File |
|---|---|
| Ball physics (gravity, bungee rope pull, bounces, rolling) | `src/physics/world.ts` |
| Rope drawing (Verlet chain) | `src/physics/rope.ts` |
| Window top edges as one-way platforms | `src/physics/collide.ts` |
| Overlay entry, input, idle sleep | `src/main.ts` |
| Skins | `src/skins.ts` |
| Settings window | `settings.html`, `src/settings-ui/` |
| Ball runtime shared by the app and the website | `src/ball-app.ts` |
| Website | `web/` |
| Tray, shortcut, settings storage, commands | `src-tauri/src/lib.rs` |
| Transparent overlay window + desktop watcher | `src-tauri/src/overlay.rs` |
| Click-through toggling | `src-tauri/src/cursor.rs` |
| Window positions (macOS / Windows) | `src-tauri/src/winrects/` |

The overlay is a transparent, always-on-top window covering the primary display's work area.
It ignores the mouse until the cursor is over the ball, so your editor keeps working underneath.
When the ball is still, the frame loop stops, so it uses no CPU while idle.

## Known gaps (next steps)

- Primary display only; multi-monitor is next.
- The ball lands on window *tops*; it doesn't hit window sides yet.
- Installers are unsigned, so macOS Gatekeeper and Windows SmartScreen will warn until signing is set up.
