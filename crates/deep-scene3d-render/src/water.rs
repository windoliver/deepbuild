//! Material: water (#166): the water's parts drawn after the geometry and the mirror's view, in
//! two steps. Each part's rest mesh, moved by its waves in the vertex stage, draws into the
//! geometry pass's multisampled object-ID and depth targets as any solid does (its depth the
//! surface's at the pixel's centre), and those resolve again; then one pass over the pixels whose
//! ID is a water part shades them: the bed behind (copies of the opaque scene's color and depth)
//! tinted by its distance below, under the mirror's picture moved along the bent normal, with foam
//! where the waves grow steep and along the wake. It keeps nothing from frame to frame, so seeking
//! equals playing.

use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::{Scene, Shape};
use deep_canvas_scene3d::water::{
    Swell, Water, MAX_RINGS, MAX_WAKE, MAX_WAVES, RING_GRID, SEA_DRAWN, SEA_WAVES,
};
use deep_gpu::counted::CountedView as _;
use deep_gpu::counted::Written;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

use crate::{DEPTH, IDS_MS, LINEAR, WATER_PASS};
use deep_gpu::degradations::Pipelined as _;

const SOURCE: &str = include_str!("water.wgsl");
/// #3033: a sea's waves, compiled after water.wgsl for water that has a sea.
const SEA: &str = include_str!("sea.wgsl");

/// #3033: water.wgsl as water with a sea compiles it: the list's `waves_scaled` gives way to
/// sea.wgsl's, which draws the waves the vertex stage sums, and the pixel's normal reads the
/// whole table, which water.wgsl's uniform ends with. Water without a sea compiles water.wgsl as
/// it is and reads none of the table.
fn sea_source() -> String {
    let swaps = [
        ("fn waves_scaled(", "fn waves_listed("),
        (
            "    let w = waves_scaled(rest, t, scale);",
            "    let w = sea_shaded(rest, scale, xy, z, size, p, v, facing);",
        ),
        // The pixel's waves carry no height, so the plate's level reads the drawn ones'.
        (
            "        let level = p.y - w.offset.y;",
            "        let level = p.y - waves_scaled(rest, t, scale).offset.y;",
        ),
    ];
    let mut source = SOURCE.to_string();
    for (from, to) in swaps {
        assert_eq!(source.matches(from).count(), 1, "water.wgsl holds {from}");
        source = source.replace(from, to);
    }
    source + SEA
}

/// The most water parts one view shades.
pub const MAX_PARTS: usize = 8;
/// The `reflection` target's format: the mirror's lookup, linear, f16 RGBA.
pub const REFLECTION: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
/// #268: the `foam` target's format: the water's foam share, f32.
pub const FOAM: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;
/// #968: the `normal` target's format: the water's shaded normal, world space, f16 RGBA.
pub const NORMAL: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
// wide-target: the reflection walk's world hit point in metres and its hit flag, read back by the
// `reflection_hit` target (#1385): a half float carries 11 significant bits, so past 2,048 m a
// coordinate steps by 2 m and lands outside the 1 m height cell the walk hit.
pub const HIT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;

/// The water's wrong program, reachable only through `deep-gpu --planted`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// Foam that keeps a running value from frame to frame, as a simulation would.
    pub foam_keeps_state: bool,
    /// #268: waves that ignore the shore's field, at full amplitude by the shore.
    pub calm_ignores_shore: bool,
    /// #968: a flow in one phase, its offset jumping back at every wrap.
    pub flow_single_phase: bool,
    /// #3034: the surface from below drawn with an index of 1, whatever the water's: no cone, so
    /// it shows what is above it at every angle and mirrors nothing.
    pub no_cone: bool,
    /// #3034: under water, a color dims by its point's depth below the surface in place of the
    /// distance seen.
    pub tint_by_depth: bool,
    pub planar_mirror: bool,
}

deep_gpu::paired! { params: "water.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    clip: [[f32; 4]; 4],
    unclip: [[f32; 4]; 4],
    model: [[f32; 4]; 3],
    eye: [f32; 4],
    dirs: [[f32; 4]; MAX_WAVES],
    amps: [[f32; 4]; MAX_WAVES],
    counts: [f32; 4],
    drift: [f32; 4],
    absorption: [f32; 4],
    look: [f32; 4],
    sun: [f32; 4],
    ambient: [f32; 4],
    wake: [f32; 4],
    pick: [u32; 4],
    parts: [[u32; 4]; 2],
    // #268: the shore's field: its origin, 1 ÷ cell and reach; foam's width, strength and
    // breakup, and shade; calm's near and far, the footprint's reach and whether it's on; its
    // cells along x and z and the planted calm.
    shore: [[f32; 4]; 3],
    shore_dims: [u32; 4],
    // #968: the flow's grid: its origin, 1 ÷ cell and the cycle; foam's speed (negative with
    // none); its cells along x and z, whether the water flows, and the planted single phase.
    flow: [[f32; 4]; 2],
    flow_dims: [u32; 4],
    // #2760: how many rings touches keep alive, then their speed, span and strength; and the
    // grid over them: its origin and its cells per m.
    touch: [f32; 4],
    touch_grid: [f32; 4],
    // #3034: whether the frame is under water, the index of refraction and the planted tint; and
    // what a ray shows above the water where nothing stands and no sky's pass draws, w 1 when so.
    under: [f32; 4],
    above: [f32; 4],
    ground: [[f32; 4]; 2],
    ground_dims: [u32; 4],
    sky: [[f32; 4]; 2],
    // #3033: a sea's table, longest first, four waves a lane (sea.wgsl draws its first
    // SEA_DRAWN in the vertex stage). x: its shortest wave's wavenumber. Then, a lane each:
    // the waves' wavenumbers along their headings (x, then z), their phases at t, their
    // wavenumbers, their amplitudes, their slopes along their headings (x, then z) and their
    // steepness's share of those slopes.
    sea: [f32; 4],
    sea_kx: [[f32; 4]; SEA_WAVES / 4],
    sea_kz: [[f32; 4]; SEA_WAVES / 4],
    sea_at: [[f32; 4]; SEA_WAVES / 4],
    sea_k: [[f32; 4]; SEA_WAVES / 4],
    sea_a: [[f32; 4]; SEA_WAVES / 4],
    sea_sx: [[f32; 4]; SEA_WAVES / 4],
    sea_sz: [[f32; 4]; SEA_WAVES / 4],
    sea_steep: [[f32; 4]; SEA_WAVES / 4],
}
}
const _: () = assert!(SEA_WAVES == 64 && SEA_DRAWN == 16);

/// The light the water's foam and its fill read.
#[derive(Clone, Copy, Debug, Default)]
pub struct Lighting {
    /// Toward the sun, and its radiance off a white surface facing it.
    pub toward: [f64; 3],
    pub sun: f64,
    /// The sky's ambient radiance, linear.
    pub ambient: [f64; 3],
}

impl Lighting {
    /// The scene's: its key sun's, and its sky's ambient light.
    pub(crate) fn of(scene: &Scene) -> Lighting {
        let sun = scene.sun.as_ref();
        Lighting {
            toward: sun.map_or([0.0, 1.0, 0.0], |s| s.toward),
            sun: sun.map_or(0.0, |s| s.illuminance / std::f64::consts::PI),
            ambient: scene.sky.as_ref().map_or([0.3; 3], |s| s.ambient[0]),
        }
    }
}

/// #3034: the color deep water takes: its absorption color under the sky's ambient light, as
/// the shading pass fills with it.
fn deep(scene: &Scene, water: &Water) -> [f64; 3] {
    let lit = Lighting::of(scene).ambient;
    std::array::from_fn(|k| water.absorption[k] * lit[k])
}

/// #3034: what scene3d.wgsl's `Env` holds of a frame under water: the eye (w 1 in perspective);
/// the surface at rest, 1 ÷ the absorption's depth, and 1 where a ray is in the water up to the
/// surface or 2 where all of it is, as in the view the water's mirror draws; and the color deep
/// water takes, w 1 for the planted tint by the depth below the surface.
pub(crate) fn under(scene: &Scene, planted: Planted) -> Option<[[f32; 4]; 3]> {
    let (top, w) = (scene.under?, scene.water.as_ref()?);
    let cam = &scene.camera;
    let whole = if top.is_finite() { 1.0 } else { 2.0 };
    Some([
        crate::v4(cam.eye, f64::from(u8::from(cam.perspective))),
        [w.level as f32, (1.0 / w.depth) as f32, whole, 0.0],
        crate::v4(deep(scene, w), f64::from(u8::from(planted.tint_by_depth))),
    ])
}

/// #3034: under water, where a ray that meets nothing ends when the sky's pass draws no
/// background: the color deep water takes.
pub(crate) fn far(scene: &Scene) -> Option<[f64; 3]> {
    let under = scene.under.is_some() && !crate::left_out::shows_sky(scene);
    Some(deep(scene, scene.water.as_ref().filter(|_| under)?))
}

/// What a frame's water reads from the frame around it.
pub struct Frame<'a> {
    /// The frame's clip (column-major), its eye, and whether depth grows nearer.
    pub camera: &'a [f64; 16],
    pub reversed: bool,
    /// The targets' size.
    pub size: [u32; 2],
    /// The mirror's picture and strength, when the water reflects through one.
    pub mirror: Option<(&'a wgpu::TextureView, f64)>,
    pub picks: &'a BTreeMap<String, u32>,
    pub lighting: Lighting,
    pub planted: Planted,
    /// #3034: what a ray shows above the water where nothing stands, linear, in a frame whose
    /// sky draws no background: the ground.
    pub above: Option<[f64; 3]>,
}

/// The geometry pass's object IDs and depth resolved again, with the pass's timestamps.
pub type Resolve = Box<
    dyn for<'a> FnOnce(&mut wgpu::CommandEncoder, Option<wgpu::RenderPassTimestampWrites<'a>>)
        + Send,
>;

/// The targets a frame's water job draws into, and the resolve it runs again.
pub struct Targets {
    pub linear: (wgpu::Texture, wgpu::TextureView),
    pub ids_ms: wgpu::TextureView,
    pub depth_ms: wgpu::TextureView,
    pub reflection: Option<wgpu::TextureView>,
    pub foam: Option<wgpu::TextureView>,
    pub normal: Option<wgpu::TextureView>,
    pub hit: Option<wgpu::TextureView>,
    pub resolve: Resolve,
}

pub struct Waterer {
    /// #3033: whether its pipelines draw a sea's table or a list's waves.
    pub(crate) sea: bool,
    layout: wgpu::BindGroupLayout,
    ids: wgpu::RenderPipeline,
    faced: wgpu::RenderPipeline,
    /// The shading pass by which of the `reflection` (1) and `foam` (2) targets it writes.
    shade: [wgpu::RenderPipeline; 4],
    /// #968: the pass writing the `normal` target alone.
    normals: wgpu::RenderPipeline,
    hits: wgpu::RenderPipeline,
    /// The pass copying the depth target into the bed's depth, and its layout.
    bed_copy: wgpu::RenderPipeline,
    bed_layout: wgpu::BindGroupLayout,
    /// Each sample's IDs and depth, for the shading pass, and their bind group with the two
    /// targets it binds.
    samples_layout: wgpu::BindGroupLayout,
    samples: Option<([wgpu::TextureView; 3], wgpu::BindGroup)>,
    sampler: wgpu::Sampler,
    /// The bed: copies of the opaque scene's color and depth at the targets' size.
    bed: Option<Bed>,
    /// A 1 × 1 stand-in for the mirror's picture when the water has none.
    stub: wgpu::TextureView,
    /// #268: the shore's field uploaded, by its key, and a 1 × 1 stand-in with none.
    field: Option<(String, wgpu::TextureView)>,
    no_field: wgpu::TextureView,
    /// #968: the flow's grid uploaded, by its key, and a 1 × 1 stand-in with none.
    flow: Option<(String, wgpu::TextureView)>,
    no_flow: wgpu::TextureView,
    ground: Option<(String, wgpu::TextureView)>,
    no_ground: wgpu::TextureView,
    faces: Option<([u32; 2], wgpu::TextureView)>,
    no_faces: wgpu::TextureView,
    msaa: u32,
    /// The rest meshes uploaded, by their shape's hash.
    meshes: BTreeMap<u64, (wgpu::Buffer, wgpu::Buffer, u32)>,
    /// The planted foam's running values.
    kept: wgpu::Buffer,
    /// The wake's path, written where a frame's differs from the last one's.
    path: wgpu::Buffer,
    path_written: Written,
    /// #2760: the rings touches keep alive and the grid's cells over them, each written where a
    /// frame's differ from the last one's.
    touches: wgpu::Buffer,
    touches_written: Written,
    cells: wgpu::Buffer,
    cells_written: Written,
    /// Each part's uniform and bind group, in the order the parts draw.
    parts: Vec<Part>,
    /// This frame's parts: each one's bind group and rest mesh.
    draws: Vec<(wgpu::BindGroup, wgpu::Buffer, wgpu::Buffer, u32)>,
    /// Where on the targets the parts can draw this frame: [x, y, width, height] in px.
    rect: [u32; 4],
    sloped: bool,
}

/// The px rectangle [x, y, width, height] of `size` that holds the world box `[lo, hi]` under
/// `clip` (column-major), padded by 2 px; the whole of `size` when a corner is behind the eye.
fn screen_rect(clip: &[f64; 16], [lo, hi]: [[f64; 3]; 2], size: [u32; 2]) -> [u32; 4] {
    let [w, h] = size.map(f64::from);
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0.0f64, 0.0f64);
    for c in 0..8 {
        let p = [
            if c & 1 == 0 { lo[0] } else { hi[0] },
            if c & 2 == 0 { lo[1] } else { hi[1] },
            if c & 4 == 0 { lo[2] } else { hi[2] },
            1.0,
        ];
        let q: [f64; 4] = std::array::from_fn(|r| (0..4).map(|k| clip[k * 4 + r] * p[k]).sum());
        if q[3] <= 1e-6 {
            return [0, 0, size[0], size[1]];
        }
        let (x, y) = ((q[0] / q[3] + 1.0) * 0.5 * w, (1.0 - q[1] / q[3]) * 0.5 * h);
        (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
    }
    let clamp = |v: f64, m: f64| v.clamp(0.0, m) as u32;
    let (a, b) = (clamp(x0.floor() - 2.0, w), clamp(y0.floor() - 2.0, h));
    let (c, d) = (clamp(x1.ceil() + 2.0, w), clamp(y1.ceil() + 2.0, h));
    [a, b, c.saturating_sub(a), d.saturating_sub(b)]
}

/// One water part's uniform, written where a frame's differs from the last one's, and its bind
/// group with the six targets it binds.
struct Part {
    uniform: wgpu::Buffer,
    written: Written,
    bind: Option<([wgpu::TextureView; 8], wgpu::BindGroup)>,
}

#[derive(Clone)]
struct Bed {
    size: [u32; 2],
    color: wgpu::Texture,
    color_view: wgpu::TextureView,
    depth_view: wgpu::TextureView,
    /// The depth target as `bed_fs` reads it.
    source: wgpu::BindGroup,
}

/// #268: the shore's field, a cell a texel: two 16-bit values packed (shore.rs's `Field`).
const FIELD: wgpu::TextureFormat = wgpu::TextureFormat::R32Uint;
/// #968: the flow's grid, a cell a texel: its velocity in m/s along x and z.
const FLOW: wgpu::TextureFormat = wgpu::TextureFormat::Rg32Float;
const GROUND: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;
const FACES: wgpu::TextureFormat = wgpu::TextureFormat::Rg16Float;

/// The bed's depth: f32 a pixel, as the depth target held it.
const BED_DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;

/// 4 × 4 column-major f64 to f32 columns.
fn columns(m: &[f64; 16]) -> [[f32; 4]; 4] {
    std::array::from_fn(|c| std::array::from_fn(|r| m[c * 4 + r] as f32))
}

/// The inverse of a 4 × 4 column-major matrix, by cofactors in f64.
pub fn inverse(m: &[f64; 16]) -> [f64; 16] {
    let a = |r: usize, c: usize| m[c * 4 + r];
    let minor = |r: usize, c: usize| {
        let rows: Vec<usize> = (0..4).filter(|&i| i != r).collect();
        let cols: Vec<usize> = (0..4).filter(|&j| j != c).collect();
        let e = |i: usize, j: usize| a(rows[i], cols[j]);
        e(0, 0) * (e(1, 1) * e(2, 2) - e(1, 2) * e(2, 1))
            - e(0, 1) * (e(1, 0) * e(2, 2) - e(1, 2) * e(2, 0))
            + e(0, 2) * (e(1, 0) * e(2, 1) - e(1, 1) * e(2, 0))
    };
    let sign = |k: usize| if k.is_multiple_of(2) { 1.0 } else { -1.0 };
    let det: f64 = (0..4).map(|c| a(0, c) * sign(c) * minor(0, c)).sum();
    let mut inv = [0.0; 16];
    for r in 0..4 {
        for c in 0..4 {
            // inv[r][c] = cofactor[c][r] ÷ det, stored column-major.
            inv[c * 4 + r] = sign(r + c) * minor(c, r) / det;
        }
    }
    inv
}

impl Waterer {
    pub fn new(device: &Device, reversed: bool, samples: u32, sea: bool) -> Self {
        let d = &device.device;
        let source: std::borrow::Cow<'static, str> = match sea {
            true => sea_source().into(),
            false => SOURCE.into(),
        };
        let both = wgpu::ShaderStages::VERTEX_FRAGMENT;
        let frag = wgpu::ShaderStages::FRAGMENT;
        let entry = |binding, visibility, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility,
            ty,
            count: None,
        };
        let buffer = |ty| wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        };
        let tex = |sample_type| wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        };
        // The geometry pass's own targets, read a sample at a time (plain textures at one sample).
        let sampled = |sample_type| wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: samples > 1,
        };
        let unfiltered = wgpu::TextureSampleType::Float { filterable: false };
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(WATER_PASS),
            entries: &[
                entry(0, both, buffer(wgpu::BufferBindingType::Uniform)),
                entry(1, frag, tex(unfiltered)),
                entry(2, frag, tex(unfiltered)),
                entry(
                    3,
                    frag,
                    tex(wgpu::TextureSampleType::Float { filterable: true }),
                ),
                entry(
                    4,
                    frag,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                ),
                entry(
                    5,
                    frag,
                    buffer(wgpu::BufferBindingType::Storage { read_only: true }),
                ),
                entry(
                    6,
                    frag,
                    buffer(wgpu::BufferBindingType::Storage { read_only: false }),
                ),
                entry(7, frag, tex(wgpu::TextureSampleType::Uint)),
                entry(8, frag, tex(wgpu::TextureSampleType::Depth)),
                entry(9, both, tex(wgpu::TextureSampleType::Uint)),
                entry(10, frag, tex(unfiltered)),
                entry(
                    11,
                    frag,
                    buffer(wgpu::BufferBindingType::Storage { read_only: true }),
                ),
                entry(
                    12,
                    frag,
                    buffer(wgpu::BufferBindingType::Storage { read_only: true }),
                ),
                entry(13, frag, tex(unfiltered)),
            ],
        });
        // Group 2, the shading pass's alone: the mesh pass writes these targets.
        let samples_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(WATER_PASS),
            entries: &[
                entry(0, frag, sampled(wgpu::TextureSampleType::Uint)),
                entry(1, frag, sampled(wgpu::TextureSampleType::Depth)),
                entry(2, frag, sampled(unfiltered)),
            ],
        });
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(WATER_PASS),
            source: wgpu::ShaderSource::Wgsl(if samples == 1 {
                source
                    .replace("multisampled_2d", "2d")
                    .replace("SAMPLES: i32 = 4", "SAMPLES: i32 = 1")
                    .into()
            } else {
                source
            }),
        });
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(WATER_PASS),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let mesh = |entry: &str, targets: &[Option<wgpu::ColorTargetState>]| {
            d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(WATER_PASS),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("mesh_vs"),
                    compilation_options: Default::default(),
                    buffers: &[Some(wgpu::VertexBufferLayout {
                        array_stride: 12,
                        step_mode: wgpu::VertexStepMode::Vertex,
                        attributes: &wgpu::vertex_attr_array![0 => Float32x3],
                    })],
                },
                // Both faces: a wave's far slope seen from a low eye still draws.
                primitive: Default::default(),
                depth_stencil: Some(wgpu::DepthStencilState {
                    format: DEPTH,
                    depth_write_enabled: Some(true),
                    depth_compare: Some(if reversed {
                        wgpu::CompareFunction::GreaterEqual
                    } else {
                        wgpu::CompareFunction::LessEqual
                    }),
                    stencil: Default::default(),
                    bias: Default::default(),
                }),
                multisample: wgpu::MultisampleState {
                    count: samples,
                    ..Default::default()
                },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(entry),
                    compilation_options: Default::default(),
                    targets,
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let written = |format| {
            Some(wgpu::ColorTargetState {
                format,
                blend: None,
                write_mask: wgpu::ColorWrites::ALL,
            })
        };
        let ids = mesh("ids_fs", &[written(IDS_MS)]);
        let faced = mesh("faced_fs", &[written(IDS_MS), written(FACES)]);
        let shade_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(WATER_PASS),
            bind_group_layouts: &[Some(&layout), None, Some(&samples_layout)],
            immediate_size: 0,
        });
        let target = |format| wgpu::ColorTargetState {
            format,
            blend: None,
            write_mask: wgpu::ColorWrites::ALL,
        };
        let shade = |entry: &str, targets: &[Option<wgpu::ColorTargetState>]| {
            d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(WATER_PASS),
                layout: Some(&shade_layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("full_vs"),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(entry),
                    compilation_options: Default::default(),
                    targets,
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let normals = shade("normal_fs", &[Some(target(NORMAL))]);
        let hits = shade("hit_fs", &[Some(target(HIT))]);
        let shade = std::array::from_fn(|k| {
            let targets = [
                Some(target(LINEAR)),
                (k & 1 != 0).then(|| target(REFLECTION)),
                (k & 2 != 0).then(|| target(FOAM)),
            ];
            shade(
                "shade_fs",
                &targets[..if k & 2 != 0 { 3 } else { 1 + (k & 1) }],
            )
        });
        let bed_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(WATER_PASS),
            entries: &[entry(0, frag, tex(wgpu::TextureSampleType::Depth))],
        });
        let bed_copy = d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(WATER_PASS),
            layout: Some(&d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(WATER_PASS),
                bind_group_layouts: &[None, Some(&bed_layout)],
                immediate_size: 0,
            })),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("full_vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("bed_fs"),
                compilation_options: Default::default(),
                targets: &[Some(BED_DEPTH.into())],
            }),
            multiview_mask: None,
            cache: None,
        });
        let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
            label: Some(WATER_PASS),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            ..Default::default()
        });
        let stub = crate::texture2d(
            d,
            WATER_PASS,
            [1, 1],
            LINEAR,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let no_field = crate::texture2d(
            d,
            WATER_PASS,
            [1, 1],
            FIELD,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let no_flow = crate::texture2d(
            d,
            WATER_PASS,
            [1, 1],
            FLOW,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let no_ground = crate::texture2d(
            d,
            WATER_PASS,
            [1, 1],
            GROUND,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let no_faces = crate::multisampled(
            d,
            samples,
            WATER_PASS,
            [1, 1],
            FACES,
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
        )
        .counted_view(&Default::default());
        let kept = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(WATER_PASS),
            size: 1024 * 4,
            usage: wgpu::BufferUsages::STORAGE,
            mapped_at_creation: false,
        });
        let path = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(WATER_PASS),
            size: (MAX_WAKE * std::mem::size_of::<[f32; 2]>()) as u64,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let ring_buffer = |size: usize| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some(WATER_PASS),
                size: size as u64,
                usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        };
        let touches = ring_buffer(MAX_PARTS * MAX_RINGS * std::mem::size_of::<[f32; 4]>());
        // A bit a ring for each cell, 32 a word.
        let cells = ring_buffer(RING_GRID * RING_GRID * MAX_PARTS * MAX_RINGS / 8);
        Waterer {
            sea,
            layout,
            ids,
            faced,
            shade,
            normals,
            hits,
            bed_copy,
            bed_layout,
            samples_layout,
            samples: None,
            sampler,
            bed: None,
            stub,
            field: None,
            no_field,
            flow: None,
            no_flow,
            ground: None,
            no_ground,
            faces: None,
            no_faces,
            msaa: samples,
            meshes: BTreeMap::new(),
            kept,
            path,
            path_written: Written::default(),
            touches,
            touches_written: Written::default(),
            cells,
            cells_written: Written::default(),
            parts: Vec::new(),
            draws: Vec::new(),
            rect: [0; 4],
            sloped: false,
        }
    }

    pub fn free_targets(&mut self) {
        (self.bed, self.samples, self.faces, self.parts, self.draws) = Default::default();
    }

    /// This frame's draws: each water part of `scene` with its waves at t, reading the resolved
    /// `ids` and `depth` the job resolves again.
    #[allow(clippy::too_many_arguments)]
    pub fn prepare(
        &mut self,
        device: &Device,
        scene: &Scene,
        water: &Water,
        frame: &Frame<'_>,
        ids: &wgpu::TextureView,
        depth: &wgpu::TextureView,
        [ids_ms, depth_ms]: [&wgpu::TextureView; 2],
    ) {
        let d = &device.device;
        let size = frame.size;
        if self.bed.as_ref().is_none_or(|b| b.size != size) {
            let color = crate::texture2d(
                d,
                "scene3d.water bed",
                size,
                LINEAR,
                wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            );
            let bed_depth = crate::texture2d(
                d,
                "scene3d.water bed depth",
                size,
                BED_DEPTH,
                wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
            );
            let source = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(WATER_PASS),
                layout: &self.bed_layout,
                entries: &[wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(depth),
                }],
            });
            self.bed = Some(Bed {
                size,
                color_view: color.counted_view(&Default::default()),
                depth_view: bed_depth.counted_view(&Default::default()),
                color,
                source,
            });
        }
        let Some(bed) = self.bed.clone() else {
            return;
        };
        let sloped = water.ground.is_some();
        if sloped && self.faces.as_ref().is_none_or(|(held, _)| *held != size) {
            let faces = crate::multisampled(
                d,
                self.msaa,
                "scene3d.water faces",
                size,
                FACES,
                wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
            );
            self.faces = Some((size, faces.counted_view(&Default::default())));
        }
        let faces = match (sloped, &self.faces) {
            (true, Some((_, view))) => view,
            _ => &self.no_faces,
        };
        let sampled = [ids_ms, depth_ms, faces];
        if !self
            .samples
            .as_ref()
            .is_some_and(|(held, _)| held.iter().eq(sampled))
        {
            let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(WATER_PASS),
                layout: &self.samples_layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::TextureView(ids_ms),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: wgpu::BindingResource::TextureView(depth_ms),
                    },
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: wgpu::BindingResource::TextureView(faces),
                    },
                ],
            });
            self.samples = Some((sampled.map(Clone::clone), bind));
        }
        let mut dirs = [[0f32; 4]; MAX_WAVES];
        let mut amps = [[0f32; 4]; MAX_WAVES];
        for (i, w) in water.waves.iter().take(MAX_WAVES).enumerate() {
            dirs[i] = [
                w.dir[0] as f32,
                w.dir[1] as f32,
                w.k() as f32,
                w.omega() as f32,
            ];
            amps[i] = [w.amplitude as f32, w.steepness as f32, 0.0, 0.0];
        }
        // #3033: a sea's table, longest first.
        let rows: &[Swell] = match &water.sea {
            Some(sea) => &sea.rows,
            None => &[],
        };
        let mut sea_waves = [[[0f32; 4]; SEA_WAVES / 4]; 8];
        let mut shortest = 0f64;
        for (i, r) in rows.iter().take(SEA_WAVES).enumerate() {
            let w = &r.wave;
            let (k, a) = (w.k(), w.amplitude);
            // Its phase at the frame's t, wrapped here in f64 so a long film keeps it.
            let at = (r.phase - k * r.speed * water.t).rem_euclid(std::f64::consts::TAU);
            let lane = [
                k * w.dir[0],
                k * w.dir[1],
                at,
                k,
                a,
                k * a * w.dir[0],
                k * a * w.dir[1],
                w.steepness * k * a,
            ];
            for (field, v) in lane.into_iter().enumerate() {
                sea_waves[field][i / 4][i % 4] = v as f32;
            }
            shortest = shortest.max(k);
        }
        let sea = [shortest as f32, 0.0, 0.0, 0.0];
        let [sea_kx, sea_kz, sea_at, sea_k, sea_a, sea_sx, sea_sz, sea_steep] = sea_waves;
        let wake = water.wake.as_ref().filter(|w| w.path.len() >= 2);
        let path: Vec<[f32; 2]> = match wake {
            Some(w) => w
                .path
                .iter()
                .take(MAX_WAKE)
                .map(|p| [p[0] as f32, p[1] as f32])
                .collect(),
            None => vec![[0.0; 2]; 2],
        };
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.path, &self.path_written, bytemuck::cast_slice(&path))
        });
        // #2760: each ring a touch keeps alive: its centre and its age.
        let touches: Vec<[f32; 4]> = water
            .rings
            .iter()
            .flat_map(|r| r.alive())
            .take(MAX_PARTS * MAX_RINGS)
            .map(|(c, age)| [c.at[0] as f32, c.at[1] as f32, age as f32, 0.0])
            .collect();
        let mut touch_grid = [0f32; 4];
        if let Some(r) = water.rings.as_ref().filter(|_| !touches.is_empty()) {
            let cells = r.cells(MAX_PARTS * MAX_RINGS);
            touch_grid = [
                cells.origin[0] as f32,
                cells.origin[1] as f32,
                cells.per_m[0] as f32,
                cells.per_m[1] as f32,
            ];
            deep_gpu::alloc::outside(|| {
                let (queue, masks) = (&device.queue, bytemuck::cast_slice(&cells.masks));
                queue.write_changed(&self.cells, &self.cells_written, masks);
                queue.write_changed(
                    &self.touches,
                    &self.touches_written,
                    bytemuck::cast_slice(&touches),
                )
            });
        }
        let touch = water.rings.as_ref().map_or([0f32; 4], |r| {
            [
                touches.len() as f32,
                r.speed as f32,
                r.span as f32,
                r.strength as f32,
            ]
        });
        let (cell, slot, back) = water.rain_grid();
        let flip = 2.0 * scene.camera.centre[0] / f64::from(scene.size[0]);
        let unclip = inverse(frame.camera);
        let mut parts = [[0u32; 4]; 2];
        let ids_of: Vec<u32> = water
            .parts
            .iter()
            .filter_map(|p| frame.picks.get(p).copied())
            .take(MAX_PARTS)
            .collect();
        for (k, id) in ids_of.iter().enumerate() {
            parts[k / 4][k % 4] = *id;
        }
        let l = frame.lighting;
        // #268: the shore's field, uploaded once per key.
        let shore = water
            .shore
            .as_ref()
            .and_then(|s| Some((s, s.field.as_ref()?)));
        if let Some((_, f)) = shore {
            if self.field.as_ref().is_none_or(|(k, _)| *k != f.key) {
                let texture = d.create_texture_with_data(
                    &device.queue,
                    &wgpu::TextureDescriptor {
                        label: Some("scene3d.water shore"),
                        size: crate::extent(f.dims),
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: FIELD,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    },
                    wgpu::util::TextureDataOrder::LayerMajor,
                    bytemuck::cast_slice(&f.cells),
                );
                self.field = Some((f.key.clone(), texture.counted_view(&Default::default())));
            }
        }
        let field_view = match (shore, &self.field) {
            (Some(_), Some((_, v))) => v.clone(),
            _ => self.no_field.clone(),
        };
        let shore_params = shore.map_or([[0f32; 4]; 3], |(s, f)| {
            [
                [
                    f.origin[0] as f32,
                    f.origin[1] as f32,
                    (1.0 / f.cell) as f32,
                    f.reach as f32,
                ],
                [
                    s.width as f32,
                    s.strength as f32,
                    s.breakup as f32,
                    s.shade as f32,
                ],
                [s.near as f32, s.far as f32, f.cover_reach() as f32, 1.0],
            ]
        });
        let shore_dims = shore.map_or([0u32; 4], |(_, f)| {
            [
                f.dims[0],
                f.dims[1],
                u32::from(frame.planted.calm_ignores_shore),
                0,
            ]
        });
        // #968: the flow's grid, uploaded once per key.
        let flow = water
            .flow
            .as_ref()
            .and_then(|f| Some((f, f.grid.as_ref()?)));
        if let Some((_, g)) = flow {
            if self.flow.as_ref().is_none_or(|(k, _)| *k != g.key) {
                let texture = d.create_texture_with_data(
                    &device.queue,
                    &wgpu::TextureDescriptor {
                        label: Some("scene3d.water flow"),
                        size: crate::extent(g.dims),
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: FLOW,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    },
                    wgpu::util::TextureDataOrder::LayerMajor,
                    bytemuck::cast_slice(&g.cells),
                );
                self.flow = Some((g.key.clone(), texture.counted_view(&Default::default())));
            }
        }
        let flow_view = match (flow, &self.flow) {
            (Some(_), Some((_, v))) => v.clone(),
            _ => self.no_flow.clone(),
        };
        let flow_params = [
            flow.map_or([0f32; 4], |(f, g)| {
                [
                    g.origin[0] as f32,
                    g.origin[1] as f32,
                    (1.0 / g.cell) as f32,
                    f.cycle as f32,
                ]
            }),
            [water.foam_speed.map_or(-1.0, |s| s as f32), 0.0, 0.0, 0.0],
        ];
        let flow_dims = flow.map_or([0u32; 4], |(_, g)| {
            [
                g.dims[0],
                g.dims[1],
                1,
                u32::from(frame.planted.flow_single_phase),
            ]
        });
        if let Some(g) = &water.ground {
            if self.ground.as_ref().is_none_or(|(k, _)| *k != g.key) {
                let h = &g.heights;
                let cells: Vec<f32> = h.h.iter().map(|y| (y + h.centre[1]) as f32).collect();
                let texture = d.create_texture_with_data(
                    &device.queue,
                    &wgpu::TextureDescriptor {
                        label: Some("scene3d.water ground"),
                        size: crate::extent([h.cols as u32, h.rows as u32]),
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: GROUND,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    },
                    wgpu::util::TextureDataOrder::LayerMajor,
                    bytemuck::cast_slice(&cells),
                );
                self.ground = Some((g.key.clone(), texture.counted_view(&Default::default())));
            }
        }
        let ground_view = match (&water.ground, &self.ground) {
            (Some(_), Some((_, v))) => v.clone(),
            _ => self.no_ground.clone(),
        };
        let ground = water.ground.as_ref().map_or([[0f32; 4]; 2], |g| {
            let h = &g.heights;
            let [lo, hi] = h.aabb();
            [
                [
                    lo[0] as f32,
                    lo[2] as f32,
                    (h.size[0] / (h.cols - 1) as f64) as f32,
                    (h.size[1] / (h.rows - 1) as f64) as f32,
                ],
                [g.top as f32, hi[1] as f32, 0.0, 0.0],
            ]
        });
        let ground_dims = water.ground.as_ref().map_or([0u32; 4], |g| {
            [
                g.heights.cols as u32,
                g.heights.rows as u32,
                g.cap,
                1 | (2 * u32::from(frame.planted.planar_mirror)),
            ]
        });
        let sky = scene
            .sky
            .as_ref()
            .map_or([crate::v4(l.ambient, 0.0); 2], |s| {
                [crate::v4(s.top, 0.0), crate::v4(s.low, 0.0)]
            });
        self.draws.clear();
        // The parts' world box at rest, grown by the waves' summed amplitude: no vertex moves
        // further. A sea moves its vertices by the waves the vertex stage draws.
        let drawn = rows.iter().take(SEA_DRAWN).map(|r| &r.wave);
        let reach: f64 = water.waves.iter().chain(drawn).map(|w| w.amplitude).sum();
        let mut bounds = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];
        for solid in scene.layers.iter().flat_map(|l| &l.solids) {
            if !water.parts.contains(&solid.id) || !scene.camera.draws(&solid.id) {
                continue;
            }
            let (Shape::Built(hash), Some(mesh)) = (solid.shape, &solid.mesh) else {
                continue;
            };
            let (vertices, indices, count) = self
                .meshes
                .entry(hash)
                .or_insert_with(|| {
                    let p: Vec<[f32; 3]> =
                        mesh.positions.iter().map(|q| q.map(|v| v as f32)).collect();
                    let v = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some(WATER_PASS),
                        contents: bytemuck::cast_slice(&p),
                        usage: wgpu::BufferUsages::VERTEX,
                    });
                    let i = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some(WATER_PASS),
                        contents: bytemuck::cast_slice(&mesh.indices),
                        usage: wgpu::BufferUsages::INDEX,
                    });
                    (v, i, mesh.indices.len() as u32)
                })
                .clone();
            let [lo, hi] = mesh.bounds();
            for c in 0..8 {
                let p = [
                    if c & 1 == 0 { lo[0] } else { hi[0] },
                    if c & 2 == 0 { lo[1] } else { hi[1] },
                    if c & 4 == 0 { lo[2] } else { hi[2] },
                ];
                let m = &solid.model;
                for r in 0..3 {
                    let v = m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3];
                    bounds[0][r] = bounds[0][r].min(v - reach);
                    bounds[1][r] = bounds[1][r].max(v + reach);
                }
            }
            let params = Params {
                clip: columns(frame.camera),
                unclip: columns(&unclip),
                model: solid.model.map(|r| r.map(|v| v as f32)),
                eye: [
                    scene.camera.eye[0] as f32,
                    scene.camera.eye[1] as f32,
                    scene.camera.eye[2] as f32,
                    water.t as f32,
                ],
                dirs,
                amps,
                counts: [
                    water.waves.len().min(MAX_WAVES) as f32,
                    water.ripple_scale as f32,
                    water.ripple_strength as f32,
                    back as f32,
                ],
                drift: [
                    water.drift[0] as f32,
                    water.drift[1] as f32,
                    water.rain as f32,
                    cell as f32,
                ],
                absorption: [
                    water.absorption[0] as f32,
                    water.absorption[1] as f32,
                    water.absorption[2] as f32,
                    water.depth as f32,
                ],
                look: [
                    // The frame's px at the targets' size.
                    (water.distort * f64::from(size[0]) / f64::from(scene.size[0])) as f32,
                    water.foam as f32,
                    flip as f32,
                    frame.mirror.map_or(0.0, |(_, s)| s) as f32,
                ],
                sun: [
                    l.toward[0] as f32,
                    l.toward[1] as f32,
                    l.toward[2] as f32,
                    l.sun as f32,
                ],
                ambient: [
                    l.ambient[0] as f32,
                    l.ambient[1] as f32,
                    l.ambient[2] as f32,
                    slot as f32,
                ],
                wake: [
                    wake.map_or(0.0, |_| path.len() as f32),
                    wake.map_or(0.0, |w| w.step) as f32,
                    wake.map_or(1.0, |w| w.span) as f32,
                    if frame.planted.foam_keeps_state {
                        1.0
                    } else {
                        0.0
                    },
                ],
                pick: [
                    frame.picks.get(&solid.id).copied().unwrap_or(0),
                    u32::from(frame.reversed),
                    water.seed,
                    ids_of.len() as u32,
                ],
                parts,
                shore: shore_params,
                shore_dims,
                flow: flow_params,
                flow_dims,
                touch,
                touch_grid,
                under: [
                    f32::from(u8::from(scene.under.is_some())),
                    if frame.planted.no_cone {
                        1.0
                    } else {
                        water.ior as f32
                    },
                    f32::from(u8::from(frame.planted.tint_by_depth)),
                    0.0,
                ],
                above: (frame.above)
                    .map_or([0.0; 4], |c| [c[0] as f32, c[1] as f32, c[2] as f32, 1.0]),
                ground,
                ground_dims,
                sky,
                sea,
                sea_kx,
                sea_kz,
                sea_at,
                sea_k,
                sea_a,
                sea_sx,
                sea_sz,
                sea_steep,
            };
            if self.parts.len() == self.draws.len() {
                self.parts.push(Part {
                    uniform: d.create_buffer(&wgpu::BufferDescriptor {
                        label: Some(WATER_PASS),
                        size: std::mem::size_of::<Params>() as u64,
                        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    }),
                    written: Written::default(),
                    bind: None,
                });
            }
            let part = &mut self.parts[self.draws.len()];
            deep_gpu::alloc::outside(|| {
                device.queue.write_changed(
                    &part.uniform,
                    &part.written,
                    bytemuck::bytes_of(&params),
                )
            });
            let picture = frame.mirror.map_or(&self.stub, |(p, _)| p);
            let views = [
                &bed.color_view,
                &bed.depth_view,
                picture,
                ids,
                depth,
                &field_view,
                &flow_view,
                &ground_view,
            ];
            // A frame whose targets hold binds as the last one did.
            let bind = match &part.bind {
                Some((held, bind)) if held.iter().eq(views) => bind.clone(),
                _ => {
                    let mut entries: Vec<wgpu::BindGroupEntry<'_>> = [1, 2, 3, 7, 8, 9, 10, 13]
                        .into_iter()
                        .zip(views)
                        .map(|(binding, view)| wgpu::BindGroupEntry {
                            binding,
                            resource: wgpu::BindingResource::TextureView(view),
                        })
                        .collect();
                    entries.extend([
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: part.uniform.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 4,
                            resource: wgpu::BindingResource::Sampler(&self.sampler),
                        },
                        wgpu::BindGroupEntry {
                            binding: 5,
                            resource: self.path.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 6,
                            resource: self.kept.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 11,
                            resource: self.touches.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 12,
                            resource: self.cells.as_entire_binding(),
                        },
                    ]);
                    let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some(WATER_PASS),
                        layout: &self.layout,
                        entries: &entries,
                    });
                    part.bind = Some((views.map(Clone::clone), bind.clone()));
                    bind
                }
            };
            self.draws.push((bind, vertices, indices, count));
        }
        // A part that went lets go of its uniform and of the targets its bind group holds.
        self.parts.truncate(self.draws.len());
        self.rect = screen_rect(frame.camera, bounds, size);
        self.sloped = sloped;
    }

    /// Where on the targets the parts can draw this frame: [x, y, width, height] in px.
    pub fn rect(&self) -> [u32; 4] {
        self.rect
    }

    /// The bed's copies, each part into the multisampled IDs and depth, their resolve, and the
    /// shading of the water's pixels.
    pub fn job(&self, t: Targets, profiler: &Option<crate::Profiler>) -> Option<Job> {
        let bed = self.bed.clone()?;
        if self.draws.is_empty() || self.rect[2] == 0 || self.rect[3] == 0 {
            return None;
        }
        let [x, y, w, h] = self.rect;
        let draws = self.draws.clone();
        let faces = match (self.sloped, &self.faces) {
            (true, Some((_, view))) => Some(view.clone()),
            _ => None,
        };
        let ids_pipeline = match faces {
            Some(_) => self.faced.clone(),
            None => self.ids.clone(),
        };
        let (bed_copy, profiler) = (self.bed_copy.clone(), profiler.clone());
        let shade = self.shade
            [usize::from(t.reflection.is_some()) | (2 * usize::from(t.foam.is_some()))]
        .clone();
        let normals = self.normals.clone();
        let hits = self.hits.clone();
        let samples = self.samples.as_ref()?.1.clone();
        let extent = crate::extent([w, h]);
        let origin = wgpu::Origin3d { x, y, z: 0 };
        let (copied, copy_origin) = match self.sloped {
            true => (crate::extent(bed.size), wgpu::Origin3d::ZERO),
            false => (extent, origin),
        };

        Some(Box::new(move |encoder| {
            let Targets {
                linear,
                ids_ms,
                depth_ms,
                reflection,
                foam,
                normal,
                hit,
                resolve,
            } = t;
            // The bed under the rectangle the water can cover: its color copied, its depth drawn.
            let at = |texture| wgpu::TexelCopyTextureInfo {
                texture,
                mip_level: 0,
                origin: copy_origin,
                aspect: wgpu::TextureAspect::All,
            };
            encoder.copy_texture_to_texture(at(&linear.0), at(&bed.color), copied);
            {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(WATER_PASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &bed.depth_view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    ..Default::default()
                });
                pass.set_scissor_rect(x, y, w, h);
                pass.uses(&bed_copy);
                pass.set_bind_group(1, &bed.source, &[]);
                pass.draw(0..3, 0..1);
            }
            let load = || wgpu::Operations {
                load: wgpu::LoadOp::Load,
                store: wgpu::StoreOp::Store,
            };
            crate::timed(&profiler, WATER_PASS, encoder, |encoder, timestamps| {
                let mut colors = vec![Some(wgpu::RenderPassColorAttachment {
                    view: &ids_ms,
                    resolve_target: None,
                    depth_slice: None,
                    ops: load(),
                })];
                if let Some(view) = &faces {
                    colors.push(Some(wgpu::RenderPassColorAttachment {
                        view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    }));
                }
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(WATER_PASS),
                    color_attachments: &colors,
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: &depth_ms,
                        depth_ops: Some(wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        }),
                        stencil_ops: None,
                    }),
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                pass.uses(&ids_pipeline);
                for (bind, vertices, indices, count) in &draws {
                    pass.set_bind_group(0, bind, &[]);
                    pass.set_vertex_buffer(0, vertices.slice(..));
                    pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                    pass.draw_indexed(0..*count, 0, 0..1);
                }
            });
            crate::timed(&profiler, WATER_PASS, encoder, resolve);
            let attach = |view| {
                Some(wgpu::RenderPassColorAttachment {
                    view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: load(),
                })
            };
            let mut colors = vec![attach(&linear.1), reflection.as_ref().and_then(attach)];
            if let Some(f) = &foam {
                colors.push(attach(f));
            } else if reflection.is_none() {
                colors.pop();
            }
            crate::timed(&profiler, WATER_PASS, encoder, |encoder, timestamps| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(WATER_PASS),
                    color_attachments: &colors,
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                pass.set_scissor_rect(x, y, w, h);
                pass.uses(&shade);
                pass.set_bind_group(0, &draws[0].0, &[]);
                pass.set_bind_group(2, &samples, &[]);
                pass.draw(0..3, 0..1);
            });
            // #968: the `normal` target, shaded again in a pass of its own while a frame asks.
            for (view, pipeline) in [(&normal, &normals), (&hit, &hits)] {
                let Some(n) = view else { continue };
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(WATER_PASS),
                    color_attachments: &[attach(n)],
                    ..Default::default()
                });
                pass.set_scissor_rect(x, y, w, h);
                pass.uses(pipeline);
                pass.set_bind_group(0, &draws[0].0, &[]);
                pass.set_bind_group(2, &samples, &[]);
                pass.draw(0..3, 0..1);
            }
        }))
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::tests::{orbiting_camera, played, stamped};

    /// Canvas primitives, Frame budget: the water's parts bind what the first frame made. Its
    /// uniform, its path and its bind groups hold while the targets they bind do.
    #[test]
    fn a_frame_after_the_first_makes_no_buffer_and_no_bind_group() {
        let (cam, channels) = orbiting_camera();
        let doc = stamped(
            &[
                ("cam", cam),
                (
                    "sky",
                    json!({"kind": "sky@1", "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "ambient_top": [0.25, 0.25, 0.25], "ambient_low": [0.1, 0.1, 0.1]}}),
                ),
                (
                    "sun",
                    json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}, "at": {"rot": [-45, 30, 0]}}),
                ),
                (
                    "lake_mat",
                    json!({"kind": "material@1", "params": {"base_color": [0.1, 0.3, 0.4, 1], "roughness": 0.05, "water": {}}}),
                ),
                (
                    "box_mat",
                    json!({"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}}),
                ),
                (
                    "lake",
                    json!({"kind": "plate@1", "params": {"grid": [16, 16], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "lake_mat"}),
                ),
                (
                    "box",
                    json!({"kind": "mark.box@1", "params": {"size": [0.7, 0.7, 0.7]}, "at": {"pos": [3, 0.35, 0]}, "material": "box_mat"}),
                ),
            ],
            channels,
        );
        let frames = played(&doc, None, |_, scene| {
            assert!(scene.water.is_some(), "the lake is water");
        });
        for (n, made) in frames.iter().enumerate() {
            assert_eq!(
                (made.buffers, made.bind_groups),
                (0, 0),
                "frame {}: buffers and bind groups made",
                n + 1
            );
        }
    }
}
