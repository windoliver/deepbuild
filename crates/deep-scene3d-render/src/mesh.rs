//! The unit meshes objects scale: a box, a cylinder about +Y and a sphere, each 1 m across and
//! centred on the origin, with outward normals. Built once per device; an object's move or size
//! touches only its instance record. Every vertex carries its normal, two texture coordinates and
//! a tangent with its handedness in w (glTF's TANGENT), which a material's maps read (#423).

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_scene3d::rounding;
use deep_canvas_scene3d::scene::Shape;
use deep_gpu::device::Device;

/// #1431: the renderer's uploaded meshes (`Renderer::meshes`), which a revision or a frame that
/// builds a mesh adds one to: past either bound, the meshes no turn drew for longest go first.
pub static MESHES: Gauge = Gauge::new("Renderer::meshes", Place::Device, 64, 256_000_000);

static PACKED: Gauge = Gauge::new("PACKED", Place::Heap, 64, 64_000_000);

const MESHOPT: &str = "meshopt 0.7.0 optimize_vertex_cache";

static VERTICES_PACKED: AtomicU64 = AtomicU64::new(0);

pub fn vertices_packed() -> u64 {
    VERTICES_PACKED.load(Ordering::Relaxed)
}

pub struct Packed {
    pub vertices: Vec<f32>,
    pub indices: Vec<u32>,
}

type Made = Mutex<Kept<(Shape, &'static str), Arc<Packed>>>;

fn made() -> &'static Made {
    // cache: entries 64, bytes 64_000_000
    static MADE: OnceLock<Made> = OnceLock::new();
    MADE.get_or_init(|| Mutex::new(Kept::new(&PACKED)))
}

pub fn packed(source: &str) -> Option<Arc<Packed>> {
    let key = (
        deep_canvas_scene3d::contributed::asset_shape(source),
        MESHOPT,
    );
    made().lock().ok()?.get(&key).cloned()
}

fn pack(shape: Shape, m: &deep_canvas_scene3d::geom::Mesh) -> Arc<Packed> {
    let key = (shape, MESHOPT);
    if let Ok(mut made) = made().lock() {
        made.turn();
        if let Some(p) = made.get(&key) {
            return p.clone();
        }
    }
    let p = Arc::new(Packed {
        vertices: vertices(m),
        indices: meshopt::optimize_vertex_cache(&m.indices, m.positions.len()),
    });
    if let Ok(mut made) = made().lock() {
        let bytes = 4 * (p.vertices.len() + p.indices.len()) as u64;
        made.insert(key, p.clone(), bytes);
        made.evict();
    }
    p
}

#[derive(Clone)]
pub struct Mesh {
    pub vertices: wgpu::Buffer,
    pub indices: wgpu::Buffer,
    pub count: u32,
    pub chunk: Option<(Shape, u64)>,
    pub cycle: Option<wgpu::Buffer>,
}

impl Mesh {
    /// The bytes its buffers hold on the device.
    pub fn bytes(&self) -> u64 {
        let cycle = self.cycle.as_ref().map_or(0, wgpu::Buffer::size);
        self.vertices.size() + self.indices.size() + cycle
    }
}

const SEGMENTS: u32 = 48;
const RINGS: u32 = 24;
/// Floats per vertex: position, normal with [`color_word`], uv0, uv1 and the tangent.
pub const FLOATS: usize = 15;

fn push(v: &mut Vec<f32>, p: [f32; 3], n: [f32; 3], uv: [f32; 2], t: [f32; 4]) {
    v.extend_from_slice(&p);
    v.extend_from_slice(&n);
    v.push(color_word(None, false));
    v.extend_from_slice(&uv);
    v.extend_from_slice(&uv);
    v.extend_from_slice(&t);
}

fn color_word(color: Option<u32>, sharp: bool) -> f32 {
    let word = color.map_or(0.5, |c| (c + 1) as f32);
    if sharp {
        -word
    } else {
        word
    }
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn geometry(shape: Shape) -> (Vec<f32>, Vec<u32>) {
    let mut v = Vec::new();
    let mut i = Vec::new();
    match shape {
        Shape::Box => {
            let faces: [([f32; 3], [f32; 3], [f32; 3]); 6] = [
                ([1., 0., 0.], [0., 1., 0.], [0., 0., 1.]),
                ([-1., 0., 0.], [0., 0., 1.], [0., 1., 0.]),
                ([0., 1., 0.], [0., 0., 1.], [1., 0., 0.]),
                ([0., -1., 0.], [1., 0., 0.], [0., 0., 1.]),
                ([0., 0., 1.], [1., 0., 0.], [0., 1., 0.]),
                ([0., 0., -1.], [0., 1., 0.], [1., 0., 0.]),
            ];
            for (n, a, b) in faces {
                let base = (v.len() / FLOATS) as u32;
                // u runs along a and v against b, so the tangent is a; its handedness makes
                // cross(n, t) × w point against +v, as a file's TANGENT does.
                let w = if dot(cross(n, a), b) > 0.0 { 1.0 } else { -1.0 };
                for (sa, sb) in [(-0.5f32, -0.5f32), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)] {
                    let p = [
                        n[0] * 0.5 + a[0] * sa + b[0] * sb,
                        n[1] * 0.5 + a[1] * sa + b[1] * sb,
                        n[2] * 0.5 + a[2] * sa + b[2] * sb,
                    ];
                    push(&mut v, p, n, [sa + 0.5, 0.5 - sb], [a[0], a[1], a[2], w]);
                }
                i.extend([base, base + 1, base + 2, base, base + 2, base + 3]);
            }
        }
        Shape::Cylinder => {
            let around = |k: u32| {
                let a = std::f32::consts::TAU * k as f32 / SEGMENTS as f32;
                (a.cos(), a.sin())
            };
            let side = (v.len() / FLOATS) as u32;
            for k in 0..=SEGMENTS {
                let (c, s) = around(k);
                let u = k as f32 / SEGMENTS as f32;
                let t = [-s, 0., c, -1.];
                push(&mut v, [0.5 * c, -0.5, 0.5 * s], [c, 0., s], [u, 1.], t);
                push(&mut v, [0.5 * c, 0.5, 0.5 * s], [c, 0., s], [u, 0.], t);
            }
            for k in 0..SEGMENTS {
                let a = side + 2 * k;
                i.extend([a, a + 1, a + 2, a + 1, a + 3, a + 2]);
            }
            for (y, ny) in [(0.5f32, 1f32), (-0.5, -1.)] {
                let centre = (v.len() / FLOATS) as u32;
                let t = [1., 0., 0., 1.];
                push(&mut v, [0., y, 0.], [0., ny, 0.], [0.5, 0.5], t);
                for k in 0..=SEGMENTS {
                    let (c, s) = around(k);
                    push(
                        &mut v,
                        [0.5 * c, y, 0.5 * s],
                        [0., ny, 0.],
                        [0.5 + 0.5 * c, 0.5 + 0.5 * s * ny],
                        t,
                    );
                }
                // Counter-clockwise from outside, as back-face culling reads it (#421).
                for k in 0..SEGMENTS {
                    if ny > 0.0 {
                        i.extend([centre, centre + 2 + k, centre + 1 + k]);
                    } else {
                        i.extend([centre, centre + 1 + k, centre + 2 + k]);
                    }
                }
            }
        }
        // A builder's mesh comes with its solid (`Mesh::of`).
        Shape::Built(_) => {}
        Shape::Sphere => {
            for r in 0..=RINGS {
                let phi = std::f32::consts::PI * r as f32 / RINGS as f32;
                for k in 0..=SEGMENTS {
                    let th = std::f32::consts::TAU * k as f32 / SEGMENTS as f32;
                    let n = [phi.sin() * th.cos(), phi.cos(), phi.sin() * th.sin()];
                    let uv = [k as f32 / SEGMENTS as f32, r as f32 / RINGS as f32];
                    let t = [-th.sin(), 0., th.cos(), -1.];
                    push(&mut v, [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5], n, uv, t);
                }
            }
            let row = SEGMENTS + 1;
            for r in 0..RINGS {
                for k in 0..SEGMENTS {
                    let a = r * row + k;
                    i.extend([a, a + 1, a + row, a + 1, a + row + 1, a + row]);
                }
            }
        }
    }
    (v, i)
}

/// #2657: the vertices whose tangents [`vertices`] derived, process-wide.
static TANGENTS_DERIVED: AtomicU64 = AtomicU64::new(0);

/// How many vertices' tangents this process's renderers derived from texture coordinates while
/// building a mesh's vertices (#2657); a mesh's own tangents copied over don't count.
pub fn tangents_derived() -> u64 {
    TANGENTS_DERIVED.load(Ordering::Relaxed)
}

/// A built mesh's vertices: its uv0 and uv1 (uv1 falls back to uv0, both to 0 without one), and
/// its own tangents or ones made from uv0 by each triangle's texture-space derivatives, weighted
/// by its area, with the handedness of its bitangent.
pub fn vertices(m: &deep_canvas_scene3d::geom::Mesh) -> Vec<f32> {
    marked(m, &rounding::sharp_corners(m))
}

pub fn vertices_of_all_levels(m: &Arc<deep_canvas_scene3d::geom::Mesh>) -> Vec<f32> {
    marked(m, &rounding::sharp_at_any_level(m))
}

fn marked(m: &deep_canvas_scene3d::geom::Mesh, sharp: &[bool]) -> Vec<f32> {
    let f = |p: [f64; 3]| p.map(|x| x as f32);
    let uv0 = |i: usize| {
        m.uv0
            .get(i)
            .map_or([0.0; 2], |u| [u[0] as f32, u[1] as f32])
    };
    let uv1 = |i: usize| m.uv1.get(i).map_or(uv0(i), |u| [u[0] as f32, u[1] as f32]);
    let count = m.positions.len();
    VERTICES_PACKED.fetch_add(count as u64, Ordering::Relaxed);
    let mut tangents = m
        .tangents
        .iter()
        .map(|t| t.map(|x| x as f32))
        .collect::<Vec<_>>();
    if tangents.len() != count {
        TANGENTS_DERIVED.fetch_add(count as u64, Ordering::Relaxed);
        let (mut ts, mut bs) = (vec![[0f32; 3]; count], vec![[0f32; 3]; count]);
        for tri in m.indices.as_chunks::<3>().0 {
            let [a, b, c] = [tri[0] as usize, tri[1] as usize, tri[2] as usize];
            let (pa, pb, pc) = (f(m.positions[a]), f(m.positions[b]), f(m.positions[c]));
            let (ua, ub, uc) = (uv0(a), uv0(b), uv0(c));
            let e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
            let e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
            let (du1, dv1, du2, dv2) = (ub[0] - ua[0], ub[1] - ua[1], uc[0] - ua[0], uc[1] - ua[1]);
            let det = du1 * dv2 - du2 * dv1;
            if det.abs() < 1e-12 {
                continue;
            }
            let r = 1.0 / det;
            let t = [0, 1, 2].map(|k| (e1[k] * dv2 - e2[k] * dv1) * r);
            let bt = [0, 1, 2].map(|k| (e2[k] * du1 - e1[k] * du2) * r);
            for i in [a, b, c] {
                for k in 0..3 {
                    ts[i][k] += t[k];
                    bs[i][k] += bt[k];
                }
            }
        }
        tangents = (0..count)
            .map(|i| {
                let n = m.normals.get(i).map_or([0.0, 1.0, 0.0], |n| f(*n));
                let t = ts[i];
                // Gram-Schmidt against the normal.
                let d = dot(n, t);
                let mut o = [t[0] - n[0] * d, t[1] - n[1] * d, t[2] - n[2] * d];
                let len = dot(o, o).sqrt();
                if len < 1e-12 {
                    let any = if n[0].abs() < 0.9 {
                        [1.0, 0.0, 0.0]
                    } else {
                        [0.0, 1.0, 0.0]
                    };
                    o = cross(any, n);
                    let l = dot(o, o).sqrt();
                    o = o.map(|x| x / l);
                } else {
                    o = o.map(|x| x / len);
                }
                let w = if dot(cross(n, o), bs[i]) > 0.0 {
                    -1.0
                } else {
                    1.0
                };
                [o[0], o[1], o[2], w]
            })
            .collect();
    }
    // #224: a surface's per-vertex color, sRGB packed as r × 65536 + g × 256 + b, exact in f32.
    let channel = |name: &str| m.attributes.get(name).filter(|c| c.len() == count);
    let tint = match (channel("color.r"), channel("color.g"), channel("color.b")) {
        (Some(r), Some(g), Some(b)) => Some((r, g, b)),
        _ => None,
    };
    let byte = |x: f64| (x.clamp(0.0, 1.0) * 255.0).round() as u32;
    let mut v = Vec::with_capacity(count * FLOATS);
    for (i, (p, t)) in m.positions.iter().zip(&tangents).enumerate() {
        let n = m.normals.get(i).map_or([0.0, 1.0, 0.0], |n| f(*n));
        v.extend_from_slice(&f(*p));
        v.extend_from_slice(&n);
        let color = tint.map(|(r, g, b)| byte(r[i]) << 16 | byte(g[i]) << 8 | byte(b[i]));
        v.push(color_word(color, sharp[i]));
        v.extend_from_slice(&uv0(i));
        v.extend_from_slice(&uv1(i));
        v.extend_from_slice(t);
    }
    v
}

impl Mesh {
    pub fn build(device: &Device, shape: Shape) -> Mesh {
        let (v, i) = geometry(shape);
        Mesh::upload(device, &v, &i, wgpu::BufferUsages::empty())
    }

    /// A builder's mesh, in its item's space (#420), with its texture coordinates and tangents
    /// (#423).
    pub fn of(device: &Device, shape: Shape, m: &deep_canvas_scene3d::geom::Mesh) -> Mesh {
        let p = pack(shape, m);
        Mesh {
            cycle: (m.cycle.as_ref()).map(|frames| crate::cycle::frames(device, frames)),
            ..Mesh::upload(device, &p.vertices, &p.indices, wgpu::BufferUsages::empty())
        }
    }

    /// A swaying builder's mesh (#2016), whose vertices the sway pass writes at every frame.
    pub fn swaying(device: &Device, v: &[f32], i: &[u32]) -> Mesh {
        Mesh::upload(device, v, i, wgpu::BufferUsages::STORAGE)
    }

    fn upload(device: &Device, v: &[f32], i: &[u32], usage: wgpu::BufferUsages) -> Mesh {
        let rays = crate::rays::input_usage(device);
        let vertices = (device.device).create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d mesh"),
            contents: bytemuck::cast_slice(v),
            // A check reads back what a frame drew from (#2016).
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_SRC | usage | rays,
        });
        Mesh::over(device, vertices, i)
    }

    pub fn over(device: &Device, vertices: wgpu::Buffer, i: &[u32]) -> Mesh {
        let rays = crate::rays::input_usage(device);
        Mesh {
            vertices,
            indices: (device.device).create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("scene3d mesh indices"),
                contents: bytemuck::cast_slice(i),
                usage: wgpu::BufferUsages::INDEX | rays,
            }),
            count: i.len() as u32,
            chunk: None,
            cycle: None,
        }
    }
}

impl crate::Renderer {
    pub(crate) fn built_mesh(
        &mut self,
        device: &Device,
        shape: Shape,
        m: &deep_canvas_scene3d::geom::Mesh,
    ) {
        if !self.chunk(device, shape, m) && !self.meshes.touch(&shape) {
            let mesh = match &m.sway {
                Some(_) => {
                    let v = vertices(m);
                    let mesh = Mesh::swaying(device, &v, &m.indices);
                    self.sways.add(device, shape, m, &v, &mesh.vertices);
                    mesh
                }
                None => Mesh::of(device, shape, m),
            };
            let bytes = mesh.bytes();
            self.meshes.insert(shape, mesh, bytes);
            self.counts.meshes_built += 1;
        }
    }

    pub(crate) fn chunk(
        &mut self,
        device: &Device,
        shape: Shape,
        m: &deep_canvas_scene3d::geom::Mesh,
    ) -> bool {
        let Some(c) = &m.chunk else { return false };
        let pool = Shape::Built(c.slot);
        let sizes = [
            u64::from(c.caps[0]) * (FLOATS * 4) as u64,
            u64::from(c.caps[1]) * 4,
        ];
        let reserved = |h: &&Mesh| h.vertices.size() == sizes[0] && h.indices.size() == sizes[1];
        let held = self.meshes.get(&pool).filter(reserved).cloned();
        let current = held
            .as_ref()
            .is_some_and(|h| h.chunk == Some((shape, c.revision)));
        if current && self.meshes.touch(&shape) {
            return true;
        }
        let started = web_time::Instant::now();
        let mut held = held.unwrap_or_else(|| {
            let buffer = |label: &'static str, size: u64, usage: wgpu::BufferUsages| {
                device.device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(label),
                    size,
                    usage: usage | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            };
            let rays = crate::rays::input_usage(device);
            let vertex = wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_SRC | rays;
            Mesh {
                vertices: buffer("scene3d mesh chunk", sizes[0], vertex),
                indices: buffer(
                    "scene3d mesh chunk indices",
                    sizes[1],
                    wgpu::BufferUsages::INDEX | rays,
                ),
                count: 0,
                chunk: None,
                cycle: None,
            }
        });
        let v = vertices(m);
        deep_gpu::alloc::outside(|| {
            let q = &device.queue;
            q.write_buffer(&held.vertices, 0, bytemuck::cast_slice(&v));
            q.write_buffer(&held.indices, 0, bytemuck::cast_slice(&m.indices));
        });
        if let Some((old, _)) = held.chunk.replace((shape, c.revision)) {
            self.meshes.remove(&old);
        }
        held.count = m.indices.len() as u32;
        self.meshes.insert(pool, held.clone(), held.bytes());
        self.meshes.insert(shape, held, 0);
        self.counts.chunk_ms += started.elapsed().as_secs_f64() * 1000.0;
        let uploads = self.counts.chunk_uploads.entry(c.item.to_string());
        uploads.or_default().push(c.index);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_unit_mesh_is_wound_counter_clockwise_from_outside() {
        for shape in [Shape::Box, Shape::Cylinder, Shape::Sphere] {
            let (v, i) = geometry(shape);
            let at = |k: u32| {
                let o = k as usize * FLOATS;
                ([v[o], v[o + 1], v[o + 2]], [v[o + 3], v[o + 4], v[o + 5]])
            };
            for t in i.as_chunks::<3>().0 {
                let (a, n) = at(t[0]);
                let (b, _) = at(t[1]);
                let (c, _) = at(t[2]);
                let e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
                let f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                let x = [
                    e[1] * f[2] - e[2] * f[1],
                    e[2] * f[0] - e[0] * f[2],
                    e[0] * f[1] - e[1] * f[0],
                ];
                let area = (x[0] * x[0] + x[1] * x[1] + x[2] * x[2]).sqrt();
                // A pole's triangles have no area.
                if area > 1e-9 {
                    assert!(
                        x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0.0,
                        "{shape:?} {t:?}"
                    );
                }
            }
        }
    }
}
