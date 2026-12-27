use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::{Camera, Depth, Layer3, Scene, Solid};
use deep_gpu::counted::{CountedView as _, Written};
use deep_gpu::degradations::{Bundle, Pipelined as _, Replays as _};
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

use crate::targets::{NormalFrame, EMISSION};
use crate::{
    bind_group, clear, crop_px, culled, fill, glass, op, target, texture2d, texture_entry, ties,
    timed, transmits, v4, Drawn, FrameUniform, LightsUniform, OutlineDraw, PassSet, Profiler,
    Renderer, DEPTH, GLASS, IDS, IDS_MS,
};

pub use deep_canvas_scene3d::module::HELD_PASS;

const SOURCE: &str = include_str!("held_items.wgsl");
const EASED_SHARE: f64 = 0.25;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    TestsSceneDepth,
    DrawsThroughCameraFov,
    SkipsShadowMaps,
    CastsShadows,
    EasesLogicPerFrame,
}

impl Planted {
    pub const NAMED: [(&'static str, Planted); 5] = [
        ("held_tests_scene_depth", Planted::TestsSceneDepth),
        (
            "held_draws_through_camera_fov",
            Planted::DrawsThroughCameraFov,
        ),
        ("held_skips_shadow_maps", Planted::SkipsShadowMaps),
        ("held_casts_shadows", Planted::CastsShadows),
        ("held_eases_logic_per_frame", Planted::EasesLogicPerFrame),
    ];

    pub fn of(name: &str) -> Planted {
        let named = Planted::NAMED.iter().find(|(n, _)| *n == name);
        named.map_or(Planted::None, |(_, p)| *p)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Draw {
    pub of: String,
    pub mesh: String,
    pub material: String,
    pub instances: u32,
    pub triangles: u32,
}

pub(crate) struct Seen {
    pub camera: Camera,
    pub layer: Layer3,
}

struct Group {
    frame: (wgpu::Buffer, Written, wgpu::BindGroup),
    lights: (wgpu::Buffer, Written),
    lights_bind: Option<wgpu::BindGroup>,
    ties: ties::Ties,
    fill: Option<(fill::Fill, wgpu::Buffer)>,
    lists: u64,
    bound: (u64, u64, bool),
    generation: u64,
    far_depth: f64,
}

struct Kit {
    seed: Option<(wgpu::BindGroupLayout, wgpu::RenderPipeline)>,
    ids: wgpu::BindGroupLayout,
    glass: Option<wgpu::RenderPipeline>,
    shade: wgpu::BindGroup,
    status: (wgpu::Buffer, Written),
    covered: [wgpu::RenderPipeline; 2],
}

#[derive(Clone)]
struct Facing {
    into: wgpu::TextureView,
    depth: wgpu::TextureView,
    frames: Vec<NormalFrame>,
}

#[derive(Default)]
pub(crate) struct HeldItems {
    pub(crate) seen: Vec<Seen>,
    kit: Option<Kit>,
    groups: Vec<Group>,
    glass: Option<glass::Glass>,
    facing: Option<Facing>,
    behind: Option<(wgpu::TextureView, [u32; 2])>,
    status_bind: Option<(wgpu::TextureView, wgpu::BindGroup)>,
    eased: BTreeMap<String, [f64; 3]>,
}

pub(crate) struct Pass {
    bundle: Bundle,
    clear: Option<f32>,
    fill: Option<Job>,
    normals: Option<(NormalFrame, f32)>,
}

pub(crate) struct Frame {
    passes: Vec<Pass>,
    drawn: Drawn,
    linear: wgpu::Texture,
    seed: Option<(wgpu::RenderPipeline, wgpu::BindGroup)>,
    ids: (wgpu::RenderPipeline, wgpu::BindGroup),
    glass: Option<glass::Glass>,
    facing: Option<Facing>,
    behind: Option<wgpu::TextureView>,
    crop: Option<[u32; 4]>,
}

fn source(samples: u32, forward_z: bool) -> String {
    let one = SOURCE.replace("SAMPLES: i32 = 4", "SAMPLES: i32 = 1");
    let source = match samples {
        1 => one.replace("texture_multisampled_2d", "texture_2d"),
        _ => SOURCE.to_string(),
    };
    match forward_z {
        true => source.replace("NEAREST: f32 = 1.0", "NEAREST: f32 = 0.0"),
        false => source,
    }
}

fn depth_state(write: bool) -> wgpu::DepthStencilState {
    wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(write),
        depth_compare: Some(wgpu::CompareFunction::Always),
        stencil: Default::default(),
        bias: Default::default(),
    }
}

impl Kit {
    fn new(r: &Renderer, device: &Device) -> Kit {
        let d = &device.device;
        let samples = r.families.samples;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(HELD_PASS),
            source: wgpu::ShaderSource::Wgsl(source(samples, r.planted.forward_z).into()),
        });
        let layouts = |entry: wgpu::BindGroupLayoutEntry| {
            let group = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some(HELD_PASS),
                entries: &[entry],
            });
            let whole = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(HELD_PASS),
                bind_group_layouts: &[Some(&group)],
                immediate_size: 0,
            });
            (group, whole)
        };
        let seed = (samples > 1).then(|| {
            let (group, layout) = layouts(texture_entry());
            let unwritten = Some(wgpu::ColorTargetState {
                format: IDS_MS,
                blend: None,
                write_mask: wgpu::ColorWrites::empty(),
            });
            let pipeline = culled(
                d,
                samples,
                HELD_PASS,
                Some(&layout),
                &module,
                ("whole_vs", &[]),
                Some(("seed_fs", &[target(r.families.linear, None), unwritten])),
                Some(depth_state(false)),
                None,
            );
            (group, pipeline)
        });
        let (group, layout) = layouts(wgpu::BindGroupLayoutEntry {
            binding: 1,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Uint,
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: samples > 1,
            },
            count: None,
        });
        let covered = [1, 2].map(|targets| {
            culled(
                d,
                1,
                HELD_PASS,
                Some(&layout),
                &module,
                ("whole_vs", &[]),
                Some((
                    "covered_fs",
                    &[target(IDS, None), target(EMISSION, None)][..targets],
                )),
                Some(depth_state(true)),
                None,
            )
        });
        Kit {
            seed,
            ids: group,
            glass: None,
            covered,
            shade: r.ao.unshaded(d),
            status: (uniform::<FrameUniform>(d), Written::default()),
        }
    }
}

fn uniform<T>(d: &deep_gpu::counted::Wgpu) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(HELD_PASS),
        size: std::mem::size_of::<T>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Group {
    fn new(d: &deep_gpu::counted::Wgpu, frames: &wgpu::BindGroupLayout) -> Group {
        let frame = uniform::<FrameUniform>(d);
        let bind = bind_group(d, HELD_PASS, frames, [frame.as_entire_binding()]);
        Group {
            frame: (frame, Written::default(), bind),
            lights: (uniform::<LightsUniform>(d), Written::default()),
            lights_bind: None,
            ties: ties::Ties::default(),
            fill: None,
            lists: 0,
            bound: Default::default(),
            generation: 0,
            far_depth: 0.0,
        }
    }
}

impl Seen {
    fn of(scene: &Scene, planted: Planted) -> Vec<Seen> {
        let seen = scene.held.iter().map(|h| {
            let (mut camera, layer) = h.seen(&scene.camera);
            match planted {
                Planted::DrawsThroughCameraFov => camera.scale = scene.camera.scale,
                Planted::TestsSceneDepth => camera.near = scene.camera.near,
                _ => {}
            }
            Seen { camera, layer }
        });
        seen.collect()
    }

    fn clears_to(&self, rows: &[[f64; 4]; 4]) -> f64 {
        let c = &self.camera;
        let far = [0, 1, 2].map(|k| c.eye[k] + c.forward[k] * c.far);
        let at = |r: usize| (0..3).map(|k| rows[r][k] * far[k]).sum::<f64>() + rows[r][3];
        at(2) / at(3)
    }
}

impl HeldItems {
    pub(crate) fn is_empty(&self) -> bool {
        self.seen.is_empty()
    }

    pub(crate) fn layers(&self) -> impl Iterator<Item = &Layer3> {
        self.seen.iter().map(|s| &s.layer)
    }

    pub(crate) fn solids(&self) -> impl Iterator<Item = &Solid> {
        self.layers().flat_map(|l| &l.solids)
    }

    pub(crate) fn keeps(&self, id: &str) -> bool {
        self.layers().any(|l| l.id == id)
    }

    pub(crate) fn rest(&mut self) {
        (self.glass, self.facing) = (None, None);
        (self.behind, self.status_bind) = (None, None);
        self.groups.iter_mut().for_each(|g| g.lights_bind = None);
    }

    fn ease(&mut self) {
        let solids = self.seen.iter_mut().flat_map(|s| &mut s.layer.solids);
        for s in solids {
            let to = [0, 1, 2].map(|k| s.model[k][3]);
            let at = self.eased.entry(s.id.clone()).or_insert(to);
            for k in 0..3 {
                at[k] += (to[k] - at[k]) * EASED_SHARE;
                s.model[k][3] = at[k];
            }
        }
    }
}

impl Renderer {
    pub(crate) fn see_held(&mut self, scene: &Scene) {
        self.in_hand.seen = match self.recorded.has(PassSet::HELD) {
            true => Seen::of(scene, self.planted.held),
            false => Vec::new(),
        };
        if self.planted.held == Planted::EasesLogicPerFrame {
            self.in_hand.ease();
        }
        self.in_hand.groups.truncate(self.in_hand.seen.len());
        if self.in_hand.seen.is_empty() {
            self.in_hand.rest();
        }
    }

    pub(crate) fn casting_held(&self, scene: &Scene) -> Option<Scene> {
        let casts = self.planted.held == Planted::CastsShadows && !scene.held.is_empty();
        casts.then(|| {
            let mut cast = scene.clone();
            for (k, h) in scene.held.iter().enumerate() {
                let (_, mut layer) = h.seen(&scene.camera);
                layer.id = format!("#cast{k}");
                (layer.lines, layer.points) = Default::default();
                (layer.labels, layer.images) = Default::default();
                layer.solids.iter_mut().for_each(|s| s.cast_only = true);
                cast.layers.push(layer);
            }
            cast
        })
    }

    pub(crate) fn frame_held(
        &mut self,
        device: &Device,
        frame: &FrameUniform,
        display: &FrameUniform,
        depth: Depth,
        k: f64,
        [jx, jy]: [f64; 2],
    ) {
        if self.in_hand.is_empty() {
            return;
        }
        if self.in_hand.kit.is_none() {
            let kit = Kit::new(self, device);
            let made = 2 + u32::from(kit.seed.is_some());
            let items = self
                .in_hand
                .solids()
                .map(|s| crate::created::item_of(&s.id).to_string());
            let why = (items.collect(), "held".to_string(), "view".to_string());
            self.made_for.insert(HELD_PASS, why);
            self.compiled += made;
            self.names.extend((0..made).map(|_| HELD_PASS));
            self.in_hand.kit = Some(kit);
        }
        self.held_glass(device);
        let held = &mut self.in_hand;
        while held.groups.len() < held.seen.len() {
            held.groups
                .push(Group::new(&device.device, &self.frame_layout));
        }
        for (seen, group) in held.seen.iter().zip(&mut held.groups) {
            let cam = &seen.camera;
            let mut rows = cam.clip(depth);
            group.far_depth = seen.clears_to(&rows);
            let w = rows[3];
            for (c, wc) in w.iter().enumerate() {
                rows[0][c] += jx * wc;
                rows[1][c] += jy * wc;
            }
            let inverse = op::invert(&rows);
            let own = FrameUniform {
                clip: std::array::from_fn(|c| std::array::from_fn(|r| rows[r][c] as f32)),
                inverse_clip: std::array::from_fn(|c| {
                    std::array::from_fn(|r| inverse[r][c] as f32)
                }),
                viewport: [
                    frame.viewport[0],
                    frame.viewport[1],
                    (cam.scale * k) as f32,
                    1.0,
                ],
                px: [frame.px[0], 0.0, frame.px[2], frame.px[3]],
                eye: v4(cam.eye, cam.near),
                cut_info: [0; 4],
                ..*frame
            };
            let (buffer, written, _) = &group.frame;
            deep_gpu::alloc::outside(|| {
                (device.queue).write_changed(buffer, written, bytemuck::bytes_of(&own))
            });
        }
        let behind = FrameUniform {
            px: [display.px[0], display.px[1], k as f32, display.px[3]],
            ..*display
        };
        if let Some(Kit { status, .. }) = &self.in_hand.kit {
            deep_gpu::alloc::outside(|| {
                (device.queue).write_changed(&status.0, &status.1, bytemuck::bytes_of(&behind))
            });
        }
    }

    pub(crate) fn face_held(&mut self, device: &Device) {
        let mut held = std::mem::take(&mut self.in_hand);
        let kept = held.facing.take();
        let into = self.core.normal.as_ref().map(|t| t.view.clone());
        if let Some(into) = into.filter(|_| !held.is_empty()) {
            let size = into.texture().size();
            let depth = kept
                .map(|f| f.depth)
                .filter(|d| d.texture().size() == size)
                .unwrap_or_else(|| {
                    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT;
                    let size = [size.width, size.height];
                    texture2d(&device.device, HELD_PASS, size, DEPTH, usage)
                        .counted_view(&Default::default())
                });
            let mut frames = Vec::new();
            for (seen, group) in held.seen.iter().zip(&held.groups) {
                let solids = seen.camera.drawn_solids(std::slice::from_ref(&seen.layer));
                let lights = group.lights_bind.as_ref().unwrap_or(&self.lights_bind);
                let binds = [group.frame.2.clone(), lights.clone()];
                frames.extend(self.normals_of(device, solids, binds, true));
            }
            held.facing = Some(Facing {
                into,
                depth,
                frames,
            });
        }
        self.in_hand = held;
    }

    fn held_glass(&mut self, device: &Device) {
        let size = self.internal();
        let wanted = self.in_hand.solids().any(transmits);
        if !wanted {
            self.in_hand.glass = None;
            return;
        }
        let families = &self.families;
        let pipeline = || {
            clear::shaded_clear_pipeline(
                &device.device,
                families.samples,
                families.linear,
                &self.scene_module,
                &self.solid_layout,
                &self.planted,
                usize::from(GLASS),
                false,
                "mesh_fs",
            )
        };
        if let Some(kit) = self.in_hand.kit.as_mut().filter(|k| k.glass.is_none()) {
            kit.glass = Some(pipeline());
            self.compiled += 1;
            self.names.push(HELD_PASS);
        }
        if self.in_hand.glass.as_ref().is_some_and(|g| g.size == size) {
            return;
        }
        let d = &device.device;
        if self.glass_kit.is_none() {
            self.glass_kit = Some(glass::Kit::new(d));
            self.compiled += 1;
            self.names.push(glass::PASS);
        }
        let kit = self.glass_kit.as_ref();
        self.in_hand.glass = kit.map(|kit| glass::Glass::new(d, size, kit));
        self.in_hand
            .groups
            .iter_mut()
            .for_each(|g| g.lights_bind = None);
    }

    pub(crate) fn light_held(
        &mut self,
        device: &Device,
        scene: &Scene,
        lights: &LightsUniform,
        order: &[(usize, f64)],
        records: &[fill::Record],
    ) {
        let unshadowed = self.planted.held == Planted::SkipsShadowMaps;
        for (seen, group) in self.in_hand.seen.iter().zip(&mut self.in_hand.groups) {
            let mut own = *lights;
            own.view = v4(seen.camera.eye, 1.0);
            own.grid[0] = 0.0;
            own.answers.iter_mut().for_each(|a| a[3] = 0.0);
            own.fill_view[2] = 0.0;
            if order.is_empty() {
                (own.fill, group.fill) = ([0.0; 4], None);
            } else {
                let d = &device.device;
                let (lit, grid) = group.fill.get_or_insert_with(|| {
                    let empty = d.create_buffer(&wgpu::BufferDescriptor {
                        label: Some(HELD_PASS),
                        size: 16,
                        usage: wgpu::BufferUsages::STORAGE,
                        mapped_at_creation: false,
                    });
                    (fill::Fill::new(d, self.planted.fill), empty)
                });
                let (told, remade) = lit.prepare(device, scene, &seen.camera, order, records, grid);
                (own.fill, own.fill_view[0]) = (told[0], told[1][0]);
                group.lists += u64::from(remade);
            }
            if unshadowed {
                (own.count[1], own.count[3]) = (0, 0);
                own.items.iter_mut().for_each(|l| l[3][2] = 0.0);
            }
            let (buffer, written) = &group.lights;
            deep_gpu::alloc::outside(|| {
                (device.queue).write_changed(buffer, written, bytemuck::bytes_of(&own))
            });
        }
    }

    pub(crate) fn batch_held(&mut self, device: &Device, scene: &Scene) {
        let mut held = std::mem::take(&mut self.in_hand);
        for (seen, group) in held.seen.iter().zip(&mut held.groups) {
            let bound = (self.lights_generation, group.lists, held.glass.is_some());
            if group.lights_bind.is_none() || group.bound != bound {
                let glass = held.glass.as_ref().map(|g| &g.view);
                let lists = group.fill.as_ref().map(|(_, grid)| grid);
                let own = self.bind_lights(device, &group.lights.0, lists, glass);
                (group.lights_bind, group.bound) = (Some(own), bound);
                group.generation += 1;
            }
            if !self.planted.ties_by_submission {
                group.ties.rank(std::slice::from_ref(&seen.layer), None);
            }
            std::mem::swap(&mut self.ties, &mut group.ties);
            let binds = held.kit.as_ref().zip(group.lights_bind.as_ref());
            if let Some((kit, lights)) = binds {
                let through = Through {
                    camera: &seen.camera,
                    binds: [&group.frame.2, lights, &kit.shade],
                    glass: kit.glass.as_ref(),
                    generation: group.generation,
                };
                self.prepare_batch(device, &seen.layer, scene, Some(&through));
            }
            std::mem::swap(&mut self.ties, &mut group.ties);
        }
        self.in_hand = held;
    }

    pub(crate) fn held_frame(&mut self, device: &Device) -> Option<Frame> {
        if self.in_hand.is_empty() {
            return None;
        }
        let d = &device.device;
        let t = self.targets.as_ref()?;
        let held = &mut self.in_hand;
        let kit = held.kit.as_ref()?;
        let entry = |binding, view| wgpu::BindGroupEntry {
            binding,
            resource: wgpu::BindingResource::TextureView(view),
        };
        let bind = |layout, entry| {
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(HELD_PASS),
                layout,
                entries: &[entry],
            })
        };
        let loads = self.planted.held == Planted::TestsSceneDepth;
        let mut passes = Vec::new();
        for (k, (seen, group)) in held.seen.iter().zip(&mut held.groups).enumerate() {
            let batch = self.batches.get(&seen.layer.id);
            let Some(bundle) = batch.and_then(|b| b.bundle.clone()) else {
                continue;
            };
            let normals = held.facing.as_ref().and_then(|f| f.frames.get(k));
            passes.push(Pass {
                bundle,
                normals: normals.map(|f| (f.clone(), group.far_depth as f32)),
                clear: (!loads).then_some(group.far_depth as f32),
                fill: group.fill.as_mut().and_then(|(f, _)| f.job(&self.profiler)),
            });
        }
        if passes.is_empty() {
            return None;
        }
        let traced = self.outlines.statuses.len() > 0;
        if !traced {
            (held.behind, held.status_bind) = (None, None);
        } else if held.behind.as_ref().is_none_or(|(_, size)| *size != t.size) {
            let usage = wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST;
            let made = texture2d(d, HELD_PASS, t.size, DEPTH, usage);
            let view = made.counted_view(&Default::default());
            let status = bind_group(
                d,
                HELD_PASS,
                &self.outlines.layout,
                [
                    kit.status.0.as_entire_binding(),
                    wgpu::BindingResource::TextureView(&view),
                ],
            );
            held.status_bind = Some((view.clone(), status));
            held.behind = Some((view, t.size));
        }
        let pipeline = &kit.covered[usize::from(held.facing.is_some())];
        Some(Frame {
            passes,
            seed: (kit.seed.as_ref())
                .map(|(layout, p)| (p.clone(), bind(layout, entry(0, &t.linear_view)))),
            ids: (pipeline.clone(), bind(&kit.ids, entry(1, &t.drawn.ids_ms))),
            facing: held.facing.clone(),
            drawn: t.drawn.clone(),
            linear: t.linear.clone(),
            glass: held.glass.clone(),
            behind: held.behind.as_ref().map(|(view, _)| view.clone()),
            crop: self.crop.map(|c| crop_px(c, t.size)),
        })
    }

    pub(crate) fn held_job(&mut self, device: &Device, repainted: bool) -> Option<(String, Job)> {
        let held = self.held_frame(device)?;
        let profiler = self.profiler.clone();
        let job: Job = Box::new(move |encoder| held.record(encoder, repainted, &profiler));
        Some((HELD_PASS.into(), job))
    }

    pub(crate) fn move_sways(&mut self, device: &Device, scene: &Scene) {
        let layers = scene.layers.iter().chain(self.in_hand.layers());
        self.sways
            .move_all(device, layers, self.planted.sway_first_frame_only);
    }

    pub(crate) fn behind_held(&self, statuses: OutlineDraw) -> OutlineDraw {
        match &self.in_hand.status_bind {
            Some((_, frame)) => OutlineDraw {
                frame: frame.clone(),
                ..statuses
            },
            None => statuses,
        }
    }

    pub(crate) fn shows_behind_held(&self) -> bool {
        self.in_hand.status_bind.is_some()
    }
}

pub(crate) struct Through<'a> {
    pub camera: &'a Camera,
    pub binds: [&'a wgpu::BindGroup; 3],
    pub glass: Option<&'a wgpu::RenderPipeline>,
    pub generation: u64,
}

impl Frame {
    pub(crate) fn record(
        self,
        encoder: &mut wgpu::CommandEncoder,
        repainted: bool,
        profiler: &Option<Profiler>,
    ) {
        timed(profiler, HELD_PASS, encoder, |encoder, timestamps| {
            deep_gpu::alloc::outside(|| self.draw(encoder, repainted, timestamps))
        });
    }

    fn draw(
        self,
        encoder: &mut wgpu::CommandEncoder,
        repainted: bool,
        mut timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        if let Some(behind) = &self.behind {
            encoder.copy_texture_to_texture(
                self.drawn.depth.texture().as_image_copy(),
                behind.texture().as_image_copy(),
                behind.texture().size(),
            );
        }
        if let Some(glass) = &self.glass {
            glass.record(encoder, &self.linear);
        }
        let mut seed = self.seed.as_ref().filter(|_| repainted);
        for pass in self.passes {
            if let Some(job) = pass.fill {
                job(encoder);
            }
            let seeding = seed.take();
            let color = match seeding {
                Some(_) => wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                None => wgpu::LoadOp::Load,
            };
            let mut draws = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(HELD_PASS),
                color_attachments: &[
                    into(&self.drawn.color.0, color),
                    into(
                        &self.drawn.ids_ms,
                        wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    ),
                ],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.drawn.depth_ms,
                    depth_ops: Some(wgpu::Operations {
                        load: pass.clear.map_or(wgpu::LoadOp::Load, wgpu::LoadOp::Clear),
                        store: wgpu::StoreOp::Discard,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: timestamps.take(),
                ..Default::default()
            });
            if let Some((pipeline, bind)) = seeding {
                draws.uses(pipeline);
                draws.set_bind_group(0, bind, &[]);
                draws.draw(0..3, 0..1);
            }
            if let Some([x, y, w, h]) = self.crop {
                draws.set_scissor_rect(x, y, w, h);
            }
            draws.replays(std::iter::once(&pass.bundle));
            drop(draws);
            let load = wgpu::Operations {
                load: wgpu::LoadOp::Load,
                store: wgpu::StoreOp::Store,
            };
            let ids = into(&self.drawn.ids, wgpu::LoadOp::Load);
            let facing = self.facing.as_ref();
            let faced = facing.map(|f| into(&f.into, wgpu::LoadOp::Load));
            let targets: Vec<_> = std::iter::once(ids).chain(faced).collect();
            let mut covered = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(HELD_PASS),
                color_attachments: &targets,
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.drawn.depth,
                    depth_ops: Some(load),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            covered.uses(&self.ids.0);
            covered.set_bind_group(0, &self.ids.1, &[]);
            covered.draw(0..3, 0..1);
            drop(covered);
            if let (Some(f), Some((normals, far))) = (facing, &pass.normals) {
                normals.record(encoder, &f.into, &f.depth, Some(*far));
            }
        }
        if let (Some((pipeline, bind)), Some(linear)) =
            (&self.drawn.color_resolve, &self.drawn.color.1)
        {
            let load = wgpu::LoadOp::Load;
            crate::full_pass(encoder, HELD_PASS, linear, load, pipeline, bind, None);
        }
    }
}

fn into(
    view: &wgpu::TextureView,
    load: wgpu::LoadOp<wgpu::Color>,
) -> Option<wgpu::RenderPassColorAttachment<'_>> {
    Some(wgpu::RenderPassColorAttachment {
        view,
        resolve_target: None,
        depth_slice: None,
        ops: wgpu::Operations {
            load,
            store: wgpu::StoreOp::Store,
        },
    })
}
