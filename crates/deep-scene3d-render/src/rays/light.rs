use bytemuck::{Pod, Zeroable};
use deep_canvas_effects::emit;
use deep_canvas_scene3d::light::Rays as Policy;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::denoise::{Denoise, Jobs, Keeps};
use super::{probes, screen};
use crate::hits::{arrived, Hits, Store};
use crate::module::{compute_pipeline, dispatched, written};
use crate::op::OVERLAY;
use crate::{texture2d, Renderer};

pub(crate) const PASS: &str = "scene3d.ray_light";
pub(crate) const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
const SHADER: &str = include_str!("light.wgsl");
const PLAIN: &str = include_str!("light_plain.wgsl");
const AT_HITS: &str = include_str!("light_hit.wgsl");
const STUB: &str = "fn traced_seen(slot: u32) -> vec4<f32> {\n    return vec4<f32>(-1.0);\n}";
const TRACED: &str = "fn traced_seen(slot: u32) -> vec4<f32> {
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
const LIGHT_AT: u32 = 25;
const MATERIALS_AT: u32 = 21;

pub(crate) type Shade<'a> = [wgpu::BindingResource<'a>; 7];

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
    pipeline: wgpu::ComputePipeline,
    probe: [wgpu::ComputePipeline; 2],
    screen: Option<wgpu::ComputePipeline>,
    layouts: [wgpu::BindGroupLayout; 3],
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
    scratch: Option<probes::Scratch>,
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
    pipeline: wgpu::ComputePipeline,
    size: wgpu::Extent3d,
    group: wgpu::BindGroup,
    hits: Option<wgpu::BindGroup>,
    trace: Option<probes::Trace>,
    gather: Option<screen::Gather>,
    jobs: Jobs,
}

impl Frame {
    pub(crate) fn record_all(
        &self,
        clock: &mut dyn crate::Clock,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) {
        if let Some(t) = &self.trace {
            t.record(clock, encoder, frame, lights);
        }
        if let Some(g) = &self.gather {
            g.record(clock, encoder, frame, lights);
        }
        clock.timed(PASS, encoder, &mut |encoder, timestamps| {
            let groups = [
                Some(frame),
                Some(lights),
                Some(&self.group),
                self.hits.as_ref(),
            ];
            let groups = &groups[..3 + usize::from(self.hits.is_some())];
            dispatched(
                encoder,
                PASS,
                (&self.pipeline, self.size),
                groups,
                timestamps,
            );
        });
        self.jobs.record(clock, encoder);
    }
}

pub(crate) fn targets(d: &deep_gpu::counted::Wgpu, size: [u32; 2]) -> [wgpu::TextureView; 2] {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT
        | wgpu::TextureUsages::STORAGE_BINDING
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
    let main = main.replace("dpdx(", "0.0 * (").replace("dpdy(", "0.0 * (");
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

fn layout(
    d: &deep_gpu::counted::Wgpu,
    own: &[wgpu::BindGroupLayoutEntry],
) -> wgpu::BindGroupLayout {
    let compute = wgpu::ShaderStages::COMPUTE;
    let float = wgpu::TextureSampleType::Float { filterable: false };
    let tex = |binding, sample_type| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: compute,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let uniform = |b| crate::buffer_entry(b, compute, wgpu::BufferBindingType::Uniform);
    let storage = |b| {
        crate::buffer_entry(
            b,
            compute,
            wgpu::BufferBindingType::Storage { read_only: true },
        )
    };
    let read = [
        tex(0, float),
        uniform(1),
        tex(2, wgpu::TextureSampleType::Depth),
        tex(5, float),
        tex(6, float),
        tex(7, float),
        tex(8, wgpu::TextureSampleType::Uint),
        tex(RAYS_AT, wgpu::TextureSampleType::Depth),
        tex(RAYS_AT + 1, float),
        uniform(RAYS_AT + 2),
        wgpu::BindGroupLayoutEntry {
            binding: RAYS_AT + 3,
            visibility: compute,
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
    let entries = [&read[..], own].concat();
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
        let live_step = window.map(|w| w.2).or(self.rays.step);
        let mut traced = self.rays.on.then(|| traced(r, planted)).flatten();
        if let Some(t) = traced.as_mut() {
            t.params[1] = (1.0 / self.pixels_a_meter(scene)) as f32;
        }
        if let (Some(t), Some(step)) = (traced.as_mut(), live_step) {
            t.counts[3] = step.rem_euclid(1 << 32) as u32;
        }
        let gi = traced.is_some_and(|t| t.counts[2] & GI != 0);
        if let (Some(t), Some(probes), true) = (traced.as_mut(), &r.screen_probes, gi) {
            let step = (live_step.is_some() || self.rays.moving).then_some(t.counts[3]);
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
            && (live_step.is_some() || self.paths.reference || planted.filters_render_back);
        lit.keeps = match (gi && !cfg!(feature = "without-indirect-history"), live_step) {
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
            let layouts = [
                layout(d, &[LIGHT_AT, LIGHT_AT + 1].map(|at| written(at, FORMAT))),
                layout(d, &probes::own_entries()),
                layout(d, &[written(screen::GATHERED_AT, FORMAT)]),
            ];
            let read = at_hits.as_ref().map(|(_, p)| &**p);
            let [traced, probed, tiled] = layouts.each_ref().map(|own| {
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
            });
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(PASS),
                source: wgpu::ShaderSource::Wgsl(
                    source(
                        &crate::shader(&self.planted, true),
                        read.map(|p| p.text.as_str()),
                    )
                    .into(),
                ),
            });
            let pipeline = compute_pipeline(d, PASS, &traced, &module, "ray_light_cs");
            let probe = ["probe_trace_cs", "probe_sum_cs"]
                .map(|entry| compute_pipeline(d, probes::PASS, &probed, &module, entry));
            let screen = gathers
                .then(|| compute_pipeline(d, screen::PASS, &tiled, &module, "screen_probes_cs"));
            self.names.extend([PASS, probes::PASS]);
            self.names.extend(screen.iter().map(|_| screen::PASS));
            self.compiled += 3 + u32::from(gathers);
            self.rays.lit.built.push(Built {
                program,
                pipeline,
                probe,
                screen,
                layouts,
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
                .is_none_or(|s| s.sums.size() != cells.size())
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
        let view = |t: &wgpu::Texture| t.counted_view(&Default::default());
        let scratch = (lit.scratch.as_ref()).map(|s| (s, [&s.sums, &s.parts].map(view)));
        fn own(view: &wgpu::TextureView, at: u32) -> (wgpu::BindingResource<'_>, u32) {
            (wgpu::BindingResource::TextureView(view), at)
        }
        let group = |of: usize, probing: &wgpu::Buffer, tiles, outputs: &[(_, u32)]| {
            let entries: Vec<wgpu::BindGroupEntry> = (shade.clone().into_iter())
                .zip(crate::ao::SHADE_BINDINGS)
                .chain(rays.clone().into_iter().zip(RAYS_AT..))
                .chain([
                    (uniform.as_entire_binding(), TRACED_AT),
                    (materials.as_entire_binding(), MATERIALS_AT),
                    (probing.as_entire_binding(), probes::PROBING_AT),
                    (tiles, screen::SCREEN_AT),
                ])
                .chain(outputs.iter().cloned())
                .map(|(resource, binding)| wgpu::BindGroupEntry { binding, resource })
                .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(PASS),
                layout: &built.layouts[of],
                entries: &entries,
            })
        };
        let probing = lit.probing.as_ref()?;
        let [seen, kept] = [&lit.screen, &lit.kept_screen].map(|t| t.as_ref().map(view));
        let tiles = |v| Option::map_or(v, shade[4].clone(), wgpu::BindingResource::TextureView);
        let gather = (lit.screen.as_ref().zip(seen.as_ref()))
            .zip(built.screen.as_ref())
            .filter(|_| lit.tile_px().is_some())
            .map(|((probes, seen), pipeline)| screen::Gather {
                pipeline: pipeline.clone(),
                group: group(
                    2,
                    probing,
                    tiles(kept.as_ref()),
                    &[own(seen, screen::GATHERED_AT)],
                ),
                hits: lit.hit_group.clone(),
                probes: probes.clone(),
                kept: lit.kept_screen.clone().filter(|_| lit.closes),
            });
        let steps = probes::steps(&self.grids.traced);
        let trace =
            (scratch.as_ref())
                .filter(|_| !steps.is_empty())
                .map(|(scratch, [sums, parts])| probes::Trace {
                    pipelines: built.probe.clone(),
                    groups: (steps.iter())
                        .map(|p| {
                            let step = probes::uniform(d, p);
                            [[parts, sums], [sums, parts]].map(|[to, from]| {
                                let own = [own(to, probes::OUT_AT), own(from, probes::OUT_AT + 1)];
                                group(1, &step, tiles(None), &own)
                            })
                        })
                        .collect(),
                    hits: lit.hit_group.clone(),
                    scratch: (*scratch).clone(),
                    cells: self.grids.cells().clone(),
                });
        Some(Frame {
            pipeline: built.pipeline.clone(),
            size: reflect.texture().size(),
            group: group(
                0,
                probing,
                tiles(seen.as_ref()),
                &[own(reflect, LIGHT_AT), own(indirect, LIGHT_AT + 1)],
            ),
            hits: lit.hit_group.clone(),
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
