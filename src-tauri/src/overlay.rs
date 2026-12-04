use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::winrects::{self, Rect};

pub const LABEL: &str = "overlay";

/// Playable area in overlay-local logical pixels (matches `Bounds` in world.ts).
#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Bounds {
    pub width: f64,
    pub height: f64,
    pub top: f64,
    pub floor: f64,
}

/// The overlay covers the primary display's work area: below the menu bar and
/// above the Dock / taskbar, so the ball rests on top of them.
fn work_area(app: &AppHandle) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    let m = app.primary_monitor().ok().flatten()?;
    let wa = m.work_area();
    Some((wa.position, wa.size))
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Bootie")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        .visible(false)
        .build()?;

    if let Some((pos, size)) = work_area(app) {
        win.set_position(pos)?;
        win.set_size(size)?;
    }
    win.set_ignore_cursor_events(true)?;
    platform_tweaks(&win);
    win.show()?;
    Ok(())
}

pub fn bounds(win: &WebviewWindow) -> tauri::Result<Bounds> {
    let size = win.inner_size()?;
    let scale = win.scale_factor()?;
    let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);
    Ok(Bounds { width: w, height: h, top: 0.0, floor: h })
}

pub fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.show();
    }
}

pub fn toggle(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
        }
    }
}

/// Other apps' windows, front-most first, in overlay-local logical pixels.
pub fn local_window_rects(win: &WebviewWindow) -> Vec<Rect> {
    let (Ok(pos), Ok(size), Ok(scale)) = (win.outer_position(), win.inner_size(), win.scale_factor()) else {
        return vec![];
    };
    let own = Rect { x: pos.x as f64, y: pos.y as f64, w: size.width as f64, h: size.height as f64 };
    winrects::list(scale)
        .into_iter()
        .filter_map(|r| winrects::to_local(r, own, scale))
        .collect()
}

/// Keeps the ball's world in sync with the desktop: window rects ~10×/s and
/// the work area (monitor or Dock changes) every couple of seconds.
pub fn spawn_watcher(app: AppHandle) {
    thread::spawn(move || {
        let mut last_rects: Vec<Rect> = vec![];
        let mut last_bounds: Option<Bounds> = None;
        let mut last_area_check = Instant::now();
        loop {
            thread::sleep(Duration::from_millis(100));
            let Some(win) = app.get_webview_window(LABEL) else { continue };
            if !win.is_visible().unwrap_or(false) {
                continue;
            }

            if last_area_check.elapsed() > Duration::from_secs(2) {
                last_area_check = Instant::now();
                if let Some((pos, size)) = work_area(&app) {
                    let cur_pos = win.outer_position().ok();
                    let cur_size = win.inner_size().ok();
                    if cur_pos != Some(pos) || cur_size != Some(size) {
                        let _ = win.set_position(pos);
                        let _ = win.set_size(size);
                    }
                }
                if let Ok(b) = bounds(&win) {
                    if last_bounds != Some(b) {
                        last_bounds = Some(b);
                        let _ = app.emit_to(LABEL, "bounds", b);
                    }
                }
            }

            let rects = local_window_rects(&win);
            if rects != last_rects {
                let _ = app.emit_to(LABEL, "window-rects", &rects);
                last_rects = rects;
            }
        }
    });
}

#[cfg(target_os = "macos")]
fn platform_tweaks(win: &WebviewWindow) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    let Ok(ptr) = win.ns_window() else { return };
    let ns = ptr as *mut AnyObject;
    // canJoinAllSpaces | stationary | ignoresCycle | fullScreenAuxiliary:
    // stay put on every Space, including over full-screen apps.
    let behavior: usize = (1 << 0) | (1 << 4) | (1 << 6) | (1 << 8);
    unsafe {
        let _: () = msg_send![ns, setCollectionBehavior: behavior];
        // NSStatusWindowLevel: above normal app windows.
        let _: () = msg_send![ns, setLevel: 25isize];
    }
}

#[cfg(windows)]
fn platform_tweaks(win: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };
    let Ok(hwnd) = win.hwnd() else { return };
    let hwnd = HWND(hwnd.0 as _);
    // Never take focus from your editor, and stay out of Alt+Tab.
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize);
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn platform_tweaks(_win: &WebviewWindow) {}
