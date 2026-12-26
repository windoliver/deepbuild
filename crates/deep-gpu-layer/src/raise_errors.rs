use serde_json::{json, Value};

use crate::refusal::refused;
use crate::App;

impl App {
    pub(crate) fn raise_errors(&mut self, call: &Value) -> Value {
        let count = call["count"].as_u64().unwrap_or(0);
        self.worker.run(move |state| {
            let device = match state.gpu.recover() {
                Ok(d) => d,
                Err(e) => return refused("no_device", e),
            };
            let before = deep_gpu::device::raised_total();
            let start = std::time::Instant::now();
            for _ in 0..count {
                drop(device.device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("raise_errors"),
                    size: 4,
                    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::MAP_WRITE,
                    mapped_at_creation: false,
                }));
            }
            let ms = start.elapsed().as_secs_f64() * 1e3;
            device.take_raised();
            json!({"raised": deep_gpu::device::raised_total() - before, "ms": ms, "burst": deep_gpu::device::BURST})
        })
    }
}
