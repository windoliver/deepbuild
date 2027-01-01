use deep_gpu::device::Device;

use crate::env::f16_to_f32;
use crate::water;

pub(crate) fn read_back(
    device: &Device,
    label: &str,
    size: u64,
    copy: impl FnOnce(&mut wgpu::CommandEncoder, &wgpu::Buffer),
) -> Option<wgpu::BufferView> {
    let d = &device.device;
    let staging = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = d.create_command_encoder(&Default::default());
    copy(&mut encoder, &staging);
    deep_gpu::readback::submit(d, &device.queue, encoder);
    let (tx, rx) = std::sync::mpsc::channel();
    staging.slice(..).map_async(wgpu::MapMode::Read, move |r| {
        let _ = tx.send(r);
    });
    let _ = deep_gpu::wait::poll(d, "deep-scene3d-render::read_back");
    if !matches!(rx.try_recv(), Ok(Ok(()))) {
        return None;
    }
    staging.slice(..).get_mapped_range().ok()
}

pub(crate) fn read_back_u32(device: &Device, buffer: &wgpu::Buffer) -> u32 {
    read_back(device, "scene3d cull count", 4, |e, staging| {
        e.copy_buffer_to_buffer(buffer, 0, staging, 0, 4)
    })
    .map_or(0, |b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
}

pub(crate) fn read_texture(
    device: &Device,
    texture: &wgpu::Texture,
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    read_level(device, texture, 0, size, texel)
}

pub(crate) fn read_level(
    device: &Device,
    texture: &wgpu::Texture,
    level: u32,
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    read_layer(device, texture, [level, 0], size, texel)
}

pub(crate) fn read_layer(
    device: &Device,
    texture: &wgpu::Texture,
    [level, layer]: [u32; 2],
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    let row = size[0] * texel;
    let padded =
        row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
    let bytes = u64::from(padded) * u64::from(size[1]);
    let data = read_back(device, "scene3d read back", bytes, |encoder, staging| {
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture,
                mip_level: level,
                origin: wgpu::Origin3d {
                    x: 0,
                    y: 0,
                    z: layer,
                },
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: staging,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded),
                    rows_per_image: Some(size[1]),
                },
            },
            crate::extent(size),
        );
    })?;
    let mut out = Vec::with_capacity((row * size[1]) as usize);
    for y in 0..size[1] as usize {
        let start = y * padded as usize;
        out.extend_from_slice(&data[start..start + row as usize]);
    }
    Some(out)
}

impl crate::Renderer {
    pub fn read_pre_tone(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.framed()?;
        let texture = self.pre_tone.as_ref().map_or(&t.linear, |v| v.texture());
        read_linear(device, texture, t.size)
    }

    pub fn read_toned(&self, device: &Device) -> Option<Vec<u8>> {
        let (texture, size) = self.toner.as_ref().filter(|_| self.toning)?.resolved()?;
        read_linear(device, texture, size)
    }

    pub fn read_targets(&self, device: &Device) -> Option<(Vec<u8>, Vec<u8>)> {
        let t = self.framed()?;
        let floats = read_linear(device, &t.linear, t.whole())?;
        let ids = read_texture(device, &t.ids, t.whole(), 4)?;
        Some((floats, ids))
    }

    pub fn light_source(&self) -> Option<(&wgpu::TextureView, &wgpu::TextureView, [u32; 2])> {
        let t = self.framed()?;
        let pre_tone = self.pre_tone.as_ref().unwrap_or(&t.linear_view);
        Some((pre_tone, &t.ids_view, t.size))
    }

    pub fn read_ids(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.framed()?;
        read_texture(device, &t.ids, t.whole(), 4)
    }

    pub fn read_depth(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.framed()?;
        read_texture(device, t.depth_view.texture(), t.whole(), 4)
    }

    pub fn read_reflection(&self, device: &Device) -> Option<Vec<u8>> {
        let r = self.reflection.as_ref()?;
        read_half(device, &r.0, r.2)
    }

    pub fn read_ao(&self, device: &Device) -> Option<Vec<u8>> {
        self.ao.read_seen(device)
    }

    pub fn read_foam(&self, device: &Device) -> Option<Vec<u8>> {
        let f = self.foam.as_ref()?;
        read_texture(device, &f.0, f.2, 4)
    }

    pub fn read_normal(&self, device: &Device) -> Option<Vec<u8>> {
        let n = self.normal.as_ref()?;
        let raw = read_half(device, &n.0, n.2)?;
        Some(
            raw.as_chunks::<16>()
                .0
                .iter()
                .flat_map(|p| p[..12].to_vec())
                .collect(),
        )
    }

    pub fn read_reflection_hit(&self, device: &Device) -> Option<Vec<u8>> {
        let h = self.reflection_hit.as_ref()?;
        read_texture(device, &h.0, h.2, 16)
    }

    pub fn read_geometry_normal(&self, device: &Device) -> Option<Vec<u8>> {
        let (t, n) = self.framed().zip(self.core_target("normal"))?;
        let half = read_texture(device, n.texture(), t.whole(), 8)?;
        Some(
            half.as_chunks::<2>()
                .0
                .iter()
                .flat_map(|h| f16_to_f32(u16::from_le_bytes(*h)).to_le_bytes())
                .collect(),
        )
    }

    pub fn read_velocity(&self, device: &Device) -> Option<Vec<u8>> {
        let (t, v) = self.framed().zip(self.core_target("velocity"))?;
        let half = read_texture(device, v.texture(), t.whole(), 4)?;
        Some(
            half.as_chunks::<2>()
                .0
                .iter()
                .flat_map(|h| f16_to_f32(u16::from_le_bytes(*h)).to_le_bytes())
                .collect(),
        )
    }

    pub fn read_coc(&self, device: &Device) -> Option<Vec<u8>> {
        let (texture, size) = self.doffer.as_ref().filter(|_| self.dofing)?.coc()?;
        let raw = read_texture(device, texture, size, 8)?;
        Some(
            raw.as_chunks::<8>()
                .0
                .iter()
                .flat_map(|p| [p[0], p[1], p[2], p[3]])
                .collect(),
        )
    }

    pub fn read_view_depth(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.framed()?;
        let raw = read_texture(device, t.depth_view.texture(), t.size, 4)?;
        let unclip = water::inverse(&self.shown_clip());
        let (eye, forward) = (self.camera.1, self.forward);
        let empty = self.clear_depth() as f32;
        let [w, h] = t.size.map(f64::from);
        let mut out = Vec::with_capacity(raw.len());
        for (k, z) in raw.as_chunks::<4>().0.iter().enumerate() {
            let z = f32::from_le_bytes(*z);
            let d = if z == empty {
                f32::INFINITY
            } else {
                let (i, j) = (
                    (k % t.size[0] as usize) as f64,
                    (k / t.size[0] as usize) as f64,
                );
                let [x, y] = self.lens.straight_px([i + 0.5, j + 0.5], t.size);
                let ndc = [x / w * 2.0 - 1.0, 1.0 - y / h * 2.0, f64::from(z), 1.0];
                let p: [f64; 4] =
                    std::array::from_fn(|r| (0..4).map(|c| unclip[c * 4 + r] * ndc[c]).sum());
                (0..3)
                    .map(|a| (p[a] / p[3] - eye[a]) * forward[a])
                    .sum::<f64>() as f32
            };
            out.extend(d.to_le_bytes());
        }
        Some(out)
    }
}

fn read_linear(device: &Device, t: &wgpu::Texture, size: [u32; 2]) -> Option<Vec<u8>> {
    if t.format() == wgpu::TextureFormat::Rgba32Float {
        return read_texture(device, t, size, 16);
    }
    read_half(device, t, size)
}

pub(crate) fn read_half(device: &Device, t: &wgpu::Texture, size: [u32; 2]) -> Option<Vec<u8>> {
    let half = read_texture(device, t, size, 8)?;
    Some(
        half.as_chunks::<2>()
            .0
            .iter()
            .flat_map(|h| f16_to_f32(u16::from_le_bytes(*h)).to_le_bytes())
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    use super::{read_back, read_back_u32};
    use deep_gpu::device::{Backend, Gpu};

    const WROTE: u32 = 7;
    const ROUNDS: usize = 4000;

    struct SetOnDrop<'a>(&'a AtomicBool);

    impl Drop for SetOnDrop<'_> {
        fn drop(&mut self) {
            self.0.store(true, Ordering::Relaxed);
        }
    }

    #[test]
    fn a_count_reads_back_while_another_thread_holds_up_the_devices_callbacks() {
        let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
        let device = gpu.device();
        let buffer = |usage| {
            device.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("a shared device's count"),
                size: 4,
                usage: usage | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        };
        let count = buffer(wgpu::BufferUsages::COPY_SRC);
        device.queue.write_buffer(&count, 0, &WROTE.to_le_bytes());
        let slow = buffer(wgpu::BufferUsages::MAP_READ);
        let read = AtomicBool::new(false);
        let wrong: Vec<(usize, u32)> = std::thread::scope(|scope| {
            scope.spawn(|| {
                while !read.load(Ordering::Relaxed) {
                    slow.slice(..).map_async(wgpu::MapMode::Read, |_| {
                        std::thread::sleep(Duration::from_micros(200));
                    });
                    let _ = deep_gpu::wait::poll(&device.device, "a slow callback");
                    slow.unmap();
                }
            });
            let _read = SetOnDrop(&read);
            (0..ROUNDS)
                .map(|round| (round, read_back_u32(&device, &count)))
                .filter(|(_, got)| *got != WROTE)
                .collect()
        });
        assert!(
            wrong.is_empty(),
            "{} of {ROUNDS} counts read back wrong, the first (round, read) {:?}",
            wrong.len(),
            wrong.first()
        );
    }

    #[test]
    fn a_lost_device_reads_back_nothing() {
        let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
        let device = gpu.device();
        assert!(read_back(&device, "a live device's bytes", 4, |_, _| {}).is_some());
        device.force_loss();
        assert!(read_back(&device, "a lost device's bytes", 4, |_, _| {}).is_none());
    }
}
