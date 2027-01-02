use deep_canvas::ops::sqrt;
use serde_json::json;
use sha2::{Digest, Sha256};

use crate::geom::V3;
use crate::scene::{Scene, Solid};

const PAD_CELLS: f64 = 2.0;
const THINNEST: f64 = 8.0;
const MOST_CELLS: u32 = 64;
const NUDGE: [f64; 2] = [0.6180339887e-3, 0.4142135623e-3];
const TURNING_NOISE: u64 = 1 << 16;
pub const RESOLUTION: u32 = 32;

#[derive(Clone, Debug, PartialEq)]
pub struct Field {
    pub n: u32,
    pub values: Vec<f32>,
}

impl Field {
    pub fn read(bytes: &[u8]) -> Result<Field, String> {
        let count = bytes.len() / 4;
        let n = (1..=MOST_CELLS).find(|n| (n * n * n) as usize == count);
        match n {
            Some(n) if n >= THINNEST as u32 && bytes.len().is_multiple_of(4) => Ok(Field {
                n,
                values: (bytes.as_chunks::<4>().0.iter())
                    .map(|b| f32::from_le_bytes(*b))
                    .collect(),
            }),
            _ => Err(format!(
                "{} bytes are no cube of 8 to {MOST_CELLS} f32 distances a side",
                bytes.len()
            )),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Placed {
    pub item: String,
    pub mesh: String,
    pub glb: Vec<u8>,
    pub lo: V3,
    pub hi: V3,
    pub positions: Vec<f32>,
}

pub fn bounds(lo: V3, hi: V3, n: u32) -> (V3, V3) {
    let (lo, hi, _) = gridded(lo, hi, n);
    (lo, hi)
}

fn gridded(lo: V3, hi: V3, n: u32) -> (V3, V3, V3) {
    let extent: V3 = std::array::from_fn(|k| hi[k] - lo[k]);
    let most = extent.iter().fold(f64::NEG_INFINITY, |a, &b| a.max(b));
    let cells = f64::from(n);
    let cell = extent.map(|e| e.max(most / THINNEST) / (cells - 2.0 * PAD_CELLS));
    let centre: V3 = std::array::from_fn(|k| (lo[k] + hi[k]) / 2.0);
    (
        std::array::from_fn(|k| centre[k] - cell[k] * cells / 2.0),
        std::array::from_fn(|k| centre[k] + cell[k] * cells / 2.0),
        cell,
    )
}

pub fn holds_still(s: &Solid) -> bool {
    s.skin.is_none()
        && s.strands.is_none()
        && s.dent.is_none()
        && s.sway.is_none()
        && !s.cast_only
        && s.alpha >= 1.0
}

pub fn placed(scene: &Scene) -> Vec<Placed> {
    (scene.traced_solids())
        .filter(|s| holds_still(s))
        .filter_map(place)
        .collect()
}

fn without_turning_noise(length: f64) -> f64 {
    f64::from_bits((length.to_bits() + TURNING_NOISE / 2) & !(TURNING_NOISE - 1))
}

pub fn rigid(s: &Solid) -> Option<(V3, [V3; 3], V3)> {
    let column = |k: usize| [s.model[0][k], s.model[1][k], s.model[2][k]];
    let size: V3 = std::array::from_fn(|k| crate::geom::length(column(k)));
    if size.iter().any(|v| v.is_nan() || *v <= 0.0) {
        return None;
    }
    let size = size.map(without_turning_noise);
    let turn: [V3; 3] = std::array::from_fn(|k| column(k).map(|v| v / size[k]));
    Some((size, turn, [s.model[0][3], s.model[1][3], s.model[2][3]]))
}

pub fn place(s: &Solid) -> Option<Placed> {
    let (size, ..) = rigid(s)?;
    let positions: Vec<f32> = (crate::shade::local(s).iter())
        .flatten()
        .flat_map(|p| std::array::from_fn::<f32, 3, _>(|k| (p[k] * size[k]) as f32))
        .collect();
    if positions.is_empty() {
        return None;
    }
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for p in positions.chunks(3) {
        for k in 0..3 {
            lo[k] = lo[k].min(f64::from(p[k]));
            hi[k] = hi[k].max(f64::from(p[k]));
        }
    }
    let glb = glb(&positions, lo, hi);
    Some(Placed {
        item: s.id.clone(),
        mesh: crate::bake::hex(&Sha256::digest(&glb)),
        glb,
        lo,
        hi,
        positions,
    })
}

type Tri = [V3; 3];

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn along(a: V3, d: V3, w: f64) -> V3 {
    [a[0] + w * d[0], a[1] + w * d[1], a[2] + w * d[2]]
}

fn closest(p: V3, [a, b, c]: Tri) -> V3 {
    let (ab, ac, ap) = (sub(b, a), sub(c, a), sub(p, a));
    let (d1, d2) = (dot(ab, ap), dot(ac, ap));
    if d1 <= 0.0 && d2 <= 0.0 {
        return a;
    }
    let bp = sub(p, b);
    let (d3, d4) = (dot(ab, bp), dot(ac, bp));
    if d3 >= 0.0 && d4 <= d3 {
        return b;
    }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        return along(a, ab, d1 / (d1 - d3));
    }
    let cp = sub(p, c);
    let (d5, d6) = (dot(ab, cp), dot(ac, cp));
    if d6 >= 0.0 && d5 <= d6 {
        return c;
    }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        return along(a, ac, d2 / (d2 - d6));
    }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && d4 - d3 >= 0.0 && d5 - d6 >= 0.0 {
        return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
    }
    let denom = 1.0 / (va + vb + vc);
    let (v, w) = (vb * denom, vc * denom);
    [
        a[0] + ab[0] * v + ac[0] * w,
        a[1] + ab[1] * v + ac[1] * w,
        a[2] + ab[2] * v + ac[2] * w,
    ]
}

struct Node {
    lo: V3,
    hi: V3,
    items: Vec<usize>,
    kids: Option<Box<(Node, Node)>>,
}

fn tree(tris: &[Tri], centres: &[V3], items: Vec<usize>) -> Node {
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for q in items.iter().flat_map(|&t| tris[t]) {
        for k in 0..3 {
            if q[k] < lo[k] {
                lo[k] = q[k];
            }
            if q[k] > hi[k] {
                hi[k] = q[k];
            }
        }
    }
    if items.len() <= 4 {
        return Node {
            lo,
            hi,
            items,
            kids: None,
        };
    }
    let spans: V3 = std::array::from_fn(|k| hi[k] - lo[k]);
    let axis = if spans[0] >= spans[1] && spans[0] >= spans[2] {
        0
    } else if spans[1] >= spans[2] {
        1
    } else {
        2
    };
    let mut sorted = items;
    sorted.sort_by(|&x, &y| {
        (centres[x][axis].partial_cmp(&centres[y][axis]))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(x.cmp(&y))
    });
    let right = sorted.split_off(sorted.len() >> 1);
    let kids = (tree(tris, centres, sorted), tree(tris, centres, right));
    Node {
        lo,
        hi,
        items: Vec::new(),
        kids: Some(Box::new(kids)),
    }
}

fn gap(node: &Node, p: V3) -> f64 {
    (0..3).fold(0.0, |s, k| {
        let d = if p[k] < node.lo[k] {
            node.lo[k] - p[k]
        } else if p[k] > node.hi[k] {
            p[k] - node.hi[k]
        } else {
            0.0
        };
        s + d * d
    })
}

fn nearest(root: &Node, tris: &[Tri], p: V3) -> f64 {
    let mut best = f64::INFINITY;
    let mut stack = vec![root];
    while let Some(node) = stack.pop() {
        if gap(node, p) >= best {
            continue;
        }
        match &node.kids {
            None => {
                for &t in &node.items {
                    let q = sub(p, closest(p, tris[t]));
                    best = best.min(dot(q, q));
                }
            }
            Some(kids) => {
                let (l, r) = (&kids.0, &kids.1);
                if gap(l, p) <= gap(r, p) {
                    stack.extend([r, l]);
                } else {
                    stack.extend([l, r]);
                }
            }
        }
    }
    sqrt(best)
}

fn crossings(tris: &[Tri], y: f64, z: f64) -> Vec<f64> {
    let mut xs = Vec::new();
    for &[a, b, c] in tris {
        if y < a[1].min(b[1]).min(c[1])
            || y > a[1].max(b[1]).max(c[1])
            || z < a[2].min(b[2]).min(c[2])
            || z > a[2].max(b[2]).max(c[2])
        {
            continue;
        }
        let det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
        if det == 0.0 {
            continue;
        }
        let u = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / det;
        let v = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / det;
        if u < 0.0 || v < 0.0 || u + v > 1.0 {
            continue;
        }
        xs.push(a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]));
    }
    xs.sort_by(f64::total_cmp);
    xs
}

pub fn bake(positions: &[f32], n: u32) -> Option<Field> {
    let tris: Vec<Tri> = (positions.as_chunks::<9>().0.iter())
        .map(|t| std::array::from_fn(|v| std::array::from_fn(|k| f64::from(t[v * 3 + k]) + 0.0)))
        .collect();
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for q in tris.iter().flatten() {
        for k in 0..3 {
            if q[k] < lo[k] {
                lo[k] = q[k];
            }
            if q[k] > hi[k] {
                hi[k] = q[k];
            }
        }
    }
    if !(0..3).any(|k| hi[k] - lo[k] > 0.0) {
        return None;
    }
    let centres: Vec<V3> = (tris.iter())
        .map(|p| std::array::from_fn(|k| (p[0][k] + p[1][k] + p[2][k]) / 3.0))
        .collect();
    let (flo, _, cell) = gridded(lo, hi, n);
    let root = tree(&tris, &centres, (0..tris.len()).collect());
    let at = |k: usize, i: u32| flo[k] + (f64::from(i) + 0.5) * cell[k];
    let mut values = vec![0.0f32; (n * n * n) as usize];
    for z in 0..n {
        for y in 0..n {
            let xs = crossings(
                &tris,
                at(1, y) + NUDGE[0] * cell[1],
                at(2, z) + NUDGE[1] * cell[2],
            );
            let mut passed = 0;
            for x in 0..n {
                let p = [at(0, x), at(1, y), at(2, z)];
                while passed < xs.len() && xs[passed] < p[0] {
                    passed += 1;
                }
                let d = nearest(&root, &tris, p);
                let signed = if passed % 2 == 1 { -d } else { d };
                values[(x + n * (y + n * z)) as usize] = signed as f32;
            }
        }
    }
    Some(Field { n, values })
}

fn glb(positions: &[f32], lo: V3, hi: V3) -> Vec<u8> {
    let count = positions.len() / 3;
    let mut bin: Vec<u8> = positions.iter().flat_map(|v| v.to_le_bytes()).collect();
    let at = bin.len();
    bin.extend((0..count as u32).flat_map(u32::to_le_bytes));
    let doc = json!({
        "asset": {"version": "2.0", "generator": "deep-canvas-scene3d sdf inputs"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "mode": 4}]}],
        "buffers": [{"byteLength": bin.len()}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": at},
            {"buffer": 0, "byteOffset": at, "byteLength": bin.len() - at},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3", "min": lo, "max": hi},
            {"bufferView": 1, "componentType": 5125, "count": count, "type": "SCALAR"},
        ],
    });
    let mut text = doc.to_string().into_bytes();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = Vec::with_capacity(28 + text.len() + bin.len());
    out.extend(0x4654_6c67u32.to_le_bytes());
    out.extend(2u32.to_le_bytes());
    out.extend(((28 + text.len() + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4e4f_534au32.to_le_bytes());
    out.extend(text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004e_4942u32.to_le_bytes());
    out.extend(bin);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_two_metre_box_bounds_hold_it_with_two_cells_to_spare_on_every_side() {
        let (lo, hi) = bounds([-1.0; 3], [1.0; 3], 32);
        let cell = (hi[0] - lo[0]) / 32.0;
        assert!(
            (lo[0] + 1.0 + 2.0 * cell).abs() < 1e-12 && (hi[2] - 1.0 - 2.0 * cell).abs() < 1e-12
        );
    }

    #[test]
    fn the_port_bakes_the_skewed_octahedron_into_the_field_the_mesh_sdf_job_pins() {
        let v = |name: &str| -> [f32; 3] {
            match name {
                "px" => [1.2, 0.1, -0.05],
                "nx" => [-0.9, -0.05, 0.1],
                "py" => [0.05, 1.1, 0.2],
                "ny" => [-0.1, -1.3, 0.0],
                "pz" => [0.15, 0.05, 0.95],
                _ => [0.0, -0.1, -1.05],
            }
        };
        let faces = [
            ["px", "py", "pz"],
            ["py", "nx", "pz"],
            ["nx", "ny", "pz"],
            ["ny", "px", "pz"],
            ["py", "px", "nz"],
            ["nx", "py", "nz"],
            ["ny", "nx", "nz"],
            ["px", "ny", "nz"],
        ];
        let positions: Vec<f32> = faces.iter().flatten().flat_map(|n| v(n)).collect();
        let field = bake(&positions, 16).expect("the octahedron has an extent");
        let bytes: Vec<u8> = field.values.iter().flat_map(|f| f.to_le_bytes()).collect();
        let pinned =
            include_bytes!("../../../packages/jobs/asset-tools/fixtures/octahedron-16.sdf");
        let first = bytes
            .chunks(4)
            .zip(pinned.chunks(4))
            .position(|(a, b)| a != b);
        assert_eq!(first, None, "the first cell the port and the job differ in");
        assert_eq!(bytes.len(), pinned.len());
    }

    #[test]
    fn a_field_reads_only_as_a_cube_of_eight_to_sixty_four_cells_a_side() {
        assert_eq!(Field::read(&vec![0; 4 * 512]).map(|f| f.n), Ok(8));
        assert!(Field::read(&vec![0; 4 * 343]).is_err());
        assert!(Field::read(&vec![0; 4 * 512 + 2]).is_err());
    }
}
