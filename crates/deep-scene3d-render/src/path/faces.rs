use deep_canvas_scene3d::scene::{Scene, Shape, Solid};

use super::v4;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reading {
    pub item: String,
    pub axis: usize,
    pub outward: bool,
    pub grid: [u32; 2],
}

pub(super) type Face = [[f32; 4]; 4];

pub(super) fn ball_of(s: &Solid, m: &[[f64; 4]; 3]) -> [f32; 4] {
    let cube = (0..8).map(|k| [0, 1, 2].map(|i| if k >> i & 1 == 0 { -0.5 } else { 0.5 }));
    let local: Vec<[f64; 3]> = match &s.mesh {
        Some(mesh) => mesh.positions.clone(),
        None => cube.collect(),
    };
    let placed = |c: &[f64; 3]| -> [f64; 3] {
        std::array::from_fn(|i| (0..3).map(|j| m[i][j] * c[j]).sum::<f64>() + m[i][3])
    };
    let points: Vec<[f64; 3]> = local.iter().map(placed).collect();
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for p in &points {
        for i in 0..3 {
            (lo[i], hi[i]) = (lo[i].min(p[i]), hi[i].max(p[i]));
        }
    }
    let center: [f64; 3] = std::array::from_fn(|i| (lo[i] + hi[i]) * 0.5);
    let far = points
        .iter()
        .map(|p| (0..3).map(|i| (p[i] - center[i]).powi(2)).sum::<f64>());
    v4(center, far.fold(0.0, f64::max).sqrt())
}

pub(super) fn face_of(scene: &Scene, r: &Reading) -> Option<Face> {
    let s = (scene.traced_solids()).find(|s| s.id == r.item && s.shape == Shape::Box)?;
    if (0..3).any(|i| (0..3).any(|j| i != j && s.model[i][j] != 0.0)) {
        return None;
    }
    let corners = (0..8).map(|k| {
        let c = [0, 1, 2].map(|i| if k >> i & 1 == 0 { -0.5 } else { 0.5 });
        std::array::from_fn::<f64, 3, _>(|i| {
            (0..3).map(|j| s.model[i][j] * c[j]).sum::<f64>() + s.model[i][3]
        })
    });
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for c in corners {
        for i in 0..3 {
            (lo[i], hi[i]) = (lo[i].min(c[i]), hi[i].max(c[i]));
        }
    }
    let mut at = lo;
    at[r.axis] = if r.outward { hi[r.axis] } else { lo[r.axis] };
    let [b, c] = match r.axis {
        0 => [1, 2],
        1 => [0, 2],
        _ => [0, 1],
    };
    let along = |i: usize| -> [f64; 3] {
        std::array::from_fn(|k| if k == i { hi[i] - lo[i] } else { 0.0 })
    };
    let mut n = [0.0; 3];
    n[r.axis] = if r.outward { 1.0 } else { -1.0 };
    Some([
        v4(at, 1.0),
        v4(along(b), 0.0),
        v4(along(c), 0.0),
        v4(n, 0.0),
    ])
}
