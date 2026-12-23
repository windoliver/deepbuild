use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::{AlphaMode, LightKind, Material};
use deep_canvas_scene3d::scene::{Scene, Shape, Solid};
use deep_gpu::counted::Wgpu;
use deep_gpu::device::Device;

use crate::Renderer;

mod material_probe;
pub use material_probe::{material_values, view_of};

pub const PASS: &str = "scene3d.path";
const FLOATS: u64 = crate::mesh::FLOATS as u64;
const SEEN: u32 = 0x80;
const CASTS: u32 = 1;
const SETS: u32 = 6;
const SKY_FLOATS: u64 = 4129;
const RAYS_PER_BATCH: u64 = 1 << 24;
const READ_PIXELS: u64 = 1 << 19;
const M_UNLIT: u32 = 1;
const M_HAIR: u32 = 2;
const I_PASS: u32 = 4;
const I_CLEAR: u32 = 8;
const I_LEFT_OUT: u32 = 16;
const TIE_SHIFT: u32 = 8;
const SOURCES: [&str; 11] = [
    include_str!("path_sobol.wgsl"),
    include_str!("path_bsdf.wgsl"),
    include_str!("path_fiber.wgsl"),
    include_str!("sheen.wgsl"),
    include_str!("slabs.wgsl"),
    include_str!("path_slabs.wgsl"),
    include_str!("thin_film.wgsl"),
    include_str!("bare.wgsl"),
    include_str!("path.wgsl"),
    include_str!("path_media.wgsl"),
    include_str!("path_walk.wgsl"),
];
const PROBE: &str = include_str!("path_probe.wgsl");
const RESOLVE: &str = include_str!("path_resolve.wgsl");

const LEAVES_OUT_MASKS_EVERY_PATH: u32 = 4096;
pub const PLANTED: [(&str, u32); 18] = [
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
    ("final_light_1ev_bright", 8192),
    (crate::targets::PLANTED[3], 0x10_0000),
    (crate::targets::PLANTED[4], 0x20_0000),
    ("radius_in_centimetres", 0x40_0000),
    ("coat_share_twice", 0x80_0000),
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
    pub unbiased: bool,
    pub beam: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Traced {
    pub samples: u32,
    pub batches: u32,
    pub size: [u32; 2],
    pub ms: f64,
    pub color: Vec<[f32; 4]>,
    pub albedo: Vec<[f32; 3]>,
    pub normal: Vec<[f32; 3]>,
    pub hits: Vec<f32>,
    pub ids: Vec<u32>,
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
            self.inst.flags & (I_PASS | I_LEFT_OUT) == 0 && self.inst.slot == 0,
        )
    }
}

struct Plan {
    placed: Vec<Placed>,
    mats: Vec<Mat>,
    lights: Vec<PLight>,
    fogs: Vec<crate::volumes::FogUniform>,
    params: Params,
    asked: Final,
}

struct Built {
    beam: bool,
    layout: wgpu::BindGroupLayout,
    path: wgpu::ComputePipeline,
    cells: wgpu::ComputePipeline,
    cdf: wgpu::ComputePipeline,
    ids: wgpu::ComputePipeline,
    resolve: wgpu::RenderPipeline,
    resolve_format: wgpu::TextureFormat,
    stacks: bool,
}

#[derive(Default)]
pub struct Paths {
    pub asked: Option<Final>,
    pub traced: Option<Traced>,
    pub light: Option<Vec<[f32; 4]>>,
    pub finish: Option<Finish>,
    pub failed: Option<String>,
    pub shutter: Shutter,
    blas: BTreeMap<(Shape, bool), (wgpu::Blas, wgpu::BlasTriangleGeometrySizeDescriptor, bool)>,
    built: Option<Built>,
    plan: Option<Plan>,
    pub(crate) size: [u32; 2],
}

fn v4(v: [f64; 3], w: f64) -> [f32; 4] {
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
    material_row(
        s.color,
        s.emission,
        s.alpha,
        if s.mesh.is_some() {
            scale_of(&s.model)
        } else {
            1.0
        },
        s.material.as_deref(),
    )
}

fn material_row(
    color: [u8; 3],
    emission: [f64; 3],
    alpha: f64,
    scale: f64,
    mat: Option<&Material>,
) -> Mat {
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
    let ior = if l.ior > 0.0 { l.ior } else { 1.5 };
    let bend = (ior - 1.0) / (ior + 1.0);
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
        ior as f32,
    ];
    m.sheen = v4(l.sheen, l.dispersion);
    let k = 1.0 / scale;
    m.atten = v4(l.attenuation.map(|a| a * k), l.iridescence);
    m.film = [
        l.film_ior as f32,
        l.film_nm as f32,
        l.subsurface as f32,
        (2.0 * bend * bend) as f32,
    ];
    m.sss = l
        .subsurface_color
        .map_or([-1.0, 0.0, 0.0, 0.0], |c| v4(c, 0.0));
    m.sss_r = v4(l.subsurface_radius, 0.0);
    let mut flags = 0;
    if mat.unlit {
        flags |= M_UNLIT;
    }
    if let Some(h) = &l.hair {
        flags |= M_HAIR;
        let e = crate::lobe_table::hair_entry(h);
        m.hair = e.v[0];
        m.hair2 = e.v[1];
        m.sss_r = e.v[2];
    }
    if let Some(s) = &l.slabs {
        m.slabs = crate::lobe_table::slab_entry(s, crate::lobe_table::flake_spread(l)).v;
    }
    m.info = [
        flags,
        l.slabs.map_or(0, |s| s.bottom_up().len() as u32),
        0,
        0,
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

fn light_rows(scene: &Scene, sky_power: f64) -> (Vec<PLight>, f32) {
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
                let toward = scene
                    .sun
                    .as_ref()
                    .map_or([-l.dir[0], -l.dir[1], -l.dir[2]], |s| s.toward);
                (
                    PLight {
                        pos: [0.0; 4],
                        dir: v4(toward, 0.0),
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

pub fn shader() -> String {
    format!("enable wgpu_ray_query;\n{}", SOURCES.concat())
}

pub fn probe_shader() -> String {
    format!("{}{PROBE}", shader())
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

fn storage(d: &Wgpu, label: &str, bytes: &[u8], extra: wgpu::BufferUsages) -> wgpu::Buffer {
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
        let Some(asked) = self.paths.asked else {
            self.paths.plan = None;
            return;
        };
        let mut placed = Vec::new();
        let mut mats = Vec::new();
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            let mask = solid_mask(s);
            let left_out = !scene.camera.draws(&s.id);
            let nowhere = left_out && asked.planted & LEAVES_OUT_MASKS_EVERY_PATH != 0;
            if mask == 0 || nowhere || self.meshes.peek(&s.shape).is_none() {
                continue;
            }
            let mat = mat_of(s);
            let pass = mat.base[3] < 1.0;
            let rank = self.ties.ranks.get(&s.id).copied().unwrap_or(0);
            let flags = (rank << TIE_SHIFT)
                | if pass { I_PASS } else { 0 }
                | if crate::clear(s) { I_CLEAR } else { 0 }
                | if left_out { I_LEFT_OUT } else { 0 };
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
                    mask: mask as u8,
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
        }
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
        let (lights, sky_share) = light_rows(scene, sky_power);
        let (seen, unseen): (Vec<_>, Vec<_>) = (scene.media.items.iter())
            .filter(|v| scene.media.drawn && crate::volumes::fog_uniform(v).is_some())
            .partition(|v| scene.camera.draws(&v.id));
        let fogs: Vec<crate::volumes::FogUniform> = (seen.iter().chain(&unseen))
            .filter_map(|v| crate::volumes::fog_uniform(v))
            .collect();
        let reach = (scene.sky.as_ref())
            .and_then(|s| s.froxels)
            .map_or(1e30, |f| f.range as f32);
        let inv = crate::ao::invert(camera);
        let cam = &scene.camera;
        let params = Params {
            inv: std::array::from_fn(|c| std::array::from_fn(|k| inv[c * 4 + k] as f32)),
            view: std::array::from_fn(|c| std::array::from_fn(|k| camera[c * 4 + k] as f32)),
            eye: v4(cam.eye, f64::from(u8::from(cam.perspective))),
            forward: v4(cam.forward, 0.0),
            right: v4(cam.right, 0.0),
            up: v4(cam.up, 0.0),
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
                u32::from(asked.unbiased),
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
            sky_low: sky.map_or([0.0; 4], |s| {
                v4(s.ambient[1], f64::from(u8::from(cam.draws(&s.id))))
            }),
            pick: [
                sky_share,
                reach,
                (cam.scale * f64::from(self.internal()[0]) / f64::from(scene.size[0].max(1)))
                    as f32,
                seen.len() as f32,
            ],
            media: [
                self.origin[0] as f32,
                self.origin[1] as f32,
                self.origin[2] as f32,
                fogs.len() as f32,
            ],
        };
        self.paths.plan = Some(Plan {
            placed,
            mats,
            lights,
            fogs,
            params,
            asked,
        });
    }

    pub(crate) fn path_pipelines(
        &mut self,
        device: &Device,
        format: wgpu::TextureFormat,
        stacks: bool,
    ) {
        let beam = self.paths.asked.is_some_and(|f| f.beam);
        let built = self.paths.built.as_ref();
        if built.is_some_and(|b| b.resolve_format == format && b.beam == beam && b.stacks >= stacks)
        {
            return;
        }
        let (source, entry) = match beam {
            true => (probe_shader(), "beam_cs"),
            false => (shader(), "path_cs"),
        };
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(PASS),
            source: wgpu::ShaderSource::Wgsl(source.into()),
        });
        let layout = group_layout(d);
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(PASS),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let compute = |entry: &str| {
            d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(PASS),
                layout: Some(&pipeline_layout),
                module: &module,
                entry_point: Some(entry),
                compilation_options: wgpu::PipelineCompilationOptions {
                    constants: &[("STACKS", f64::from(u8::from(stacks)))],
                    ..Default::default()
                },
                cache: None,
            })
        };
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
        self.paths.built = Some(Built {
            beam,
            path: compute(entry),
            layout,
            cells: compute("sky_cells_cs"),
            cdf: compute("sky_cdf_cs"),
            ids: compute("ids_cs"),
            resolve,
            resolve_format: format,
            stacks,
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
            self.paths.failed = Some(format!("{} grants no ray queries", device.name));
            return;
        }
        self.paths.size = size;
        let stacks = plan.mats.iter().any(|m| m.info[1] > 0);
        self.path_pipelines(device, format, stacks);
        let started = std::time::Instant::now();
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
                        false => wgpu::AccelerationStructureGeometryFlags::empty(),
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
        let pixels = u64::from(size[0]) * u64::from(size[1]);
        let insts: Vec<Inst> = plan.placed.iter().map(|p| p.inst).collect();
        let insts = storage(d, "scene3d path instances", &rows(&insts), copy);
        let mats = storage(d, "scene3d path materials", &rows(&plan.mats), copy);
        let lights = storage(d, "scene3d path lights", &rows(&plan.lights), copy);
        let fogs = storage(d, "scene3d path fogs", &rows(&plan.fogs), copy);
        let tables = storage(
            d,
            "scene3d path tables",
            bytemuck::cast_slice(tables()),
            copy,
        );
        let accum = blank(
            d,
            "scene3d path light",
            pixels * 16,
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | copy,
        );
        let splits = (plan.mats.iter()).any(|m| m.sheen[3] > 0.0 || m.atten[3] > 0.0);
        let aux = blank(
            d,
            "scene3d path albedo, normals, roulette and channel splits",
            pixels * if splits { 96 } else { 64 },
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
            pixels * 4,
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        );
        encoder.clear_buffer(&accum, 0, None);
        encoder.clear_buffer(&aux, 0, None);
        plan.params.size = [
            size[0],
            size[1],
            self.families.samples.max(1),
            self.paths.shutter.len() as u32,
        ];
        let params = {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(PASS),
                contents: bytemuck::bytes_of(&plan.params),
                usage: wgpu::BufferUsages::UNIFORM,
            })
        };
        let samples = plan.asked.samples.max(1);
        let per = match plan.asked.batch {
            0 => (RAYS_PER_BATCH / pixels.max(1)).clamp(1, 64) as u32,
            b => b,
        };
        let batches: Vec<[u32; 4]> = (0..samples.div_ceil(per))
            .map(|b| [b * per, per.min(samples - b * per), 0, 0])
            .collect();
        let built = self.paths.built.as_ref().expect("built above");
        let env = self.env.pair.as_ref().unwrap_or(&self.env.pair_stub);
        let group = |batch: &wgpu::Buffer| {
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
                (15, fogs.as_entire_binding()),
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
        let first = {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(PASS),
                contents: bytemuck::bytes_of(&[0u32; 4]),
                usage: wgpu::BufferUsages::UNIFORM,
            })
        };
        {
            let g = group(&first);
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_bind_group(0, &g, &[]);
            pass.set_pipeline(&built.cells);
            pass.dispatch_workgroups(32, 1, 1);
            pass.set_pipeline(&built.cdf);
            pass.dispatch_workgroups(1, 1, 1);
            pass.set_pipeline(&built.ids);
            pass.dispatch_workgroups(size[0].div_ceil(8), size[1].div_ceil(8), 1);
        }
        device.queue.submit([encoder.finish()]);
        for b in &batches {
            let batch = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(PASS),
                contents: bytemuck::bytes_of(b),
                usage: wgpu::BufferUsages::UNIFORM,
            });
            let g = group(&batch);
            let mut encoder =
                d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
            {
                let mut pass = encoder.begin_compute_pass(&Default::default());
                pass.set_pipeline(&built.path);
                pass.set_bind_group(0, &g, &[]);
                pass.dispatch_workgroups(size[0].div_ceil(8), size[1].div_ceil(8), 1);
            }
            device.queue.submit([encoder.finish()]);
            let _ = deep_gpu::wait::poll(d, PASS);
        }
        let ids_read: Vec<u32> = read_back(device, &ids, 0, pixels * 4);
        drop(ids);
        let color: Vec<[f32; 4]> = read_back(device, &accum, 0, pixels * 16);
        drop(accum);
        let n = samples as f32;
        let mut traced = Traced {
            samples,
            batches: batches.len() as u32,
            size,
            color,
            ids: ids_read,
            ..Default::default()
        };
        for from in (0..pixels).step_by(READ_PIXELS as usize) {
            let count = READ_PIXELS.min(pixels - from);
            let seen: Vec<[[f32; 4]; 2]> = read_back(device, &aux, from * 32, count * 32);
            let split: Vec<[[f32; 4]; 2]> = match splits {
                true => read_back(device, &aux, pixels * 64 + from * 32, count * 32),
                false => vec![Default::default(); seen.len()],
            };
            let color = &mut traced.color[from as usize..];
            for ((c, [a, b]), s) in color.iter_mut().zip(&seen).zip(&split) {
                let hit = a[3] / n;
                let l = split_light(*c, s[0], s[1]);
                *c = [l[0] / n, l[1] / n, l[2] / n, hit];
                let guided = b[3].max(1.0);
                traced
                    .albedo
                    .push([a[0] / guided, a[1] / guided, a[2] / guided]);
                let l = (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]).sqrt();
                traced.normal.push(match l > 0.0 {
                    true => [b[0] / l, b[1] / l, b[2] / l],
                    false => [0.0; 3],
                });
                traced.hits.push(hit);
            }
        }
        drop(aux);
        traced.ms = started.elapsed().as_secs_f64() * 1e3;
        let light = match self.paths.finish.clone() {
            Some(finish) => finish(&plan.asked, &traced),
            None => Ok(traced.color.clone()),
        };
        match light {
            Ok(light) => self.paths.light = Some(light),
            Err(e) => self.paths.failed = Some(e),
        }
        self.paths.traced = Some(traced);
    }

    pub(crate) fn path_job(
        &self,
        device: &Device,
        linear: &wgpu::TextureView,
    ) -> Option<deep_gpu::encode::Job> {
        self.paths.asked?;
        let colors = self.paths.light.as_ref()?;
        let built = self.paths.built.as_ref()?;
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
        ],
    })
}

static TABLES: OnceLock<Vec<f32>> = OnceLock::new();

pub fn tables() -> &'static [f32] {
    TABLES.get_or_init(crate::path_tables::build)
}

pub const LOBE_NAMES: [(&str, u32); 6] = [
    ("diffuse", 0),
    ("specular", 2),
    ("coat", 3),
    ("sheen", 4),
    ("transmission", 5),
    ("fiber", 7),
];

pub fn probe_material(lobe: &str, roughness: f64) -> Option<(u32, Mat)> {
    let index = LOBE_NAMES.iter().find(|(n, _)| *n == lobe)?.1;
    let r = roughness;
    let params = match lobe {
        "diffuse" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 0, "specular_level": 0, "diffuse_roughness": r})
        }
        "specular" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": r})
        }
        "coat" => serde_json::json!({"base_color": [1, 1, 1, 1], "coat": 1, "coat_roughness": r}),
        "sheen" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "sheen": {"weight": 1, "color": [1, 1, 1], "roughness": r}})
        }
        "transmission" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": r, "transmission": 1, "ior": 1.5})
        }
        _ => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "hair": {"melanin": 0, "roughness": r, "azimuthal_roughness": r}})
        }
    };
    let material = serde_json::json!({"kind": "material@1", "params": params});
    let item = serde_json::json!({"material": "probe"});
    let look = deep_canvas_scene3d::look::Look3::from_roles(BTreeMap::new());
    let m =
        deep_canvas_scene3d::light::material(&item, |_| Some(&material), &look, "probe").ok()??;
    Some((index, material_row([255; 3], [0.0; 3], 1.0, 1.0, Some(&m))))
}

deep_gpu::paired! { path_probe: "path_probe.wgsl", Probe;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct ProbeArgs {
    count: [u32; 4],
    view: [f32; 4],
}
}

#[allow(clippy::too_many_arguments)]
fn probe_run(
    device: &Device,
    entry: &str,
    seed: (u64, u32, u32),
    args: ProbeArgs,
    mat: Mat,
    dirs: &[[f32; 4]],
    out_len: u64,
    invocations: u32,
) -> Vec<u8> {
    let d = &device.device;
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("scene3d.path.probe"),
        source: wgpu::ShaderSource::Wgsl(probe_shader().into()),
    });
    let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("scene3d.path.probe"),
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });
    let params = Params {
        seed: [seed.0 as u32, (seed.0 >> 32) as u32, seed.1, seed.2],
        ..Params::default()
    };
    let uniform = |contents: &[u8]| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d.path.probe"),
            contents,
            usage: wgpu::BufferUsages::UNIFORM,
        })
    };
    let params = uniform(bytemuck::bytes_of(&params));
    let probe = uniform(bytemuck::bytes_of(&args));
    let tables = storage(
        d,
        "scene3d path tables",
        bytemuck::cast_slice(tables()),
        wgpu::BufferUsages::empty(),
    );
    let mat = storage(
        d,
        "scene3d path probe material",
        bytemuck::bytes_of(&mat),
        wgpu::BufferUsages::empty(),
    );
    let dirs = storage(
        d,
        "scene3d path probe directions",
        bytemuck::cast_slice(dirs),
        wgpu::BufferUsages::empty(),
    );
    let out = blank(
        d,
        "scene3d path probe out",
        out_len,
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    );
    let wanted = |group: u32| -> Vec<(u32, wgpu::BindingResource)> {
        match (entry, group) {
            ("sampler_cs", 0) => vec![(0, params.as_entire_binding())],
            ("sampler_cs", _) => vec![
                (0, probe.as_entire_binding()),
                (2, out.as_entire_binding()),
                (3, dirs.as_entire_binding()),
            ],
            (_, 0) => vec![
                (0, params.as_entire_binding()),
                (7, tables.as_entire_binding()),
            ],
            ("lobe_cs", _) => vec![
                (0, probe.as_entire_binding()),
                (1, mat.as_entire_binding()),
                (2, out.as_entire_binding()),
            ],
            _ => vec![
                (0, probe.as_entire_binding()),
                (1, mat.as_entire_binding()),
                (2, out.as_entire_binding()),
                (3, dirs.as_entire_binding()),
            ],
        }
    };
    let groups: Vec<wgpu::BindGroup> = (0..2)
        .map(|g| {
            let entries: Vec<wgpu::BindGroupEntry> = wanted(g)
                .into_iter()
                .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
                .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d.path.probe"),
                layout: &pipeline.get_bind_group_layout(g),
                entries: &entries,
            })
        })
        .collect();
    let mut encoder = d.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &groups[0], &[]);
        pass.set_bind_group(1, &groups[1], &[]);
        let blocks = invocations.div_ceil(64);
        pass.dispatch_workgroups(blocks.min(65_535), blocks.div_ceil(65_535), 1);
    }
    device.queue.submit([encoder.finish()]);
    read_back(device, &out, 0, out_len)
}

pub fn sampler_values(
    device: &Device,
    seed: u64,
    frame: u32,
    pixels: &[[u32; 2]],
    samples: u32,
    groups: u32,
    planted: u32,
) -> Vec<u32> {
    let n = pixels.len() as u32 * samples * groups;
    let dirs: Vec<[f32; 4]> = pixels
        .iter()
        .map(|p| [p[0] as f32, p[1] as f32, 0.0, 0.0])
        .collect();
    let args = ProbeArgs {
        count: [pixels.len() as u32, samples, groups, 0],
        view: [0.0; 4],
    };
    let bytes = probe_run(
        device,
        "sampler_cs",
        (seed, frame, planted),
        args,
        Mat::default(),
        &dirs,
        u64::from(n) * 16,
        n,
    );
    let words: Vec<u32> = unpacked(&bytes);
    words.chunks(4).flat_map(|w| [w[0], w[1]]).collect()
}

pub fn lobe_draws(
    device: &Device,
    lobe: (u32, Mat),
    view: f64,
    count: u32,
    seed: u32,
    planted: u32,
) -> Vec<[f32; 5]> {
    let args = ProbeArgs {
        count: [lobe.0, count, seed, planted],
        view: view_of(view),
    };
    let bytes = probe_run(
        device,
        "lobe_cs",
        (0, 0, planted),
        args,
        lobe.1,
        &[[0.0; 4]],
        u64::from(count) * 32,
        count,
    );
    let v: Vec<f32> = unpacked(&bytes);
    v.chunks(8)
        .map(|c| {
            let w = (c[4] + c[5] + c[6]) / 3.0;
            if c[3] > 0.0 {
                [c[0], c[1], c[2], c[3], w]
            } else {
                [0.0, 0.0, 0.0, 0.0, 0.0]
            }
        })
        .collect()
}

pub fn lobe_values(
    device: &Device,
    lobe: (u32, Mat),
    view: f64,
    dirs: &[[f32; 3]],
    planted: u32,
) -> Vec<[f32; 2]> {
    let n = dirs.len() as u32;
    let args = ProbeArgs {
        count: [lobe.0, n, 0, planted],
        view: view_of(view),
    };
    let padded: Vec<[f32; 4]> = dirs.iter().map(|d| [d[0], d[1], d[2], 0.0]).collect();
    let bytes = probe_run(
        device,
        "lobe_eval_cs",
        (0, 0, planted),
        args,
        lobe.1,
        &padded,
        u64::from(n) * 16,
        n,
    );
    let v: Vec<f32> = unpacked(&bytes);
    v.chunks(4)
        .map(|c| [c[3], (c[0] + c[1] + c[2]) / 3.0])
        .collect()
}
