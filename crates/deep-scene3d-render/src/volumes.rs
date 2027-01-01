use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::medium::Medium;
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::sky::Fog;
use deep_canvas_scene3d::volume::{Cloud, Froxels, Kind, Shape, Volume, MOST};
use deep_gpu::counted::{CountedView as _, Written};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

pub use deep_canvas_scene3d::module::{FROXEL_PASS, VOLUME_PASS};

use crate::module::Clocked;
use crate::shafts::SHAFTS_PASS;
use crate::{pipeline, target, texture2d, LINEAR};

pub(crate) const SMOKE_MARCH: &str = "scene3d.smoke_march";
const NAMES: [&str; 4] = [
    FROXEL_PASS,
    "scene3d.froxel_sum",
    "scene3d.cloud_march",
    VOLUME_PASS,
];
pub const PLANTED: [&str; 6] = [
    "froxel_jitter_by_frame_count",
    "froxel_nearest_cell",
    "froxel_nearest_slice",
    "data_fallback_draws_nothing",
    "data_key_leaves_out_slices",
    "medium_removed",
];
// wide-target: the lookup takes a slice's spread as m.y / m.z - centre²; a half float rounds m.x, m.y
// and m.z by up to 4.9e-4 each, so near a slice's far edge that difference moves by up to 2.9e-3, twice one
// piece's own spread of 1 / 768, and a band of light behind a surface spreads in front of it (#478's
// partition, ADR 0082 on the fog slice lookup)
const CELLS: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
const READ: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
const FOG: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
const SUM: &str = include_str!("froxel_sum.wgsl");

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub jitter_by_frames: bool,
    pub nearest_cell: bool,
    pub nearest_slice: bool,
    pub slices_draw_nothing: bool,
    pub key_leaves_out_slices: bool,
    pub removed: bool,
}

impl Planted {
    pub fn of(name: &str) -> Planted {
        Planted {
            jitter_by_frames: name == PLANTED[0],
            nearest_cell: name == PLANTED[1],
            nearest_slice: name == PLANTED[2],
            slices_draw_nothing: name == PLANTED[3],
            key_leaves_out_slices: name == PLANTED[4],
            removed: name == PLANTED[5],
        }
    }

    pub fn lookup(self) -> f32 {
        f32::from(u8::from(self.nearest_cell) | u8::from(self.nearest_slice) << 1)
    }
}

deep_gpu::paired! { fog_volume_uniform: "volumes.wgsl", FogVolume;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct FogUniform {
    center: [f32; 4],
    ax: [f32; 4],
    ay: [f32; 4],
    az: [f32; 4],
    albedo: [f32; 4],
    emission: [f32; 4],
    noise: [f32; 4],
    phase: [f32; 4],
}
}

deep_gpu::paired! { volumes_uniform: "volumes.wgsl", Volumes;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct VolumesUniform {
    grid: [f32; 4],
    opts: [u32; 4],
    sky: [f32; 4],
    fogs: [FogUniform; MOST],
    cloud: [[f32; 4]; 4],
    origin: [f32; 4],
}
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Key {
    pub on: bool,
    pub fog: &'static str,
    pub march: bool,
    pub items: Vec<(String, String)>,
}

#[derive(Default)]
pub(crate) struct Switches {
    pub(crate) off: bool,
    pub(crate) counted: bool,
}

pub(crate) struct Plan<'a> {
    pub on: bool,
    pub grid: Option<Froxels>,
    pub fogs: Vec<&'a Volume>,
    pub cloud: Option<(&'a Volume, &'a Cloud)>,
    pub smokes: bool,
    pub hidden: Vec<String>,
}

fn sky_fog(scene: &Scene) -> bool {
    scene.sky.as_ref().is_some_and(|s| {
        s.fog_density > 0.0
            || s.fog_height.is_some()
            || matches!(s.fog_curve, deep_canvas_scene3d::sky::Curve::Linear { .. })
    })
}

fn holds_sky(scene: &Scene) -> bool {
    scene.sky.as_ref().is_some_and(|s| s.froxels.is_some())
}

fn plan(scene: &Scene, off: bool, traced: bool, planted: Planted) -> Plan<'_> {
    let froxels = scene.fog_grid().map(|g| g.froxels);
    let seen = || {
        scene
            .media
            .items
            .iter()
            .filter(|v| scene.camera.draws(&v.id))
    };
    let on = !off && scene.media.drawn && (froxels.is_some() || seen().next().is_some());
    let grid = froxels.filter(|_| on);
    let fogs: Vec<&Volume> = seen()
        .filter(|v| grid.is_some() && !planted.removed && matches!(v.kind, Kind::Fog(_)))
        .take(MOST)
        .collect();
    let cloud = seen()
        .filter(|_| on && !planted.removed)
        .find_map(|v| match &v.kind {
            Kind::Cloud(c) => Some((v, c)),
            _ => None,
        });
    let smokes = on && !planted.removed;
    let drawn = |v: &Volume| {
        (traced && scene.media.drawn && v.record().is_some())
            || fogs.iter().any(|f| f.id == v.id)
            || cloud.is_some_and(|(c, _)| c.id == v.id)
            || (smokes && smoked(v))
    };
    let hidden = scene
        .media
        .stand_ins
        .iter()
        .filter(|(_, v)| !scene.camera.draws(v) || seen().any(|x| &x.id == *v && drawn(x)))
        .map(|(p, _)| p.clone())
        .collect();
    Plan {
        on,
        grid,
        fogs,
        cloud,
        smokes,
        hidden,
    }
}

fn smoked(v: &Volume) -> bool {
    match &v.kind {
        Kind::Smoke(s) => s.values.is_some(),
        Kind::Sparse(..) => true,
        _ => false,
    }
}

fn sliced(v: &Volume) -> bool {
    matches!(&v.kind, Kind::Data(d) if d.values.is_some() && !d.slice_planes.is_empty())
}

fn key(scene: &Scene, plan: &Plan, march: bool, planted: Planted) -> Key {
    let mist = sky_fog(scene) && !holds_sky(scene);
    let fog = if plan.grid.is_some() && !mist {
        "froxels"
    } else if sky_fog(scene) {
        "mist"
    } else {
        "none"
    };
    let items = scene
        .media
        .items
        .iter()
        .filter_map(|v| {
            let drawn = plan.fogs.iter().any(|f| f.id == v.id)
                || (plan.on && matches!(&v.kind, Kind::Data(d) if d.values.is_some()))
                || (plan.smokes && smoked(v))
                || plan.cloud.is_some_and(|(c, _)| c.id == v.id);
            let shown = if !scene.camera.draws(&v.id) {
                "none".to_string()
            } else if drawn {
                "volume".to_string()
            } else if sliced(v) {
                if planted.key_leaves_out_slices {
                    return None;
                }
                "slices".to_string()
            } else {
                v.fallback.clone().unwrap_or_else(|| "none".into())
            };
            Some((v.id.clone(), shown))
        })
        .collect();
    Key {
        on: plan.on,
        fog,
        march,
        items,
    }
}

fn v4(v: [f64; 3], w: f64) -> [f32; 4] {
    [v[0] as f32, v[1] as f32, v[2] as f32, w as f32]
}

pub(crate) fn lit_by(m: &Medium) -> ([f64; 3], f64) {
    let mean = m.mean();
    let share = |s: f64| if mean > 0.0 { s / mean } else { 0.0 };
    (m.sigma_s.map(share), mean)
}

fn fog_uniform(v: &Volume) -> Option<FogUniform> {
    let Kind::Fog(f) = &v.kind else {
        return None;
    };
    let shape = match f.shape {
        Shape::Box => 0.0,
        Shape::Ellipsoid => 1.0,
        Shape::World => 2.0,
    };
    let (scale, amount, seed, drift) = f.noise.map_or((1.0, 0.0, 0.0, 0.0), |n| {
        (n.scale, n.amount, f64::from(n.seed % 65_536), n.drift)
    });
    let m = v.record()?;
    let (albedo, mean) = lit_by(&m);
    let whole = m.extinction();
    let glow = std::array::from_fn(|k| match mean > 0.0 {
        true => m.emission[k] * whole[k] / mean,
        false => 0.0,
    });
    Some(FogUniform {
        center: v4(v.center, shape),
        ax: v4(v.axes[0], f.size[0] / 2.0),
        ay: v4(v.axes[1], f.size[1] / 2.0),
        az: v4(v.axes[2], f.size[2] / 2.0),
        albedo: v4(albedo, mean),
        emission: v4(glow, f.edge),
        noise: [scale as f32, amount as f32, seed as f32, drift as f32],
        phase: [m.g as f32, 0.0, 0.0, 0.0],
    })
}

pub(crate) fn grid_bytes(g: Froxels) -> u64 {
    let [w, h] = layout(g).0.map(u64::from);
    w * h * 2 * 16
}

pub(crate) fn layout(g: Froxels) -> ([u32; 2], u32) {
    let cols = (f64::from(g.slices).sqrt().ceil() as u32).max(1);
    let rows = g.slices.div_ceil(cols);
    ([g.cells[0] * cols, g.cells[1] * rows], cols)
}

fn uniform(scene: &Scene, plan: &Plan, salt: u32, origin: [f64; 3]) -> VolumesUniform {
    let mut u = VolumesUniform::zeroed();
    u.origin = v4(origin, 0.0);
    if let Some(g) = plan.grid {
        let (_, cols) = layout(g);
        u.grid = [
            g.cells[0] as f32,
            g.cells[1] as f32,
            g.slices as f32,
            g.range as f32,
        ];
        u.opts[2] = cols;
    }
    u.opts[0] = salt;
    let mut n = 0;
    for (slot, f) in u
        .fogs
        .iter_mut()
        .zip(plan.fogs.iter().filter_map(|v| fog_uniform(v)))
    {
        *slot = f;
        n += 1;
    }
    u.opts[1] = n;
    if let Some(sky) = &scene.sky {
        let albedo = match sky.fog {
            Fog::Color(c) => c,
            Fog::Background => [1.0; 3],
        };
        let g = sky.shafts.as_ref().map_or(0.0, |s| s.phase);
        u.sky = v4(albedo, g);
    }
    if let Some((m, c)) = (plan.cloud).and_then(|(v, c)| Some((v.record()?, c))) {
        let (albedo, mean) = lit_by(&m);
        let coverage = c.noise.map_or(1.0, |_| c.coverage);
        u.opts[3] = 1;
        let (scale, seed, drift, noisy) = c.noise.map_or((1.0, 0.0, 0.0, 0.0), |n| {
            (n.scale, f64::from(n.seed % 65_536), n.drift, 1.0)
        });
        u.cloud = [
            [c.bottom as f32, c.top as f32, coverage as f32, mean as f32],
            [scale as f32, seed as f32, drift as f32, noisy as f32],
            [c.steps as f32, m.g as f32, 0.0, 0.0],
            v4(albedo, 0.0),
        ];
    }
    u
}

struct Targets {
    size: [u32; 2],
    cloud: bool,
    read_back: bool,
    depth: wgpu::TextureView,
    half: wgpu::TextureView,
    shafts: wgpu::Texture,
    shafts_view: wgpu::TextureView,
    fog: wgpu::Texture,
    fog_view: wgpu::TextureView,
    march_bind: wgpu::BindGroup,
    out_bind: wgpu::BindGroup,
}

struct Cells {
    size: [u32; 2],
    view: wgpu::TextureView,
    moments: wgpu::TextureView,
    sum_bind: wgpu::BindGroup,
}

pub struct Pass {
    own_layout: wgpu::BindGroupLayout,
    out_layout: wgpu::BindGroupLayout,
    sum_layout: wgpu::BindGroupLayout,
    light: wgpu::RenderPipeline,
    sum: wgpu::RenderPipeline,
    march: wgpu::RenderPipeline,
    out: wgpu::RenderPipeline,
    uniform: wgpu::Buffer,
    grid: wgpu::Buffer,
    written: Written,
    grid_written: Written,
    drawn: u32,
    stub_depth: wgpu::TextureView,
    targets: Option<Targets>,
    cells: Option<Cells>,
    pub region: Option<([u32; 2], u32)>,
    pub cloud: bool,
    smoke: Option<Box<crate::data_volume::Pass>>,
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
        let uniform = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: fragment,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let depth = texture(31, wgpu::TextureSampleType::Depth);
        let own_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(FROXEL_PASS),
            entries: &[uniform(30), depth],
        });
        let out_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(VOLUME_PASS),
            entries: &[
                uniform(30),
                depth,
                texture(32, wgpu::TextureSampleType::Float { filterable: false }),
            ],
        });
        let sum_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(NAMES[1]),
            entries: &[
                texture(0, wgpu::TextureSampleType::Float { filterable: false }),
                uniform(1),
                texture(2, wgpu::TextureSampleType::Float { filterable: false }),
            ],
        });
        let layout = |own: &wgpu::BindGroupLayout| {
            d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(FROXEL_PASS),
                bind_group_layouts: &[Some(frame_layout), Some(lights_layout), Some(own)],
                immediate_size: 0,
            })
        };
        let light = pipeline(
            d,
            NAMES[0],
            Some(&layout(&own_layout)),
            module,
            ("sky_vs", &[]),
            Some((
                "froxel_light_fs",
                &[target(CELLS, None), target(CELLS, None)],
            )),
            None,
        );
        let march = pipeline(
            d,
            NAMES[2],
            Some(&layout(&own_layout)),
            module,
            ("sky_vs", &[]),
            Some(("cloud_march_fs", &[target(CELLS, None)])),
            None,
        );
        let blend = wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::One,
                dst_factor: wgpu::BlendFactor::SrcAlpha,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        };
        let out = pipeline(
            d,
            NAMES[3],
            Some(&layout(&out_layout)),
            module,
            ("sky_vs", &[]),
            Some((
                "volumes_out_fs",
                &[
                    target(READ, None),
                    target(FOG, None),
                    Some(wgpu::ColorTargetState {
                        format: LINEAR,
                        blend: Some(blend),
                        write_mask: wgpu::ColorWrites::COLOR,
                    }),
                ],
            )),
            None,
        );
        let sum_module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(NAMES[1]),
            source: wgpu::ShaderSource::Wgsl(SUM.into()),
        });
        let sum = pipeline(
            d,
            NAMES[1],
            Some(&d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(NAMES[1]),
                bind_group_layouts: &[Some(&sum_layout)],
                immediate_size: 0,
            })),
            &sum_module,
            ("froxel_sum_vs", &[]),
            Some(("froxel_sum_fs", &[target(crate::env::FORMAT, None)])),
            None,
        );
        let buffer = |size| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some(FROXEL_PASS),
                size,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        };
        let stub_depth = texture2d(
            d,
            FROXEL_PASS,
            [1, 1],
            wgpu::TextureFormat::Depth32Float,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        Pass {
            own_layout,
            out_layout,
            sum_layout,
            light,
            sum,
            march,
            out,
            uniform: buffer(std::mem::size_of::<VolumesUniform>() as u64),
            grid: buffer(16),
            written: Written::default(),
            grid_written: Written::default(),
            drawn: 0,
            stub_depth,
            targets: None,
            cells: None,
            region: None,
            cloud: false,
            smoke: None,
        }
    }

    pub(crate) fn prepare(
        &mut self,
        device: &Device,
        scene: &Scene,
        plan: &Plan,
        planted: Planted,
        origin: [f64; 3],
    ) {
        self.drawn = self.drawn.wrapping_add(1);
        let salt = if planted.jitter_by_frames {
            self.drawn
        } else {
            0
        };
        let u = uniform(scene, plan, salt, origin);
        self.region = plan.grid.map(layout);
        self.cloud = plan.cloud.is_some();
        let grid = plan.grid.map_or([0; 4], |g| {
            let (_, cols) = layout(g);
            [
                g.cells[0],
                g.cells[1],
                cols | g.slices << 16,
                crate::air::ATLAS[1],
            ]
        });
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.uniform, &self.written, bytemuck::bytes_of(&u));
            device
                .queue
                .write_changed(&self.grid, &self.grid_written, bytemuck::bytes_of(&grid));
        });
    }

    fn cells(&mut self, device: &Device, size: [u32; 2]) -> &Cells {
        if self.cells.as_ref().is_none_or(|c| c.size != size) {
            let d = &device.device;
            let made = || {
                texture2d(
                    d,
                    FROXEL_PASS,
                    size,
                    CELLS,
                    wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                )
                .counted_view(&Default::default())
            };
            let (view, moments) = (made(), made());
            let sum_bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(NAMES[1]),
                layout: &self.sum_layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::TextureView(&view),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: self.grid.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: wgpu::BindingResource::TextureView(&moments),
                    },
                ],
            });
            self.cells = Some(Cells {
                size,
                view,
                moments,
                sum_bind,
            });
        }
        self.cells.as_ref().expect("made above")
    }

    pub fn froxel_job(
        &mut self,
        device: &Device,
        atlas: &wgpu::TextureView,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) -> Option<Clocked> {
        let (size, _) = self.region?;
        let own = device.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(FROXEL_PASS),
            layout: &self.own_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 30,
                    resource: self.uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 31,
                    resource: wgpu::BindingResource::TextureView(&self.stub_depth),
                },
            ],
        });
        let (light, sum) = (self.light.clone(), self.sum.clone());
        let c = self.cells(device, size);
        let (cells, moments, sum_bind) = (c.view.clone(), c.moments.clone(), c.sum_bind.clone());
        let (atlas, frame, lights) = (atlas.clone(), frame.clone(), lights.clone());
        let y0 = crate::air::ATLAS[1];
        Some(Box::new(move |clock, encoder| {
            clock.timed(FROXEL_PASS, encoder, &mut |encoder, timestamps| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(FROXEL_PASS),
                    color_attachments: &[Some(attach(&cells, true)), Some(attach(&moments, true))],
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                pass.uses(&light);
                pass.set_bind_group(0, &frame, &[]);
                pass.set_bind_group(1, &lights, &[]);
                pass.set_bind_group(2, &own, &[]);
                pass.draw(0..3, 0..1);
            });
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(NAMES[1]),
                color_attachments: &[Some(attach(&atlas, false))],
                ..Default::default()
            });
            pass.uses(&sum);
            pass.set_viewport(
                0.0,
                y0 as f32,
                size[0] as f32,
                2.0 * size[1] as f32,
                0.0,
                1.0,
            );
            pass.set_scissor_rect(0, y0, size[0], 2 * size[1]);
            pass.set_bind_group(0, &sum_bind, &[]);
            pass.draw(0..3, 0..1);
        }))
    }

    pub(crate) fn rest(&mut self) {
        self.targets = None;
        self.smoke.iter_mut().for_each(|s| s.rest());
    }

    fn targets(
        &mut self,
        device: &Device,
        size: [u32; 2],
        depth: &wgpu::TextureView,
        read_back: bool,
    ) -> &Targets {
        let cloud = self.cloud;
        let kept = (self.targets.as_ref()).is_some_and(|t| {
            (t.size, t.cloud, t.read_back) == (size, cloud, read_back) && t.depth == *depth
        });
        if !kept {
            let d = &device.device;
            let read =
                wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
            let half = texture2d(
                d,
                NAMES[2],
                match cloud {
                    true => [size[0].div_ceil(2), size[1].div_ceil(2)],
                    false => [1, 1],
                },
                CELLS,
                read,
            )
            .counted_view(&Default::default());
            let beside = match read_back {
                true => wgpu::TextureUsages::COPY_SRC,
                false => wgpu::TextureUsages::TRANSIENT_ATTACHMENT,
            };
            let out_texture = |format| {
                let t = texture2d(
                    d,
                    VOLUME_PASS,
                    size,
                    format,
                    wgpu::TextureUsages::RENDER_ATTACHMENT | beside,
                );
                let v = t.counted_view(&Default::default());
                (t, v)
            };
            let (shafts, shafts_view) = out_texture(READ);
            let (fog, fog_view) = out_texture(FOG);
            let entry = |binding, resource| wgpu::BindGroupEntry { binding, resource };
            let march_bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(NAMES[2]),
                layout: &self.own_layout,
                entries: &[
                    entry(30, self.uniform.as_entire_binding()),
                    entry(31, wgpu::BindingResource::TextureView(depth)),
                ],
            });
            let out_bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(VOLUME_PASS),
                layout: &self.out_layout,
                entries: &[
                    entry(30, self.uniform.as_entire_binding()),
                    entry(31, wgpu::BindingResource::TextureView(depth)),
                    entry(32, wgpu::BindingResource::TextureView(&half)),
                ],
            });
            self.targets = Some(Targets {
                size,
                cloud,
                read_back,
                depth: depth.clone(),
                half,
                shafts,
                shafts_view,
                fog,
                fog_view,
                march_bind,
                out_bind,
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
        read_back: bool,
    ) -> Clocked {
        let (march, out, cloud) = (self.march.clone(), self.out.clone(), self.cloud);
        let t = self.targets(device, size, depth, read_back);
        let (half, shafts, fog, march_bind, out_bind) = (
            t.half.clone(),
            t.shafts_view.clone(),
            t.fog_view.clone(),
            t.march_bind.clone(),
            t.out_bind.clone(),
        );
        let (into, frame, lights) = (into.clone(), frame.clone(), lights.clone());
        Box::new(move |clock, encoder| {
            if cloud {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(NAMES[2]),
                    color_attachments: &[Some(attach(&half, true))],
                    ..Default::default()
                });
                pass.uses(&march);
                pass.set_bind_group(0, &frame, &[]);
                pass.set_bind_group(1, &lights, &[]);
                pass.set_bind_group(2, &march_bind, &[]);
                pass.draw(0..3, 0..1);
            }
            clock.timed(VOLUME_PASS, encoder, &mut |encoder, timestamps| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(VOLUME_PASS),
                    color_attachments: &[
                        Some(beside(&shafts, read_back)),
                        Some(beside(&fog, read_back)),
                        Some(attach(&into, false)),
                    ],
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                pass.uses(&out);
                pass.set_bind_group(0, &frame, &[]);
                pass.set_bind_group(1, &lights, &[]);
                pass.set_bind_group(2, &out_bind, &[]);
                pass.draw(0..3, 0..1);
            });
        })
    }

    pub fn read_shafts(&self, device: &Device) -> Option<Vec<u8>> {
        let t = self.targets.as_ref()?;
        crate::read_half(device, &t.shafts, t.size)
    }

    pub fn fog_points(
        &self,
        device: &Device,
        at: &[[f64; 2]],
        view: [u32; 2],
    ) -> Option<Vec<[f32; 4]>> {
        let t = self.targets.as_ref()?;
        let texels = crate::read_level(device, &t.fog, 0, t.size, 8)?;
        let texel = |x: u32, y: u32| -> [f32; 4] {
            let k = ((y * t.size[0] + x) * 8) as usize;
            std::array::from_fn(|c| {
                crate::env::f16_to_f32(u16::from_le_bytes([
                    texels[k + 2 * c],
                    texels[k + 2 * c + 1],
                ]))
            })
        };
        Some(
            at.iter()
                .map(|p| {
                    let x = ((p[0] + 0.5) * f64::from(t.size[0]) / f64::from(view[0])).floor();
                    let y = ((p[1] + 0.5) * f64::from(t.size[1]) / f64::from(view[1])).floor();
                    texel(
                        (x.max(0.0) as u32).min(t.size[0] - 1),
                        (y.max(0.0) as u32).min(t.size[1] - 1),
                    )
                })
                .collect(),
        )
    }
}

fn attach(view: &wgpu::TextureView, clear: bool) -> wgpu::RenderPassColorAttachment<'_> {
    wgpu::RenderPassColorAttachment {
        view,
        resolve_target: None,
        depth_slice: None,
        ops: wgpu::Operations {
            load: if clear {
                wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT)
            } else {
                wgpu::LoadOp::Load
            },
            store: wgpu::StoreOp::Store,
        },
    }
}

fn beside(view: &wgpu::TextureView, kept: bool) -> wgpu::RenderPassColorAttachment<'_> {
    let mut to = attach(view, true);
    if !kept {
        to.ops.store = wgpu::StoreOp::Discard;
    }
    to
}

impl crate::Renderer {
    pub fn set_volumes(&mut self, on: bool) {
        self.volumes.off = !on;
    }

    pub fn count_smoke_steps(&mut self, on: bool) {
        self.volumes.counted = on;
    }

    pub fn smoke_steps(&self, device: &Device) -> Option<[u32; 2]> {
        let v = self.volumer.as_ref().filter(|_| self.volumes.counted)?;
        v.smoke.as_ref()?.steps(device)
    }

    pub fn fog_points(&self, device: &Device, at: &[[f64; 2]], view: [u32; 2]) -> Vec<[f32; 4]> {
        let read = (self.volumer.as_ref())
            .filter(|_| self.counts.volumes.on)
            .and_then(|v| v.fog_points(device, at, view));
        read.unwrap_or_else(|| vec![[0.0, 0.0, 0.0, 1.0]; at.len()])
    }

    pub(crate) fn shafts_kept(&mut self, scene: &Scene, shafts: [f32; 4]) -> [f32; 4] {
        let kept = match self.froxel_region.filter(|_| holds_sky(scene)) {
            Some(_) => [0.0; 4],
            None => shafts,
        };
        self.shafting = kept[2] > 0.0;
        kept
    }

    pub(crate) fn plan_volumes<'s>(&mut self, scene: &'s Scene) -> Plan<'s> {
        let traced = self.paths.asked.is_some();
        let plan = plan(scene, self.volumes.off, traced, self.planted.volumes);
        self.froxel_region = plan.grid.map(layout);
        self.hidden_puffs.clone_from(&plan.hidden);
        plan
    }

    pub(crate) fn prepare_volumes(&mut self, device: &Device, scene: &Scene, plan: &Plan) {
        self.prepare_fog_behind(device);
        if let Some(smoke) = self.volumer.as_mut().and_then(|v| v.smoke.as_mut()) {
            smoke.marched = false;
        }
        if plan.on && self.volumer.is_none() {
            self.volumer = Some(Box::new(Pass::new(
                device,
                &self.scene_module,
                &self.frame_layout,
                &self.lights_layout,
            )));
            self.compiled += 4;
            self.names.extend(NAMES);
        }
        if let (true, Some(v)) = (plan.on, self.volumer.as_mut()) {
            v.prepare(device, scene, plan, self.planted.volumes, self.origin);
            let smokes = match plan.smokes {
                true => crate::data_volume::smoke::drawn(scene, self.volumes.counted),
                false => Vec::new(),
            };
            if !smokes.is_empty() && v.smoke.is_none() {
                v.smoke = Some(Box::new(crate::data_volume::Pass::new(
                    &crate::data_volume::smoke::SMOKE,
                    device,
                    &self.scene_module,
                    &self.frame_layout,
                    &self.lights_layout,
                )));
                self.compiled += 1;
                self.names.push(SMOKE_MARCH);
            }
            if let Some(smoke) = v.smoke.as_mut() {
                smoke.prepare(device, &smokes);
            }
        }
        let planted = self.planted.volumes;
        let data: Vec<_> = (crate::data_volume::drawn(scene).into_iter())
            .filter(|(v, _)| plan.on || (sliced(v) && !planted.slices_draw_nothing))
            .collect();
        if !data.is_empty() && self.data_volumer.is_none() {
            self.data_volumer = Some(Box::new(crate::data_volume::Pass::new(
                &crate::data_volume::DATA,
                device,
                &self.scene_module,
                &self.frame_layout,
                &self.lights_layout,
            )));
            self.compiled += 1;
            self.names.push(crate::data_volume::DATA_PASS);
        }
        if let Some(v) = self.data_volumer.as_mut() {
            let slices_alone = !plan.on;
            v.prepare(
                device,
                &crate::data_volume::marched(&data, slices_alone, self.planted.data_volume),
            );
        }
        self.counts.volumes = key(scene, plan, self.shafting, planted);
    }

    pub(crate) fn froxel_job(&mut self, device: &Device) -> Option<(String, Clocked)> {
        let atlas = self.env.air.target()?;
        let band =
            (self.froxel_region.zip(self.env.air.texture())).and_then(|((cells, _), (t, _))| {
                let size = crate::air::size(Some(cells));
                let top = crate::air::ATLAS[1];
                self.colored.band_job(t, [top, size[1] - top], size[0])
            });
        let v = self.volumer.as_mut().filter(|_| self.counts.volumes.on)?;
        let job = v.froxel_job(device, &atlas, &self.frame_bind, &self.lights_bind)?;
        let Some(band) = band else {
            return Some((FROXEL_PASS.into(), job));
        };
        let both: Clocked = Box::new(move |clock, encoder| {
            job(clock, encoder);
            band(encoder);
        });
        Some((FROXEL_PASS.into(), both))
    }

    pub fn read_shafts(&self, device: &Device) -> Option<Vec<u8>> {
        if self.froxel_region.is_some() && !self.shafting {
            return self.volumer.as_ref()?.read_shafts(device);
        }
        self.shafter
            .as_ref()
            .filter(|_| self.shafting)?
            .read(device)
    }

    pub(crate) fn data_volume_job(&mut self, device: &Device) -> Option<(String, Job)> {
        let t = self.targets.as_ref()?;
        let v = self.data_volumer.as_mut()?;
        let job = v.job(
            device,
            &t.depth_view,
            &t.linear_view,
            &self.frame_bind,
            &self.lights_bind,
        )?;
        Some((crate::data_volume::DATA_PASS.into(), job))
    }

    pub(crate) fn shafts_job(&mut self, device: &Device) -> Option<(String, Clocked)> {
        let t = self.targets.as_ref()?;
        let s = self.shafter.as_mut().filter(|_| self.shafting)?;
        let job = s.job(
            device,
            t.size,
            &t.depth_view,
            &t.linear_view,
            &self.frame_bind,
            &self.lights_bind,
        );
        Some((SHAFTS_PASS.into(), job))
    }

    pub(crate) fn profiled(&self, (name, job): (String, Clocked)) -> (String, Job) {
        let mut profiler = self.profiler.clone();
        (name, Box::new(move |encoder| job(&mut profiler, encoder)))
    }

    pub(crate) fn volume_job(&mut self, device: &Device) -> Option<(String, Clocked)> {
        let t = self.targets.as_ref()?;
        let v = self.volumer.as_mut().filter(|_| self.counts.volumes.on)?;
        let job = v.job(
            device,
            t.size,
            &t.depth_view,
            &t.linear_view,
            &self.frame_bind,
            &self.lights_bind,
            self.recorded.has(crate::PassSet::READ_BACK),
        );
        let smoke = v.smoke.as_mut().and_then(|s| {
            s.job(
                device,
                &t.depth_view,
                &t.linear_view,
                &self.frame_bind,
                &self.lights_bind,
            )
        });
        let Some(smoke) = smoke else {
            return Some((VOLUME_PASS.into(), job));
        };
        let both: Clocked = Box::new(move |clock, encoder| {
            job(clock, encoder);
            smoke(encoder);
        });
        Some((VOLUME_PASS.into(), both))
    }
}
