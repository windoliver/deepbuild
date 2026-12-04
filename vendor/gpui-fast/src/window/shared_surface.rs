//! DeepBuild patch (windoliver/deepbuild#4155): a surface Windows shares between devices, by its
//! NT handle. The GPU layer renders a frame into a Direct3D 12 texture made shareable, and the
//! Direct3D 11 renderer opens the same texture by its handle and draws it in place, in scene
//! order, as the Metal renderer draws an IOSurface.
#![cfg(target_os = "windows")]

use crate::{Bounds, PaintSurface, Pixels, Window};

impl Window {
    /// Paints the shared texture `shared_handle` names over `bounds`.
    pub fn paint_shared_surface(&mut self, bounds: Bounds<Pixels>, shared_handle: isize) {
        self.invalidator.debug_assert_paint();
        let bounds = self.snap_bounds(bounds);
        let content_mask = self.snapped_content_mask();
        self.next_frame.scene.insert_primitive(PaintSurface {
            order: 0,
            bounds,
            content_mask,
            shared_handle,
        });
    }
}
