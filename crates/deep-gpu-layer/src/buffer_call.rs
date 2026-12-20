use serde_json::{json, Value};

use crate::{refused, App};

impl App {
    pub(crate) fn buffer(&mut self, call: &Value) -> Value {
        let size = call["size"].as_u64().unwrap_or(0);
        let writes: Vec<(u64, Vec<u8>)> = call["writes"]
            .as_array()
            .map(|w| {
                w.iter()
                    .map(|x| {
                        let bytes = x["bytes"]
                            .as_array()
                            .map(|b| b.iter().map(|v| v.as_u64().unwrap_or(0) as u8).collect())
                            .unwrap_or_default();
                        (x["offset"].as_u64().unwrap_or(0), bytes)
                    })
                    .collect()
            })
            .unwrap_or_default();
        self.worker.run(move |state| {
            let device = match state.gpu.recover() {
                Ok(d) => d,
                Err(e) => return refused("no_device", e),
            };
            let d = &device.device;
            let buffer = d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("deep-gpu buffer call"),
                size,
                usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            });
            for (offset, bytes) in &writes {
                device.queue.write_buffer(&buffer, *offset, bytes);
            }
            let staging = d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("deep-gpu buffer read back"),
                size,
                usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                mapped_at_creation: false,
            });
            let mut encoder = d.create_command_encoder(&Default::default());
            encoder.copy_buffer_to_buffer(&buffer, 0, &staging, 0, size);
            device.queue.submit(
                [encoder.finish()]
                    .into_iter()
                    .chain(deep_gpu::readback::to_host(d)),
            );
            let (tx, rx) = std::sync::mpsc::channel();
            staging.slice(..).map_async(wgpu::MapMode::Read, move |r| {
                let _ = tx.send(r);
            });
            let _ = deep_gpu::wait::poll(d, "deep-gpu-layer::buffer");
            if !matches!(rx.try_recv(), Ok(Ok(()))) {
                return refused("no_read_back", "the buffer didn't map");
            }
            let read: Vec<u8> = match staging.slice(..).get_mapped_range() {
                Ok(data) => data.to_vec(),
                Err(e) => return refused("no_read_back", e.to_string()),
            };
            json!({"size": size, "read": read})
        })
    }
}
