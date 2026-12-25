use std::collections::BTreeMap;

use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::counted::Written;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

pub use deep_canvas_scene3d::module::SHAFTS_PASS;

use crate::{pipeline, shadow, target, texture2d, LINEAR};

pub const MOST: usize = 4;
pub const NAMES: [&str; 2] = [SHAFTS_PASS, "scene3d.shafts_upsample"];
const SHAFTS: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub ignores_shadow: bool,
    pub offset_from_frames_drawn: bool,
}

pub fn uniform(
    scene: &Scene,
    shaded: &[(usize, f64)],
    local_of: &BTreeMap<usize, u32>,
) -> ([f32; 4], [u32; 4]) {
    let none = ([0.0; 4], [0; 4]);
    let Some(sky) = scene.sky.as_ref() else {
        return none;
    };
    let Some(s) = sky.shafts.as_ref() else {
        return none;
    };
    if sky.fog_density <= 0.0 && sky.fog_height.is_none() {
        return none;
    }
    let ids: Vec<&str> = match &s.lights {
        None => scene.sun.iter().map(|k| k.id.as_str()).collect(),
        Some(ids) => ids.iter().map(String::as_str).collect(),
    };
    let mut lights = [0u32; 4];
    let mut n = 0;
    for id in ids {
        let Some(i) = scene.lights.iter().position(|l| l.id == id) else {
            continue;
        };
        let l = &scene.lights[i];
        let shadowed = match l.kind {
            LightKind::Sun => scene.sun.as_ref().is_some_and(|k| k.id == l.id && k.shadow),
            _ => local_of.contains_key(&i),
        };
        let Some(k) = shaded.iter().position(|&(j, _)| j == i) else {
            continue;
        };
        if shadowed && n < MOST {
            lights[n] = k as u32;
            n += 1;
        }
    }
    (
        [s.steps as f32, s.phase as f32, n as f32, f32::from(s.full)],
        lights,
    )
}

struct Targets {
    size: [u32; 2],
    full: bool,
    depth: wgpu::TextureView,
    half: wgpu::TextureView,
    shafts: wgpu::Texture,
    shafts_view: wgpu::TextureView,
    march_bind: wgpu::BindGroup,
    up_bind: wgpu::BindGroup,
}

pub struct Pass {
    march_layout: wgpu::BindGroupLayout,
    up_layout: wgpu::BindGroupLayout,
    march: wgpu::RenderPipeline,
    up: wgpu::RenderPipeline,
    opts: wgpu::Buffer,
    written: Written,
    full: bool,
    drawn: u32,
    targets: Option<Targets>,
}

impl Pass {
    pub fn new(
        device: &Device,
        module: &wgpu::ShaderModule,
        frame_layout: &wgpu::BindGroupLayout,
        lights_layout: &wgpu::BindGroupLayout,
    ) -> Self {
        let d = &device.device;
        let fragment = wgpu::ShaderStages::FRAGMENT;
        let texture = |binding, sample_type| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: fragment,
            ty: wgpu::BindingType::Texture {
                sample_type,
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let depth = texture(3, wgpu::TextureSampleType::Depth);
        let options = wgpu::BindGroupLayoutEntry {
            binding: 4,
            visibility: fragment,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let march_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(SHAFTS_PASS),
            entries: &[depth, options],
        });
        let up_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(NAMES[1]),
            entries: &[
                depth,
                options,
                texture(5, wgpu::TextureSampleType::Float { filterable: false }),
            ],
        });
        let layout = |own: &wgpu::BindGroupLayout| {
            d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(SHAFTS_PASS),
                bind_group_layouts: &[Some(frame_layout), Some(lights_layout), Some(own)],
                immediate_size: 0,
            })
        };
        let march = pipeline(
            d,
            NAMES[0],
            Some(&layout(&march_layout)),
            module,
            ("sky_vs", &[]),
            Some(("shafts_march_fs", &[target(LINEAR, None)])),
            None,
        );
        let add = wgpu::BlendComponent {
            src_factor: wgpu::BlendFactor::One,
            dst_factor: wgpu::BlendFactor::One,
            operation: wgpu::BlendOperation::Add,
        };
        let up = pipeline(
            d,
            NAMES[1],
            Some(&layout(&up_layout)),
            module,
            ("sky_vs", &[]),
            Some((
                "shafts_up_fs",
                &[
                    target(SHAFTS, None),
                    Some(wgpu::ColorTargetState {
                        format: LINEAR,
                        blend: Some(wgpu::BlendState {
                            color: add,
                            alpha: add,
                        }),
                        write_mask: wgpu::ColorWrites::COLOR,
                    }),
                ],
            )),
            None,
        );
        let opts = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(SHAFTS_PASS),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Pass {
            march_layout,
            up_layout,
            march,
            up,
            opts,
            written: Written::default(),
            full: false,
            drawn: 0,
            targets: None,
        }
    }

    pub(crate) fn prepare(
        &mut self,
        device: &Device,
        scene: &Scene,
        casters: &[shadow::Caster],
        planted: Planted,
    ) {
        self.full = (scene.sky.as_ref())
            .and_then(|sky| sky.shafts.as_ref())
            .is_some_and(|shafts| shafts.full);
        self.drawn = self.drawn.wrapping_add(1);
        let salt = if planted.offset_from_frames_drawn {
            self.drawn
        } else {
            0
        };
        let flat_view_ends = match scene.camera.perspective {
            true => f32::MAX,
            false => (shadow::auto_far(scene, casters) - scene.camera.near) as f32,
        };
        let ignores_shadow = u32::from(planted.ignores_shadow);
        let opts = [salt, ignores_shadow, flat_view_ends.to_bits(), 0];
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.opts, &self.written, bytemuck::bytes_of(&opts))
        });
    }

    pub(crate) fn rest(&mut self) {
        self.targets = None;
    }

    fn targets(&mut self, device: &Device, size: [u32; 2], depth: &wgpu::TextureView) -> &Targets {
        let full = self.full;
        let kept = (self.targets.as_ref())
            .is_some_and(|t| t.size == size && t.full == full && t.depth == *depth);
        if !kept {
            let d = &device.device;
            let read =
                wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
            let marched = if full {
                size
            } else {
                [size[0].div_ceil(2), size[1].div_ceil(2)]
            };
            let half =
                texture2d(d, SHAFTS_PASS, marched, LINEAR, read).counted_view(&Default::default());
            let shafts = texture2d(
                d,
                NAMES[1],
                size,
                SHAFTS,
                wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            );
            let shafts_view = shafts.counted_view(&Default::default());
            let entry = |binding, resource| wgpu::BindGroupEntry { binding, resource };
            let march_bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(SHAFTS_PASS),
                layout: &self.march_layout,
                entries: &[
                    entry(3, wgpu::BindingResource::TextureView(depth)),
                    entry(4, self.opts.as_entire_binding()),
                ],
            });
            let up_bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(NAMES[1]),
                layout: &self.up_layout,
                entries: &[
                    entry(3, wgpu::BindingResource::TextureView(depth)),
                    entry(4, self.opts.as_entire_binding()),
                    entry(5, wgpu::BindingResource::TextureView(&half)),
                ],
            });
            self.targets = Some(Targets {
                size,
                full,
                depth: depth.clone(),
                half,
                shafts,
                shafts_view,
                march_bind,
                up_bind,
            });
        }
        self.targets.as_ref().expect("made above")
    }

    #[allow(clippy::too_many_arguments)]
    pub fn job(
        &mut self,
        device: &Device,
        size: [u32; 2],
        depth: &wgpu::TextureView,
        into: &wgpu::TextureView,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
        profiler: &Option<crate::Profiler>,
    ) -> Job {
        let (march, up) = (self.march.clone(), self.up.clone());
        let t = self.targets(device, size, depth);
        let (half, shafts, march_bind, up_bind) = (
            t.half.clone(),
            t.shafts_view.clone(),
            t.march_bind.clone(),
            t.up_bind.clone(),
        );
        let (into, frame, lights, profiler) = (
            into.clone(),
            frame.clone(),
            lights.clone(),
            profiler.clone(),
        );
        Box::new(move |encoder| {
            crate::timed(&profiler, SHAFTS_PASS, encoder, |encoder, timestamps| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(SHAFTS_PASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &half,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                pass.uses(&march);
                pass.set_bind_group(0, &frame, &[]);
                pass.set_bind_group(1, &lights, &[]);
                pass.set_bind_group(2, &march_bind, &[]);
                pass.draw(0..3, 0..1);
            });
            let attach = |view, load| {
                Some(wgpu::RenderPassColorAttachment {
                    view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load,
                        store: wgpu::StoreOp::Store,
                    },
                })
            };
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(NAMES[1]),
                color_attachments: &[
                    attach(&shafts, wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT)),
                    attach(&into, wgpu::LoadOp::Load),
                ],
                ..Default::default()
            });
            pass.uses(&up);
            pass.set_bind_group(0, &frame, &[]);
            pass.set_bind_group(1, &lights, &[]);
            pass.set_bind_group(2, &up_bind, &[]);
            pass.draw(0..3, 0..1);
        })
    }

    pub fn read(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.targets.as_ref()?;
        crate::read_half(device, &t.shafts, t.size)
    }
}
