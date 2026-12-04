//! Bounds of other apps' visible windows, so the ball can land on them.
//! Only positions and sizes are read: no titles, no screen contents,
//! so no Screen Recording permission is needed on macOS.

use serde::Serialize;

#[cfg(target_os = "macos")]
mod mac;
#[cfg(windows)]
mod win;

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Normal app windows in physical screen pixels, front-most first.
/// `scale` converts macOS points to physical pixels.
#[allow(unused_variables)]
pub fn list(scale: f64) -> Vec<Rect> {
    #[cfg(target_os = "macos")]
    return mac::list(std::process::id())
        .into_iter()
        .map(|r| Rect { x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale })
        .collect();
    #[cfg(windows)]
    return win::list(std::process::id());
    #[cfg(not(any(target_os = "macos", windows)))]
    return vec![];
}

/// Physical screen rect → overlay-local logical rect, clipped to the overlay.
/// Drops windows that are too small or entirely off the overlay.
pub fn to_local(r: Rect, overlay: Rect, scale: f64) -> Option<Rect> {
    if r.w < 60.0 || r.h < 40.0 {
        return None;
    }
    let x1 = r.x.max(overlay.x);
    let x2 = (r.x + r.w).min(overlay.x + overlay.w);
    let y2 = (r.y + r.h).min(overlay.y + overlay.h);
    if x2 - x1 < 20.0 || y2 <= overlay.y || r.y >= overlay.y + overlay.h {
        return None;
    }
    // Keep the real top edge (may be above the overlay; then it's not a platform anyway).
    let round = |v: f64| (v / scale).round();
    Some(Rect {
        x: round(x1 - overlay.x),
        y: round(r.y - overlay.y),
        w: round(x2 - x1),
        h: round(y2 - r.y),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const OVERLAY: Rect = Rect { x: 0.0, y: 50.0, w: 2000.0, h: 1200.0 };

    #[test]
    fn converts_and_scales() {
        let r = to_local(Rect { x: 200.0, y: 250.0, w: 800.0, h: 600.0 }, OVERLAY, 2.0).unwrap();
        assert_eq!(r, Rect { x: 100.0, y: 100.0, w: 400.0, h: 300.0 });
    }

    #[test]
    fn clips_to_overlay() {
        let r = to_local(Rect { x: -100.0, y: 250.0, w: 400.0, h: 2000.0 }, OVERLAY, 1.0).unwrap();
        assert_eq!(r.x, 0.0);
        assert_eq!(r.w, 300.0);
        assert_eq!(r.h, 1000.0);
    }

    #[test]
    fn drops_tiny_and_offscreen() {
        assert!(to_local(Rect { x: 10.0, y: 100.0, w: 20.0, h: 20.0 }, OVERLAY, 1.0).is_none());
        assert!(to_local(Rect { x: 3000.0, y: 100.0, w: 500.0, h: 500.0 }, OVERLAY, 1.0).is_none());
        assert!(to_local(Rect { x: 10.0, y: 1300.0, w: 500.0, h: 500.0 }, OVERLAY, 1.0).is_none());
    }
}
