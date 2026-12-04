use core_foundation::base::{CFType, TCFType};
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};
use core_graphics::geometry::CGRect;
use core_graphics::window::{
    copy_window_info, kCGNullWindowID, kCGWindowAlpha, kCGWindowBounds, kCGWindowLayer,
    kCGWindowListExcludeDesktopElements, kCGWindowListOptionOnScreenOnly, kCGWindowOwnerPID,
};

use super::Rect;

/// On-screen normal windows (layer 0), front-most first, in global points.
pub fn list(own_pid: u32) -> Vec<Rect> {
    let opts = kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements;
    let Some(arr) = copy_window_info(opts, kCGNullWindowID) else { return vec![] };
    let mut out = Vec::new();
    for item in arr.iter() {
        let dict: CFDictionary<CFString, CFType> =
            unsafe { CFDictionary::wrap_under_get_rule(*item as CFDictionaryRef) };
        let get = |k: CFStringRef| dict.find(unsafe { CFString::wrap_under_get_rule(k) }).map(|v| v.clone());
        let num = |k: CFStringRef| get(k).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_f64());

        if unsafe { num(kCGWindowLayer) } != Some(0.0) {
            continue; // menus, Dock, status items, overlays
        }
        if unsafe { num(kCGWindowOwnerPID) } == Some(own_pid as f64) {
            continue;
        }
        if unsafe { num(kCGWindowAlpha) }.unwrap_or(1.0) <= 0.01 {
            continue;
        }
        let Some(bounds) = (unsafe { get(kCGWindowBounds) }) else { continue };
        let bd: CFDictionary = unsafe { CFDictionary::wrap_under_get_rule(bounds.as_CFTypeRef() as CFDictionaryRef) };
        let Some(r) = CGRect::from_dict_representation(&bd) else { continue };
        out.push(Rect { x: r.origin.x, y: r.origin.y, w: r.size.width, h: r.size.height });
    }
    out
}
