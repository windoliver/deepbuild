use std::collections::BTreeSet;
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::thread;

use deep_canvas_marks::scene::{Drawn, Mark};
use deep_gpu::counted::{CountedView as _, Queue, Wgpu};
use deep_gpu::device::Device;
use deep_gpu::surface::FORMAT;
use deep_marks_render::gpu::{Options, Vello2d};

use super::maps::Reach;
use super::{kept, margin_of, Marks, Place};

const SOURCE: &str = include_str!("ahead.wgsl");
const HEAVY: usize = 4_096;

pub(super) fn heavy(marks: &[Drawn]) -> bool {
    let verbs = marks.iter().map(|d| match &d.mark {
        Mark::Shape { verbs, .. } => verbs.len(),
        _ => 1,
    });
    verbs.sum::<usize>() >= HEAVY
}

pub(super) struct Order {
    pub marks: Arc<Marks>,
    pub reaches: Arc<Vec<Reach>>,
    pub moving: Arc<BTreeSet<String>>,
    pub content: u64,
    pub version: u64,
    pub place: Place,
}

struct Picture {
    view: wgpu::TextureView,
    canvas: [u32; 2],
    margin: u32,
    marks: usize,
    content: u64,
    version: u64,
    place: Place,
}

impl Order {
    fn drawn(self, vello: &mut Vello2d, (device, queue): (&Wgpu, &Queue)) -> Option<Picture> {
        let size = self.place.size;
        let widest = device.limits().max_texture_dimension_2d;
        let spare = widest.saturating_sub(size[0].max(size[1])) / 2;
        let margin = margin_of(size).min(spare);
        let canvas = size.map(|n| n + 2 * margin);
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("map drawn ahead"),
            size: wgpu::Extent3d {
                width: canvas[0],
                height: canvas[1],
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let view = texture.counted_view(&Default::default());
        let at = self.place.at.map(|v| v as f64 + f64::from(margin));
        let within = [0.0, 0.0, f64::from(canvas[0]), f64::from(canvas[1])];
        let marks = kept(&self.marks.0, &self.reaches, (self.place.zoom, at), within);
        let mut encoder = device.create_command_encoder(&Default::default());
        vello.set_moving(self.moving);
        let options = Options {
            zoom: self.place.zoom,
            at,
            ..Options::default()
        };
        let drawn = marks.iter().map(|d| &**d);
        vello
            .draw(device, queue, &mut encoder, drawn, canvas, &view, options)
            .ok()?;
        queue.submit([encoder.finish()]);
        Some(Picture {
            view,
            canvas,
            margin,
            marks: marks.len(),
            content: self.content,
            version: self.version,
            place: self.place,
        })
    }
}

struct Blit {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    between: wgpu::Sampler,
    seen: wgpu::Buffer,
}

impl Blit {
    fn new(device: &Wgpu) -> Blit {
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty,
            count: None,
        };
        let label = Some("map drawn ahead");
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label,
            entries: &[
                entry(
                    0,
                    wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                ),
                entry(
                    1,
                    wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                ),
                entry(
                    2,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                ),
            ],
        });
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label,
            source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label,
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label,
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(FORMAT.into())],
            }),
            multiview_mask: None,
            cache: None,
        });
        Blit {
            pipeline,
            layout,
            between: device.create_sampler(&wgpu::SamplerDescriptor {
                label,
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                ..Default::default()
            }),
            seen: device.create_buffer(&wgpu::BufferDescriptor {
                label,
                size: 16,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
        }
    }
}

type Coming = Receiver<(Option<Picture>, Vello2d)>;

#[derive(Default)]
pub(super) struct Ahead {
    picture: Option<Picture>,
    coming: Option<Coming>,
    vello: Option<Vello2d>,
    blit: Option<Blit>,
    content: u64,
    fresh: bool,
}

pub(super) struct Shown {
    pub marks: usize,
    pub margin: u32,
    pub sharp: bool,
}

impl Picture {
    fn left_top(&self, to: Place) -> [f64; 2] {
        let grown = to.zoom / self.place.zoom;
        let end = if grown == 1.0 {
            to.at.map(|v| v as f64)
        } else {
            to.exact
        };
        [0, 1].map(|i| end[i] - (self.place.at[i] as f64 + f64::from(self.margin)) * grown)
    }

    fn near(&self, version: u64, to: Place) -> bool {
        let reach = i64::from(self.margin / 2);
        let moved = [0, 1].map(|i| (to.at[i] - self.place.at[i]).abs());
        self.version == version && self.place.zoom == to.zoom && moved.iter().all(|m| *m <= reach)
    }
}

impl Ahead {
    pub fn ask(&mut self, device: &Device, moving: bool, order: impl FnOnce() -> Order, of: Of) {
        let held = self.picture.as_ref();
        let held = held.filter(|p| p.content == of.content && p.place.size == of.place.size);
        let enough = held.is_some_and(|p| match moving {
            true => p.near(of.version, of.place),
            false => p.version == of.version && p.place == of.place,
        });
        let fresh = self.content != of.content;
        let plays = fresh && self.fresh;
        (self.content, self.fresh) = (of.content, fresh);
        if enough || plays || self.coming.is_some() {
            return;
        }
        let (send, coming) = channel();
        self.coming = Some(coming);
        let (held, order) = (self.vello.take(), order());
        let (device, queue) = (device.device.clone(), device.queue.clone());
        thread::spawn(move || {
            let mut vello = held.unwrap_or_else(|| Vello2d::new(&device, FORMAT));
            let picture = order.drawn(&mut vello, (&device, &queue));
            drop(send.send((picture, vello)));
        });
    }

    fn arrived(&mut self) {
        match self.coming.as_ref().map(Receiver::try_recv) {
            None | Some(Err(TryRecvError::Empty)) => {}
            Some(Err(TryRecvError::Disconnected)) => self.coming = None,
            Some(Ok((picture, vello))) => {
                self.coming = None;
                self.vello = Some(vello);
                self.picture = picture.or(self.picture.take());
            }
        }
    }

    pub fn show(
        &mut self,
        device: &Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        of: Of,
    ) -> Option<Shown> {
        self.arrived();
        let picture = self.picture.as_ref()?;
        if picture.content != of.content || picture.place.size != of.place.size {
            return None;
        }
        let blit = self.blit.get_or_insert_with(|| Blit::new(&device.device));
        let grown = of.place.zoom / picture.place.zoom;
        let wide = picture.canvas.map(|n| 1.0 / (f64::from(n) * grown));
        let from = picture.left_top(of.place);
        let seen = [wide[0], wide[1], -from[0] * wide[0], -from[1] * wide[1]];
        let seen: Vec<u8> = (seen.iter())
            .flat_map(|v| (*v as f32).to_le_bytes())
            .collect();
        device.queue.write_buffer(&blit.seen, 0, &seen);
        let group = device.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("map drawn ahead"),
            layout: &blit.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: blit.seen.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&picture.view),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&blit.between),
                },
            ],
        });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("map drawn ahead"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&blit.pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.draw(0..3, 0..1);
        Some(Shown {
            marks: picture.marks,
            margin: picture.margin,
            sharp: picture.version == of.version && picture.place == of.place,
        })
    }
}

#[derive(Clone, Copy)]
pub(super) struct Of {
    pub content: u64,
    pub version: u64,
    pub place: Place,
}
