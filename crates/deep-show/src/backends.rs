use deep_canvas::registry::Module;

pub(crate) fn seam_backends() -> Vec<Module> {
    use deep_canvas_seams::module;
    #[allow(unused_mut)]
    let mut out = vec![
        module("fonts", "seam.fonts", deep_text::FONTS),
        module(
            "cpu",
            "seam.cpu",
            deep_canvas_seams::cpu(std::env::consts::ARCH),
        ),
        module("headless", "seam.headless", deep_canvas_seams::HEADLESS),
        module("gpu", "seam.gpu", deep_gpu::seam::BACKEND),
        module("network", "seam.network", deep_relay::macos::BACKEND),
    ];
    #[cfg(feature = "test-gpu-second-backend")]
    out.push(module(
        "gpu",
        "seam.gpu.second",
        deep_canvas_seams::Backend {
            name: "wgpu-metal-second",
            version: deep_gpu::seam::BACKEND.version,
        },
    ));
    out
}
