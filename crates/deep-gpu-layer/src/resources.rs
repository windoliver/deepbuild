use serde_json::{json, Value};

use crate::App;

impl App {
    pub(crate) fn gpu_counts(&mut self) -> Value {
        self.worker.run(|state| {
            let made = state.gpu.device().device.counts().read();
            json!({"uploaded_bytes": made.uploaded, "textures": made.textures})
        })
    }

    pub(crate) fn resources(&mut self) -> Value {
        self.worker.run(|state| {
            let epoch = state.gpu.device().epoch;
            let mut out = Vec::new();
            for s in state.sessions.values() {
                let module = s.view.module();
                let built = module.built_on().unwrap_or(0);
                for d in module.declared() {
                    let (name, kind) = d.split_once(':').unwrap_or((d, "resource"));
                    out.push(json!({"module": module.name(), "name": format!("{}/{name}", s.scene.name), "kind": kind, "device_epoch": built}));
                }
                for (i, built) in s.view.slots_built().into_iter().enumerate() {
                    if built {
                        out.push(json!({"module": "gpu.surface", "name": format!("{}/slot {i}", s.scene.name), "kind": "texture", "device_epoch": s.view.device().epoch}));
                    }
                }
            }
            json!({"device_epoch": epoch, "resources": out})
        })
    }
}
