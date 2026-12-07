pub(super) fn missing_lobe(code: &str, path: &str) -> bool {
    let output = path.split_once("/params/outputs/").map(|(_, o)| o);
    code == "operator_kind_rule"
        && output.is_some_and(|o| {
            deep_canvas_scene3d::gpu::OUTPUTS
                .iter()
                .any(|(n, _, lobe)| *n == o && lobe.is_some())
        })
}
