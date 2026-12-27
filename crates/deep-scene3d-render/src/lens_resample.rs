use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::scene::{Camera, Scene};
use deep_gpu::counted::{CountedView as _, Written};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

pub use deep_canvas_scene3d::module::LENS_RESAMPLE_PASS;

use crate::targets::{Core, Target};
use crate::{
    buffer_entry, pipeline, target, texture2d, texture_entry, Drawn, Renderer, Targets, DEPTH, IDS,
};

const SOURCE: &str = include_str!("lens_resample.wgsl");

pub(crate) fn marks_source() -> String {
    [
        crate::OUTPUT,
        crate::OUTLINE,
        crate::LABEL,
        deep_canvas::lens::WGSL,
    ]
    .join("\n")
}

pub(crate) fn source() -> String {
    [SOURCE, deep_canvas::lens::WGSL].join("\n")
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    MapsEquidistant,
    BloomsFlatView,
    DofAlongAxis,
    FinalTracesFlatView,
    OverlayByFlatView,
}

pub const PLANTED: [&str; 5] = [
    "lens_maps_equidistant",
    "lens_blooms_flat_view",
    "lens_dof_along_axis",
    "final_traces_flat_view",
    "lens_overlay_by_flat_view",
];

impl Planted {
    pub fn named(name: &str) -> Planted {
        let all = [
            Planted::MapsEquidistant,
            Planted::BloomsFlatView,
            Planted::DofAlongAxis,
            Planted::FinalTracesFlatView,
            Planted::OverlayByFlatView,
        ];
        let at = PLANTED.iter().position(|n| *n == name);
        at.map_or(Planted::None, |k| all[k])
    }
}

#[derive(Clone)]
pub(crate) struct Lens {
    pub camera: Camera,
    pub size: [u32; 2],
}

impl Lens {
    pub fn focal(&self, internal: [u32; 2]) -> f32 {
        (self.camera.scale * f64::from(internal[0]) / f64::from(self.size[0].max(1))) as f32
    }

    pub fn mapping(&self) -> f32 {
        self.camera.mapping as u8 as f32
    }
}

deep_gpu::paired! { params: "lens_resample.wgsl", LensMap;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Params {
    frame_centre: [f32; 2],
    frame_px: [f32; 2],
    wide_centre: [f32; 2],
    wide_texels: [f32; 2],
    wide_size: [f32; 2],
    focal: f32,
    mapping: f32,
}
}

struct Kit {
    layout: wgpu::BindGroupLayout,
    frame: wgpu::RenderPipeline,
    nearest_layout: wgpu::BindGroupLayout,
    nearest: [wgpu::RenderPipeline; 2],
    between: wgpu::Sampler,
    params: wgpu::Buffer,
    written: Written,
}

const NEAREST: [wgpu::TextureFormat; 2] = [crate::motion::TARGET, crate::targets::EMISSION];

struct Twin {
    from: wgpu::TextureView,
    into: Target,
    bind: wgpu::BindGroup,
}

#[derive(Default)]
pub(crate) struct Stage {
    pub through: Option<Lens>,
    pub framed: Option<Targets>,
    bind: Option<wgpu::BindGroup>,
    core: [Option<Twin>; 3],
    kit: Option<Kit>,
}

#[derive(Clone)]
pub(crate) struct Resample {
    pipeline: wgpu::RenderPipeline,
    bind: wgpu::BindGroup,
    color: wgpu::TextureView,
    ids: wgpu::TextureView,
    depth: wgpu::TextureView,
    core: Vec<(wgpu::RenderPipeline, wgpu::BindGroup, wgpu::TextureView)>,
}

impl Kit {
    fn new(device: &Device, linear: wgpu::TextureFormat) -> Kit {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(LENS_RESAMPLE_PASS),
            source: wgpu::ShaderSource::Wgsl(source().into()),
        });
        let texture = |binding, sample_type| wgpu::BindGroupLayoutEntry {
            binding,
            ty: wgpu::BindingType::Texture {
                sample_type,
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            ..texture_entry()
        };
        let uniform = buffer_entry(
            0,
            wgpu::ShaderStages::FRAGMENT,
            wgpu::BufferBindingType::Uniform,
        );
        let layout = |entries: &[wgpu::BindGroupLayoutEntry]| {
            d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                entries,
            })
        };
        let filtered = wgpu::TextureSampleType::Float { filterable: true };
        let frame_layout = layout(&[
            uniform,
            texture(1, filtered),
            wgpu::BindGroupLayoutEntry {
                binding: 2,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                count: None,
            },
            texture(3, wgpu::TextureSampleType::Uint),
            texture(4, wgpu::TextureSampleType::Depth),
        ]);
        let nearest_layout = layout(&[
            uniform,
            texture(1, wgpu::TextureSampleType::Float { filterable: false }),
        ]);
        let laid = |layout: &wgpu::BindGroupLayout| {
            d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                bind_group_layouts: &[Some(layout)],
                immediate_size: 0,
            })
        };
        let vertex: (&str, &[Option<wgpu::VertexBufferLayout<'_>>]) = ("lens_resample_vs", &[]);
        let frame = pipeline(
            d,
            LENS_RESAMPLE_PASS,
            Some(&laid(&frame_layout)),
            &module,
            vertex,
            Some((
                "lens_resample_fs",
                &[target(linear, None), target(IDS, None)],
            )),
            Some(wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::Always),
                stencil: Default::default(),
                bias: Default::default(),
            }),
        );
        let nearest_laid = laid(&nearest_layout);
        let nearest = NEAREST.map(|format| {
            pipeline(
                d,
                LENS_RESAMPLE_PASS,
                Some(&nearest_laid),
                &module,
                vertex,
                Some(("lens_resample_nearest_fs", &[target(format, None)])),
                None,
            )
        });
        Kit {
            layout: frame_layout,
            frame,
            nearest_layout,
            nearest,
            between: d.create_sampler(&wgpu::SamplerDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                ..Default::default()
            }),
            params: d.create_buffer(&wgpu::BufferDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                size: std::mem::size_of::<Params>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
            written: Written::default(),
        }
    }

    fn bind(
        &self,
        d: &deep_gpu::counted::Wgpu,
        layout: &wgpu::BindGroupLayout,
        resources: &[(u32, wgpu::BindingResource<'_>)],
    ) -> wgpu::BindGroup {
        let mut all = vec![(0, self.params.as_entire_binding())];
        all.extend(resources.iter().cloned());
        crate::lut::group(d, LENS_RESAMPLE_PASS, layout, &all)
    }
}

impl Resample {
    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        let drawn = |view| {
            Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                    store: wgpu::StoreOp::Store,
                },
            })
        };
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                color_attachments: &[drawn(&self.color), drawn(&self.ids)],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(0.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: timestamps,
                ..Default::default()
            });
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, &self.bind, &[]);
            pass.draw(0..3, 0..1);
        }
        for (pipeline, bind, view) in &self.core {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(LENS_RESAMPLE_PASS),
                color_attachments: &[drawn(view)],
                ..Default::default()
            });
            pass.uses(pipeline);
            pass.set_bind_group(0, bind, &[]);
            pass.draw(0..3, 0..1);
        }
    }
}

impl Stage {
    pub fn mapping(&self) -> f32 {
        self.through.as_ref().map_or(0.0, Lens::mapping)
    }

    pub fn over<'t>(&'t self, targets: &'t Option<Targets>) -> Option<&'t Targets> {
        self.framed.as_ref().or(targets.as_ref())
    }

    pub fn focal(&self, internal: [u32; 2]) -> f32 {
        self.through.as_ref().map_or(1.0, |l| l.focal(internal))
    }

    pub fn straight_px(&self, px: [f64; 2], internal: [u32; 2]) -> [f64; 2] {
        let Some(lens) = &self.through else {
            return px;
        };
        let centre = internal.map(|n| f64::from(n) / 2.0);
        let focal = lens.camera.scale * f64::from(internal[0]) / f64::from(lens.size[0].max(1));
        let bent = [0, 1].map(|k| px[k] - centre[k]);
        let straight = lens.camera.mapping.flat(bent, focal);
        [0, 1].map(|k| centre[k] + straight[k])
    }

    pub fn straighten(&mut self, scene: &Scene) -> Option<Scene> {
        self.through = scene.camera.mapping.bends().then(|| Lens {
            camera: scene.camera.clone(),
            size: scene.size,
        });
        self.through.as_ref()?;
        let mut flat = scene.clone();
        flat.camera = scene.camera.flat();
        flat.size = flat.camera.size.map(|n| n as u32);
        flat.crop = None;
        Some(flat)
    }

    pub fn rest(&mut self) {
        (self.framed, self.bind) = (None, None);
        self.core = Default::default();
    }

    pub fn core_view(&self, name: &str) -> Option<&wgpu::TextureView> {
        let k = ["velocity", "emission", "normal"]
            .iter()
            .position(|n| *n == name)?;
        self.core[k].as_ref().map(|t| &t.into.view)
    }

    pub fn hold_core(&mut self, device: &Device, core: &Core) {
        let (Some(kit), Some(framed)) = (&self.kit, &self.framed) else {
            self.core = Default::default();
            return;
        };
        let d = &device.device;
        let wide = [&core.velocity, &core.emission, &core.normal];
        for (twin, wide) in self.core.iter_mut().zip(wide) {
            let Some(wide) = wide else {
                *twin = None;
                continue;
            };
            let size = framed.size;
            if twin.as_ref().is_some_and(|t| {
                t.from == wide.view && [t.into.texture.width(), t.into.texture.height()] == size
            }) {
                continue;
            }
            let into = deep_gpu::alloc::outside(|| {
                crate::targets::made(d, "scene3d.lens_resample core", size, wide.texture.format())
            });
            let view = wgpu::BindingResource::TextureView(&wide.view);
            *twin = Some(Twin {
                bind: kit.bind(d, &kit.nearest_layout, &[(1, view)]),
                from: wide.view.clone(),
                into,
            });
        }
    }
}

impl Renderer {
    pub(crate) fn framed(&self) -> Option<&Targets> {
        self.lens.over(&self.targets)
    }

    pub(crate) fn framed_mut(&mut self) -> Option<&mut Targets> {
        self.lens.framed.as_mut().or(self.targets.as_mut())
    }

    pub(crate) fn targets_size(&self) -> [u32; 2] {
        self.targets.as_ref().map_or([0, 0], |t| t.size)
    }

    pub(crate) fn shown_size(&self) -> [u32; 2] {
        self.lens.through.as_ref().map_or(self.size, |l| l.size)
    }

    pub(crate) fn shown_internal(&self) -> [u32; 2] {
        self.internal_size(self.shown_size())
    }

    pub(crate) fn shown_camera<'a>(&'a self, scene: &'a Scene) -> &'a Camera {
        self.lens
            .through
            .as_ref()
            .map_or(&scene.camera, |l| &l.camera)
    }

    fn wide_over_frame(&self) -> [f64; 2] {
        let shown = self.shown_size();
        [0, 1].map(|k| f64::from(self.size[k]) / f64::from(shown[k].max(1)))
    }

    pub(crate) fn shown_clip(&self) -> [f64; 16] {
        let mut clip = self.camera.0;
        if self.bends() {
            for (r, k) in self.wide_over_frame().into_iter().enumerate() {
                (0..4).for_each(|c| clip[c * 4 + r] *= k);
            }
        }
        clip
    }

    pub(crate) fn shown_to_world(&self) -> Option<[f32; 16]> {
        let mut to_world = self.to_world?;
        if self.bends() {
            for (c, k) in self.wide_over_frame().into_iter().enumerate() {
                (0..4).for_each(|r| to_world[c * 4 + r] /= k as f32);
            }
        }
        Some(to_world)
    }

    pub(crate) fn resample_of(
        &self,
        device: &Device,
        resample: Resample,
        wide: &wgpu::TextureView,
    ) -> Resample {
        let (Some(kit), Some(t)) = (&self.lens.kit, &self.targets) else {
            return resample;
        };
        use wgpu::BindingResource as R;
        let resources = [
            (1, R::TextureView(wide)),
            (2, R::Sampler(&kit.between)),
            (3, R::TextureView(&t.ids_view)),
            (4, R::TextureView(&t.depth_view)),
        ];
        Resample {
            bind: kit.bind(&device.device, &kit.layout, &resources),
            ..resample
        }
    }

    pub(crate) fn post_jobs(
        &self,
        device: &Device,
        post: &mut dyn crate::Post,
        wide: bool,
    ) -> (Vec<(String, crate::Job)>, Option<wgpu::TextureView>) {
        let Some(t) = (if wide {
            self.targets.as_ref()
        } else {
            self.framed()
        }) else {
            return (Vec::new(), None);
        };
        let frame = crate::PostFrame {
            size: t.size,
            linear: &t.linear_view,
            depth: &t.depth_view,
            ids: &t.ids_view,
            shadow: self.shadow.view.as_ref().filter(|_| post.shadows()),
            clip: if wide {
                self.camera.0
            } else {
                self.shown_clip()
            },
            eye: self.camera.1,
            near: self.camera.2,
            light_clip: self.shadow.clip,
            picks: &self.picks,
            core: ["velocity", "emission", "normal"]
                .into_iter()
                .filter_map(|n| Some((n, self.core_target(n)?)))
                .collect(),
            crop: self.crop.map(|c| crate::crop_px(c, t.size)),
            rect: t.rect,
        };
        post.through(if wide {
            [0.0, 1.0]
        } else {
            [self.lens.mapping(), self.lens.focal(t.size)]
        });
        post.jobs(device, &frame)
    }

    pub(crate) fn bend<'p>(
        &self,
        device: &Device,
        mut post: Option<&'p mut dyn crate::Post>,
        motion: Option<(crate::motion::Frame, wgpu::Texture)>,
        jobs: &mut Vec<(String, crate::Job)>,
    ) -> Option<&'p mut dyn crate::Post> {
        let Some(mut resample) = self.resample() else {
            return post;
        };
        if self.planted.lens == Planted::BloomsFlatView {
            if let Some(post) = post.take() {
                let (glow, glowing) = self.post_jobs(device, post, true);
                jobs.extend(
                    glow.into_iter()
                        .map(|(_, job)| (LENS_RESAMPLE_PASS.into(), job)),
                );
                if let Some(wide) = glowing {
                    resample = self.resample_of(device, resample, &wide);
                }
            }
        }
        let profiler = self.profiler.clone();
        let job: crate::Job = Box::new(move |encoder| {
            crate::timed(&profiler, LENS_RESAMPLE_PASS, encoder, |encoder, ts| {
                resample.record(encoder, ts)
            });
            if let Some((m, linear)) = &motion {
                m.record(encoder, linear, &profiler);
            }
        });
        jobs.push((LENS_RESAMPLE_PASS.into(), job));
        post
    }

    pub(crate) fn resample(&self) -> Option<Resample> {
        self.lens.through.as_ref()?;
        let (kit, framed) = (self.lens.kit.as_ref()?, self.lens.framed.as_ref()?);
        let core = self.lens.core.iter().flatten().filter_map(|t| {
            let k = NEAREST.iter().position(|f| *f == t.into.texture.format())?;
            Some((kit.nearest[k].clone(), t.bind.clone(), t.into.view.clone()))
        });
        Some(Resample {
            pipeline: kit.frame.clone(),
            bind: self.lens.bind.clone()?,
            color: framed.linear_view.clone(),
            ids: framed.ids_view.clone(),
            depth: framed.depth_view.clone(),
            core: core.collect(),
        })
    }

    pub fn record_lens(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        if let Some(resample) = self.resample() {
            resample.record(encoder, timestamps);
        }
    }

    pub fn bends(&self) -> bool {
        self.lens.through.is_some()
    }

    pub(crate) fn ensure_framed(&mut self, device: &Device) {
        let (Some(lens), Some(wide)) = (self.lens.through.clone(), &self.targets) else {
            if self.lens.framed.is_some() {
                self.lens.rest();
                self.bind_outlines(device);
            }
            return;
        };
        let d = &device.device;
        let size = self.shown_internal();
        let (wide_size, in_tile, linear) = (wide.size, wide.in_tile, wide.linear_view.clone());
        let resources = [
            linear.clone(),
            wide.ids_view.clone(),
            wide.depth_view.clone(),
        ];
        let drawn = wide.drawn.clone();
        if self.lens.kit.is_none() {
            self.lens.kit = Some(Kit::new(device, self.families.linear));
            self.compiled += 3;
            self.names.extend([LENS_RESAMPLE_PASS; 3]);
        }
        if self.lens.framed.as_ref().is_none_or(|t| t.size != size) {
            let read = wgpu::TextureUsages::RENDER_ATTACHMENT
                | wgpu::TextureUsages::TEXTURE_BINDING
                | wgpu::TextureUsages::COPY_SRC;
            let made = |label, format, usage| {
                deep_gpu::alloc::outside(|| texture2d(d, label, size, format, usage))
            };
            let written = read | wgpu::TextureUsages::COPY_DST;
            let linear = made("scene3d framed linear", self.families.linear, written);
            let ids = made("scene3d framed ids", IDS, written);
            let depth_view =
                made("scene3d framed depth", DEPTH, read).counted_view(&Default::default());
            let linear_view = linear.counted_view(&Default::default());
            let ids_view = ids.counted_view(&Default::default());
            let kit = self.lens.kit.as_ref().expect("made above");
            use wgpu::BindingResource as R;
            self.lens.bind = Some(kit.bind(
                d,
                &kit.layout,
                &[
                    (1, R::TextureView(&resources[0])),
                    (2, R::Sampler(&kit.between)),
                    (3, R::TextureView(&resources[1])),
                    (4, R::TextureView(&resources[2])),
                ],
            ));
            self.lens.framed = Some(Targets {
                size,
                rect: None,
                in_tile,
                output_bind: self.output_bind(d, &linear_view),
                drawn: Drawn {
                    ids: ids_view.clone(),
                    depth: depth_view.clone(),
                    ..drawn
                },
                linear,
                linear_view,
                ids,
                ids_view,
                depth_view,
            });
            self.bind_outlines(device);
        }
        let per_px = |n: [u32; 2], of: [f64; 2]| [0, 1].map(|k| (f64::from(n[k]) / of[k]) as f32);
        let full = lens.size.map(f64::from);
        let wide_full = self.size.map(f64::from);
        let texels = per_px(wide_size, wide_full);
        let params = Params {
            frame_centre: full.map(|n| (n / 2.0) as f32),
            frame_px: per_px(size, full).map(|k| 1.0 / k),
            wide_centre: wide_full.map(|n| (n / 2.0) as f32),
            wide_texels: texels,
            wide_size: wide_size.map(|n| n as f32),
            focal: lens.camera.scale as f32,
            mapping: if self.planted.lens == Planted::MapsEquidistant {
                2.0
            } else {
                lens.mapping()
            },
        };
        let kit = self.lens.kit.as_ref().expect("made above");
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&kit.params, &kit.written, bytemuck::bytes_of(&params))
        });
    }

    pub(crate) fn bind_outlines(&mut self, device: &Device) {
        let depth = self.framed().map(|t| t.depth_view.clone());
        let o = &self.outlines;
        self.outlines.binds = depth.map(|depth| {
            [&o.display, &o.internal].map(|buffer| {
                crate::bind_group(
                    &device.device,
                    crate::OUTLINE_PASS,
                    &o.layout,
                    [
                        buffer.as_entire_binding(),
                        wgpu::BindingResource::TextureView(&depth),
                    ],
                )
            })
        });
    }

    pub(crate) fn rebind_output(&mut self, device: &Device) {
        let Some(view) = self.framed().map(|t| t.linear_view.clone()) else {
            return;
        };
        let bind = self.output_bind(&device.device, &view);
        if let Some(t) = self.framed_mut() {
            t.output_bind = bind;
        }
    }
}
