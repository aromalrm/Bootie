use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::{overlay, AppState};

/// Polls the cursor and turns mouse input on for the overlay only while the
/// cursor is over the ball or the rope anchor. Everywhere else, clicks pass
/// straight through to the app underneath (your editor, terminal, …).
pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let mut accepting: Option<bool> = None;
        loop {
            thread::sleep(Duration::from_millis(16));
            let Some(win) = app.get_webview_window(overlay::LABEL) else { continue };
            if !win.is_visible().unwrap_or(false) {
                accepting = None;
                continue;
            }
            let (Ok(cur), Ok(pos), Ok(scale)) = (win.cursor_position(), win.outer_position(), win.scale_factor()) else {
                continue;
            };
            let x = (cur.x - pos.x as f64) / scale;
            let y = (cur.y - pos.y as f64) / scale;
            let want = app.state::<AppState>().hit.lock().unwrap().wants_mouse(x, y);
            if accepting != Some(want) {
                if win.set_ignore_cursor_events(!want).is_ok() {
                    accepting = Some(want);
                    overlay::ensure_styles(&win);
                }
            }
        }
    });
}
