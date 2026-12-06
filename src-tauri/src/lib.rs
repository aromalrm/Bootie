mod cursor;
mod overlay;
mod settings;
mod winrects;

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub const DEFAULT_HOTKEY: &str = "Alt+B";

/// A circle in overlay-local logical pixels.
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
pub struct Circle {
    pub x: f64,
    pub y: f64,
    pub r: f64,
}

impl Circle {
    fn contains(&self, x: f64, y: f64) -> bool {
        (x - self.x).hypot(y - self.y) <= self.r
    }
}

/// Where the overlay should accept the mouse (everything else clicks through).
#[derive(Clone, Debug, Default, Deserialize)]
pub struct HitRegions {
    pub ball: Circle,
    pub anchor: Option<Circle>,
    pub dragging: bool,
}

impl HitRegions {
    pub fn wants_mouse(&self, x: f64, y: f64) -> bool {
        self.dragging || self.ball.contains(x, y) || self.anchor.is_some_and(|a| a.contains(x, y))
    }
}

#[derive(Default)]
pub struct AppState {
    pub hit: Mutex<HitRegions>,
    pub settings: Mutex<Value>,
    pub hotkey: Mutex<Option<String>>,
}

#[derive(Serialize)]
struct ReadyPayload {
    bounds: overlay::Bounds,
    windows: Vec<winrects::Rect>,
}

#[tauri::command]
fn get_settings(state: tauri::State<AppState>) -> Value {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn save_settings(app: AppHandle, state: tauri::State<AppState>, settings: Value) -> Result<(), String> {
    let prev_hotkey = state.hotkey.lock().unwrap().clone();
    if let Some(key) = settings.get("hotkey").and_then(Value::as_str) {
        set_hotkey(&app, &state, key)?;
    }
    let rest = (|| {
        if let Some(on) = settings.get("launchAtLogin").and_then(Value::as_bool) {
            let auto = app.autolaunch();
            if auto.is_enabled().unwrap_or(false) != on {
                let r = if on { auto.enable() } else { auto.disable() };
                r.map_err(|e| format!("Couldn't change launch at login: {e}"))?;
            }
        }
        settings::save(&app, &settings)
    })();
    if let Err(e) = rest {
        // Keep the running shortcut in step with the file, which still has the old one.
        if let Some(old) = prev_hotkey {
            let _ = set_hotkey(&app, &state, &old);
        }
        return Err(e);
    }
    *state.settings.lock().unwrap() = settings.clone();
    app.emit("settings-changed", settings).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_hit_regions(state: tauri::State<AppState>, hit: HitRegions) {
    *state.hit.lock().unwrap() = hit;
}

#[tauri::command]
fn overlay_ready(app: AppHandle) -> Result<ReadyPayload, String> {
    let win = app.get_webview_window(overlay::LABEL).ok_or("no overlay")?;
    Ok(ReadyPayload {
        bounds: overlay::bounds(&win).map_err(|e| e.to_string())?,
        windows: overlay::local_window_rects(&win),
    })
}

#[tauri::command]
fn reset_ball(app: AppHandle) {
    overlay::show(&app);
    let _ = app.emit_to(overlay::LABEL, "reset-ball", ());
}

/// Swap the global show/hide shortcut. Keeps the old one if the new one can't be registered.
fn set_hotkey(app: &AppHandle, state: &AppState, key: &str) -> Result<(), String> {
    let mut current = state.hotkey.lock().unwrap();
    if current.as_deref() == Some(key) {
        return Ok(());
    }
    let gs = app.global_shortcut();
    gs.register(key)
        .map_err(|e| format!("Couldn't use “{key}” as the shortcut (it may be taken by another app): {e}"))?;
    if let Some(old) = current.take() {
        let _ = gs.unregister(old.as_str());
    }
    *current = Some(key.to_string());
    Ok(())
}

fn open_settings(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    let built = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
        .title("Bootie Settings")
        .inner_size(480.0, 760.0)
        .min_inner_size(400.0, 480.0)
        .center()
        .build();
    if let Ok(w) = built {
        let _ = w.set_focus();
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / Hide Bootie", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "Reset ball", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Bootie", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&toggle, &reset, &settings, &sep, &quit])?;
    // macOS: monochrome template icon that follows the menu bar's light/dark look.
    #[cfg(target_os = "macos")]
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
    #[cfg(not(target_os = "macos"))]
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
    TrayIconBuilder::with_id("bootie")
        .icon_templated(icon)
        .tooltip("Bootie")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "toggle" => overlay::toggle(app),
            "reset" => reset_ball(app.clone()),
            "settings" => open_settings(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch just opens Settings in the running app.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| open_settings(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        overlay::toggle(app);
                    }
                })
                .build(),
        )
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            set_hit_regions,
            overlay_ready,
            reset_ball
        ])
        .setup(|app| {
            // Menu bar only: no Dock icon, no app switcher entry.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let state = handle.state::<AppState>();
            let stored = settings::load(&handle);
            let key = stored.get("hotkey").and_then(Value::as_str).unwrap_or(DEFAULT_HOTKEY).to_string();
            *state.settings.lock().unwrap() = stored;
            if let Err(e) = set_hotkey(&handle, &state, &key) {
                eprintln!("{e}");
                let _ = set_hotkey(&handle, &state, DEFAULT_HOTKEY);
            }

            build_tray(&handle)?;
            overlay::create(&handle)?;
            cursor::spawn(handle.clone());
            overlay::spawn_watcher(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Bootie");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hit_regions() {
        let h = HitRegions {
            ball: Circle { x: 100.0, y: 100.0, r: 20.0 },
            anchor: Some(Circle { x: 10.0, y: 10.0, r: 5.0 }),
            dragging: false,
        };
        assert!(h.wants_mouse(110.0, 110.0));
        assert!(h.wants_mouse(12.0, 9.0));
        assert!(!h.wants_mouse(300.0, 300.0));
        assert!(HitRegions { dragging: true, ..h }.wants_mouse(300.0, 300.0));
    }
}
