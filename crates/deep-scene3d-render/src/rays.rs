use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;

use bytemuck::{Pod, Zeroable};
use deep_canvas_effects::{check, emit, graph, module};
use deep_canvas_scene3d::light::{AlphaMode, Light, LightKind};
use deep_canvas_scene3d::scene::{Scene, Shape, Solid, SolidOp};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use crate::{op, pipeline, target, texture2d, Renderer};

pub(crate) mod denoise;
pub(crate) mod light;
mod marks;
pub(crate) mod probes;

pub const PASS: &str = "scene3d.rays";
pub const BUILD_PASS: &str = "scene3d.rays_build";
pub const SLOTS: usize = 4;
// wide-target: one channel holds the picked light's index plus half its visibility; a half float steps by 0.5
// from light 512 on, so the visibility rounds to all or none, and by 1 from light 1,024 on, so it is lost
pub const SHADOWS: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
pub const SHADOWS_OF_TWO: wgpu::TextureFormat = wgpu::TextureFormat::Rg16Float;

pub fn shadows_format(scene: &Scene) -> wgpu::TextureFormat {
    match scene.lights.iter().filter(|l| !l.fill).count() {
        0..=2 => SHADOWS_OF_TWO,
        _ => SHADOWS,
    }
}
// wide-target: each lane packs one light's glass color, ten bits a channel, and a half float holds one channel of it
pub const TINTS: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Uint;
pub const PLANTED: [&str; 26] = [
    "candidate_ignores_discard",
    "candidate_applied_twice",
    "keeps_zero_scale_instance",
    "refit_rest_pose",
    "refit_skins_itself",
    "shadow_rays_to_centre",
    "ao_rays_unbounded",
    "seed_from_frames_drawn",
    "ao_rays_without_offset",
    "uniform_light_pick",
    "reuse_previous_frame_samples",
    "unstable_split_order",
    "hit_shader_drops_film",
    "reflection_fresnel_untinted",
    "reflections_past_max_roughness",
    "probe_trace_key_omits_lights",
    "render_back_runs_edge_filter",
    "render_back_reads_indirect_history",
    "candidate_commits_colored",
    "candidate_keeps_first_colored",
    "rays_past_shadow_filter",
    "shadow_rays_without_mask",
    "rays_skip_shadow_map",
    "traces_while_still",
    "ray_rebuild_untimed",
    "ray_response_shadow_one",
];
const SHADER: &str = concat!(include_str!("rays.wgsl"), include_str!("tree_node.wgsl"));
const CASTS: u32 = 1;
const SEEN: u32 = 0x80;
const SETS: u32 = 6;
const COLORED: u32 = 1;
const CUT: u32 = 2;
const DISCARDS: u32 = 4;
const COVERED: u32 = 8;
const TWO_SIDED: u32 = 16;
const APPLIED_TWICE: u32 = 1;
const HELD_AS_OPAQUE: u32 = 2;
const FIRST_COLOR_ONLY: u32 = 3;
const MOST_OPERATORS: usize = 8;
const FILTERS: &str = "writes_shadow_filter";
const MULTIPLY: wgpu::BlendState = wgpu::BlendState {
    color: wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::Zero,
        dst_factor: wgpu::BlendFactor::Src,
        operation: wgpu::BlendOperation::Add,
    },
    alpha: wgpu::BlendComponent::REPLACE,
};
const FLOATS: u64 = crate::mesh::FLOATS as u64;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub ignores_discard: bool,
    pub applies_twice: bool,
    pub keeps_singular: bool,
    pub rest_pose: bool,
    pub refit_skins: bool,
    pub to_centre: bool,
    pub unbounded_ao: bool,
    pub seed_from_frames: bool,
    pub ao_from_surface: bool,
    pub uniform_pick: bool,
    pub previous_frame: bool,
    pub unstable_tree: bool,
    pub drops_film: bool,
    pub untinted: bool,
    pub past_max_roughness: bool,
    pub key_omits_lights: bool,
    pub filters_render_back: bool,
    pub history_in_render_back: bool,
    pub colored_opaque: bool,
    pub first_colored: bool,
    pub past_shadow_filter: bool,
    pub ignores_mask: bool,
    pub skips_maps: bool,
    pub traces_still: bool,
    pub untimed_build: bool,
}

impl Planted {
    pub fn named(name: &str) -> Planted {
        Planted {
            ignores_discard: name == PLANTED[0],
            applies_twice: name == PLANTED[1],
            keeps_singular: name == PLANTED[2],
            rest_pose: name == PLANTED[3],
            refit_skins: name == PLANTED[4],
            to_centre: name == PLANTED[5],
            unbounded_ao: name == PLANTED[6],
            seed_from_frames: name == PLANTED[7],
            ao_from_surface: name == PLANTED[8],
            uniform_pick: name == PLANTED[9],
            previous_frame: name == PLANTED[10],
            unstable_tree: name == PLANTED[11],
            drops_film: name == PLANTED[12],
            untinted: name == PLANTED[13],
            past_max_roughness: name == PLANTED[14],
            key_omits_lights: name == PLANTED[15],
            filters_render_back: name == PLANTED[16],
            history_in_render_back: name == PLANTED[17],
            colored_opaque: name == PLANTED[18],
            first_colored: name == PLANTED[19],
            past_shadow_filter: name == PLANTED[20],
            ignores_mask: name == PLANTED[21],
            skips_maps: name == PLANTED[22],
            traces_still: name == PLANTED[23],
            untimed_build: name == PLANTED[24],
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Kept {
    pub light: String,
    pub item: String,
    pub reason: &'static str,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Receipt {
    pub on: bool,
    pub kept: Vec<Kept>,
    pub instances: Vec<String>,
    pub left_out: Vec<String>,
    pub built: Vec<String>,
    pub default_lobe: Vec<String>,
}

impl Receipt {
    pub fn light(&self) -> &'static str {
        if self.on {
            "rays"
        } else {
            "without_history"
        }
    }
}

deep_gpu::paired! { ray_light: "rays.wgsl", RayLight;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct RayLight {
    pos: [f32; 4],
    dir: [f32; 4],
    right: [f32; 4],
    up: [f32; 4],
    info: [u32; 4],
}
}

deep_gpu::paired! { rays_uniform: "rays.wgsl", Rays;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Uniform {
    inv: [[f32; 4]; 4],
    eye: [f32; 4],
    size: [f32; 4],
    counts: [u32; 4],
    planted: [u32; 4],
    cut: [[f32; 4]; 4],
    cut_info: [u32; 4],
    tree: [u32; 4],
    lights: [RayLight; SLOTS],
}
}

deep_gpu::paired! { hit: "rays.wgsl", Hit;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Hit {
    flags: u32,
    op: u32,
    first_index: u32,
    first_vertex: u32,
    transmit: [f32; 4],
    inv0: [f32; 4],
    inv1: [f32; 4],
    inv2: [f32; 4],
    info: [u32; 4],
}
}

#[derive(Clone, Debug)]
enum Candidate {
    Plain,
    Discards(String),
    Keeps(&'static str),
}

struct Instance {
    shape: Shape,
    transform: [f32; 12],
    mask: u8,
    hit: Hit,
}

struct Packed {
    verts: wgpu::Buffer,
    tris: wgpu::Buffer,
    at: BTreeMap<Shape, (u32, u32)>,
    copied: Arc<AtomicBool>,
}

struct Built {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    ops_layout: Option<wgpu::BindGroupLayout>,
}

static FRAMES_DRAWN: AtomicU32 = AtomicU32::new(0);

pub struct Rays {
    pub on: bool,
    pub receipt: Receipt,
    candidates: HashMap<u64, Candidate>,
    discarding: Vec<u64>,
    pub(crate) tinted: bool,
    built: Option<((Vec<u64>, bool, wgpu::TextureFormat), Built)>,
    blas: BTreeMap<
        Shape,
        (
            wgpu::Blas,
            wgpu::BlasTriangleGeometrySizeDescriptor,
            Arc<AtomicBool>,
        ),
    >,
    fresh: Vec<Shape>,
    deforming: BTreeSet<Shape>,
    tlas: Option<(u32, wgpu::Tlas, Arc<AtomicBool>)>,
    instances: Vec<Instance>,
    hits: Option<(u64, wgpu::Buffer)>,
    packed: Option<Packed>,
    uniform: Option<wgpu::Buffer>,
    lights: [RayLight; SLOTS],
    slots: u32,
    pub(crate) ao: Option<(u32, f64, f64)>,
    pub(crate) refits: Vec<crate::skins::Row>,
    pub(crate) frame: Option<Frame>,
    pub(crate) lit: light::Lit,
    pub(crate) tree_lights: Vec<(usize, crate::fill::Record)>,
    pub(crate) tree_nodes: Vec<crate::tree::Node>,
    pub(crate) tree_left_out: Vec<String>,
    nodes: Option<wgpu::Buffer>,
    seeded: Option<[u32; 2]>,
    marks: Option<marks::Marks>,
}

impl Default for Rays {
    fn default() -> Rays {
        Rays {
            on: false,
            receipt: Receipt::default(),
            candidates: HashMap::new(),
            discarding: Vec::new(),
            tinted: false,
            built: None,
            blas: BTreeMap::new(),
            fresh: Vec::new(),
            deforming: BTreeSet::new(),
            tlas: None,
            instances: Vec::new(),
            hits: None,
            packed: None,
            uniform: None,
            lights: [RayLight::default(); SLOTS],
            slots: 0,
            ao: None,
            refits: Vec::new(),
            frame: None,
            lit: light::Lit::default(),
            tree_lights: Vec::new(),
            tree_nodes: Vec::new(),
            tree_left_out: Vec::new(),
            nodes: None,
            seeded: None,
            marks: None,
        }
    }
}

pub fn supported(device: &Device) -> bool {
    device
        .device
        .features()
        .contains(wgpu::Features::EXPERIMENTAL_RAY_QUERY)
}

pub fn allowed(device: &Device) -> bool {
    device.rays && supported(device)
}

pub fn input_usage(device: &Device) -> wgpu::BufferUsages {
    if supported(device) {
        wgpu::BufferUsages::BLAS_INPUT | wgpu::BufferUsages::COPY_SRC
    } else {
        wgpu::BufferUsages::empty()
    }
}

fn see_through(s: &Solid) -> bool {
    s.alpha < 1.0
        || s.per_pixel
        || s.material
            .as_ref()
            .is_some_and(|m| m.alpha_mode.see_through() || m.lobes.transmission > 0.0)
}

fn textured_mask(s: &Solid) -> bool {
    s.material
        .as_ref()
        .is_some_and(|m| m.alpha_mode == AlphaMode::Mask)
        && s.maps.as_ref().is_some_and(|m| m.base_color.is_some())
}

fn transmit(s: &Solid) -> [f32; 4] {
    let Some(m) = s.material.as_ref() else {
        return [0.0; 4];
    };
    let t = m.lobes.transmission;
    let a = if matches!(m.alpha_mode, AlphaMode::Blend | AlphaMode::Mask) {
        s.alpha.clamp(0.0, 1.0)
    } else {
        1.0
    };
    let tau = |c: f64| if t > 0.0 { t * c } else { c };
    let c = |k: usize| ((1.0 - a) + a * tau(m.base[k])).clamp(0.0, 1.0) as f32;
    [c(0), c(1), c(2), 1.0]
}

fn finite(model: &[[f64; 4]; 3]) -> Option<[[f64; 4]; 3]> {
    let m = model;
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    let scale = (0..3)
        .map(|r| (0..3).map(|c| m[r][c] * m[r][c]).sum::<f64>())
        .fold(0.0, f64::max);
    if !m.iter().flatten().all(|v| v.is_finite())
        || det.abs() <= 1e-12 * scale.powf(1.5).max(1e-300)
    {
        return None;
    }
    let inv = crate::ao::invert(&[
        m[0][0], m[1][0], m[2][0], 0.0, m[0][1], m[1][1], m[2][1], 0.0, m[0][2], m[1][2], m[2][2],
        0.0, m[0][3], m[1][3], m[2][3], 1.0,
    ]);
    Some(std::array::from_fn(|r| {
        std::array::from_fn(|c| inv[c * 4 + r])
    }))
}

fn refs(a: &graph::Arg, out: &mut Vec<String>) {
    if let graph::Arg::Ref(name, _) = a {
        out.push(name.clone());
    }
}

fn candidate(o: &SolidOp) -> Candidate {
    let Some(item) = module::operator_of(&o.id, &o.item) else {
        return Candidate::Plain;
    };
    let Ok(checked) = graph::read(&item).and_then(|g| check::check_with(&g, op::check_options(o)))
    else {
        return Candidate::Plain;
    };
    if checked.op.outputs.contains_key("shadow_filter") {
        return Candidate::Keeps(FILTERS);
    }
    if checked.op.outputs.contains_key(emit::vertex::OUTPUT) {
        return Candidate::Keeps("deforms_on_the_gpu");
    }
    let steps = &checked.op.steps;
    let mut todo: Vec<String> = (steps.iter())
        .filter(|(_, s)| s.op == "discard_if@1")
        .map(|(name, _)| name.clone())
        .collect();
    if todo.is_empty() {
        return Candidate::Plain;
    }
    let mut seen = BTreeSet::new();
    while let Some(name) = todo.pop() {
        if !seen.insert(name.clone()) {
            continue;
        }
        let Some(step) = steps.get(&name) else {
            continue;
        };
        let word = step.op.split('@').next().unwrap_or("");
        if check::VIEW.contains(&word) {
            return Candidate::Keeps("discard_if_reads_view");
        }
        if check::implicit_derivative(step) {
            return Candidate::Keeps("discard_if_takes_a_derivative");
        }
        step.args.values().for_each(|a| refs(a, &mut todo));
        todo.extend(step.when.clone());
    }
    let reads = |n: &String| seen.contains(n);
    if checked
        .textures
        .iter()
        .chain(&checked.storage_inputs)
        .any(reads)
    {
        return Candidate::Keeps("discard_if_reads_a_texture");
    }
    let mut reduced = checked.clone();
    reduced.order.retain(reads);
    reduced.op.outputs.clear();
    reduced.responses.clear();
    reduced.textures.clear();
    reduced.storage_inputs.clear();
    Candidate::Discards(emit::material(&reduced, emit::Options::default(), [9, 3]))
}

fn discards(text: &str, slot: usize) -> String {
    let prefix = format!("r{slot}_");
    let names: Vec<(String, String)> = (emit::declared(text).into_iter())
        .map(|n| (n.clone(), format!("{prefix}{n}")))
        .collect();
    let map: Vec<(&str, &str)> = names
        .iter()
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    let text = emit::rename(text, &map);
    let head = format!("fn {prefix}op_material(g: {prefix}MatGeom) -> {prefix}MatOut {{");
    let Some((before, body)) = text.split_once(&head) else {
        return String::new();
    };
    let before = before
        .replace(
            &format!("@group(9) @binding(0) var<uniform> {prefix}op_frame"),
            &format!("var<private> {prefix}op_frame"),
        )
        .replace(
            &format!("@group(3) @binding(0) var<uniform> {prefix}op_inputs"),
            &format!("@group(1) @binding({slot}) var<uniform> {prefix}op_inputs"),
        );
    let body = body
        .replace("discard;", "return true;")
        .replace("return o;", "return false;");
    format!("{before}fn {prefix}discards(g: {prefix}MatGeom) -> bool {{{body}")
}

fn dispatch(discarding: &[(usize, String)]) -> String {
    let mut cases = String::new();
    for (slot, _) in discarding {
        let p = format!("r{slot}_");
        cases.push_str(&format!(
            "        case {slot}u: {{\n            {p}op_frame = {p}OpFrame(m, m, vec4<f32>(0.0), vec4<f32>(1.0), time, seed);\n            return {p}discards({p}MatGeom(vec4<f32>(0.0), s.object_n, wn, wn, s.uv, world, vec4<f32>(0.0, 0.0, 0.0, 1.0), 0.0, 0.5, world, s.object_n));\n        }}\n"
        ));
    }
    let bodies: String = discarding.iter().map(|(_, t)| t.as_str()).collect();
    format!(
        "{bodies}
fn discarded(row: Hit, s: Surface, world: vec3<f32>, toward: vec3<f32>) -> bool {{
    let time = vec4<f32>(bitcast<f32>(row.info.x), 0.0, 0.0, 0.0);
    let seed = vec4<u32>(row.info.y, 0u, 0u, 0u);
    let m = mat4x4<f32>(vec4<f32>(1.0, 0.0, 0.0, 0.0), vec4<f32>(0.0, 1.0, 0.0, 0.0), vec4<f32>(0.0, 0.0, 1.0, 0.0), vec4<f32>(0.0, 0.0, 0.0, 1.0));
    var wn = normalize(row.inv0.xyz * s.object_n.x + row.inv1.xyz * s.object_n.y + row.inv2.xyz * s.object_n.z);
    wn = select(wn, -wn, dot(wn, toward) < 0.0);
    switch row.op {{
{cases}        default: {{}}
    }}
    return false;
}}
"
    )
}

pub(crate) fn shader(discarding: &[(usize, String)], ao_from_surface: bool) -> String {
    let source = format!("{SHADER}{}", dispatch(discarding));
    if ao_from_surface {
        return source.replacen("ambient_seen(origin, n, h)", "ambient_seen(p, n, h)", 1);
    }
    source
}

fn caster_mask(bit: u32) -> Option<u32> {
    if bit == 0 {
        return Some(CASTS);
    }
    let k = bit.trailing_zeros();
    (k < SETS).then_some(1 << (k + 1))
}

fn glass_reads_a_texture(s: &Solid) -> bool {
    crate::colored::colors(s) && s.maps.as_ref().is_some_and(|m| m.base_color.is_some())
}

fn solid_mask(s: &Solid) -> u32 {
    let mut mask = if see_through(s) && !crate::colored::colors(s) {
        0
    } else {
        SEEN
    };
    if s.cast_shadow {
        mask |= CASTS;
        for k in 0..SETS {
            if s.caster_sets & (1 << k) != 0 {
                mask |= 1 << (k + 1);
            }
        }
    }
    mask
}

fn v4(v: [f64; 3], w: f64) -> [f32; 4] {
    [v[0] as f32, v[1] as f32, v[2] as f32, w as f32]
}

impl Rays {
    pub(crate) fn refusals(
        &self,
        scene: &Scene,
        l: &Light,
        planted: Planted,
    ) -> Result<u32, Vec<Kept>> {
        let kept = |item: &str, reason| Kept {
            light: l.id.clone(),
            item: item.to_string(),
            reason,
        };
        let Some(mask) = caster_mask(l.caster_bit) else {
            return Err(vec![kept("", "caster_sets_past_the_mask")]);
        };
        let solids = || scene.layers.iter().flat_map(|layer| &layer.solids);
        let casts =
            |s: &&Solid| s.cast_shadow && (l.caster_bit == 0 || s.caster_sets & l.caster_bit != 0);
        let refused: Vec<Kept> = (solids().filter(casts))
            .filter_map(|s| match self.candidates.get(&op::key(s.op.as_ref()?)) {
                Some(Candidate::Keeps(FILTERS)) if planted.past_shadow_filter => None,
                Some(Candidate::Keeps(why)) => Some(kept(&s.id, why)),
                _ => None,
            })
            .chain(
                (solids().filter(casts).filter(|s| textured_mask(s)))
                    .map(|s| kept(&s.id, "mask_alpha_reads_a_texture")),
            )
            .chain(
                (solids().filter(casts).filter(|s| glass_reads_a_texture(s)))
                    .map(|s| kept(&s.id, "glass_color_reads_a_texture")),
            )
            .collect();
        if refused.is_empty() {
            Ok(mask)
        } else {
            Err(refused)
        }
    }

    fn filters(&self, s: &Solid) -> bool {
        let c = s.op.as_ref().and_then(|o| self.candidates.get(&op::key(o)));
        matches!(c, Some(Candidate::Keeps(FILTERS)))
    }

    pub(crate) fn forget(&mut self, shape: &Shape) {
        self.blas.remove(shape);
        self.packed = None;
    }

    pub fn plan_lights(
        &mut self,
        scene: &Scene,
        shaded: &[(usize, f64)],
        shadowed: impl Fn(usize) -> bool,
        planted: Planted,
    ) -> [u32; SLOTS] {
        let mut chosen = [u32::MAX; SLOTS];
        self.slots = 0;
        self.lights = [RayLight::default(); SLOTS];
        self.receipt.kept.clear();
        if !self.on || !scene.shadowing.rays.shadows {
            return chosen;
        }
        for (k, &(i, _)) in shaded.iter().enumerate() {
            let l = &scene.lights[i];
            if !shadowed(k) {
                continue;
            }
            let mask = match self.refusals(scene, l, planted) {
                Ok(mask) => mask,
                Err(kept) => {
                    self.receipt.kept.extend(kept);
                    continue;
                }
            };
            if self.slots as usize == SLOTS {
                self.receipt.kept.push(Kept {
                    light: l.id.clone(),
                    item: String::new(),
                    reason: "past_four_lights",
                });
                continue;
            }
            let slot = self.slots as usize;
            self.lights[slot] = match l.kind {
                LightKind::Sun => {
                    let toward = scene
                        .sun
                        .as_ref()
                        .map_or([-l.dir[0], -l.dir[1], -l.dir[2]], |s| s.toward);
                    RayLight {
                        dir: v4(toward, (l.angle.to_radians() * 0.5).tan()),
                        info: [0, mask, 0, 0],
                        ..Default::default()
                    }
                }
                LightKind::Area => {
                    let a = l.area.expect("an area light's area");
                    RayLight {
                        pos: v4(l.pos, 0.0),
                        dir: v4(l.dir, 0.0),
                        right: v4(a.right, 0.0),
                        up: v4(a.up, 0.0),
                        info: [if a.disk { 4 } else { 3 }, mask, 0, 0],
                    }
                }
                _ => RayLight {
                    pos: v4(l.pos, l.radius),
                    info: [1, mask, 0, 0],
                    ..Default::default()
                },
            };
            chosen[slot] = k as u32;
            self.slots += 1;
        }
        chosen
    }
}

impl Renderer {
    pub(crate) fn traces(&self, device: &Device, scene: &Scene) -> bool {
        allowed(device) && !self.volumes_off && scene.shadowing.rays.asked()
    }

    pub(crate) fn rays_wanted(&mut self, device: &Device, scene: &Scene) -> bool {
        let r = &scene.shadowing.rays;
        let on = self.traces(device, scene);
        if on != self.rays.on {
            self.rays.tlas = None;
        }
        self.rays.on = on;
        self.rays.receipt.on = on;
        if !on {
            self.rays.receipt = Receipt::default();
            self.rays.ao = None;
            return false;
        }
        let ops: BTreeMap<u64, &SolidOp> = (scene.layers.iter())
            .flat_map(|l| &l.solids)
            .filter_map(|s| s.op.as_ref().map(|o| (op::key(o), o)))
            .collect();
        let mut discarding = Vec::new();
        for (key, o) in ops {
            let c = self
                .rays
                .candidates
                .entry(key)
                .or_insert_with(|| candidate(o));
            if let Candidate::Discards(_) = c {
                if discarding.len() < MOST_OPERATORS {
                    discarding.push(key);
                } else {
                    *c = Candidate::Keeps("past_eight_discarding_operators");
                }
            }
        }
        self.rays.discarding = discarding;
        self.rays.tinted =
            r.shadows && (scene.layers.iter().flat_map(|l| &l.solids)).any(crate::colored::colors);
        self.ao.shadows_format = shadows_format(scene);
        true
    }

    pub(crate) fn plan_ray_ao(&mut self, ao: Option<deep_canvas_scene3d::look::Ao>, scene: &Scene) {
        let r = &scene.shadowing.rays;
        self.rays.ao = match ao {
            Some(a) if self.rays.on && r.ao && a.strength > 0.0 => {
                Some((u32::from(r.per_sample[2]), r.ao_length, a.strength))
            }
            _ => None,
        };
        self.plan_lit(scene);
    }

    pub(crate) fn prepare_rays(&mut self, device: &Device, scene: &Scene) {
        self.rays.frame = None;
        if !self.rays.on {
            return;
        }
        let d = &device.device;
        let solids: Vec<&Solid> = scene.traced_solids().collect();
        let mut instances = Vec::with_capacity(solids.len());
        let mut packing = BTreeSet::new();
        self.rays.receipt.left_out.clear();
        self.rays.receipt.instances.clear();
        self.rays.receipt.built.clear();
        self.rays.receipt.default_lobe.clear();
        self.rays.fresh.clear();
        self.rays.deforming.clear();
        self.rays.refits.clear();
        self.rays.lit.records.clear();
        let lit = self.rays.lit.on();
        let mut seen = Vec::new();
        for s in &solids {
            let mask = match self.planted.rays {
                p if p.ignores_mask => 0xff,
                p if p.past_shadow_filter && self.rays.filters(s) => 0,
                _ if s.cast_only => solid_mask(s) & !SEEN,
                _ => solid_mask(s),
            };
            if mask == 0 {
                continue;
            }
            let thinned = self.skins.grooms.traced(&s.shape);
            let Some(mesh) = thinned.or_else(|| self.meshes.peek(&s.shape)) else {
                continue;
            };
            let inv = match finite(&s.model) {
                Some(inv) => inv,
                None if self.planted.rays.keeps_singular => [[0.0; 4]; 3],
                None => {
                    self.rays.receipt.left_out.push(s.id.clone());
                    continue;
                }
            };
            let deforms = crate::skins::strands::deformed(s) || s.sway.is_some();
            let made = self.rays.blas.entry(s.shape).or_insert_with(|| {
                let size = wgpu::BlasTriangleGeometrySizeDescriptor {
                    vertex_format: wgpu::VertexFormat::Float32x3,
                    vertex_count: (mesh.vertices.size() / (FLOATS * 4)) as u32,
                    index_format: Some(wgpu::IndexFormat::Uint32),
                    index_count: Some(mesh.count),
                    flags:
                        wgpu::AccelerationStructureGeometryFlags::NO_DUPLICATE_ANY_HIT_INVOCATION,
                };
                let blas = deep_gpu::alloc::outside(|| {
                    d.create_blas(
                        &wgpu::CreateBlasDescriptor {
                            label: Some("scene3d rays blas"),
                            flags: if deforms {
                                wgpu::AccelerationStructureFlags::PREFER_FAST_BUILD
                            } else {
                                wgpu::AccelerationStructureFlags::PREFER_FAST_TRACE
                            },
                            update_mode: wgpu::AccelerationStructureUpdateMode::Build,
                        },
                        wgpu::BlasGeometrySizeDescriptors::Triangles {
                            descriptors: vec![size.clone()],
                        },
                    )
                });
                (blas, size, Arc::new(AtomicBool::new(false)))
            });
            let built = made.2.load(Ordering::Acquire);
            if !built && !self.rays.fresh.contains(&s.shape) {
                self.rays.fresh.push(s.shape);
            } else if built && deforms && !self.planted.rays.rest_pose {
                self.rays.deforming.insert(s.shape);
            }
            if deforms && self.planted.rays.refit_skins {
                if let Some(skin) = &s.skin {
                    self.rays.refits.push(crate::skins::Row {
                        pass: "refit".into(),
                        item: skin.item.clone(),
                        vertices: s.mesh.as_ref().map_or(0, |m| m.positions.len()) as u32,
                    });
                }
            }
            let mut flags = 0;
            if crate::colored::colors(s) {
                flags |= COLORED;
            }
            if s.material.as_ref().is_some_and(|m| m.double_sided) {
                flags |= TWO_SIDED;
            }
            if s.cut && scene.cutaway.is_some() {
                flags |= CUT;
            }
            let key = s.op.as_ref().map_or(0, op::key);
            let slot = self.rays.discarding.iter().position(|k| *k == key);
            if slot.is_some() {
                flags |= DISCARDS;
            }
            if slot.is_some() || lit {
                packing.insert(s.shape);
            }
            if lit && mask & SEEN != 0 && s.op.as_ref().is_some_and(op::answers_light) {
                self.rays.receipt.default_lobe.push(s.id.clone());
            }
            if lit {
                let op = self.op_at_hit(s);
                if self.covered_at_hit(s, op) {
                    flags |= COVERED;
                }
                seen.push((*s, op));
                let lobe = self.lobe_slot(s).unwrap_or(0);
                (self.rays.lit.records).push(crate::solid_record(s, 0, 0, true, false, lobe));
            }
            let m = &s.model;
            let [inv0, inv1, inv2] = inv.map(|r| r.map(|x| x as f32));
            instances.push(Instance {
                shape: s.shape,
                transform: std::array::from_fn(|i| m[i / 4][i % 4] as f32),
                mask: mask as u8,
                hit: Hit {
                    flags,
                    op: slot.unwrap_or(0) as u32,
                    first_index: 0,
                    first_vertex: 0,
                    transmit: transmit(s),
                    inv0,
                    inv1,
                    inv2,
                    info: [
                        s.op.as_ref().map_or(0.0f32, |o| o.t as f32).to_bits(),
                        s.op.as_ref().map_or(0, |o| {
                            deep_canvas_effects::surface::item_seed(o.doc_seed, &s.id)
                        }),
                        0,
                        0,
                    ],
                },
            });
            self.rays.receipt.instances.push(s.id.clone());
        }
        self.pack_rays(device, &packing);
        if let Some(p) = &self.rays.packed {
            for i in &mut instances {
                if let Some(&(v, x)) = p.at.get(&i.shape) {
                    i.hit.first_vertex = v;
                    i.hit.first_index = x;
                }
            }
        }
        let built: Vec<Shape> = self
            .rays
            .fresh
            .iter()
            .chain(&self.rays.deforming)
            .copied()
            .collect();
        self.rays.receipt.built = built.iter().map(|s| format!("{s:?}")).collect();
        let count = instances.len().max(1) as u32;
        if self.rays.tlas.as_ref().is_none_or(|(n, ..)| *n < count) {
            let tlas = deep_gpu::alloc::outside(|| {
                d.create_tlas(&wgpu::CreateTlasDescriptor {
                    label: Some("scene3d rays tlas"),
                    max_instances: count.next_power_of_two(),
                    flags: wgpu::AccelerationStructureFlags::PREFER_FAST_BUILD,
                    update_mode: wgpu::AccelerationStructureUpdateMode::Build,
                })
            });
            let built = Arc::new(AtomicBool::new(false));
            self.rays.tlas = Some((count.next_power_of_two(), tlas, built));
        }
        let rows: Vec<Hit> = instances.iter().map(|i| i.hit).collect();
        let bytes = (rows.len().max(1) * std::mem::size_of::<Hit>()) as u64;
        if self.rays.hits.as_ref().is_none_or(|(n, _)| *n < bytes) {
            let buffer = deep_gpu::alloc::outside(|| {
                d.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("scene3d rays hits"),
                    size: bytes.next_power_of_two(),
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            });
            self.rays.hits = Some((bytes.next_power_of_two(), buffer));
        }
        if let Some((_, b)) = &self.rays.hits {
            deep_gpu::alloc::outside(|| {
                device.queue.write_buffer(b, 0, bytemuck::cast_slice(&rows))
            });
        }
        self.rays.instances = instances;
        self.compile_rays(device);
        if device.timestamps.period_ns.is_some() && self.rays.marks.is_none() {
            self.rays.marks = Some(marks::Marks::new(&device.device));
        }
        let hits = self.hit_rows(&seen, 0);
        self.prepare_lit(device, hits);
        self.rays.frame = (self.ao.ray_views())
            .and_then(|(depth, normal, _, _)| self.rays_frame(device, depth, normal));
    }

    fn traced_mesh(&self, shape: &Shape) -> Option<&crate::mesh::Mesh> {
        (self.skins.grooms.traced(shape)).or_else(|| self.meshes.peek(shape))
    }

    fn pack_rays(&mut self, device: &Device, shapes: &BTreeSet<Shape>) {
        let same = self
            .rays
            .packed
            .as_ref()
            .is_some_and(|p| p.at.keys().eq(shapes.iter()));
        if same {
            return;
        }
        let mut at = BTreeMap::new();
        let (mut v, mut x) = (0u64, 0u64);
        for shape in shapes {
            let Some(mesh) = self.traced_mesh(shape) else {
                continue;
            };
            at.insert(*shape, (v as u32, x as u32));
            v += mesh.vertices.size() / (FLOATS * 4);
            x += u64::from(mesh.count);
        }
        let d = &device.device;
        let buffer = |label, size: u64| {
            deep_gpu::alloc::outside(|| {
                d.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(label),
                    size: size.max(16),
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
        };
        self.rays.packed = Some(Packed {
            verts: buffer("scene3d rays vertices", v * FLOATS * 4),
            tris: buffer("scene3d rays indices", x * 4),
            at,
            copied: Arc::new(AtomicBool::new(false)),
        });
    }

    fn compile_rays(&mut self, device: &Device) {
        let shadows = self.ao.shadows_format;
        let keys = (self.rays.discarding.clone(), self.rays.tinted, shadows);
        if self.rays.built.as_ref().is_some_and(|(k, _)| *k == keys) {
            return;
        }
        let discarding: Vec<(usize, String)> = (keys.0.iter().enumerate())
            .filter_map(|(slot, k)| match self.rays.candidates.get(k) {
                Some(Candidate::Discards(text)) => Some((slot, discards(text, slot))),
                _ => None,
            })
            .collect();
        let d = &device.device;
        let float = wgpu::TextureSampleType::Float { filterable: false };
        let fragment = wgpu::ShaderStages::FRAGMENT;
        let storage = |binding| {
            crate::buffer_entry(
                binding,
                fragment,
                wgpu::BufferBindingType::Storage { read_only: true },
            )
        };
        let tex = |binding, sample_type| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: fragment,
            ty: wgpu::BindingType::Texture {
                sample_type,
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(PASS),
            entries: &[
                tex(0, wgpu::TextureSampleType::Depth),
                tex(1, float),
                crate::buffer_entry(2, fragment, wgpu::BufferBindingType::Uniform),
                wgpu::BindGroupLayoutEntry {
                    binding: 3,
                    visibility: fragment,
                    ty: wgpu::BindingType::AccelerationStructure {
                        vertex_return: false,
                    },
                    count: None,
                },
                storage(4),
                storage(5),
                storage(6),
                storage(7),
                storage(8),
            ],
        });
        let ops_layout = (!discarding.is_empty()).then(|| {
            let entries: Vec<_> = (0..keys.0.len() as u32)
                .map(|b| crate::buffer_entry(b, fragment, wgpu::BufferBindingType::Uniform))
                .collect();
            d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("scene3d rays operators"),
                entries: &entries,
            })
        });
        let groups: Vec<Option<&wgpu::BindGroupLayout>> = [Some(&layout)]
            .into_iter()
            .chain(ops_layout.as_ref().map(Some))
            .collect();
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(PASS),
            bind_group_layouts: &groups,
            immediate_size: 0,
        });
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(PASS),
            source: wgpu::ShaderSource::Wgsl(
                shader(&discarding, self.planted.rays.ao_from_surface).into(),
            ),
        });
        let targets = [
            target(crate::ao::VISIBILITY, Some(MULTIPLY)),
            target(shadows, None),
            target(TINTS, None),
        ];
        let writes = match keys.1 {
            true => ("rays_tinted_fs", &targets[..]),
            false => ("rays_fs", &targets[..2]),
        };
        let pipeline = pipeline(
            d,
            PASS,
            Some(&pipeline_layout),
            &module,
            ("rays_vs", &[]),
            Some(writes),
            None,
        );
        self.compiled += 1;
        self.names.push(PASS);
        self.rays.built = Some((
            keys,
            Built {
                pipeline,
                layout,
                ops_layout,
            },
        ));
    }

    pub(crate) fn write_rays(
        &mut self,
        device: &Device,
        scene: &Scene,
        clip: &[f64; 16],
        size: [u32; 2],
    ) {
        if !self.rays.on {
            return;
        }
        let r = &scene.shadowing.rays;
        let cam = &scene.camera;
        let eye = if cam.perspective {
            v4(cam.eye, 1.0)
        } else {
            v4([-cam.forward[0], -cam.forward[1], -cam.forward[2]], 0.0)
        };
        let (ao_rays, length, strength) = self.rays.ao.unwrap_or((0, 0.0, 0.0));
        let seed = if self.planted.rays.seed_from_frames {
            FRAMES_DRAWN.fetch_add(1, Ordering::Relaxed) + 1
        } else {
            0
        };
        let mut u = Uniform {
            inv: {
                let inv = crate::ao::invert(clip);
                std::array::from_fn(|c| std::array::from_fn(|k| inv[c * 4 + k] as f32))
            },
            eye,
            size: [
                size[0] as f32,
                size[1] as f32,
                length as f32,
                strength as f32,
            ],
            counts: [
                scene.sample.wrapping_add(seed),
                if r.shadows {
                    u32::from(r.per_sample[0])
                } else {
                    0
                },
                ao_rays,
                self.rays.slots,
            ],
            planted: [
                u32::from(self.planted.rays.ignores_discard),
                match self.planted.rays {
                    p if p.applies_twice => APPLIED_TWICE,
                    p if p.colored_opaque => HELD_AS_OPAQUE,
                    p if p.first_colored => FIRST_COLOR_ONLY,
                    _ => 0,
                },
                u32::from(self.planted.rays.to_centre),
                u32::from(self.planted.rays.unbounded_ao),
            ],
            cut: [[0.0; 4]; 4],
            cut_info: [0; 4],
            tree: [
                self.rays.tree_nodes.len() as u32,
                self.rays.tree_lights.len() as u32,
                self.tree_seed(),
                u32::from(self.planted.rays.uniform_pick),
            ],
            lights: self.rays.lights,
        };
        if let Some(c) = &scene.cutaway {
            for (k, (n, o)) in c.planes.iter().enumerate().take(4) {
                u.cut[k] = v4(*n, *o);
            }
            u.cut_info = [
                c.planes.len() as u32,
                u32::from(c.intersect),
                u32::from(c.shadows_whole),
                0,
            ];
        }
        let buffer = self.rays.uniform.get_or_insert_with(|| {
            deep_gpu::alloc::outside(|| {
                device.device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(PASS),
                    size: std::mem::size_of::<Uniform>() as u64,
                    usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
        });
        deep_gpu::alloc::outside(|| device.queue.write_buffer(buffer, 0, bytemuck::bytes_of(&u)));
        self.tree_buffer(device);
        if let (Some(nodes), false) = (&self.rays.nodes, self.rays.tree_nodes.is_empty()) {
            let bytes = bytemuck::cast_slice(&self.rays.tree_nodes);
            deep_gpu::alloc::outside(|| device.queue.write_buffer(nodes, 0, bytes));
        }
    }

    fn tree_seed(&mut self) -> u32 {
        let frame = (self.rays.tree_lights.iter())
            .flat_map(|(_, r)| bytemuck::cast::<crate::fill::Record, [u32; 28]>(*r))
            .fold(0u32, |h, w| (h ^ w).wrapping_mul(0x0100_0193));
        let [now, before] = self.rays.seeded.unwrap_or([frame; 2]);
        let before = if now == frame { before } else { now };
        self.rays.seeded = Some([frame, before]);
        if self.planted.rays.previous_frame {
            before
        } else {
            frame
        }
    }

    fn tree_buffer(&mut self, device: &Device) {
        if self.rays.nodes.is_none() {
            let size = (2 * crate::tree::ROWS * std::mem::size_of::<crate::tree::Node>()) as u64;
            self.rays.nodes = Some(deep_gpu::alloc::outside(|| {
                device.device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("scene3d rays tree"),
                    size,
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            }));
        }
    }

    pub(crate) fn rays_frame(
        &self,
        device: &Device,
        depth: &wgpu::TextureView,
        normal: &wgpu::TextureView,
    ) -> Option<Frame> {
        let r = &self.rays;
        let (
            Some((_, built)),
            Some((_, tlas, whole)),
            Some((_, hits)),
            Some(uniform),
            Some(packed),
        ) = (&r.built, &r.tlas, &r.hits, &r.uniform, &r.packed)
        else {
            return None;
        };
        let nodes = r.nodes.as_ref()?;
        let grid = &self.cluster_buffer;
        let records = if grid.size() >= crate::fill::LISTS_AT {
            wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                buffer: grid,
                offset: crate::fill::LIGHTS_AT,
                size: wgpu::BufferSize::new(crate::fill::LISTS_AT - crate::fill::LIGHTS_AT),
            })
        } else {
            nodes.as_entire_binding()
        };
        let d = &device.device;
        let mut tlas = tlas.clone();
        for (k, i) in r.instances.iter().enumerate() {
            let (blas, ..) = &r.blas[&i.shape];
            tlas[k] = Some(wgpu::TlasInstance::new(blas, i.transform, k as u32, i.mask));
        }
        for k in r.instances.len()..tlas.get().len() {
            tlas[k] = None;
        }
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &built.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(depth),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(normal),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: tlas.as_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: hits.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 5,
                    resource: packed.verts.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 6,
                    resource: packed.tris.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 7,
                    resource: records,
                },
                wgpu::BindGroupEntry {
                    binding: 8,
                    resource: nodes.as_entire_binding(),
                },
            ],
        });
        let ops = built.ops_layout.as_ref().map(|layout| {
            let buffers: Vec<wgpu::Buffer> = (r.discarding.iter())
                .map(|k| match self.materials.get(k) {
                    Some(Ok(m)) => m.buffer.clone(),
                    _ => r.uniform.clone().expect("the rays uniform"),
                })
                .collect();
            let entries: Vec<wgpu::BindGroupEntry> = (buffers.iter().enumerate())
                .map(|(b, buffer)| wgpu::BindGroupEntry {
                    binding: b as u32,
                    resource: buffer.as_entire_binding(),
                })
                .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d rays operators"),
                layout,
                entries: &entries,
            })
        });
        let built_now: Vec<Shape> = r.fresh.iter().chain(&r.deforming).copied().collect();
        let blas: Vec<Build> = (built_now.iter())
            .filter_map(|s| {
                let (b, size, done) = r.blas.get(s)?;
                let mesh = self.traced_mesh(s)?;
                Some((
                    b.clone(),
                    size.clone(),
                    mesh.vertices.clone(),
                    mesh.indices.clone(),
                    done.clone(),
                ))
            })
            .collect();
        let copies: Vec<(wgpu::Buffer, wgpu::Buffer, u32, u32, u64, u64)> =
            if packed.copied.load(Ordering::Acquire) {
                Vec::new()
            } else {
                (packed.at.iter())
                    .filter_map(|(s, &(v, x))| {
                        let mesh = self.traced_mesh(s)?;
                        Some((
                            mesh.vertices.clone(),
                            mesh.indices.clone(),
                            v,
                            x,
                            mesh.vertices.size(),
                            u64::from(mesh.count) * 4,
                        ))
                    })
                    .collect()
            };
        let lit = self.lit_frame(
            device,
            [
                wgpu::BindingResource::TextureView(depth),
                wgpu::BindingResource::TextureView(normal),
                uniform.as_entire_binding(),
                tlas.as_binding(),
                hits.as_entire_binding(),
                packed.verts.as_entire_binding(),
                packed.tris.as_entire_binding(),
            ],
        );
        Some(Frame {
            traces_ao: r.ao.is_some(),
            marks: (r.marks.as_ref()).map(|m| m.around(d, &tlas, whole.load(Ordering::Acquire))),
            untimed_build: self.planted.rays.untimed_build,
            pipeline: built.pipeline.clone(),
            group,
            lit,
            lights: None,
            ops,
            tlas,
            whole: whole.clone(),
            blas,
            copies,
            verts: packed.verts.clone(),
            tris: packed.tris.clone(),
            copied: packed.copied.clone(),
        })
    }
}

type Build = (
    wgpu::Blas,
    wgpu::BlasTriangleGeometrySizeDescriptor,
    wgpu::Buffer,
    wgpu::Buffer,
    Arc<AtomicBool>,
);

#[derive(Clone)]
pub struct Frame {
    traces_ao: bool,
    marks: Option<marks::Around>,
    untimed_build: bool,
    pipeline: wgpu::RenderPipeline,
    group: wgpu::BindGroup,
    lit: Option<light::Frame>,
    lights: Option<wgpu::BindGroup>,
    ops: Option<wgpu::BindGroup>,
    tlas: wgpu::Tlas,
    whole: Arc<AtomicBool>,
    blas: Vec<Build>,
    copies: Vec<(wgpu::Buffer, wgpu::Buffer, u32, u32, u64, u64)>,
    verts: wgpu::Buffer,
    tris: wgpu::Buffer,
    copied: Arc<AtomicBool>,
}

impl Frame {
    pub fn traces_ao(&self) -> bool {
        self.traces_ao
    }

    pub(crate) fn lit_by(mut self, lights: &wgpu::BindGroup) -> Frame {
        self.lights = Some(lights.clone());
        self
    }

    pub(crate) fn lit_pass(&self) -> Option<(&light::Frame, &wgpu::BindGroup)> {
        self.lit.as_ref().zip(self.lights.as_ref())
    }

    pub(crate) fn record(
        &self,
        clock: &mut dyn crate::Clock,
        encoder: &mut wgpu::CommandEncoder,
        targets: [Option<&wgpu::TextureView>; 3],
        keep: bool,
    ) {
        for (vertices, indices, v, x, vb, ib) in &self.copies {
            encoder.copy_buffer_to_buffer(
                vertices,
                0,
                &self.verts,
                u64::from(*v) * FLOATS * 4,
                *vb,
            );
            encoder.copy_buffer_to_buffer(indices, 0, &self.tris, u64::from(*x) * 4, *ib);
        }
        self.copied.store(true, Ordering::Release);
        let entries: Vec<wgpu::BlasBuildEntry> = (self.blas.iter())
            .map(|(blas, size, vertices, indices, _)| wgpu::BlasBuildEntry {
                blas,
                geometry: wgpu::BlasGeometries::TriangleGeometries(vec![
                    wgpu::BlasTriangleGeometry {
                        size,
                        vertex_buffer: vertices,
                        first_vertex: 0,
                        vertex_stride: FLOATS * 4,
                        index_buffer: Some(indices),
                        first_index: Some(0),
                        transform_buffer: None,
                        transform_buffer_offset: None,
                    },
                ]),
            })
            .collect();
        let mut untimed = None::<crate::Profiler>;
        let builds: &mut dyn crate::Clock = match self.untimed_build {
            true => &mut untimed,
            false => &mut *clock,
        };
        builds.timed(BUILD_PASS, encoder, &mut |encoder, stamps| {
            let build = |encoder: &mut wgpu::CommandEncoder| {
                encoder.build_acceleration_structures(&entries, [&self.tlas]);
            };
            match &self.marks {
                Some(marks) => marks.time(encoder, stamps.as_ref(), build),
                None => build(encoder),
            }
        });
        self.whole.store(true, Ordering::Release);
        for (.., done) in &self.blas {
            done.store(true, Ordering::Release);
        }
        let attachments: Vec<_> = (targets.into_iter().flatten().enumerate())
            .map(|(k, view)| {
                let clear = [
                    wgpu::Color::WHITE,
                    wgpu::Color::WHITE,
                    wgpu::Color::TRANSPARENT,
                ][k];
                Some(wgpu::RenderPassColorAttachment {
                    view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: if keep && k == 0 {
                            wgpu::LoadOp::Load
                        } else {
                            wgpu::LoadOp::Clear(clear)
                        },
                        store: wgpu::StoreOp::Store,
                    },
                })
            })
            .collect();
        clock.timed(PASS, encoder, &mut |encoder, timestamp_writes| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(PASS),
                color_attachments: &attachments,
                timestamp_writes,
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.group, &[]);
            if let Some(ops) = &self.ops {
                pass.set_bind_group(1, ops, &[]);
            }
            pass.draw(0..3, 0..1);
        });
    }
}

pub(crate) fn traced_target(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    size: [u32; 2],
    format: wgpu::TextureFormat,
) -> wgpu::TextureView {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
    texture2d(d, label, size, format, usage).counted_view(&Default::default())
}
