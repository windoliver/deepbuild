pub(crate) mod smoke;

use std::sync::Arc;

use bytemuck::{Pod, Zeroable};
use deep_canvas::color::{linear_to_oklab, LinearRgb};
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::volume::{Data, Grid, Kind, Volume};
use deep_gpu::counted::{CountedView as _, Written};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

use crate::{pipeline, LINEAR};

pub use deep_canvas_scene3d::module::DATA_VOLUME_PASS as DATA_PASS;
pub const PLANTED: [&str; 4] = [
    "data_march_uncorrected_opacity",
    "data_ramp_in_srgb",
    "data_max_mean_along_ray",
    "data_max_first_above_threshold",
];
const GRID: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub bits: [u32; 4],
}

impl Planted {
    pub fn of(name: &str) -> Planted {
        Planted {
            bits: PLANTED.map(|p| u32::from(p == name)),
        }
    }
}

deep_gpu::paired! { data_volume_uniform: "data_volume.wgsl", DataVolume;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct DataUniform {
    center: [f32; 4],
    ax: [f32; 4],
    ay: [f32; 4],
    az: [f32; 4],
    dims: [f32; 4],
    window: [f32; 4],
    stops: [[f32; 4]; 8],
    at: [[f32; 4]; 2],
    planes: [[f32; 4]; 3],
    plant: [u32; 4],
}
}

fn v4(v: [f64; 3], w: f64) -> [f32; 4] {
    [v[0] as f32, v[1] as f32, v[2] as f32, w as f32]
}

fn uniform(v: &Volume, d: &Data, slices_alone: bool, planted: Planted) -> DataUniform {
    let mut u = DataUniform::zeroed();
    let mode = if slices_alone { 2 } else { u8::from(d.max) };
    u.center = v4(v.center, f64::from(d.steps));
    u.ax = v4(v.axes[0], d.size[0] / 2.0);
    u.ay = v4(v.axes[1], d.size[1] / 2.0);
    u.az = v4(v.axes[2], d.size[2] / 2.0);
    u.dims = [
        d.dims[0] as f32,
        d.dims[1] as f32,
        d.dims[2] as f32,
        f32::from(mode),
    ];
    u.window = [
        d.window[0] as f32,
        d.window[1] as f32,
        d.ramp.len() as f32,
        d.slice_planes.len() as f32,
    ];
    for (k, s) in d.ramp.iter().enumerate().take(8) {
        let lab = linear_to_oklab(LinearRgb {
            r: s.rgb[0],
            g: s.rgb[1],
            b: s.rgb[2],
        });
        u.stops[k] = v4([lab.l, lab.a, lab.b], s.opacity);
        u.at[k / 4][k % 4] = s.at as f32;
    }
    for (k, (n, offset)) in d.slice_planes.iter().enumerate().take(3) {
        u.planes[k] = v4(*n, *offset);
    }
    u.plant = planted.bits;
    u
}

pub(crate) struct March {
    pub(crate) name: &'static str,
    pub(crate) entry: &'static str,
    pub(crate) uniform: u32,
    pub(crate) grid: u32,
    pub(crate) bytes: u64,
}

pub(crate) const DATA: March = March {
    name: DATA_PASS,
    entry: "data_volume_fs",
    uniform: 33,
    grid: 34,
    bytes: std::mem::size_of::<DataUniform>() as u64,
};

pub(crate) struct Marched<'a, U> {
    pub(crate) uniform: U,
    pub(crate) grid: &'a Arc<Grid>,
    pub(crate) dims: [u32; 3],
}

pub(crate) fn marched<'a>(
    drawn: &[(&'a Volume, &'a Data)],
    slices_alone: bool,
    planted: Planted,
) -> Vec<Marched<'a, DataUniform>> {
    (drawn.iter())
        .filter_map(|(v, d)| {
            Some(Marched {
                uniform: uniform(v, d, slices_alone, planted),
                grid: d.values.as_ref()?,
                dims: d.dims,
            })
        })
        .collect()
}

struct Slot {
    uniform: wgpu::Buffer,
    written: Written,
    grid: Arc<Grid>,
    dims: [u32; 3],
    view: wgpu::TextureView,
    bind: Option<(wgpu::TextureView, wgpu::BindGroup)>,
}

pub struct Pass {
    march: &'static March,
    layout: wgpu::BindGroupLayout,
    pipeline: wgpu::RenderPipeline,
    slots: Vec<Slot>,
}

impl Pass {
    pub(crate) fn drawn(&self) -> bool {
        !self.slots.is_empty()
    }

    pub(crate) fn rest(&mut self) {
        self.slots.iter_mut().for_each(|s| s.bind = None);
    }

    pub(crate) fn new(
        march: &'static March,
        device: &Device,
        module: &wgpu::ShaderModule,
        frame_layout: &wgpu::BindGroupLayout,
        lights_layout: &wgpu::BindGroupLayout,
    ) -> Self {
        let d = &device.device;
        let fragment = wgpu::ShaderStages::FRAGMENT;
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(march.name),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 31,
                    visibility: fragment,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Depth,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: march.uniform,
                    visibility: fragment,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: march.grid,
                    visibility: fragment,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: false },
                        view_dimension: wgpu::TextureViewDimension::D3,
                        multisampled: false,
                    },
                    count: None,
                },
            ],
        });
        let blend = wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::One,
                dst_factor: wgpu::BlendFactor::SrcAlpha,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        };
        let pipeline = pipeline(
            d,
            march.name,
            Some(&d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(march.name),
                bind_group_layouts: &[Some(frame_layout), Some(lights_layout), Some(&layout)],
                immediate_size: 0,
            })),
            module,
            ("sky_vs", &[]),
            Some((
                march.entry,
                &[Some(wgpu::ColorTargetState {
                    format: LINEAR,
                    blend: Some(blend),
                    write_mask: wgpu::ColorWrites::COLOR,
                })],
            )),
            None,
        );
        Pass {
            march,
            layout,
            pipeline,
            slots: Vec::new(),
        }
    }

    fn upload(device: &Device, name: &str, dims: [u32; 3], grid: &Arc<Grid>) -> wgpu::TextureView {
        let size = wgpu::Extent3d {
            width: dims[0],
            height: dims[1],
            depth_or_array_layers: dims[2],
        };
        let texture = device.device.create_texture(&wgpu::TextureDescriptor {
            label: Some(name),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D3,
            format: GRID,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        device.queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            bytemuck::cast_slice(&grid.values),
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4 * dims[0]),
                rows_per_image: Some(dims[1]),
            },
            size,
        );
        texture.counted_view(&Default::default())
    }

    pub(crate) fn prepare<U: Pod>(&mut self, device: &Device, drawn: &[Marched<'_, U>]) {
        self.slots.truncate(drawn.len());
        for (k, d) in drawn.iter().enumerate() {
            let grid = d.grid;
            let fresh =
                (self.slots.get(k)).is_none_or(|s| s.grid.sha != grid.sha || s.dims != d.dims);
            if fresh {
                let view = Self::upload(device, self.march.name, d.dims, grid);
                let slot = Slot {
                    uniform: device.device.create_buffer(&wgpu::BufferDescriptor {
                        label: Some(self.march.name),
                        size: self.march.bytes,
                        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    }),
                    written: Written::default(),
                    grid: grid.clone(),
                    dims: d.dims,
                    view,
                    bind: None,
                };
                if k < self.slots.len() {
                    self.slots[k] = slot;
                } else {
                    self.slots.push(slot);
                }
            }
            let s = &self.slots[k];
            deep_gpu::alloc::outside(|| {
                device
                    .queue
                    .write_changed(&s.uniform, &s.written, bytemuck::bytes_of(&d.uniform));
            });
        }
    }

    pub fn job(
        &mut self,
        device: &Device,
        depth: &wgpu::TextureView,
        into: &wgpu::TextureView,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) -> Option<Job> {
        if self.slots.is_empty() {
            return None;
        }
        for s in &mut self.slots {
            if s.bind.as_ref().is_none_or(|(d, _)| d != depth) {
                let bind = device.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some(self.march.name),
                    layout: &self.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 31,
                            resource: wgpu::BindingResource::TextureView(depth),
                        },
                        wgpu::BindGroupEntry {
                            binding: self.march.uniform,
                            resource: s.uniform.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: self.march.grid,
                            resource: wgpu::BindingResource::TextureView(&s.view),
                        },
                    ],
                });
                s.bind = Some((depth.clone(), bind));
            }
        }
        let binds: Vec<wgpu::BindGroup> = (self.slots.iter())
            .filter_map(|s| s.bind.as_ref().map(|(_, b)| b.clone()))
            .collect();
        let (pipeline, into, frame, lights) = (
            self.pipeline.clone(),
            into.clone(),
            frame.clone(),
            lights.clone(),
        );
        let name = self.march.name;
        Some(Box::new(move |encoder| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(name),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &into,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.uses(&pipeline);
            pass.set_bind_group(0, &frame, &[]);
            pass.set_bind_group(1, &lights, &[]);
            for b in &binds {
                pass.set_bind_group(2, b, &[]);
                pass.draw(0..3, 0..1);
            }
        }))
    }
}

pub(crate) fn drawn(scene: &Scene) -> Vec<(&Volume, &Data)> {
    (scene.media.items.iter())
        .filter(|v| scene.camera.draws(&v.id))
        .filter_map(|v| match &v.kind {
            Kind::Data(d) if d.values.is_some() => Some((v, d)),
            _ => None,
        })
        .collect()
}
