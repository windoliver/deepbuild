pub(crate) fn lit_drape() -> Option<String> {
    std::env::var("DEEP_1371_PLANT")
        .ok()
        .filter(|n| n == deep_canvas_scene3d::inset::LIT_DRAPE)
}
