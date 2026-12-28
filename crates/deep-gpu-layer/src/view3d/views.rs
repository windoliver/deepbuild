//! #506: view overlays in `view3d` (Overlay: `overlay.view@1`). Each is the same call run again
//! on the document seen from the overlay's camera at its rect's size, with every view overlay
//! taken out, before the main view opens: the whole frame chain, its look, the status guard and
//! status colors included, in a session and renderer of its own, so its backdrop, mirror, light
//! cut and levels of detail are its own. Its frames' final bytes, kept in a folder of their own
//! for the run rather than held in memory, are laid over the main frame's rect, a border in its
//! role just outside it.

use deep_canvas_scene3d::views;

use crate::view3d_args::Shown;

/// Lays each view overlay's `k`-th frame over `bgra` (the main frame, `size` px), with a 1 px
/// border in its role around the rect.
pub(super) fn composite(shown: &[Shown], k: usize, bgra: &mut [u8], size: [u32; 2]) {
    for s in shown {
        let Some(frame) = s.frame(k) else {
            continue;
        };
        let [r, g, b] = s.placed.border;
        views::lay(&s.placed, &frame, bgra, size, [b, g, r, 255]);
    }
}
