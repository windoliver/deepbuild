use bytemuck::{Pod, Zeroable};
use deep_canvas_effects::emit;
use deep_canvas_scene3d::light::Rays as Policy;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::denoise::{Denoise, Jobs, Keeps};
use super::{probes, screen};
use crate::hits::{arrived, Hits, Store};
use crate::op::OVERLAY;
use crate::{pipeline, target, texture2d, Renderer};

pub(crate) const PASS: &str = "scene3d.ray_light";
pub(crate) const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
const SHADER: &str = include_str!("light.wgsl");
const PLAIN: &str = include_str!("light_plain.wgsl");
const AT_HITS: &str = include_str!("light_hit.wgsl");
const STUB: &str = "fn traced_seen(slot: u32) -> f32 {\n    return -1.0;\n}";
const TRACED: &str = "fn traced_seen(slot: u32) -> f32 {
    return light_seen(rays.lights[slot], leaving(hit_at, hit_n), hit_n, hit_h, slot);
}";
const RENAMED: [(&str, &str); 6] = [
    ("pattern", "ray_pattern"),
    ("cut_hides", "ray_cut_hides"),
    ("Surface", "RaySurface"),
    ("COLORED", "RAY_COLORED"),
    ("CUT", "RAY_CUT"),
    ("PUSH_STEP", "RAY_PUSH_STEP"),
];
const REFLECTIONS: u32 = 1;
const GI: u32 = 2;
const SECOND_BOUNCE: u32 = 4;
const UNTINTED: u32 = 1;
const RAYS_AT: u32 = 10;
const TRACED_AT: u32 = 20;
const MATERIALS_AT: u32 = 21;

pub(crate) type Shade<'a> = [wgpu::BindingResource<'a>; 6];

deep_gpu::paired! { traced_layout: "rays/light.wgsl", Traced;
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub(crate) struct Traced {
    counts: [u32; 4],
    params: [f32; 4],
    planted: [u32; 4],
    screen: [u32; 4],
}
}

fn traced(r: &Policy, planted: &super::Planted) -> Option<Traced> {
    let effects = if r.reflections { REFLECTIONS } else { 0 } | if r.gi { GI } else { 0 };
    let second = if r.bounces > 1 { SECOND_BOUNCE } else { 0 };
    (effects != 0).then(|| Traced {
        counts: [
            u32::from(r.per_sample[1]),
            u32::from(r.per_sample[3]),
            effects | second,
            0,
        ],
        params: [
            if planted.past_max_roughness {
                1.0
            } else {
                r.max_roughness as f32
            },
            0.0,
            0.0,
            0.0,
        ],
        planted: [
            u32::from(planted.drops_film),
            u32::from(planted.previous_probes),
            0,
            0,
        ],
        screen: [0; 4],
    })
}

struct Built {
    program: u64,
    pipeline: wgpu::RenderPipeline,
    probe: wgpu::RenderPipeline,
    screen: Option<(wgpu::ComputePipeline, wgpu::BindGroupLayout)>,
    layout: wgpu::BindGroupLayout,
}

#[derive(Default)]
pub(crate) struct Lit {
    traced: Option<Traced>,
    pub(crate) records: Vec<crate::SolidRecord>,
    built: Vec<Built>,
    hits: Store,
    hit_group: Option<wgpu::BindGroup>,
    uniform: Option<wgpu::Buffer>,
    materials: Option<(u64, wgpu::Buffer)>,
    pub(crate) key: u64,
    pub(crate) window: Option<(u32, u32, i64, bool)>,
    pub(crate) filtering: bool,
    pub(crate) keeps: Option<Keeps>,
    pub(crate) closes: bool,
    pub(crate) denoise: Denoise,
    pub(crate) traced_ids: Vec<String>,
    probing: Option<wgpu::Buffer>,
    scratch: Option<wgpu::Texture>,
    screen: Option<wgpu::Texture>,
    kept_screen: Option<wgpu::Texture>,
}

impl Lit {
    pub(crate) fn on(&self) -> bool {
        self.traced.is_some()
    }

    pub(crate) fn gathers(&self) -> bool {
        self.traced.is_some_and(|t| t.counts[2] & GI != 0)
    }

    fn tile_px(&self) -> Option<u32> {
        self.traced.map(|t| t.screen[0]).filter(|&px| px > 0)
    }
}

fn key(scene: &Scene) -> u64 {
    use std::hash::{Hash as _, Hasher as _};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    for l in &scene.lights {
        l.id.hash(&mut h);
        let values = (l.pos.iter().chain(&l.dir).chain(&l.color)).chain([
            &l.intensity,
            &l.cone[0],
            &l.cone[1],
        ]);
        values.for_each(|v| v.to_bits().hash(&mut h));
        let pages = crate::local::pages(scene, l);
        pages.hash(&mut h);
        if !pages.is_empty() {
            let turn = l.distribution.as_ref().map(|t| &t.turn);
            let turned = l.axes.iter().flatten().chain(turn);
            turned.for_each(|v| v.to_bits().hash(&mut h));
        }
    }
    h.finish()
}

#[derive(Clone)]
pub(crate) struct Frame {
    pipeline: wgpu::RenderPipeline,
    group: wgpu::BindGroup,
    hits: Option<wgpu::BindGroup>,
    targets: [wgpu::TextureView; 2],
    trace: Option<probes::Trace>,
    gather: Option<screen::Gather>,
    jobs: Jobs,
}

impl Frame {
    pub(crate) fn record_all(
        &self,
        profiler: &Option<crate::Profiler>,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) {
        if let Some(t) = &self.trace {
            t.record(profiler, encoder, frame, lights);
        }
        if let Some(g) = &self.gather {
            g.record(profiler, encoder, frame, lights);
        }
        crate::timed(profiler, PASS, encoder, |encoder, timestamp_writes| {
            self.record(encoder, frame, lights, timestamp_writes);
        });
        self.jobs.record(profiler, encoder);
    }

    pub(crate) fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
        timestamp_writes: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(PASS),
            color_attachments: &self.targets.each_ref().map(|view| {
                Some(wgpu::RenderPassColorAttachment {
                    view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })
            }),
            timestamp_writes,
            ..Default::default()
        });
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, frame, &[]);
        pass.set_bind_group(1, lights, &[]);
        pass.set_bind_group(2, &self.group, &[]);
        if let Some(hits) = &self.hits {
            pass.set_bind_group(3, hits, &[]);
        }
        pass.draw(0..3, 0..1);
    }
}

pub(crate) fn targets(d: &deep_gpu::counted::Wgpu, size: [u32; 2]) -> [wgpu::TextureView; 2] {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT
        | wgpu::TextureUsages::TEXTURE_BINDING
        | wgpu::TextureUsages::COPY_SRC
        | wgpu::TextureUsages::COPY_DST;
    [
        "scene3d ray light reflections",
        "scene3d ray light indirect",
    ]
    .map(|label| texture2d(d, label, size, FORMAT, usage).counted_view(&Default::default()))
}

pub(crate) fn source(main: &str, at_hits: Option<&str>) -> String {
    let rays = emit::rename(&super::shader(&[], false), &RENAMED);
    let rays = (0..9).fold(rays, |text, b| {
        text.replace(
            &format!("@group(0) @binding({b})"),
            &format!("@group(2) @binding({})", RAYS_AT + b),
        )
    });
    let rays = rays.replacen("enable wgpu_ray_query;", "", 1);
    let main = main.replace(STUB, TRACED);
    match at_hits {
        None => format!(
            "enable wgpu_ray_query;\n{main}\n{rays}\n{}{SHADER}{}{PLAIN}",
            arrived(false),
            screen::SHADER
        ),
        Some(written) => format!(
            "enable wgpu_ray_query;\nenable wgpu_binding_array;\n{main}\n{rays}\nconst HIT_GROUP: u32 = 3u;\n{written}{OVERLAY}{SHADER}{}{AT_HITS}",
            screen::SHADER
        ),
    }
}

const OWN_BUFFERS: usize = 24;

fn layout(d: &deep_gpu::counted::Wgpu, gathers: bool) -> wgpu::BindGroupLayout {
    let stage = match gathers {
        true => wgpu::ShaderStages::COMPUTE,
        false => wgpu::ShaderStages::FRAGMENT,
    };
    let float = wgpu::TextureSampleType::Float { filterable: false };
    let tex = |binding, sample_type| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: stage,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let uniform = |b| crate::buffer_entry(b, stage, wgpu::BufferBindingType::Uniform);
    let storage = |b| {
        crate::buffer_entry(
            b,
            stage,
            wgpu::BufferBindingType::Storage { read_only: true },
        )
    };
    let mut entries = vec![
        tex(0, float),
        uniform(1),
        tex(2, wgpu::TextureSampleType::Depth),
        tex(5, float),
        tex(6, float),
        tex(7, float),
        tex(RAYS_AT, wgpu::TextureSampleType::Depth),
        tex(RAYS_AT + 1, float),
        uniform(RAYS_AT + 2),
        wgpu::BindGroupLayoutEntry {
            binding: RAYS_AT + 3,
            visibility: stage,
            ty: wgpu::BindingType::AccelerationStructure {
                vertex_return: false,
            },
            count: None,
        },
        storage(RAYS_AT + 4),
        storage(RAYS_AT + 5),
        storage(RAYS_AT + 6),
        uniform(TRACED_AT),
        storage(MATERIALS_AT),
        uniform(probes::PROBING_AT),
        tex(screen::SCREEN_AT, float),
    ];
    entries.extend(gathers.then(screen::gathered_entry));
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(PASS),
        entries: &entries,
    })
}

impl Renderer {
    pub(crate) fn plan_lit(&mut self, scene: &Scene) {
        let r = &scene.shadowing.rays;
        let planted = &self.planted.rays;
        let window = (self.frame_history.frame.as_ref())
            .map(|f| (f.layer, f.layers, f.step, f.resolve.is_some()));
        let mut traced = self.rays.on.then(|| traced(r, planted)).flatten();
        if let Some(t) = traced.as_mut() {
            t.params[1] = (1.0 / self.pixels_a_meter(scene)) as f32;
        }
        if let (Some(t), Some(w)) = (traced.as_mut(), window) {
            t.counts[3] = w.2.rem_euclid(1 << 32) as u32;
        }
        let gi = traced.is_some_and(|t| t.counts[2] & GI != 0);
        if let (Some(t), Some(probes), true) = (traced.as_mut(), &r.screen_probes, gi) {
            let step = (window.is_some() || self.rays.moving).then_some(t.counts[3]);
            t.screen = screen::asked(probes, scene, step);
            if step.is_none() {
                t.counts[1] *= screen::CANONICAL;
            }
        }
        let lit = &mut self.rays.lit;
        lit.traced = traced;
        lit.window = window;
        lit.filtering = traced.is_some()
            && !cfg!(feature = "without-edge-filter")
            && (window.is_some() || planted.filters_render_back);
        lit.keeps = match (gi && !cfg!(feature = "without-indirect-history"), window) {
            (true, Some(_)) if r.history => Some(Keeps::Window),
            (true, None) if planted.history_in_render_back => Some(Keeps::Held),
            _ => None,
        };
        lit.closes = scene.sample == 0;
        lit.key = key(scene);
    }

    pub(crate) fn lit_rejects(&self, lights: u64) -> bool {
        self.rays.lit.keeps == Some(Keeps::Window) && lights != self.rays.lit.key
    }

    pub fn traced_probes(&self) -> Vec<String> {
        self.rays.lit.traced_ids.clone()
    }

    pub(crate) fn lit_bits(&self) -> u32 {
        if !self.rays.lit.on() {
            return 0;
        }
        1 | if self.planted.rays.untinted {
            UNTINTED << 1
        } else {
            0
        }
    }

    pub(crate) fn prepare_lit(&mut self, device: &Device, hits: Option<Hits>) {
        let Some(traced) = self.rays.lit.traced else {
            return;
        };
        let d = &device.device;
        let mut store = std::mem::take(&mut self.rays.lit.hits);
        let at_hits = hits.and_then(|h| {
            let p = self.hit_program(device, &mut store, &h, OWN_BUFFERS).ok()?;
            Some((self.hit_group(device, &mut store, &h, &p), p))
        });
        self.rays.lit.hits = store;
        let program = at_hits.as_ref().map_or(0, |(_, p)| p.key);
        let gathers = traced.screen[0] > 0;
        let built = &mut self.rays.lit.built;
        let fits = |b: &Built| b.program == program && (b.screen.is_some() || !gathers);
        if let Some(k) = built.iter().position(fits) {
            built[k..].rotate_left(1);
        } else {
            let own = layout(d, false);
            let read = at_hits.as_ref().map(|(_, p)| &**p);
            let laid = |own: &wgpu::BindGroupLayout| {
                d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some(PASS),
                    bind_group_layouts: &[
                        Some(&self.frame_layout),
                        Some(&self.lights_layout),
                        Some(own),
                        read.map(|p| &p.layout),
                    ],
                    immediate_size: 0,
                })
            };
            let pipeline_layout = laid(&own);
            let text = source(
                &crate::shader(&self.planted, true),
                read.map(|p| p.text.as_str()),
            );
            let module = |label, text: String| {
                d.create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some(label),
                    source: wgpu::ShaderSource::Wgsl(text.into()),
                })
            };
            let screen = gathers.then(|| {
                let own = layout(d, true);
                let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                    label: Some(screen::PASS),
                    layout: Some(&laid(&own)),
                    module: &module(screen::PASS, screen::source(&text)),
                    entry_point: Some("screen_probes_cs"),
                    compilation_options: Default::default(),
                    cache: None,
                });
                (pipeline, own)
            });
            let module = module(PASS, text);
            let pipeline = pipeline(
                d,
                PASS,
                Some(&pipeline_layout),
                &module,
                ("rays_vs", &[]),
                Some((
                    "ray_light_fs",
                    &[target(FORMAT, None), target(FORMAT, None)],
                )),
                None,
            );
            let probe = crate::pipeline(
                d,
                probes::PASS,
                Some(&pipeline_layout),
                &module,
                ("rays_vs", &[]),
                Some(("probe_trace_fs", &[target(probes::FORMAT, None)])),
                None,
            );
            self.names.extend([PASS, probes::PASS]);
            self.names.extend(screen.iter().map(|_| screen::PASS));
            self.compiled += 2 + u32::from(gathers);
            self.rays.lit.built.push(Built {
                program,
                pipeline,
                probe,
                screen,
                layout: own,
            });
        }
        let lit = &mut self.rays.lit;
        lit.hit_group = at_hits.map(|(g, _)| g);
        let uniform = lit.uniform.get_or_insert_with(|| {
            deep_gpu::alloc::outside(|| {
                d.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(PASS),
                    size: std::mem::size_of::<Traced>() as u64,
                    usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
        });
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_buffer(uniform, 0, bytemuck::bytes_of(&traced))
        });
        if lit.records.is_empty() {
            lit.records.push(crate::SolidRecord::zeroed());
        }
        let bytes = std::mem::size_of_val(lit.records.as_slice()) as u64;
        if lit.materials.as_ref().is_none_or(|(n, _)| *n < bytes) {
            let buffer = deep_gpu::alloc::outside(|| {
                d.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("scene3d ray light materials"),
                    size: bytes.next_power_of_two(),
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            });
            lit.materials = Some((bytes.next_power_of_two(), buffer));
        }
        if let Some((_, b)) = &lit.materials {
            deep_gpu::alloc::outside(|| {
                device
                    .queue
                    .write_buffer(b, 0, bytemuck::cast_slice(&lit.records))
            });
        }
        if lit.probing.is_none() {
            lit.probing = Some(probes::uniform(d, &probes::Probing::default()));
        }
        let cells = self.grids.cells();
        if !self.grids.traced.is_empty()
            && lit
                .scratch
                .as_ref()
                .is_none_or(|s| s.size() != cells.size())
        {
            lit.scratch = Some(probes::scratch(d, cells));
        }
        self.prepare_denoise(device);
        self.prepare_screen(d);
        let lit = &mut self.rays.lit;
        if lit.denoise.first {
            lit.traced_ids.clear();
        }
        lit.traced_ids
            .extend(self.grids.traced.iter().map(|t| t.1.clone()));
    }

    fn prepare_screen(&mut self, d: &deep_gpu::counted::Wgpu) {
        let Some(px) = self.rays.lit.tile_px() else {
            return;
        };
        let Some([depth, ..]) = self.ao.prepass_views() else {
            return;
        };
        let s = depth.texture().size();
        let size = [s.width.div_ceil(px), s.height.div_ceil(px)];
        let lit = &mut self.rays.lit;
        let fits = |t: &wgpu::Texture| [t.width(), t.height()] == size;
        if !lit.screen.as_ref().is_some_and(fits) {
            lit.screen = Some(screen::texture(d, size));
            lit.kept_screen = (self.planted.rays.previous_probes).then(|| screen::texture(d, size));
        }
    }

    pub(crate) fn lit_frame(
        &self,
        device: &Device,
        rays: [wgpu::BindingResource<'_>; 7],
    ) -> Option<Frame> {
        let lit = &self.rays.lit;
        let (Some(built), Some(uniform), Some((_, materials))) =
            (lit.built.last(), &lit.uniform, &lit.materials)
        else {
            return None;
        };
        lit.traced?;
        let (shade, [reflect, indirect]) = self.ao.lit_views()?;
        let d = &device.device;
        let group = |layout: &wgpu::BindGroupLayout,
                     probing: &wgpu::Buffer,
                     tiles: wgpu::BindingResource<'_>,
                     out: Option<&wgpu::TextureView>| {
            let out = out.map(wgpu::BindingResource::TextureView);
            let entries: Vec<wgpu::BindGroupEntry> = (shade.clone().into_iter())
                .zip([0, 1, 2, 5, 6, 7])
                .chain(rays.clone().into_iter().zip(RAYS_AT..))
                .chain([
                    (uniform.as_entire_binding(), TRACED_AT),
                    (materials.as_entire_binding(), MATERIALS_AT),
                    (probing.as_entire_binding(), probes::PROBING_AT),
                    (tiles, screen::SCREEN_AT),
                ])
                .chain(out.map(|view| (view, screen::GATHERED_AT)))
                .map(|(resource, binding)| wgpu::BindGroupEntry { binding, resource })
                .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(PASS),
                layout,
                entries: &entries,
            })
        };
        let probing = lit.probing.as_ref()?;
        let view = |t: &wgpu::Texture| t.counted_view(&Default::default());
        let seen = |layout: &wgpu::BindGroupLayout,
                    probes: &Option<wgpu::Texture>,
                    out: Option<&wgpu::TextureView>| {
            let probes = probes.as_ref().map(view);
            let tiles = match &probes {
                Some(v) => wgpu::BindingResource::TextureView(v),
                None => shade[4].clone(),
            };
            group(layout, probing, tiles, out)
        };
        let gather = (lit.screen.as_ref())
            .zip(built.screen.as_ref())
            .filter(|_| lit.tile_px().is_some())
            .map(|(probes, (pipeline, layout))| screen::Gather {
                pipeline: pipeline.clone(),
                group: seen(layout, &lit.kept_screen, Some(&view(probes))),
                hits: lit.hit_group.clone(),
                probes: probes.clone(),
                kept: lit.kept_screen.clone().filter(|_| lit.closes),
            });
        let steps = probes::steps(&self.grids.traced);
        let trace = (!steps.is_empty())
            .then_some(())
            .and(lit.scratch.as_ref())
            .map(|scratch| probes::Trace {
                pipeline: built.probe.clone(),
                groups: (steps.iter())
                    .map(|p| {
                        let dark = shade[4].clone();
                        group(&built.layout, &probes::uniform(d, p), dark, None)
                    })
                    .collect(),
                hits: lit.hit_group.clone(),
                scratch: scratch.clone(),
                cells: self.grids.cells().clone(),
            });
        Some(Frame {
            pipeline: built.pipeline.clone(),
            group: seen(&built.layout, &lit.screen, None),
            hits: lit.hit_group.clone(),
            targets: [reflect.clone(), indirect.clone()],
            trace,
            gather,
            jobs: self.denoise_jobs(device),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::ies::Distribution;
    use deep_canvas_scene3d::light_fn::LightFunction;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels};
    use serde_json::json;

    #[test]
    fn light_kept_from_a_lamps_last_pattern_is_dropped_under_its_next_one() {
        let look = Look3::read(&json!({"roles": {}})).expect("the look reads");
        let item = |id: &str, kind: &str, params: serde_json::Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": id, "params": params});
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 240],
            "camera": "a", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "a": item("a", "camera@1", json!({"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40})),
                "b": item("b", "light.spot@1", json!({"power": 800})),
            }
        });
        let kept_under = |pattern: &str, side: [f64; 3]| {
            let evaluated = evaluate(&doc, 0, &look, &mut Labels::new());
            let mut scene = evaluated.expect("the scene evaluates");
            scene.distributions = vec![std::sync::Arc::new(Distribution {
                sha: pattern.into(),
                lumens: 1.0,
                table: Vec::new(),
                rgb: Vec::new(),
            })];
            scene.lights[0].axes[0] = side;
            scene.lights[0].function = Some(LightFunction {
                op: "gobo".into(),
                flux: true,
                layer: Some(0),
            });
            key(&scene)
        };
        let leaves = kept_under("leaves", [1.0, 0.0, 0.0]);
        assert_eq!(leaves, kept_under("leaves", [1.0, 0.0, 0.0]));
        assert_ne!(leaves, kept_under("blinds", [1.0, 0.0, 0.0]), "another");
        assert_ne!(leaves, kept_under("leaves", [0.0, 1.0, 0.0]), "turned");
    }
}
