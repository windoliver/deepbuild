use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::geom::{encloses, Mesh};
use deep_canvas_scene3d::light::{AlphaMode, Layer, LightKind, Material};
use deep_canvas_scene3d::scene::{Scene, Shape, Solid};
use deep_gpu::counted::Wgpu;
use deep_gpu::device::Device;
use deep_gpu::seam::Clock;
use deep_gpu::submission::Submissions;

use crate::aov::Aov;
use crate::env_frame::Shown;
use crate::hits::{self, Hits, Store};
use crate::Renderer;

mod media;
mod probe;
pub mod tiles;
mod uses;
#[cfg(test)]
pub(crate) use probe::probe_shader;
pub use probe::{lobe_draws, lobe_values, probe_material, sampler_values, LOBE_NAMES};
use tiles::{area, grid, Accumulators, Cell};
pub(crate) use uses::Uses;

pub const PASS: &str = "scene3d.path";
const FLOATS: u64 = crate::mesh::FLOATS as u64;
const SEEN: u32 = 0x80;
const CASTS: u32 = 1;
const EVERY_LIGHT: u32 = 0x7f;
const SETS: u32 = 6;
const SKY_FLOATS: u64 = 4129;
const RAYS_PER_BATCH: u64 = 1 << 24;
const SAMPLES_AS_LIVE: u32 = 32;
const M_UNLIT: u32 = 1;
const M_HAIR: u32 = 2;
const M_BLEND: u32 = 4;
const I_LIT_THROUGH: u32 = 1;
const I_BODY: u32 = 2;
const I_PASS: u32 = 4;
const I_CLEAR: u32 = 8;
const I_COLORED: u32 = 16;
const I_TWO_SIDED: u32 = 32;
const I_COVERED: u32 = 64;
const I_SHEET: u32 = 128;
const I_LEFT_OUT: u32 = 256;
const TIE_SHIFT: u32 = 9;
const FROM_NEIGHBOR: u32 = 0x8_0000;
const EVERY_SUN_FROM_THE_FIRST: u32 = 0x80_0000;
const SHEET_FOR_SOLID: u32 = 0x100_0000;
const SKY_SHOWS_AMBIENT: u32 = 0x8000_0000;
const SOURCES: [&str; 21] = [
    include_str!("path_sobol.wgsl"),
    include_str!("path_bsdf.wgsl"),
    include_str!("brush.wgsl"),
    include_str!("path_brush.wgsl"),
    include_str!("path_sheet.wgsl"),
    include_str!("path_brushed_glass.wgsl"),
    include_str!("path_pattern.wgsl"),
    include_str!("pattern.wgsl"),
    include_str!("path_fiber.wgsl"),
    include_str!("sheen.wgsl"),
    include_str!("slabs.wgsl"),
    include_str!("path_slabs.wgsl"),
    include_str!("thin_film.wgsl"),
    include_str!("sky.wgsl"),
    include_str!("around.wgsl"),
    include_str!("path_background.wgsl"),
    include_str!("path.wgsl"),
    include_str!("path_ids.wgsl"),
    include_str!("path_aov.wgsl"),
    include_str!("path_media.wgsl"),
    include_str!("path_walk.wgsl"),
];
const PLAIN: &str = include_str!("path_plain.wgsl");
const AT_HITS: &str = concat!(include_str!("op_slabs.wgsl"), include_str!("path_hit.wgsl"));
const RESOLVE: &str = include_str!("path_resolve.wgsl");

const LEAVES_OUT_MASKS_EVERY_PATH: u32 = 4096;
pub const PLANTED: [(&str, u32); 32] = [
    ("path_cut_short", 1),
    ("roulette_without_reweight", 2),
    ("final_camera_off_2deg", 4),
    ("batch_partials_summed", 8),
    ("specular_without_ms_compensation", 16),
    ("thin_film_outside_refraction", 32),
    ("one_ior_for_every_channel", 64),
    ("receivers_on_light_samples_only", 128),
    ("denoise_albedo_one_at_delta_hit", 256),
    ("sampler_hash_per_sample", 512),
    ("specular_pdf_without_jacobian", 1024),
    ("fiber_draws_uniform_sphere", 2048),
    ("leaves_out_masks_every_path", LEAVES_OUT_MASKS_EVERY_PATH),
    ("seed_from_tile_pixel", 0x800_0000),
    ("final_light_1ev_bright", 8192),
    ("majorant_half_height", media::HALF_HEIGHT),
    ("medium_removed", media::REMOVED),
    (crate::targets::PLANTED[3], 0x10_0000),
    (crate::targets::PLANTED[4], 0x20_0000),
    ("final_reads_level_0", 0x4000),
    ("final_derivatives_zero", 0x8000),
    ("final_view_from_camera", 0x1_0000),
    ("final_drops_shadow_filter", 0x2_0000),
    ("footprint_restarts_at_mirror", 0x4_0000),
    ("footprint_from_neighbor_pixel", FROM_NEIGHBOR),
    (
        "final_glass_ignores_base_color",
        uses::GLASS_IGNORES_BASE_COLOR,
    ),
    ("final_without_pattern", uses::WITHOUT_PATTERN),
    ("final_round_highlight", uses::ROUND_HIGHLIGHT),
    (
        "final_lights_every_sun_from_the_first",
        EVERY_SUN_FROM_THE_FIRST,
    ),
    ("final_takes_sheet_for_solid", SHEET_FOR_SOLID),
    ("final_lowers_its_own_graph", hits::ITS_OWN_GRAPH),
    ("final_sky_shows_ambient", SKY_SHOWS_AMBIENT),
];

pub fn planted_bits(name: &str) -> u32 {
    PLANTED
        .iter()
        .filter(|(n, _)| *n == name)
        .map(|(_, b)| *b)
        .sum()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Final {
    pub samples: u32,
    pub bounces: u32,
    pub roulette_after: u32,
    pub seed: u64,
    pub frame: u32,
    pub planted: u32,
    pub batch: u32,
    pub tile: [u32; 2],
    pub clock: Option<Clock>,
    pub aov: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    Blocked(String),
    Submission(String),
    Medium {
        code: &'static str,
        item: String,
        cell: [u32; 3],
    },
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Traced {
    pub samples: u32,
    pub batches: u32,
    pub size: [u32; 2],
    pub ms: f64,
    pub longest_submission_ms: f64,
    pub peak_bytes: Option<u64>,
    pub color: Vec<[f32; 4]>,
    pub albedo: Vec<[f32; 3]>,
    pub normal: Vec<[f32; 3]>,
    pub hits: Vec<f32>,
    pub ids: Vec<u32>,
    pub aov: Option<Aov>,
    pub as_live: Option<AsLive>,
    pub ground: [f32; 3],
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct AsLive {
    pub color: Vec<[f32; 4]>,
    pub ms: f64,
}

pub fn shown_sky(scene: &Scene) -> Option<&str> {
    let sky = scene.sky.as_ref().filter(|s| s.atmosphere.is_none())?;
    crate::left_out::shows_sky(scene).then_some(sky.id.as_str())
}

pub type Shutter = Vec<BTreeMap<String, [[f64; 4]; 3]>>;

pub fn models(scene: &Scene) -> BTreeMap<String, [[f64; 4]; 3]> {
    let mut out = BTreeMap::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        out.entry(s.id.clone()).or_insert(s.model);
    }
    out
}

pub type Finish =
    std::sync::Arc<dyn Fn(&Final, &Traced) -> Result<Vec<[f32; 4]>, String> + Send + Sync>;

deep_gpu::paired! { path_mat: "path.wgsl", Mat;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
pub struct Mat {
    pub base: [f32; 4],
    pub surf: [f32; 4],
    pub spec: [f32; 4],
    pub coat: [f32; 4],
    pub sheen: [f32; 4],
    pub atten: [f32; 4],
    pub film: [f32; 4],
    pub sss: [f32; 4],
    pub sss_r: [f32; 4],
    pub emit: [f32; 4],
    pub hair: [f32; 4],
    pub hair2: [f32; 4],
    pub info: [u32; 4],
    pub slabs: [[f32; 4]; 8],
}
}

deep_gpu::paired! { path_inst: "path.wgsl", Inst;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct Inst {
    first_index: u32,
    first_vertex: u32,
    mat: u32,
    flags: u32,
    receivers: u32,
    item: u32,
    seed: u32,
    slot: u32,
}
}

deep_gpu::paired! { path_light: "path.wgsl", PLight;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct PLight {
    pos: [f32; 4],
    dir: [f32; 4],
    color: [f32; 4],
    right: [f32; 4],
    up: [f32; 4],
    info: [u32; 4],
    pick: [f32; 4],
}
}

deep_gpu::paired! { path_params: "path.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct Params {
    inv: [[f32; 4]; 4],
    view: [[f32; 4]; 4],
    eye: [f32; 4],
    forward: [f32; 4],
    right: [f32; 4],
    up: [f32; 4],
    size: [u32; 4],
    seed: [u32; 4],
    path: [u32; 4],
    env: [f32; 4],
    sky_top: [f32; 4],
    sky_low: [f32; 4],
    pick: [f32; 4],
    media: [f32; 4],
    ground: [f32; 4],
    tile: [u32; 4],
    shown_top: [f32; 4],
    shown_low: [f32; 4],
    shown_moon: [f32; 4],
    shown_sun: [f32; 4],
    shown_sun_color: [f32; 4],
    shown_from: [f32; 4],
    shown_on: [f32; 4],
}
}

struct Placed {
    shape: Shape,
    transform: [f32; 12],
    mask: u8,
    inst: Inst,
}

impl Placed {
    fn structure(&self) -> (Shape, bool) {
        (
            self.shape,
            self.inst.flags & (I_PASS | I_LIT_THROUGH | I_LEFT_OUT) == 0 && self.inst.slot == 0,
        )
    }
}

struct Plan {
    placed: Vec<Placed>,
    mats: Vec<Mat>,
    lights: Vec<PLight>,
    media: media::Media,
    params: Params,
    asked: Final,
    hits: Option<Hits>,
    uses: Uses,
}

struct Built {
    program: u64,
    uses: Uses,
    layout: wgpu::BindGroupLayout,
    module: wgpu::ShaderModule,
    pipeline_layout: wgpu::PipelineLayout,
    path: wgpu::ComputePipeline,
    cells: wgpu::ComputePipeline,
    cdf: wgpu::ComputePipeline,
    ids: wgpu::ComputePipeline,
    resolve: wgpu::RenderPipeline,
    resolve_format: wgpu::TextureFormat,
}

impl Built {
    fn aov(&self, d: &Wgpu) -> wgpu::ComputePipeline {
        compute(d, &self.pipeline_layout, &self.module, "aov_cs")
    }
}

fn compute(
    d: &Wgpu,
    layout: &wgpu::PipelineLayout,
    module: &wgpu::ShaderModule,
    entry: &str,
) -> wgpu::ComputePipeline {
    d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(PASS),
        layout: Some(layout),
        module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    })
}

#[derive(Default)]
pub struct Paths {
    pub asked: Option<Final>,
    pub traced: Option<Traced>,
    pub light: Option<Vec<[f32; 4]>>,
    pub finish: Option<Finish>,
    pub failed: Option<Failure>,
    pub shutter: Shutter,
    blas: BTreeMap<(Shape, bool), (wgpu::Blas, wgpu::BlasTriangleGeometrySizeDescriptor, bool)>,
    enclosing: BTreeMap<Vec<Shape>, bool>,
    built: Vec<Built>,
    hits: Store,
    plan: Option<Plan>,
    pub(crate) size: [u32; 2],
    pub(crate) shown: Shown,
}

impl Paths {
    pub(crate) fn asks_aov(&self) -> bool {
        self.asked.is_some_and(|a| a.aov)
    }

    fn encloses(&mut self, s: &Solid, item: &[&Solid]) -> bool {
        let shapes = std::iter::once(&s).chain(item).map(|s| s.shape);
        *self.enclosing.entry(shapes.collect()).or_insert_with(|| {
            let pieces: Vec<&Mesh> = item.iter().filter_map(|s| s.mesh.as_deref()).collect();
            s.mesh.as_deref().is_none_or(|m| encloses(m, &pieces))
        })
    }
}

pub(crate) fn v4(v: [f64; 3], w: f64) -> [f32; 4] {
    [v[0] as f32, v[1] as f32, v[2] as f32, w as f32]
}

fn lum(c: [f64; 3]) -> f64 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

fn srgb(c: u8) -> f32 {
    let c = f32::from(c) / 255.0;
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn scale_of(m: &[[f64; 4]; 3]) -> f64 {
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    det.abs().cbrt().max(1e-9)
}

pub fn mat_of(s: &Solid) -> Mat {
    material_row(s.color, s.emission, s.alpha, s.material.as_deref())
}

fn material_row(color: [u8; 3], emission: [f64; 3], alpha: f64, mat: Option<&Material>) -> Mat {
    let mut m = Mat {
        base: [srgb(color[0]), srgb(color[1]), srgb(color[2]), 1.0],
        surf: [0.0, 1.0, 0.0, 0.0],
        spec: [1.0, 1.0, 1.0, 0.0],
        coat: [0.0, 0.0, 0.0, 1.5],
        sss: [-1.0, 0.0, 0.0, 0.0],
        emit: v4(emission, 0.0),
        ..Mat::default()
    };
    let Some(mat) = mat else {
        return m;
    };
    let l = &mat.lobes;
    let see_through = matches!(mat.alpha_mode, AlphaMode::Blend | AlphaMode::Mask);
    m.base = [
        mat.base[0] as f32,
        mat.base[1] as f32,
        mat.base[2] as f32,
        if see_through {
            alpha.clamp(0.0, 1.0) as f32
        } else {
            1.0
        },
    ];
    m.surf = [
        mat.metallic as f32,
        mat.roughness as f32,
        mat.specular_level as f32,
        l.diffuse_roughness as f32,
    ];
    m.spec = v4(mat.specular_color, mat.coat);
    m.coat = [
        mat.coat_roughness as f32,
        l.sheen_roughness as f32,
        l.transmission as f32,
        if l.ior > 0.0 { l.ior as f32 } else { 1.5 },
    ];
    m.sheen = v4(l.sheen, l.dispersion);
    m.atten = v4(l.attenuation, l.iridescence);
    m.film = [
        l.film_ior as f32,
        l.film_nm as f32,
        l.subsurface as f32,
        l.anisotropy as f32,
    ];
    m.sss = v4(
        l.subsurface_color.unwrap_or([-1.0, 0.0, 0.0]),
        l.anisotropy_rotation,
    );
    m.sss_r = v4(l.subsurface_radius, 0.0);
    let mut flags = 0;
    if mat.unlit {
        flags |= M_UNLIT;
    }
    if mat.alpha_mode == AlphaMode::Blend {
        flags |= M_BLEND;
    }
    if let Some(h) = &l.hair {
        flags |= M_HAIR;
        let e = crate::lobe_table::hair_entry(h);
        m.hair = e.v[0];
        m.hair2 = e.v[1];
        m.sss_r = e.v[2];
    }
    if let Some(s) = &l.slabs {
        let spread = crate::lobe_table::flake_spread(l);
        let lowest = s.bottom_up()[0];
        let flakes = lowest.layer == Layer::Flake;
        m.slabs = crate::lobe_table::slab_entry(s, spread).v;
        m.hair = [
            if flakes { spread as f32 } else { 0.0 },
            lowest.roughness as f32,
            0.0,
            0.0,
        ];
    }
    m.info = [
        flags,
        l.slabs.map_or(0, |s| s.bottom_up().len() as u32),
        mat.pattern | (mat.pattern_seed & 0xffff) << 16,
        (mat.pattern_scale as f32).to_bits(),
    ];
    m
}

fn solid_mask(s: &Solid) -> u32 {
    let mut mask = if s.cast_only { 0 } else { SEEN };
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

fn caster_mask(bit: u32) -> u32 {
    if bit == 0 {
        return CASTS;
    }
    let k = bit.trailing_zeros();
    if k < SETS {
        1 << (k + 1)
    } else {
        CASTS
    }
}

fn seed_of(id: &str) -> u32 {
    let mut h = 0x811c_9dc5u32;
    for b in id.bytes() {
        h = (h ^ u32::from(b)).wrapping_mul(0x0100_0193);
    }
    h
}

fn bounds(scene: &Scene) -> f64 {
    let solids = || scene.layers.iter().flat_map(|l| &l.solids);
    let n = solids().count().max(1) as f64;
    let mut c = [0.0; 3];
    for s in solids() {
        for (k, c) in c.iter_mut().enumerate() {
            *c += s.model[k][3] / n;
        }
    }
    solids()
        .map(|s| {
            let d: f64 = (0..3).map(|k| (s.model[k][3] - c[k]).powi(2)).sum();
            d.sqrt() + scale_of(&s.model) * 2.0
        })
        .fold(1.0, f64::max)
}

fn light_rows(scene: &Scene, sky_power: f64, planted: u32) -> (Vec<PLight>, f32) {
    let radius = bounds(scene);
    let area = std::f64::consts::PI * radius * radius;
    let mut rows = Vec::new();
    let mut power = Vec::new();
    for l in &scene.lights {
        let e = l.color.map(|c| c * l.intensity);
        let range = if l.range.is_finite() { l.range } else { 0.0 };
        let info = [l.receiver_bit, caster_mask(l.caster_bit), 0, 0];
        let (row, p) = match l.kind {
            LightKind::Sun => {
                let first =
                    (scene.sun.as_ref()).filter(|_| planted & EVERY_SUN_FROM_THE_FIRST != 0);
                (
                    PLight {
                        pos: [0.0; 4],
                        dir: v4(first.map_or(l.dir.map(|x| -x), |s| s.toward), 0.0),
                        color: v4(e, (l.angle.to_radians() * 0.5).tan()),
                        info,
                        ..PLight::default()
                    },
                    lum(e) * area,
                )
            }
            LightKind::Area => {
                let a = l.area.unwrap_or(deep_canvas_scene3d::light::Area {
                    right: l.axes[0],
                    up: l.axes[1],
                    disk: false,
                });
                (
                    PLight {
                        pos: v4(l.pos, if a.disk { 4.0 } else { 3.0 }),
                        dir: v4(l.dir, range),
                        color: v4(e, 0.0),
                        right: v4(a.right, 0.0),
                        up: v4(a.up, 0.0),
                        info,
                        pick: [0.0; 4],
                    },
                    lum(e) * 4.0 * std::f64::consts::PI,
                )
            }
            kind => {
                let spot = kind == LightKind::Spot;
                let share = if spot { (1.0 - l.cone[0]) * 0.5 } else { 1.0 };
                (
                    PLight {
                        pos: v4(l.pos, if spot { 2.0 } else { 1.0 }),
                        dir: v4(l.dir, range),
                        color: v4(e, l.radius),
                        right: [0.0, 0.0, 0.0, l.cone[0] as f32],
                        up: [0.0, 0.0, 0.0, l.cone[1] as f32],
                        info,
                        pick: [0.0; 4],
                    },
                    lum(e) * 4.0 * std::f64::consts::PI * share.max(1e-3),
                )
            }
        };
        rows.push(row);
        power.push(p.max(1e-9));
    }
    let lights: f64 = power.iter().sum();
    let sky = sky_power * area * std::f64::consts::PI;
    let total = lights + sky;
    let sky_share = if rows.is_empty() {
        if sky > 0.0 {
            1.0
        } else {
            0.0
        }
    } else if total > 0.0 {
        (sky / total).clamp(0.0, 0.9)
    } else {
        0.0
    };
    let mut acc = sky_share;
    for (row, p) in rows.iter_mut().zip(&power) {
        let share = (1.0 - sky_share) * p / lights;
        acc += share;
        row.pick = [share as f32, acc as f32, 0.0, 0.0];
    }
    if let Some(last) = rows.last_mut() {
        last.pick[1] = 1.0;
    }
    (rows, sky_share as f32)
}

fn shader(uses: Uses) -> String {
    format!(
        "enable wgpu_ray_query;\n{}{}{}{PLAIN}",
        uses.text(),
        SOURCES.concat(),
        hits::arrived(false)
    )
}

pub fn shader_for(scene: &Scene) -> String {
    let uses = Uses::default();
    hits::text_for(scene).map_or_else(|| shader(uses), |t| shader_at_hits(&t, uses))
}

pub(crate) fn shader_at_hits(written: &str, uses: Uses) -> String {
    let (uses, sources) = (uses.text(), SOURCES.concat());
    format!(
        "enable wgpu_ray_query;\nenable wgpu_binding_array;\nconst HIT_GROUP: u32 = 1u;\n{uses}{sources}{written}{AT_HITS}"
    )
}

pub fn unpacked<T: Pod>(bytes: &[u8]) -> Vec<T> {
    bytes
        .chunks_exact(std::mem::size_of::<T>())
        .map(bytemuck::pod_read_unaligned)
        .collect()
}

fn split_light(whole: [f32; 4], split: [f32; 4], counts: [f32; 4]) -> [f32; 3] {
    let all = counts[0] + counts[1] + counts[2];
    std::array::from_fn(|c| {
        let share = if counts[c] > 0.0 {
            all / counts[c]
        } else {
            0.0
        };
        whole[c] + split[c] * share
    })
}

fn rows<T: Pod + Zeroable>(v: &[T]) -> Vec<u8> {
    match v {
        [] => bytemuck::bytes_of(&T::zeroed()).to_vec(),
        v => bytemuck::cast_slice(v).to_vec(),
    }
}

pub(crate) fn storage(
    d: &Wgpu,
    label: &str,
    bytes: &[u8],
    extra: wgpu::BufferUsages,
) -> wgpu::Buffer {
    let padded;
    let contents = if bytes.len() < 16 {
        padded = [bytes, &[0u8; 16][..16 - bytes.len()]].concat();
        &padded[..]
    } else {
        bytes
    };
    deep_gpu::alloc::outside(|| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents,
            usage: wgpu::BufferUsages::STORAGE | extra,
        })
    })
}

fn blank(d: &Wgpu, label: &str, size: u64, usage: wgpu::BufferUsages) -> wgpu::Buffer {
    deep_gpu::alloc::outside(|| {
        d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(label),
            size: size.max(16),
            usage,
            mapped_at_creation: false,
        })
    })
}

pub fn read_back<T: Pod>(device: &Device, buffer: &wgpu::Buffer, offset: u64, size: u64) -> Vec<T> {
    let d = &device.device;
    let staging = blank(
        d,
        "scene3d path read back",
        size,
        wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    );
    let mut encoder = d.create_command_encoder(&Default::default());
    encoder.copy_buffer_to_buffer(buffer, offset, &staging, 0, size);
    device.queue.submit([encoder.finish()]);
    let slice = staging.slice(..size);
    slice.map_async(wgpu::MapMode::Read, |_| {});
    let _ = deep_gpu::wait::poll(d, "scene3d path read back");
    let values = (slice.get_mapped_range())
        .map(|v| unpacked(&v))
        .unwrap_or_default();
    staging.unmap();
    values
}

impl Renderer {
    pub(crate) fn plan_paths(&mut self, scene: &Scene, camera: &[f64; 16]) {
        self.paths.plan = None;
        let Some(asked) = self.paths.asked else {
            return;
        };
        let mut placed = Vec::new();
        let mut mats = Vec::new();
        let mut solids = Vec::new();
        let all = || scene.layers.iter().flat_map(|l| &l.solids);
        let mut items: BTreeMap<&str, Vec<&Solid>> = BTreeMap::new();
        for s in all() {
            items.entry(&s.id).or_default().push(s);
        }
        for s in all() {
            let mask = solid_mask(s);
            let left_out = !scene.camera.draws(&s.id);
            let nowhere = left_out && asked.planted & LEAVES_OUT_MASKS_EVERY_PATH != 0;
            if mask == 0 || nowhere || self.meshes.peek(&s.shape).is_none() {
                continue;
            }
            let mut mat = mat_of(s);
            if self.planted.final_ignores_rotation {
                mat.sss[3] = 0.0;
            }
            let glass = uses::transmits(s, &mat);
            let shadowless = glass && !s.cast_shadow;
            let sheet = asked.planted & SHEET_FOR_SOLID == 0
                && glass
                && !self.paths.encloses(s, &items[&*s.id]);
            if let Some(m) = s.material.as_ref().filter(|_| sheet) {
                let through = (m.lobes.thickness * scale_of(&s.model)) as f32;
                mat.atten[..3].iter_mut().for_each(|a| *a *= through);
            }
            let op = self.op_at_hit(s);
            let covered = self.covered_at_hit(s, op);
            let passed = covered || mat.base[3] < 1.0;
            let rank = self.ties.ranks.get(&s.id).copied().unwrap_or(0);
            let two_sided = s.material.as_ref().is_some_and(|m| m.double_sided);
            let colored = crate::colored::colors(s);
            let flags = [
                (I_LIT_THROUGH, colored || shadowless),
                (I_BODY, glass && !sheet && !passed),
                (I_PASS, passed),
                (I_CLEAR, crate::clear(s)),
                (I_COLORED, colored),
                (I_TWO_SIDED, two_sided),
                (I_COVERED, covered),
                (I_SHEET, sheet),
                (I_LEFT_OUT, left_out),
            ]
            .into_iter()
            .filter(|(_, on)| *on)
            .fold(rank << TIE_SHIFT, |all, (bit, _)| all | bit);
            let o = self.origin;
            let times: Vec<[[f64; 4]; 3]> = (self.paths.shutter.iter())
                .filter_map(|m| m.get(&s.id))
                .map(|m| {
                    std::array::from_fn(|r| {
                        std::array::from_fn(|c| m[r][c] - if c == 3 { o[r] } else { 0.0 })
                    })
                })
                .collect();
            let moving =
                times.len() == self.paths.shutter.len() && times.iter().any(|m| *m != s.model);
            let copies: Vec<(u32, [[f64; 4]; 3])> = if moving {
                (times.into_iter().enumerate())
                    .map(|(k, m)| (k as u32 + 1, m))
                    .chain([(self.paths.shutter.len() as u32 + 1, s.model)])
                    .collect()
            } else {
                vec![(0, s.model)]
            };
            for (slot, m) in copies {
                placed.push(Placed {
                    shape: s.shape,
                    transform: std::array::from_fn(|i| m[i / 4][i % 4] as f32),
                    mask: (mask | if shadowless { EVERY_LIGHT } else { 0 }) as u8,
                    inst: Inst {
                        mat: mats.len() as u32,
                        flags,
                        receivers: s.receiver_sets,
                        item: self.picks.get(&s.id).copied().unwrap_or(0),
                        seed: seed_of(&s.id),
                        slot,
                        ..Inst::default()
                    },
                });
            }
            mats.push(mat);
            solids.push((s, op));
        }
        let hits = self.hit_rows(&solids, asked.planted);
        let media = match media::Media::of(scene, asked.planted) {
            Ok(media) => media,
            Err(e) => {
                self.paths.failed = Some(e);
                return;
            }
        };
        let mut uses = Uses {
            sheet: placed.iter().any(|p| p.inst.flags & I_SHEET != 0),
            media: media.count() > 0,
            reflects_round: self.planted.final_reflects_round,
            refracts_round: self.planted.final_refracts_round,
            ..Uses::of(solids.iter().map(|(s, _)| *s).zip(&mats), asked.planted)
        };
        uses.coat_glow &= !self.planted.final_emission_outside_coat;
        let env = scene.sky.as_ref().and_then(|s| s.environment.as_ref());
        let cube = self.env.cube.as_ref().filter(|_| env.is_some());
        let sky = scene.sky.as_ref();
        let sky_power = match (cube, env) {
            (Some(c), Some(e)) => {
                (lum([c.sh[0][0], c.sh[0][1], c.sh[0][2]].map(f64::from)) * 0.282_095 * e.intensity)
                    .max(1e-3)
            }
            _ => sky.map_or(0.0, |s| (lum(s.ambient[0]) + lum(s.ambient[1])) * 0.5),
        };
        let (lights, sky_share) = light_rows(scene, sky_power, asked.planted);
        let inv = crate::ao::invert(camera);
        let cam = &scene.camera;
        let shows = crate::left_out::shows_sky(scene);
        let shown = if asked.planted & SKY_SHOWS_AMBIENT == 0 {
            self.paths.shown
        } else {
            Shown::lit()
        };
        let params = Params {
            inv: std::array::from_fn(|c| std::array::from_fn(|k| inv[c * 4 + k] as f32)),
            view: std::array::from_fn(|c| std::array::from_fn(|k| camera[c * 4 + k] as f32)),
            eye: v4(cam.eye, cam.near),
            forward: v4(cam.forward, 0.0),
            right: v4(cam.right, 0.0),
            up: v4(cam.up, f64::from(u8::from(cam.perspective))),
            size: [0; 4],
            seed: [
                asked.seed as u32,
                (asked.seed >> 32) as u32,
                asked.frame,
                asked.planted,
            ],
            path: [
                asked.bounces,
                asked.roulette_after,
                lights.len() as u32,
                asked.samples.max(1),
            ],
            env: match (cube, env) {
                (Some(_), Some(e)) => [
                    1.0,
                    e.rotation.to_radians() as f32,
                    e.intensity as f32,
                    e.mix.as_ref().map_or(0.0, |m| m.1) as f32,
                ],
                _ => [0.0; 4],
            },
            sky_top: sky.map_or([0.0; 4], |s| v4(s.ambient[0], 1.0)),
            sky_low: sky.map_or([0.0; 4], |s| v4(s.ambient[1], f64::from(u8::from(shows)))),
            pick: [
                sky_share,
                0.0,
                self.pixels_a_meter(scene) as f32,
                media.seen as f32,
            ],
            media: [
                self.origin[0] as f32,
                self.origin[1] as f32,
                self.origin[2] as f32,
                media.count() as f32,
            ],
            ground: self.ground.map(|v| v as f32),
            tile: [asked.tile[0], asked.tile[1], 0, 0],
            shown_top: shown.fields[0],
            shown_low: shown.fields[1],
            shown_moon: shown.fields[2],
            shown_sun: shown.fields[3],
            shown_sun_color: shown.fields[4],
            shown_from: shown.from,
            shown_on: shown.on,
        };
        self.paths.plan = Some(Plan {
            placed,
            mats,
            lights,
            media,
            params,
            asked,
            hits,
            uses,
        });
    }

    pub(crate) fn path_pipelines(
        &mut self,
        device: &Device,
        format: wgpu::TextureFormat,
        at_hits: Option<&hits::Program>,
        uses: Uses,
    ) {
        let program = at_hits.map_or(0, |p| p.key);
        let finished = self.paths.light.is_some() && !self.paths.asks_aov();
        if let Some(k) = (self.paths.built.iter()).rposition(|b| {
            b.resolve_format == format && (finished || b.program == program && b.uses == uses)
        }) {
            self.paths.built[k..].rotate_left(1);
            return;
        }
        let d = &device.device;
        let source = at_hits.map_or_else(|| shader(uses), |p| shader_at_hits(&p.text, uses));
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(PASS),
            source: wgpu::ShaderSource::Wgsl(source.into()),
        });
        let layout = group_layout(d);
        let groups: Vec<Option<&wgpu::BindGroupLayout>> = std::iter::once(&layout)
            .chain(at_hits.map(|p| &p.layout))
            .map(Some)
            .collect();
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(PASS),
            bind_group_layouts: &groups,
            immediate_size: 0,
        });
        let compute = |entry: &str| compute(d, &pipeline_layout, &module, entry);
        let resolve_module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("scene3d.path.resolve"),
            source: wgpu::ShaderSource::Wgsl(RESOLVE.into()),
        });
        let over = wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::One,
                dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::Zero,
                dst_factor: wgpu::BlendFactor::One,
                operation: wgpu::BlendOperation::Add,
            },
        };
        let resolve = crate::pipeline(
            d,
            "scene3d.path.resolve",
            None,
            &resolve_module,
            ("resolve_vs", &[]),
            Some(("resolve_fs", &[crate::target(format, Some(over))])),
            None,
        );
        self.compiled += 5;
        self.names.push(PASS);
        self.paths.built.push(Built {
            program,
            uses,
            path: compute("path_cs"),
            layout,
            cells: compute("sky_cells_cs"),
            cdf: compute("sky_cdf_cs"),
            ids: compute("ids_cs"),
            resolve,
            resolve_format: format,
            module,
            pipeline_layout,
        });
    }

    pub(crate) fn trace_paths(
        &mut self,
        device: &Device,
        size: [u32; 2],
        format: wgpu::TextureFormat,
    ) {
        let Some(mut plan) = self.paths.plan.take() else {
            return;
        };
        if !crate::rays::supported(device) {
            let why = format!("{} grants no ray queries", device.name);
            self.paths.failed = Some(Failure::Blocked(why));
            return;
        }
        self.paths.size = size;
        let mut store = std::mem::take(&mut self.paths.hits);
        let at_hits = (plan.hits.take())
            .map(|h| {
                let p = self.hit_program(device, &mut store, &h, OWN_BUFFERS)?;
                Ok((self.hit_group(device, &mut store, &h, &p), p))
            })
            .transpose();
        self.paths.hits = store;
        let at_hits = match at_hits {
            Ok(at_hits) => at_hits,
            Err(why) => {
                self.paths.failed = Some(Failure::Blocked(why));
                return;
            }
        };
        let program = at_hits.as_ref().map(|(_, p)| &**p);
        self.path_pipelines(device, format, program, plan.uses);
        let films = at_hits.as_ref().is_some_and(|(_, p)| p.films);
        let hit_group = at_hits.map(|(g, _)| g);
        let asked = plan.asked;
        let traced = match self.traced(device, size, plan, films, hit_group) {
            Ok(traced) => traced,
            Err(why) => {
                self.paths.failed = Some(why);
                return;
            }
        };
        let light = match (self.paths.light.take(), self.paths.finish.clone()) {
            (Some(light), _) => Ok(light),
            (None, Some(finish)) => finish(&asked, &traced),
            (None, None) => Ok(traced.color.clone()),
        };
        match light {
            Ok(light) => self.paths.light = Some(light),
            Err(why) => self.paths.failed = Some(Failure::Blocked(why)),
        }
        self.paths.traced = Some(traced);
    }

    fn traced(
        &mut self,
        device: &Device,
        size: [u32; 2],
        mut plan: Plan,
        films: bool,
        hit_group: Option<wgpu::BindGroup>,
    ) -> Result<Traced, Failure> {
        let started = std::time::Instant::now();
        let mut submissions = Submissions::begin(device, plan.asked.clock);
        let d = &device.device;
        let mut at: BTreeMap<Shape, (u32, u32)> = BTreeMap::new();
        let (mut v, mut x) = (0u64, 0u64);
        for p in &plan.placed {
            if at.contains_key(&p.shape) {
                continue;
            }
            let Some(mesh) = self.meshes.peek(&p.shape) else {
                continue;
            };
            at.insert(p.shape, (v as u32, x as u32));
            v += mesh.vertices.size() / (FLOATS * 4);
            x += u64::from(mesh.count);
        }
        for p in &mut plan.placed {
            if let Some(&(fv, fx)) = at.get(&p.shape) {
                p.inst.first_vertex = fv;
                p.inst.first_index = fx;
            }
        }
        let copy = wgpu::BufferUsages::COPY_DST;
        let verts = blank(
            d,
            "scene3d path vertices",
            v * FLOATS * 4,
            wgpu::BufferUsages::STORAGE | copy,
        );
        let tris = blank(
            d,
            "scene3d path indices",
            x * 4,
            wgpu::BufferUsages::STORAGE | copy,
        );
        let mut encoder =
            d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
        for (shape, &(fv, fx)) in &at {
            let Some(mesh) = self.meshes.peek(shape) else {
                continue;
            };
            encoder.copy_buffer_to_buffer(
                &mesh.vertices,
                0,
                &verts,
                u64::from(fv) * FLOATS * 4,
                mesh.vertices.size(),
            );
            encoder.copy_buffer_to_buffer(
                &mesh.indices,
                0,
                &tris,
                u64::from(fx) * 4,
                u64::from(mesh.count) * 4,
            );
        }
        let wanted: BTreeSet<(Shape, bool)> = (plan.placed.iter())
            .map(Placed::structure)
            .filter(|(shape, _)| at.contains_key(shape))
            .collect();
        for &(shape, solid) in &wanted {
            let Some(mesh) = self.meshes.peek(&shape) else {
                continue;
            };
            self.paths.blas.entry((shape, solid)).or_insert_with(|| {
                let size = wgpu::BlasTriangleGeometrySizeDescriptor {
                    vertex_format: wgpu::VertexFormat::Float32x3,
                    vertex_count: (mesh.vertices.size() / (FLOATS * 4)) as u32,
                    index_format: Some(wgpu::IndexFormat::Uint32),
                    index_count: Some(mesh.count),
                    flags: match solid {
                        true => wgpu::AccelerationStructureGeometryFlags::OPAQUE,
                        false => {
                            wgpu::AccelerationStructureGeometryFlags::NO_DUPLICATE_ANY_HIT_INVOCATION
                        }
                    },
                };
                let blas = deep_gpu::alloc::outside(|| {
                    d.create_blas(
                        &wgpu::CreateBlasDescriptor {
                            label: Some("scene3d path blas"),
                            flags: wgpu::AccelerationStructureFlags::PREFER_FAST_TRACE,
                            update_mode: wgpu::AccelerationStructureUpdateMode::Build,
                        },
                        wgpu::BlasGeometrySizeDescriptors::Triangles {
                            descriptors: vec![size.clone()],
                        },
                    )
                });
                (blas, size, false)
            });
        }
        let count = plan.placed.len().max(1) as u32;
        let mut tlas = deep_gpu::alloc::outside(|| {
            d.create_tlas(&wgpu::CreateTlasDescriptor {
                label: Some("scene3d path tlas"),
                max_instances: count,
                flags: wgpu::AccelerationStructureFlags::PREFER_FAST_TRACE,
                update_mode: wgpu::AccelerationStructureUpdateMode::Build,
            })
        });
        for (k, p) in plan.placed.iter().enumerate() {
            let (blas, ..) = &self.paths.blas[&p.structure()];
            tlas[k] = Some(wgpu::TlasInstance::new(blas, p.transform, k as u32, p.mask));
        }
        let fresh: Vec<(Shape, bool)> = (self.paths.blas.iter())
            .filter(|(s, b)| !b.2 && wanted.contains(*s))
            .map(|(s, _)| *s)
            .collect();
        {
            let entries: Vec<wgpu::BlasBuildEntry> = (fresh.iter())
                .filter_map(|s| {
                    let (blas, size, _) = &self.paths.blas[s];
                    let mesh = self.meshes.peek(&s.0)?;
                    Some(wgpu::BlasBuildEntry {
                        blas,
                        geometry: wgpu::BlasGeometries::TriangleGeometries(vec![
                            wgpu::BlasTriangleGeometry {
                                size,
                                vertex_buffer: &mesh.vertices,
                                first_vertex: 0,
                                vertex_stride: FLOATS * 4,
                                index_buffer: Some(&mesh.indices),
                                first_index: Some(0),
                                transform_buffer: None,
                                transform_buffer_offset: None,
                            },
                        ]),
                    })
                })
                .collect();
            encoder.build_acceleration_structures(&entries, [&tlas]);
        }
        for s in &fresh {
            if let Some(b) = self.paths.blas.get_mut(s) {
                b.2 = true;
            }
        }
        let tile = plan.asked.tile;
        let tile_pixels = area(tile);
        let insts: Vec<Inst> = plan.placed.iter().map(|p| p.inst).collect();
        let insts = storage(d, "scene3d path instances", &rows(&insts), copy);
        let mats = storage(d, "scene3d path materials", &rows(&plan.mats), copy);
        let lights = storage(d, "scene3d path lights", &rows(&plan.lights), copy);
        let media = storage(d, "scene3d path media", &rows(&plan.media.rows), copy);
        let tables = storage(
            d,
            "scene3d path tables",
            bytemuck::cast_slice(tables()),
            copy,
        );
        let accum = blank(
            d,
            "scene3d path light",
            tile_pixels * 16,
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | copy,
        );
        let neighbors = plan.asked.planted & FROM_NEIGHBOR != 0;
        let splits =
            films || neighbors || (plan.mats.iter()).any(|m| m.sheen[3] > 0.0 || m.atten[3] > 0.0);
        let aux = blank(
            d,
            "scene3d path albedo, normals, roulette and channel splits",
            tile_pixels * (if splits { 96 } else { 64 } + if neighbors { 16 } else { 0 }),
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | copy,
        );
        let sky = blank(
            d,
            "scene3d path sky table",
            SKY_FLOATS * 4,
            wgpu::BufferUsages::STORAGE,
        );
        let ids = blank(
            d,
            "scene3d path ids",
            tile_pixels * 4 + 4,
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        );
        plan.params.size = [
            size[0],
            size[1],
            self.families.samples.max(1),
            self.paths.shutter.len() as u32,
        ];
        let uniform = |contents: &[u8]| {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(PASS),
                contents,
                usage: wgpu::BufferUsages::UNIFORM,
            })
        };
        let params = uniform(bytemuck::bytes_of(&plan.params));
        plan.params.tile[2] = plan.media.steps_as_live;
        let params_as_live = uniform(bytemuck::bytes_of(&plan.params));
        let samples = plan.asked.samples.max(1);
        let per = match plan.asked.batch {
            0 => (RAYS_PER_BATCH / area(size).max(1)).clamp(1, 64) as u32,
            b => b,
        };
        let given = self.paths.light.is_some();
        let batches_of = |samples: u32| -> Vec<[u32; 2]> {
            (0..samples.div_ceil(per))
                .map(|b| [b * per, per.min(samples - b * per)])
                .collect()
        };
        let batches = batches_of(if given { 0 } else { samples });
        let built = self.paths.built.last().expect("built above");
        let env = self.env.pair.as_ref().unwrap_or(&self.env.pair_stub);
        let video = (self.backdrop.frame())
            .unwrap_or_else(|| crate::env::Prefilter::stub_of(d, wgpu::TextureViewDimension::D2));
        let group = |params: &wgpu::Buffer, [first, count]: [u32; 2], [x, y]: [u32; 2]| {
            let batch = uniform(bytemuck::bytes_of(&[first, count, x, y]));
            let list: Vec<wgpu::BindGroupEntry> = vec![
                (0, params.as_entire_binding()),
                (1, tlas.as_binding()),
                (2, insts.as_entire_binding()),
                (3, verts.as_entire_binding()),
                (4, tris.as_entire_binding()),
                (5, mats.as_entire_binding()),
                (6, lights.as_entire_binding()),
                (7, tables.as_entire_binding()),
                (8, accum.as_entire_binding()),
                (9, aux.as_entire_binding()),
                (10, wgpu::BindingResource::TextureView(env)),
                (11, wgpu::BindingResource::Sampler(&self.env.sampler)),
                (12, sky.as_entire_binding()),
                (13, batch.as_entire_binding()),
                (14, ids.as_entire_binding()),
                (15, media.as_entire_binding()),
                (16, wgpu::BindingResource::TextureView(&video)),
            ]
            .into_iter()
            .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
            .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(PASS),
                layout: &built.layout,
                entries: &list,
            })
        };
        {
            let g = group(&params, [0, 0], [0, 0]);
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_bind_group(0, &g, &[]);
            if let Some(hits) = &hit_group {
                pass.set_bind_group(1, hits, &[]);
            }
            pass.set_pipeline(&built.cells);
            pass.dispatch_workgroups(32, 1, 1);
            pass.set_pipeline(&built.cdf);
            pass.dispatch_workgroups(1, 1, 1);
        }
        submissions.complete(encoder, PASS, 0)?;
        let over = |encoder: &mut wgpu::CommandEncoder,
                    pipeline: &wgpu::ComputePipeline,
                    params: &wgpu::Buffer,
                    batch: [u32; 2],
                    cell: Cell| {
            let g = group(params, batch, cell.at);
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &g, &[]);
            if let Some(hits) = &hit_group {
                pass.set_bind_group(1, hits, &[]);
            }
            pass.dispatch_workgroups(cell.size[0].div_ceil(8), cell.size[1].div_ceil(8), 1);
        };
        let mut traced = Traced::blank(samples, size);
        traced.batches = batches.len() as u32;
        traced.ground = std::array::from_fn(|c| plan.params.ground[c]);
        traced.aov = (plan.asked.aov).then(|| Aov::blank(area(size) as usize));
        let accumulators = Accumulators {
            light: &accum,
            aux: &aux,
            ids: &ids,
            tile,
            splits,
        };
        let mut as_live = (plan.media.count() > 0 && !given)
            .then(|| Traced::blank(samples.min(SAMPLES_AS_LIVE), size));
        let trace = |submissions: &mut Submissions,
                     params: &wgpu::Buffer,
                     batches: &[[u32; 2]],
                     cell: Cell| {
            let mut encoder =
                d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
            encoder.clear_buffer(&accum, 0, None);
            encoder.clear_buffer(&aux, 0, None);
            over(&mut encoder, &built.ids, params, [0, 0], cell);
            submissions.complete(encoder, PASS, 0)?;
            for &batch in batches {
                let mut encoder =
                    d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
                over(&mut encoder, &built.path, params, batch, cell);
                let paths = area(cell.size) * u64::from(batch[1]);
                submissions.complete(encoder, PASS, paths)?;
            }
            plan.media.unbroken(device, &ids, tile_pixels * 4)
        };
        for cell in grid(size, tile) {
            if let Some(as_live) = &mut as_live {
                let started = std::time::Instant::now();
                let batches = batches_of(as_live.samples);
                trace(&mut submissions, &params_as_live, &batches, cell)?;
                accumulators.read_into(device, cell, as_live)?;
                as_live.ms += started.elapsed().as_secs_f64() * 1e3;
            }
            trace(&mut submissions, &params, &batches, cell)?;
            accumulators.read_into(device, cell, &mut traced)?;
            if let Some(aov) = &mut traced.aov {
                let mut encoder =
                    d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
                over(&mut encoder, &built.aov(d), &params, [0, 0], cell);
                submissions.complete(encoder, PASS, 0)?;
                accumulators.read_aov(device, cell, size[0], aov)?;
            }
        }
        traced.as_live = as_live.map(|t| AsLive {
            color: t.color,
            ms: t.ms,
        });
        traced.longest_submission_ms = submissions.longest_ms;
        traced.peak_bytes = submissions.peak_bytes;
        traced.ms = started.elapsed().as_secs_f64() * 1e3;
        Ok(traced)
    }

    pub(crate) fn path_job(
        &self,
        device: &Device,
        linear: &wgpu::TextureView,
    ) -> Option<deep_gpu::encode::Job> {
        self.paths.asked?;
        let colors = self.paths.light.as_ref()?;
        let built = self.paths.built.last()?;
        let size = self.paths.size;
        if colors.len() as u64 != u64::from(size[0]) * u64::from(size[1]) {
            return None;
        }
        let d = &device.device;
        let buffer = storage(
            d,
            "scene3d path final",
            bytemuck::cast_slice(colors),
            wgpu::BufferUsages::empty(),
        );
        let size = {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("scene3d.path.resolve"),
                contents: bytemuck::bytes_of(&[size[0], size[1], 0, 0]),
                usage: wgpu::BufferUsages::UNIFORM,
            })
        };
        let layout = built.resolve.get_bind_group_layout(0);
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d.path.resolve"),
            layout: &layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: buffer.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: size.as_entire_binding(),
                },
            ],
        });
        let pipeline = built.resolve.clone();
        let linear = linear.clone();
        Some(Box::new(move |encoder: &mut wgpu::CommandEncoder| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("scene3d.path.resolve"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &linear,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.draw(0..3, 0..1);
        }))
    }
}

const OWN_BUFFERS: usize = 14;

fn group_layout(d: &Wgpu) -> wgpu::BindGroupLayout {
    let stage = wgpu::ShaderStages::COMPUTE;
    let buffer = |binding, ty| crate::buffer_entry(binding, stage, ty);
    let read = wgpu::BufferBindingType::Storage { read_only: true };
    let write = wgpu::BufferBindingType::Storage { read_only: false };
    let uniform = wgpu::BufferBindingType::Uniform;
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(PASS),
        entries: &[
            buffer(0, uniform),
            wgpu::BindGroupLayoutEntry {
                binding: 1,
                visibility: stage,
                ty: wgpu::BindingType::AccelerationStructure {
                    vertex_return: false,
                },
                count: None,
            },
            buffer(2, read),
            buffer(3, read),
            buffer(4, read),
            buffer(5, read),
            buffer(6, read),
            buffer(7, read),
            buffer(8, write),
            buffer(9, write),
            wgpu::BindGroupLayoutEntry {
                binding: 10,
                visibility: stage,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    view_dimension: wgpu::TextureViewDimension::CubeArray,
                    multisampled: false,
                },
                count: None,
            },
            wgpu::BindGroupLayoutEntry {
                binding: 11,
                visibility: stage,
                ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                count: None,
            },
            buffer(12, write),
            buffer(13, uniform),
            buffer(14, write),
            buffer(15, read),
            wgpu::BindGroupLayoutEntry {
                binding: 16,
                visibility: stage,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            },
        ],
    })
}

static TABLES: OnceLock<Vec<f32>> = OnceLock::new();

pub fn tables() -> &'static [f32] {
    TABLES.get_or_init(crate::path_tables::build)
}
