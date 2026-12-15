pub(crate) fn mask_code(mask: Option<deep_canvas_scene3d::lod::Mask>) -> u32 {
    mask.map_or(0, |m| {
        (512 * u32::from(m.pair)) | 256 | if m.lower { 128 } else { 0 } | m.level.min(127)
    })
}
