use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas::geometry_audit::Shape;
use serde_json::Value;

const SAME_M: f64 = 1e-7;
const DEEPEST_M: f64 = 0.002;
const SHARE_OF_CLEARANCE: f64 = 0.45;

type P2 = [f64; 2];
type Side = [P2; 2];
type Ends = ((i64, i64), (i64, i64));

static SKINS_HELD: Gauge = Gauge::new("SKINS", Place::Heap, 256, 16_777_216);

thread_local! {
    // cache: entries 256, bytes 16_777_216
    static SKINS: RefCell<Kept<String, Option<Rc<Vec<Shape>>>>> = RefCell::new(Kept::new(&SKINS_HELD));
}

pub(crate) fn turn() {
    SKINS.with(|s| s.borrow_mut().turn());
}

pub(crate) fn skin(
    sha: &str,
    node: &Value,
    bytes: impl FnOnce() -> Option<Vec<u8>>,
) -> Option<Rc<Vec<Shape>>> {
    let key = format!("{sha}/{node}");
    if let Some(held) = SKINS.with(|s| s.borrow_mut().get(&key).cloned()) {
        return held;
    }
    let made = bytes()
        .and_then(|b| skin_of(&b).or_else(|| bounds_of(&b, node)))
        .map(Rc::new);
    let size = made
        .as_ref()
        .map_or(0, |shapes| shapes.iter().map(shape_bytes).sum())
        + key.len();
    SKINS.with(|s| {
        let mut s = s.borrow_mut();
        s.insert(key, made.clone(), size as u64);
        s.evict();
    });
    made
}

fn shape_bytes(shape: &Shape) -> usize {
    std::mem::size_of::<Shape>()
        + match shape {
            Shape::Plate { corners, .. } | Shape::Prism { top: corners, .. } => {
                std::mem::size_of_val(&**corners)
            }
            _ => 0,
        }
}

pub(crate) fn kept(sha: &str, node: &Value) -> Option<Rc<Vec<Shape>>> {
    SKINS
        .with(|s| s.borrow().peek(&format!("{sha}/{node}")).cloned())
        .flatten()
}

fn word(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

fn outline(bytes: &[u8]) -> Option<(Vec<[P2; 2]>, [f64; 2])> {
    let (n, ni) = (word(bytes, 0)? as usize, word(bytes, 4)? as usize);
    if bytes.len() != 8 + 32 * n + 4 * ni || n == 0 {
        return None;
    }
    let at =
        |i: usize, k: usize| word(bytes, 8 + 12 * i + 4 * k).map(|w| f64::from(f32::from_bits(w)));
    let points: Vec<[f64; 3]> = (0..n)
        .map(|i| Some([at(i, 0)?, at(i, 1)?, at(i, 2)?]))
        .collect::<Option<_>>()?;
    let low = points.iter().map(|p| p[2]).fold(f64::INFINITY, f64::min);
    let high = points
        .iter()
        .map(|p| p[2])
        .fold(f64::NEG_INFINITY, f64::max);
    if high - low <= SAME_M
        || points
            .iter()
            .any(|p| p[2] - low > SAME_M && high - p[2] > SAME_M)
    {
        return None;
    }
    let key = |p: &[f64; 3]| {
        (
            (p[0] / SAME_M).round() as i64,
            (p[1] / SAME_M).round() as i64,
        )
    };
    let mut edges: HashMap<Ends, Side> = HashMap::new();
    for t in 0..ni / 3 {
        let corner = |k: usize| {
            word(bytes, 8 + 32 * n + 4 * (3 * t + k)).and_then(|i| points.get(i as usize))
        };
        let (a, b, c) = (corner(0)?, corner(1)?, corner(2)?);
        if [a, b, c].iter().any(|p| high - p[2] > SAME_M) {
            continue;
        }
        for (from, to) in [(a, b), (b, c), (c, a)] {
            if edges.remove(&(key(to), key(from))).is_none() {
                edges.insert((key(from), key(to)), [[from[0], from[1]], [to[0], to[1]]]);
            }
        }
    }
    let mut sides: Vec<(Ends, Side)> = edges.into_iter().collect();
    sides.sort_by_key(|side| side.0);
    Some((sides.into_iter().map(|(_, e)| e).collect(), [low, high]))
}

fn reach_inward(from: P2, inward: P2, own: usize, sides: &[[P2; 2]]) -> f64 {
    let far = DEEPEST_M / SHARE_OF_CLEARANCE;
    let mut nearest = far;
    for (k, [a, b]) in sides.iter().enumerate() {
        if k == own {
            continue;
        }
        let (ex, ey) = (b[0] - a[0], b[1] - a[1]);
        let det = ex * inward[1] - ey * inward[0];
        if det.abs() < 1e-18 {
            continue;
        }
        let (px, py) = (a[0] - from[0], a[1] - from[1]);
        let along = (ex * py - ey * px) / det;
        let across = (inward[0] * py - inward[1] * px) / det;
        if along > 1e-9 && along < nearest && (-1e-9..=1.0 + 1e-9).contains(&across) {
            nearest = along;
        }
    }
    nearest
}

fn bounds_of(bytes: &[u8], node: &Value) -> Option<Vec<Shape>> {
    let mesh = deep_canvas_scene3d::gltf::mesh(bytes, node).ok()?;
    if mesh.triangles() == 0 {
        return None;
    }
    let [lo, hi] = mesh.bounds();
    Some(vec![Shape::Obb {
        c: [0, 1, 2].map(|i| (lo[i] + hi[i]) / 2.0),
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        half: [0, 1, 2].map(|i| (hi[i] - lo[i]) / 2.0),
    }])
}

fn skin_of(bytes: &[u8]) -> Option<Vec<Shape>> {
    let (sides, [low, high]) = outline(bytes)?;
    let mut boxes = Vec::with_capacity(sides.len());
    for (k, [a, b]) in sides.iter().enumerate() {
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let length = dx.hypot(dy);
        if length <= SAME_M {
            continue;
        }
        let (along, inward) = ([dx / length, dy / length], [-dy / length, dx / length]);
        let clear = [0.02, 0.5, 0.98]
            .iter()
            .map(|s| reach_inward([a[0] + dx * s, a[1] + dy * s], inward, k, &sides))
            .fold(f64::INFINITY, f64::min);
        let deep = (clear * SHARE_OF_CLEARANCE).min(DEEPEST_M);
        boxes.push(Shape::Obb {
            c: [
                (a[0] + b[0]) / 2.0 + inward[0] * deep / 2.0,
                (a[1] + b[1]) / 2.0 + inward[1] * deep / 2.0,
                (low + high) / 2.0,
            ],
            axes: [
                [along[0], along[1], 0.0],
                [inward[0], inward[1], 0.0],
                [0.0, 0.0, 1.0],
            ],
            half: [length / 2.0, deep / 2.0, (high - low) / 2.0],
        });
    }
    (!boxes.is_empty()).then_some(boxes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prism(points: &[P2], low: f32, high: f32) -> Vec<u8> {
        let n = points.len();
        let mut positions = Vec::new();
        for z in [high, low] {
            for p in points {
                positions.extend([p[0] as f32, p[1] as f32, z]);
            }
        }
        let mut indices: Vec<u32> = Vec::new();
        for k in 1..n as u32 - 1 {
            indices.extend([0, k, k + 1]);
            indices.extend([n as u32, n as u32 + k + 1, n as u32 + k]);
        }
        for k in 0..n as u32 {
            let next = (k + 1) % n as u32;
            indices.extend([k, n as u32 + k, n as u32 + next, k, n as u32 + next, next]);
        }
        let mut bytes = Vec::new();
        bytes.extend((2 * n as u32).to_le_bytes());
        bytes.extend((indices.len() as u32).to_le_bytes());
        positions.iter().for_each(|v| bytes.extend(v.to_le_bytes()));
        bytes.extend(vec![0u8; 20 * 2 * n]);
        indices.iter().for_each(|i| bytes.extend(i.to_le_bytes()));
        bytes
    }

    #[test]
    fn a_plate_is_skinned_by_one_box_inside_each_side() {
        let plate = prism(
            &[[0.0, 0.0], [0.01, 0.0], [0.01, 0.004], [0.0, 0.004]],
            -0.001,
            0.001,
        );
        let boxes = skin_of(&plate).expect("an extrusion");
        assert_eq!(boxes.len(), 4);
        for b in &boxes {
            let Shape::Obb { c, axes, half } = b else {
                panic!("a box");
            };
            assert!(
                c[0] > 0.0 && c[0] < 0.01 && c[1] > 0.0 && c[1] < 0.004,
                "inside the plate: {c:?}"
            );
            let across = if axes[0][0].abs() > 0.5 { 0.004 } else { 0.01 };
            let deepest = (across * SHARE_OF_CLEARANCE).min(DEEPEST_M);
            assert!(
                half[1] > 0.0 && 2.0 * half[1] <= deepest + 1e-9,
                "no deeper than its share of the {across} m across: {half:?}"
            );
            assert!((half[2] - 0.001).abs() < 1e-9);
        }
    }

    #[test]
    fn a_mesh_that_is_no_extrusion_has_no_skin() {
        let mut wedge = prism(&[[0.0, 0.0], [0.01, 0.0], [0.0, 0.01]], 0.0, 0.002);
        wedge[8 + 8..8 + 12].copy_from_slice(&0.001f32.to_le_bytes());
        assert!(skin_of(&wedge).is_none());
    }
}
