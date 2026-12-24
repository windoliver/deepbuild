//! The key light's shadow map (issue #380; canvas primitives: Light and the light policy, the
//! core's shadow pass): the solids drawn depth-only from the key light through an orthographic
//! projection fitted, in closed form from the scene alone, around every solid and where its
//! shadow falls on the ground plane. Depth runs 0 nearest the light. The effects module's shadow
//! filter reads it.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::light::{Light, LightKind};
use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_gpu::counted::CountedView as _;

/// The shadow map's side, in texels.
pub const SIZE: u32 = 2048;
const CASTERS_MARGIN_TEXELS: u32 = 4;
pub const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Depth16Unorm;

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn normalize(a: [f64; 3]) -> [f64; 3] {
    let n = dot(a, a).sqrt();
    if n > 0.0 {
        [a[0] / n, a[1] / n, a[2] / n]
    } else {
        [0.0; 3]
    }
}

/// The light's world-to-clip matrix, column-major, for a light shining from `toward` (the unit
/// direction to the light) over `scene`'s solids, their shadows landing on the plane
/// y = `ground`; `None` when the scene has no solid.
pub fn light_clip(scene: &Scene, toward: [f64; 3], ground: f64) -> Option<[f64; 16]> {
    let l = normalize(toward);
    let [x, y, z] = light_frame(toward);
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    let mut any = false;
    let mut take = |p: [f64; 3]| {
        let q = [dot(p, x), dot(p, y), dot(p, z)];
        for i in 0..3 {
            lo[i] = lo[i].min(q[i]);
            hi[i] = hi[i].max(q[i]);
        }
    };
    let mut bounds = BoundsOfEachMesh::default();
    for s in scene.layers.iter().flat_map(|layer| &layer.solids) {
        let m = s.model;
        any = true;
        let [least, most] = if s.cast_shadow {
            bounds.of(s)
        } else {
            UNIT_CUBE
        };
        for corner in 0..8 {
            let c = [0, 1, 2].map(|k| {
                if (corner >> k) & 1 == 0 {
                    least[k].min(UNIT_CUBE[0][k])
                } else {
                    most[k].max(UNIT_CUBE[1][k])
                }
            });
            let p = [
                m[0][0] * c[0] + m[0][1] * c[1] + m[0][2] * c[2] + m[0][3],
                m[1][0] * c[0] + m[1][1] * c[1] + m[1][2] * c[2] + m[1][3],
                m[2][0] * c[0] + m[2][1] * c[1] + m[2][2] * c[2] + m[2][3],
            ];
            take(p);
            if l[1] > 1e-6 && p[1] > ground {
                let k = (p[1] - ground) / l[1];
                take([p[0] - l[0] * k, ground, p[2] - l[2] * k]);
            }
        }
    }
    if !any {
        return None;
    }
    // A margin for the filter's reach, and depth room in front of the nearest caster.
    let pad = 0.05 * (hi[0] - lo[0]).max(hi[1] - lo[1]).max(0.1);
    for i in 0..2 {
        lo[i] -= pad;
        hi[i] += pad;
    }
    lo[2] -= pad;
    hi[2] += pad;
    let sx = 2.0 / (hi[0] - lo[0]);
    let sy = 2.0 / (hi[1] - lo[1]);
    let sz = 1.0 / (hi[2] - lo[2]);
    let cx = -(hi[0] + lo[0]) / (hi[0] - lo[0]);
    let cy = -(hi[1] + lo[1]) / (hi[1] - lo[1]);
    let cz = -lo[2] * sz;
    // Rows: clip x = sx·(p·x) + cx, clip y = sy·(p·y) + cy, depth = sz·(p·z) + cz, w = 1.
    let rows = [
        [sx * x[0], sx * x[1], sx * x[2], cx],
        [sy * y[0], sy * y[1], sy * y[2], cy],
        [sz * z[0], sz * z[1], sz * z[2], cz],
        [0.0, 0.0, 0.0, 1.0],
    ];
    let mut m = [0.0; 16];
    for (r, row) in rows.iter().enumerate() {
        for (c, v) in row.iter().enumerate() {
            m[c * 4 + r] = *v;
        }
    }
    Some(m)
}

pub use deep_canvas_scene3d::scene::Cascades as CascadeSettings;

/// One cascade: its view distances, its sphere's center, half its map's longer side across the
/// light, and its light's clip matrix after texel snapping (column-major, depth 0 nearest it).
#[derive(Clone, Debug, PartialEq)]
pub struct Cascade {
    pub near: f64,
    pub far: f64,
    pub center: [f64; 3],
    pub radius: f64,
    pub clip: [f64; 16],
    /// Its depth range along the light in m, which turns a depth difference into a penumbra.
    pub depth: f64,
}

/// The split distances in closed form (the practical split scheme): `count + 1` distances from
/// `near` to `far`, each the mix by `lambda` of the logarithmic split near·(far ÷ near)^(i ÷ n)
/// and the uniform one near + (far − near)·i ÷ n.
pub fn splits(near: f64, far: f64, count: u32, lambda: f64) -> Vec<f64> {
    let n = f64::from(count);
    (0..=count)
        .map(|i| {
            let k = f64::from(i) / n;
            if i == 0 {
                near
            } else if i == count {
                far
            } else {
                lambda * near * (far / near).powf(k) + (1.0 - lambda) * (near + (far - near) * k)
            }
        })
        .collect()
}

/// The light's frame: x and y across it, z away from it.
fn light_frame(toward: [f64; 3]) -> [[f64; 3]; 3] {
    let l = normalize(toward);
    let z = [-l[0], -l[1], -l[2]];
    let helper = if l[1].abs() > 0.99 {
        [1.0, 0.0, 0.0]
    } else {
        [0.0, 1.0, 0.0]
    };
    let x = normalize(cross(helper, z));
    let y = cross(z, x);
    [x, y, z]
}

/// A caster by its place in the scene, layer and solid, and its world corners, from its mesh's
/// bounds or the unit cube: a renderer keeps its list from frame to frame (#3016), so a frame
/// allocates none.
pub type Caster = ([u32; 2], [[f64; 3]; 8]);

/// #2657: the built meshes [`caster_corners`] scanned, process-wide.
static CASTER_SCANS: AtomicU64 = AtomicU64::new(0);

/// How many times this process's renderers scanned a casting solid's built mesh for its caster
/// corners (#2657).
pub fn caster_scans() -> u64 {
    CASTER_SCANS.load(Ordering::Relaxed)
}

/// Every caster's corners, the frame's one pass over them (#2657), written over `out`: with
/// `elements`, culled elements too, which a local map draws, having no cull of its own (#446);
/// in scene order.
pub fn caster_corners(scene: &Scene, elements: bool, out: &mut Vec<Caster>) {
    out.clear();
    let solids = (scene.layers.iter().enumerate())
        .flat_map(|(l, layer)| (layer.solids.iter().enumerate()).map(move |(i, s)| ([l, i], s)));
    for ([l, i], s) in solids {
        if !s.cast_shadow || !elements && s.batch != 0 {
            continue;
        }
        let [lo, hi] = s.mesh.as_ref().map_or([[-0.5; 3], [0.5; 3]], |m| {
            CASTER_SCANS.fetch_add(1, Ordering::Relaxed);
            let b = m.reach();
            [b[0].map(f64::from), b[1].map(f64::from)]
        });
        let m = s.model;
        let mut corners = [[0.0; 3]; 8];
        for (k, c) in corners.iter_mut().enumerate() {
            let p = [
                if k & 1 == 0 { lo[0] } else { hi[0] },
                if k & 2 == 0 { lo[1] } else { hi[1] },
                if k & 4 == 0 { lo[2] } else { hi[2] },
            ];
            for r in 0..3 {
                c[r] = m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3];
            }
        }
        out.push(([l as u32, i as u32], corners));
    }
}

/// Each of `casters` with its solid in `scene`, the scene they were found in.
pub fn casters<'a>(
    scene: &'a Scene,
    casters: &'a [Caster],
) -> impl Iterator<Item = (&'a Solid, &'a [[f64; 3]; 8])> {
    (casters.iter()).map(|([l, i], c)| (&scene.layers[*l as usize].solids[*i as usize], c))
}

/// The casters a sun's cascades draw: a culled element is the GPU's to test (#484).
pub fn sun_casters<'a>(
    scene: &'a Scene,
    of: &'a [Caster],
) -> impl Iterator<Item = (&'a Solid, &'a [[f64; 3]; 8])> {
    casters(scene, of).filter(|(s, _)| s.batch == 0)
}

/// The tangents of the camera's half angles across and down, squared and summed: the frustum's
/// spread k² at unit distance.
fn spread(camera: &deep_canvas_scene3d::scene::Camera) -> f64 {
    let tx =
        (camera.size[0] * 0.5 + (camera.centre[0] - camera.size[0] * 0.5).abs()) / camera.scale;
    let ty =
        (camera.size[1] * 0.5 + (camera.centre[1] - camera.size[1] * 0.5).abs()) / camera.scale;
    tx * tx + ty * ty
}

/// The auto far end: the farthest any caster's corner lies ahead of the eye, at least a meter
/// past the near plane.
pub fn auto_far(scene: &Scene, casters: &[Caster]) -> f64 {
    let c = &scene.camera;
    let mut far = c.near + 1.0;
    for (_, corners) in sun_casters(scene, casters) {
        for p in corners {
            let d = dot(
                [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]],
                c.forward,
            );
            far = far.max(d);
        }
    }
    far.max(farthest_culled_element(scene))
}

fn farthest_culled_element(scene: &Scene) -> f64 {
    let (eye, ahead) = (scene.camera.eye, scene.camera.forward);
    let mut bounds = BoundsOfEachMesh::default();
    (scene.layers.iter().flat_map(|l| &l.solids))
        .filter(|s| s.batch != 0 && s.cast_shadow)
        .map(|s| {
            let [lo, hi] = bounds.of(s);
            let middle = [0, 1, 2].map(|r| s.model[r][3] - eye[r]);
            (0..3).fold(dot(middle, ahead), |far, k| {
                let side = dot([0, 1, 2].map(|r| s.model[r][k]), ahead);
                far + (side * lo[k]).max(side * hi[k])
            })
        })
        .fold(f64::MIN, f64::max)
}

type Bounds = [[f64; 3]; 2];
const UNIT_CUBE: Bounds = [[-0.5; 3], [0.5; 3]];

#[derive(Default)]
struct BoundsOfEachMesh(BTreeMap<*const Mesh, Bounds>);

impl BoundsOfEachMesh {
    fn of(&mut self, s: &Solid) -> Bounds {
        s.mesh.as_ref().map_or(UNIT_CUBE, |mesh| {
            *(self.0.entry(Arc::as_ptr(mesh)))
                .or_insert_with(|| mesh.reach().map(|corner| corner.map(f64::from)))
        })
    }
}

/// The auto far end on a grid of an eighth of a stop, so a camera that moves a little keeps its
/// splits, and with them its cascades' sizes and maps.
fn stepped(far: f64) -> f64 {
    ((far.log2() * 8.0).ceil() / 8.0).exp2()
}

/// How far a soft shadow reaches past what casts it, for a cascade's expansion (Light policy:
/// cascades): tan of the light's angle × the depth range, at most `most` texels of a map whose
/// texel over the sphere is `2 × radius ÷ size`.
fn reach(soft: Option<Reach>, radius: f64, range: f64, size: u32) -> f64 {
    soft.map_or(0.0, |s| {
        let texel = 2.0 * radius / f64::from(size);
        (s.angle.to_radians().tan() * range).min(s.max_penumbra * texel)
    })
}

/// What a soft shadow's expansion reads: the light's angle in degrees and the most a penumbra
/// spreads, in texels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Reach {
    pub angle: f64,
    pub max_penumbra: f64,
}

pub(crate) fn cascade_layers(scene: &Scene) -> u32 {
    match &scene.sun {
        Some(sun) if scene.cascaded() && scene.camera.perspective => sun.cascades.count.clamp(1, 4),
        _ => 1,
    }
}

/// The cascades of a perspective view for a sun shining from `toward`, each fitted on each axis
/// across the light to the shorter span of its slice's sphere and the casters, grown by a soft
/// shadow's reach, its center snapped to whole texels of a `size` map in the light's frame, and
/// its depth range spanning every caster ([`sun_casters`] of `casters`) and the slice (#5936).
pub fn cascades(
    scene: &Scene,
    casters: &[Caster],
    toward: [f64; 3],
    settings: &CascadeSettings,
    size: u32,
    soft: Option<Reach>,
    snap: bool,
) -> Vec<Cascade> {
    let cam = &scene.camera;
    // Soft shadows hold still under a small move: an auto far end on its grid, and depth snapped.
    // Without a policy a cascade is fitted as it was, so no such document's picture moves.
    let held = soft.is_some();
    let far = settings.far.unwrap_or_else(|| {
        let far = auto_far(scene, casters);
        if held {
            stepped(far)
        } else {
            far
        }
    });
    let near = cam.near.max(1e-3);
    let count = settings.count.clamp(1, 4);
    let d = splits(
        near,
        far.max(near * 1.001),
        count,
        settings.split.clamp(0.0, 1.0),
    );
    let k2 = spread(cam);
    let [x, y, z] = light_frame(toward);
    // Every caster's depth range along the light.
    let (mut zlo, mut zhi) = (f64::MAX, f64::MIN);
    let (mut across_lo, mut across_hi) = ([f64::MAX; 2], [f64::MIN; 2]);
    let mut none = true;
    for (_, corners) in sun_casters(scene, casters) {
        none = false;
        for p in corners {
            let q = dot(*p, z);
            zlo = zlo.min(q);
            zhi = zhi.max(q);
            for (a, axis) in [x, y].iter().enumerate() {
                across_lo[a] = across_lo[a].min(dot(*p, *axis));
                across_hi[a] = across_hi[a].max(dot(*p, *axis));
            }
        }
    }
    let culled_element_casts =
        (scene.layers.iter().flat_map(|l| &l.solids)).any(|s| s.cast_shadow && s.batch != 0);
    let casters_bound_every_shadow = !none && !culled_element_casts;
    (0..count as usize)
        .map(|i| {
            let (n, f) = (d[i], d[i + 1]);
            // The slice's bounding sphere, on the view axis: through the near and far rims, or
            // centered on the far rim when that already holds the near one.
            let zc = (0.5 * (f + n) * (1.0 + k2)).min(f);
            let r = ((f - zc) * (f - zc) + f * f * k2).sqrt();
            let span = if none { 2.0 * r } else { zhi - zlo };
            let r = r + reach(soft, r, span, size);
            let center = [
                cam.eye[0] + cam.forward[0] * zc,
                cam.eye[1] + cam.forward[1] * zc,
                cam.eye[2] + cam.forward[2] * zc,
            ];
            let casters_half_across = |a: usize| {
                let inside = f64::from(size - 2 * CASTERS_MARGIN_TEXELS);
                let half = 0.5 * (across_hi[a] - across_lo[a]) * f64::from(size) / inside;
                stepped(half + reach(soft, half, span, size))
            };
            let fits_casters = |a: usize| {
                let h = casters_half_across(a);
                casters_bound_every_shadow && h > 0.0 && h < r
            };
            let halves = [0, 1].map(|a| {
                if fits_casters(a) {
                    casters_half_across(a)
                } else {
                    r
                }
            });
            let half = halves[0].max(halves[1]);
            // Snapped to whole texels across the light, so a move inside a texel keeps the map.
            let texel = 2.0 * half / f64::from(size);
            let grid = |v: f64, texel: f64| if snap { (v / texel).floor() * texel } else { v };
            let middle = |a: usize, axis: [f64; 3]| {
                let texel = 2.0 * halves[a] / f64::from(size);
                grid(
                    if fits_casters(a) {
                        0.5 * (across_lo[a] + across_hi[a])
                    } else {
                        dot(center, axis)
                    },
                    texel,
                )
            };
            let (sx, sy) = (middle(0, x), middle(1, y));
            // Along the light too, so a move inside a texel leaves its depth range as it was.
            let c = dot(center, z);
            let (c, edge) = if held {
                (grid(c, texel), texel)
            } else {
                (c, 0.0)
            };
            let (lo_z, hi_z) = if none {
                (c - r - edge, c + r + edge)
            } else {
                (zlo.min(c - r - edge), zhi.max(c + r + edge))
            };
            let pad = 0.01 * (hi_z - lo_z).max(0.1);
            let (lo_z, hi_z) = (lo_z - pad, hi_z + pad);
            let ([sa, sb], sz) = (halves.map(|h| 1.0 / h), 1.0 / (hi_z - lo_z));
            let rows = [
                [sa * x[0], sa * x[1], sa * x[2], -sx * sa],
                [sb * y[0], sb * y[1], sb * y[2], -sy * sb],
                [sz * z[0], sz * z[1], sz * z[2], -lo_z * sz],
                [0.0, 0.0, 0.0, 1.0],
            ];
            let mut clip = [0.0; 16];
            for (row, vals) in rows.iter().enumerate() {
                for (col, v) in vals.iter().enumerate() {
                    clip[col * 4 + row] = *v;
                }
            }
            Cascade {
                near: n,
                far: f,
                center,
                radius: half,
                clip,
                depth: hi_z - lo_z,
            }
        })
        .collect()
}

/// One cube face in the light's frame: its right, its up and the way it looks. A pixel's face and
/// its coordinates in it are scene3d.wgsl's `cube_tap`.
pub const FACES: [[[f64; 3]; 3]; 6] = [
    [[0.0, 0.0, -1.0], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0]],
    [[0.0, 0.0, 1.0], [0.0, 1.0, 0.0], [-1.0, 0.0, 0.0]],
    [[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]],
    [[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]],
    [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
    [[-1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, -1.0]],
];

/// The cube of the widest spot a single map holds: a spot past it shadows only inside it.
const WIDEST_SPOT: f64 = 85.0;
/// A local map's near plane, so a shade a hand's width from its bulb still casts.
const LOCAL_NEAR: f64 = 0.01;

/// What a shadowed local light draws: its frame's axes, and the clip matrix of each face it draws
/// by its layer's offset (a spot's one, a point's six, an area's five in front of it).
#[derive(Clone, Debug, PartialEq)]
pub struct LocalMap {
    pub cube: bool,
    /// The frame's x, y and z in the world (a point's are the world's).
    pub axes: [[f64; 3]; 3],
    pub near: f64,
    pub far: f64,
    /// `(layer offset, clip)`, column-major, depth 0 nearest the light.
    pub faces: Vec<(u32, [f64; 16])>,
    /// A spot's tan of half its map's field, which sizes its texels; 1 for a cube.
    pub tan: f64,
}

/// A perspective matrix at `pos` looking along `f`, with `r` and `u` across it, `tan` of its half
/// field, depth 0 at `near` and 1 at `far`.
fn perspective(
    pos: [f64; 3],
    [r, u, f]: [[f64; 3]; 3],
    tan: f64,
    near: f64,
    far: f64,
) -> [f64; 16] {
    let a = far / (far - near);
    let b = -near * a;
    let k = 1.0 / tan;
    let rows = [
        [k * r[0], k * r[1], k * r[2], -k * dot(r, pos)],
        [k * u[0], k * u[1], k * u[2], -k * dot(u, pos)],
        [a * f[0], a * f[1], a * f[2], b - a * dot(f, pos)],
        [f[0], f[1], f[2], -dot(f, pos)],
    ];
    let mut m = [0.0; 16];
    for (row, vals) in rows.iter().enumerate() {
        for (col, v) in vals.iter().enumerate() {
            m[col * 4 + row] = *v;
        }
    }
    m
}

/// The map a shadowed local `light` draws.
pub fn local_map(l: &Light) -> LocalMap {
    let (near, far) = (LOCAL_NEAR, l.range.max(LOCAL_NEAR * 2.0));
    let world = |axes: [[f64; 3]; 3], v: [f64; 3]| {
        std::array::from_fn(|k| axes[0][k] * v[0] + axes[1][k] * v[1] + axes[2][k] * v[2])
    };
    match l.kind {
        LightKind::Spot => {
            let f = normalize(l.dir);
            let helper = if f[1].abs() > 0.99 {
                [1.0, 0.0, 0.0]
            } else {
                [0.0, 1.0, 0.0]
            };
            let r = normalize(cross(f, helper));
            let u = cross(r, f);
            let tan = l.cone[0]
                .acos()
                .to_degrees()
                .min(WIDEST_SPOT)
                .to_radians()
                .tan();
            let clip = perspective(l.pos, [r, u, f], tan, near, far);
            LocalMap {
                cube: false,
                axes: [r, u, f],
                near,
                far,
                faces: vec![(0, clip)],
                tan,
            }
        }
        _ => {
            // An area's cube turns with its face: its back face looks away from what it lights.
            let axes = if l.kind == LightKind::Area {
                let [x, y] = l.axes;
                [x, y, cross(x, y)]
            } else {
                [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
            };
            let faces = (0..6u32)
                .filter(|&f| l.kind != LightKind::Area || f != 4)
                .map(|i| {
                    let [r, u, f] = FACES[i as usize].map(|v| world(axes, v));
                    (i, perspective(l.pos, [r, u, f], 1.0, near, far))
                })
                .collect();
            LocalMap {
                cube: true,
                axes,
                near,
                far,
                faces,
                tan: 1.0,
            }
        }
    }
}

/// Whether a caster's corners meet the sphere around `pos`, by their box.
pub fn meets(corners: &[[f64; 3]; 8], pos: [f64; 3], range: f64) -> bool {
    let mut d2 = 0.0;
    for k in 0..3 {
        let lo = corners.iter().map(|c| c[k]).fold(f64::MAX, f64::min);
        let hi = corners.iter().map(|c| c[k]).fold(f64::MIN, f64::max);
        let e = (lo - pos[k]).max(pos[k] - hi).max(0.0);
        d2 += e * e;
    }
    d2 <= range * range
}

/// Whether a caster's corners touch a cascade's box (its clip space's x and y in −1..1).
pub fn inside(clip: &[f64; 16], corners: &[[f64; 3]; 8]) -> bool {
    let (mut lo, mut hi) = ([f64::MAX; 2], [f64::MIN; 2]);
    for p in corners {
        for a in 0..2 {
            let v = clip[a] * p[0] + clip[4 + a] * p[1] + clip[8 + a] * p[2] + clip[12 + a];
            lo[a] = lo[a].min(v);
            hi[a] = hi[a].max(v);
        }
    }
    (0..2).all(|a| hi[a] >= -1.0 && lo[a] <= 1.0)
}

impl crate::Renderer {
    /// view3d's `shadow` target (#290): the depth texels of every shadow map the lights of the
    /// frame just drawn read, f32 each, rows top-down: the key sun's cascades in order, then each
    /// local map's layers, in the order a frame's `shadows` report lists the maps. Empty for a
    /// frame that reads none.
    pub fn read_shadows(&self, device: &deep_gpu::device::Device) -> Option<Vec<u8>> {
        let mut out = Vec::new();
        if let Some((array, _)) = &self.cascaded.texture {
            for z in 0..self.cascaded.list.len() as u32 {
                out.extend(read_layer(device, array.texture(), z, self.cascaded.size)?);
            }
        }
        if let Some((array, _)) = &self.locals.texture {
            for m in &self.locals.list {
                for z in m.first..m.first + m.map.faces.len() as u32 {
                    out.extend(read_layer(device, array.texture(), z, self.locals.size)?);
                }
            }
        }
        Some(out)
    }

    pub(crate) fn key_map_key(
        &self,
        scene: &Scene,
        camera: u64,
        toward: [f64; 3],
        clip: &[f64; 16],
    ) -> u64 {
        use std::hash::{Hash, Hasher};
        let mut h = std::collections::hash_map::DefaultHasher::new();
        for v in toward.iter().chain(clip) {
            v.to_bits().hash(&mut h);
        }
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            (s.cast_shadow, s.cast_only, s.batch).hash(&mut h);
            crate::local::hash_drawn(scene, camera, s, self.planted.local, &mut h);
        }
        crate::cycle::hash_turns(scene, &mut h);
        crate::local::hash_cut(scene, &mut h);
        (scene.cutaway.as_ref())
            .map(|c| c.shadows_whole)
            .hash(&mut h);
        h.finish()
    }

    pub(crate) fn shadow_job(
        &mut self,
        device: &deep_gpu::device::Device,
    ) -> Option<deep_gpu::encode::Job> {
        self.shadow.clip?;
        let kept = match self.shadow.drawn {
            Some(_) if self.planted.key_shadow_keeps_stale => true,
            drawn => drawn == Some(self.shadow.key),
        };
        if self.shadow.view.is_some() && kept {
            return None;
        }
        self.shadow.drawn = Some(self.shadow.key);
        let view = self.shadow_view(device);
        let bind = self.shadow.bind.clone();
        let (job, draws) = self.depth_job(
            crate::SHADOW_PASS.into(),
            view,
            bind,
            None,
            Some(crate::cull::KEY_MAP),
            None,
        );
        self.counts.key_shadow_draws = draws;
        Some(job)
    }

    fn shadow_view(&mut self, device: &deep_gpu::device::Device) -> wgpu::TextureView {
        self.shadow
            .view
            .get_or_insert_with(|| {
                crate::texture2d(
                    &device.device,
                    crate::SHADOW_PASS,
                    [SIZE; 2],
                    FORMAT,
                    wgpu::TextureUsages::RENDER_ATTACHMENT
                        | wgpu::TextureUsages::TEXTURE_BINDING
                        | wgpu::TextureUsages::COPY_SRC,
                )
                .counted_view(&Default::default())
            })
            .clone()
    }
}

/// Layer `z` of a square depth array `side` texels across, read back as tightly packed rows.
fn read_layer(
    device: &deep_gpu::device::Device,
    texture: &wgpu::Texture,
    z: u32,
    side: u32,
) -> Option<Vec<u8>> {
    let row = side * 4;
    let padded =
        row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
    let bytes = u64::from(padded) * u64::from(side);
    let data = crate::read_back(
        device,
        "scene3d shadow read back",
        bytes,
        |encoder, staging| {
            encoder.copy_texture_to_buffer(
                wgpu::TexelCopyTextureInfo {
                    texture,
                    mip_level: 0,
                    origin: wgpu::Origin3d { x: 0, y: 0, z },
                    aspect: wgpu::TextureAspect::All,
                },
                wgpu::TexelCopyBufferInfo {
                    buffer: staging,
                    layout: wgpu::TexelCopyBufferLayout {
                        offset: 0,
                        bytes_per_row: Some(padded),
                        rows_per_image: Some(side),
                    },
                },
                crate::extent([side; 2]),
            );
        },
    )?;
    let mut out = Vec::with_capacity((row * side) as usize);
    for y in 0..side as usize {
        let start = y * padded as usize;
        out.extend_from_slice(&data[start..start + row as usize]);
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_of_the_zero_vector_is_the_zero_vector() {
        assert_eq!(normalize([0.0; 3]), [0.0; 3]);
        assert_eq!(normalize([0.0, 3.0, 4.0]), [0.0, 0.6, 0.8]);
    }

    #[test]
    fn splits_are_the_closed_form() {
        assert_eq!(splits(1.0, 100.0, 1, 0.5), vec![1.0, 100.0]);
        let u = splits(1.0, 101.0, 4, 0.0);
        assert_eq!(u, vec![1.0, 26.0, 51.0, 76.0, 101.0]);
        let l = splits(1.0, 10_000.0, 4, 1.0);
        for (a, b) in l.iter().zip([1.0, 10.0, 100.0, 1000.0, 10_000.0]) {
            assert!((a - b).abs() < 1e-9 * b, "{a} {b}");
        }
        let h = splits(0.5, 200.0, 3, 0.5);
        let want = 0.5 * 0.5 * 400f64.powf(1.0 / 3.0) + 0.5 * (0.5 + 199.5 / 3.0);
        assert!((h[1] - want).abs() < 1e-12);
    }
}
