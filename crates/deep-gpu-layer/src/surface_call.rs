use deep_gpu::device::Gpu;
use serde_json::{json, Value};

use crate::App;

impl App {
    pub(super) fn surface(&mut self) -> Value {
        let backend = self.backend_name();
        let (fps_cap, internal_scale) = (self.decision.fps_cap, self.decision.internal_scale);
        let decided = self.decision.path;
        self.worker.run(move |state| {
            let device = json!({"backend": backend, "count": Gpu::count()});
            let Some(s) = state.current() else {
                return json!({"device": device, "path": decided.name(), "size_px": [0, 0], "scale": 1, "internal_scale": internal_scale,
                    "format": "bgra8_premultiplied", "color_space": "srgb", "slots": [], "msaa": "transient", "fps_cap": fps_cap});
            };
            let slots: Vec<Value> = s.view.ui().states().iter().map(|st| json!({"state": st.name()})).collect();
            json!({
                "device": device,
                "path": s.path.name(),
                "size_px": s.view.config().size,
                "scale": 1,
                "internal_scale": internal_scale,
                "format": "bgra8_premultiplied",
                "color_space": "srgb",
                "slots": slots,
                "msaa": "transient",
                "fps_cap": fps_cap,
                "rebuilds": s.view.rebuilds(),
            })
        })
    }
}
