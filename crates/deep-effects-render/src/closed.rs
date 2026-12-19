//! The closed-form particle kernel on wgpu (#449; closed.wgsl): one compute pass per item that
//! writes its instance columns from its frame's uniform words and its bake's table words, both
//! laid out by `deep_canvas_effects::particles::pack`. It stands beside the shipped graph
//! `particles.sparks@1`, which keeps drawing items that use none of #449's fields.

use std::sync::mpsc;

use deep_canvas_effects::particles::pack::SLOTS;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

const SOURCE: &str = include_str!("closed.wgsl");
/// Particles a workgroup writes.
const WORKGROUP: u32 = 64;
/// Floats per particle in the columns.
const FLOATS: u64 = 8;

/// The kernel's pipeline.
pub struct Closed {
    pipeline: wgpu::ComputePipeline,
    layout: wgpu::BindGroupLayout,
}

impl Closed {
    pub fn new(device: &Device) -> Closed {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("particles closed form"),
            source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
        });
        let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("particles closed form"),
            layout: None,
            module: &module,
            entry_point: Some("main"),
            compilation_options: Default::default(),
            cache: None,
        });
        let layout = pipeline.get_bind_group_layout(0);
        Closed { pipeline, layout }
    }

    /// A bake's table words on the device, uploaded once per bake.
    pub fn tables(device: &Device, words: &[u32]) -> wgpu::Buffer {
        // A storage binding can't be empty: the table always holds its four leading words.
        let words = if words.is_empty() { &[0; 4][..] } else { words };
        let bytes: Vec<u8> = words.iter().flat_map(|x| x.to_le_bytes()).collect();
        device
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("particles closed form tables"),
                contents: &bytes,
                usage: wgpu::BufferUsages::STORAGE,
            })
    }

    /// Binds one frame of an item: `uniform` its frame's words, `tables` its bake's on the
    /// device, `now` the surface it follows as evaluated this frame, writing its particles'
    /// columns into `instances`.
    pub fn group(
        &self,
        device: &deep_gpu::counted::Wgpu,
        uniform: wgpu::BindingResource<'_>,
        tables: &wgpu::Buffer,
        now: wgpu::BindingResource<'_>,
        instances: &wgpu::Buffer,
    ) -> wgpu::BindGroup {
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("particles closed form"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform,
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: tables.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: instances.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: now,
                },
            ],
        })
    }

    pub fn words(uniform: &[u32]) -> Vec<u8> {
        debug_assert_eq!(uniform.len(), SLOTS * 4);
        uniform.iter().flat_map(|x| x.to_le_bytes()).collect()
    }

    pub fn surface(now: &[f32]) -> Vec<u8> {
        let now = if now.is_empty() { &[0.0; 4][..] } else { now };
        now.iter().flat_map(|x| x.to_le_bytes()).collect()
    }

    /// Encodes the pass: one invocation per particle.
    pub fn dispatch(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        group: &wgpu::BindGroup,
        count: u32,
        timestamps: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        deep_gpu::counted::compute_pass();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("particles closed form"),
            timestamp_writes: timestamps,
        });
        pass.uses(&self.pipeline);
        pass.set_bind_group(0, group, &[]);
        pass.dispatch_workgroups(count.div_ceil(WORKGROUP).max(1), 1, 1);
    }

    /// Runs the kernel once for `count` particles and reads its columns back: what the compute
    /// pass writes, as the test harness captures it.
    pub fn columns(
        &self,
        device: &Device,
        uniform: &[u32],
        tables: &[u32],
        now: &[f32],
        count: u32,
    ) -> Vec<f32> {
        let d = &device.device;
        let size = u64::from(count.max(1)) * FLOATS * 4;
        let out = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("particles closed form columns"),
            size,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let back = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("particles closed form read back"),
            size,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let tables = Self::tables(device, tables);
        let [u, n] = [Self::words(uniform), Self::surface(now)].map(|contents| {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("particles closed form uniform"),
                contents: &contents,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::STORAGE,
            })
        });
        let group = self.group(
            d,
            u.as_entire_binding(),
            &tables,
            n.as_entire_binding(),
            &out,
        );
        let mut enc = d.create_command_encoder(&Default::default());
        self.dispatch(&mut enc, &group, count, None);
        enc.copy_buffer_to_buffer(&out, 0, &back, 0, size);
        device.queue.submit(
            [enc.finish()]
                .into_iter()
                .chain(deep_gpu::readback::to_host(&device.device)),
        );
        let (tx, rx) = mpsc::channel();
        back.slice(..).map_async(wgpu::MapMode::Read, move |r| {
            let _ = tx.send(r);
        });
        let _ = deep_gpu::wait::poll(d, "closed::columns");
        if !matches!(rx.try_recv(), Ok(Ok(()))) {
            return Vec::new();
        }
        let floats = back
            .slice(..)
            .get_mapped_range()
            .map(|v| {
                v.as_chunks::<4>()
                    .0
                    .iter()
                    .map(|b| f32::from_le_bytes(*b))
                    .collect()
            })
            .unwrap_or_default();
        back.unmap();
        floats
    }
}
