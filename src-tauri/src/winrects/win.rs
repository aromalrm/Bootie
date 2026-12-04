use std::mem::size_of;

use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetWindowLongPtrW, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic,
    IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
};

use super::Rect;

struct Ctx {
    own_pid: u32,
    out: Vec<Rect>,
}

/// Visible top-level app windows, front-most first (EnumWindows walks the
/// Z order top-down), in physical screen pixels.
pub fn list(own_pid: u32) -> Vec<Rect> {
    let mut ctx = Ctx { own_pid, out: Vec::new() };
    unsafe {
        let _ = EnumWindows(Some(visit), LPARAM(&mut ctx as *mut Ctx as isize));
    }
    ctx.out
}

unsafe extern "system" fn visit(hwnd: HWND, lp: LPARAM) -> BOOL {
    let ctx = &mut *(lp.0 as *mut Ctx);
    if let Some(r) = window_rect(hwnd, ctx.own_pid) {
        ctx.out.push(r);
    }
    BOOL(1) // keep going
}

unsafe fn window_rect(hwnd: HWND, own_pid: u32) -> Option<Rect> {
    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return None;
    }
    if GetWindowTextLengthW(hwnd) == 0 {
        return None;
    }
    if GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW.0 as isize != 0 {
        return None;
    }
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == own_pid {
        return None;
    }
    // Windows on other virtual desktops and suspended UWP apps are "cloaked".
    let mut cloaked = 0u32;
    if DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut u32 as _, size_of::<u32>() as u32).is_ok()
        && cloaked != 0
    {
        return None;
    }
    let mut class = [0u16; 64];
    let n = GetClassNameW(hwnd, &mut class) as usize;
    let class = String::from_utf16_lossy(&class[..n]);
    if matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
        return None; // desktop and taskbar
    }
    // The visible frame, without the invisible resize borders.
    let mut r = RECT::default();
    DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut RECT as _, size_of::<RECT>() as u32)
        .ok()?;
    Some(Rect {
        x: r.left as f64,
        y: r.top as f64,
        w: (r.right - r.left) as f64,
        h: (r.bottom - r.top) as f64,
    })
}
