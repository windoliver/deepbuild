use std::sync::Arc;

use deep_canvas::camera::Vec3;
use deep_canvas::ops::{cos, rad, sin};

use crate::scene::{Affine3, Solid, Swaying};

pub(crate) fn swaying_shape(mesh: u64, id: &str) -> u64 {
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.sway");
    h.text(&format!("{mesh}#{id}"));
    let key = h.finish().0;
    u64::from_le_bytes([
        key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
    ])
}

pub(crate) fn rest_of(s: &Solid, h: u64) -> Option<(Arc<crate::geom::Mesh>, u64)> {
    let mesh = s.mesh.as_ref()?;
    let sway = mesh.sway.as_ref()?;
    let [lo, hi] = mesh.bounds();
    let span = hi[1] - lo[1];
    let height = |p: &Vec3| (p[1] - lo[1]) / span;
    let linear = span > 0.0
        && sway.weights.len() == mesh.positions.len()
        && (mesh.positions.iter().zip(&sway.weights)).all(|(p, w)| (height(p) - w).abs() <= 1e-9);
    linear.then(|| {
        let rest = crate::geom::Mesh {
            sway: None,
            ..(**mesh).clone()
        };
        (Arc::new(rest), swaying_shape(h, "#rest"))
    })
}

pub(crate) fn shear_of(
    model: &Affine3,
    sway: &crate::stack::Sway,
    rest: &crate::geom::Mesh,
    at: Swaying,
) -> Affine3 {
    let [lo, hi] = rest.bounds();
    let span = hi[1] - lo[1];
    let (dx, dz) = (cos(rad(sway.direction)), sin(rad(sway.direction)));
    let lean = sway_lean(sway, [model[0][3], model[2][3]], [dx, dz], at);
    let world = [dx * sway.amount * lean, 0.0, dz * sway.amount * lean];
    let inv = crate::cut::inverse(model);
    let s = [0, 1, 2].map(|r| (0..3).map(|c| inv[r][c] * world[c]).sum::<f64>());
    let shear: Affine3 = [0, 1, 2].map(|r| {
        let mut row = [0.0; 4];
        row[r] = 1.0;
        row[1] += s[r] / span;
        row[3] = -s[r] * lo[1] / span;
        row
    });
    shear
}

fn sway_lean(sway: &crate::stack::Sway, place: [f64; 2], d: [f64; 2], at: Swaying) -> f64 {
    let (lo, hi) = (at.seed as u32, (at.seed >> 32) as u32);
    let lattice = |x: i32, z: i32| -> f64 {
        let mut h = (x as u32).wrapping_mul(0x8da6_b343) ^ (z as u32).wrapping_mul(0xd816_3841);
        h ^= lo.wrapping_mul(0xcb1a_b31f) ^ hi.wrapping_mul(0x9e37_79b9);
        h = (h ^ (h >> 16)).wrapping_mul(0x7feb_352d);
        h = (h ^ (h >> 15)).wrapping_mul(0x846c_a68b);
        h ^= h >> 16;
        f64::from(h >> 8) / 8_388_607.5 - 1.0
    };
    let spline = |f: f64| {
        let g = 1.0 - f;
        [
            g * g * g,
            3.0 * f * f * f - 6.0 * f * f + 4.0,
            -3.0 * f * f * f + 3.0 * f * f + 3.0 * f + 1.0,
            f * f * f,
        ]
        .map(|w| w / 6.0)
    };
    let t = at.t;
    let q = [0, 1].map(|k| (place[k] - d[k] * sway.speed * t) / sway.scale);
    let c = q.map(f64::floor);
    let (wx, wz) = (spline(q[0] - c[0]), spline(q[1] - c[1]));
    let (ix, iz) = (c[0] as i32 - 1, c[1] as i32 - 1);
    let gust: f64 = (0..4)
        .map(|a| {
            wz[a]
                * (0..4)
                    .map(|b| wx[b] * lattice(ix + b as i32, iz + a as i32))
                    .sum::<f64>()
        })
        .sum();
    let slow = sin(std::f64::consts::TAU * (sway.hz * t).fract() + sway.phase);
    ((1.0 - sway.strength) * slow + sway.strength * gust).clamp(-1.0, 1.0)
}
