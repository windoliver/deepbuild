use deep_canvas::ops;

use crate::gltf::skinned::{quat_mul, slerp, M34};

pub type V3 = [f64; 3];
pub type Q = [f64; 4];

pub const IDENTITY_Q: Q = [0.0, 0.0, 0.0, 1.0];

pub fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

pub fn scaled(a: V3, s: f64) -> V3 {
    [a[0] * s, a[1] * s, a[2] * s]
}

pub fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

pub fn length(a: V3) -> f64 {
    ops::sqrt(dot(a, a))
}

pub fn unit(a: V3) -> Option<V3> {
    let l = length(a);
    (l > 1e-12).then(|| scaled(a, 1.0 / l))
}

pub fn origin(m: &M34) -> V3 {
    [m[0][3], m[1][3], m[2][3]]
}

pub fn linear(m: &M34, v: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2])
}

pub fn point(m: &M34, v: V3) -> V3 {
    add(linear(m, v), origin(m))
}

pub fn inverse(m: &M34) -> Option<M34> {
    let a = |r: usize, c: usize| m[r][c];
    let det = a(0, 0) * (a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1))
        - a(0, 1) * (a(1, 0) * a(2, 2) - a(1, 2) * a(2, 0))
        + a(0, 2) * (a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0));
    if det.abs() < 1e-300 || !det.is_finite() {
        return None;
    }
    let i = 1.0 / det;
    let r = [
        [
            (a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1)) * i,
            (a(0, 2) * a(2, 1) - a(0, 1) * a(2, 2)) * i,
            (a(0, 1) * a(1, 2) - a(0, 2) * a(1, 1)) * i,
        ],
        [
            (a(1, 2) * a(2, 0) - a(1, 0) * a(2, 2)) * i,
            (a(0, 0) * a(2, 2) - a(0, 2) * a(2, 0)) * i,
            (a(0, 2) * a(1, 0) - a(0, 0) * a(1, 2)) * i,
        ],
        [
            (a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0)) * i,
            (a(0, 1) * a(2, 0) - a(0, 0) * a(2, 1)) * i,
            (a(0, 0) * a(1, 1) - a(0, 1) * a(1, 0)) * i,
        ],
    ];
    let t = origin(m);
    let back = [0, 1, 2].map(|k| -(r[k][0] * t[0] + r[k][1] * t[1] + r[k][2] * t[2]));
    Some([0, 1, 2].map(|k| [r[k][0], r[k][1], r[k][2], back[k]]))
}

pub fn normalized(q: Q) -> Q {
    let l = ops::sqrt(q.iter().map(|x| x * x).sum());
    match l > 0.0 && l.is_finite() {
        true => q.map(|x| x / l),
        false => IDENTITY_Q,
    }
}

pub fn conjugate(q: Q) -> Q {
    [-q[0], -q[1], -q[2], q[3]]
}

pub fn rotate(q: Q, v: V3) -> V3 {
    let p = quat_mul(quat_mul(q, [v[0], v[1], v[2], 0.0]), conjugate(q));
    [p[0], p[1], p[2]]
}

pub fn about(axis: V3, radians: f64) -> Q {
    let Some(k) = unit(axis) else {
        return IDENTITY_Q;
    };
    let (s, c) = (ops::sin(radians / 2.0), ops::cos(radians / 2.0));
    [k[0] * s, k[1] * s, k[2] * s, c]
}

pub fn perpendicular(a: V3) -> V3 {
    let least = (0..3)
        .min_by(|&i, &j| a[i].abs().total_cmp(&a[j].abs()))
        .unwrap_or(0);
    let mut e = [0.0; 3];
    e[least] = 1.0;
    unit(cross(a, e)).unwrap_or([1.0, 0.0, 0.0])
}

pub fn swing(from: V3, to: V3) -> Q {
    let (Some(a), Some(b)) = (unit(from), unit(to)) else {
        return IDENTITY_Q;
    };
    let c = dot(a, b);
    if c < -1.0 + 1e-12 {
        let k = perpendicular(a);
        return [k[0], k[1], k[2], 0.0];
    }
    let x = cross(a, b);
    normalized([x[0], x[1], x[2], 1.0 + c])
}

pub fn mixed(before: Q, after: Q, weight: f64) -> Q {
    match weight {
        w if w <= 0.0 => before,
        w if w >= 1.0 => after,
        w => normalized(slerp(normalized(before), normalized(after), w)),
    }
}

pub fn euler_degrees(q: Q) -> V3 {
    let [x, y, z, w] = normalized(q);
    let r20 = 2.0 * (x * z - y * w);
    let r21 = 2.0 * (y * z + x * w);
    let r22 = 1.0 - 2.0 * (x * x + y * y);
    let r10 = 2.0 * (x * y + z * w);
    let r00 = 1.0 - 2.0 * (y * y + z * z);
    [
        ops::deg(ops::atan2(r21, r22)),
        ops::deg(ops::asin((-r20).clamp(-1.0, 1.0))),
        ops::deg(ops::atan2(r10, r00)),
    ]
}

pub fn from_euler_degrees(deg: V3) -> Q {
    let turn = |axis: usize, d: f64| {
        let half = ops::rad(d) / 2.0;
        let mut q = [0.0, 0.0, 0.0, ops::cos(half)];
        q[axis] = ops::sin(half);
        q
    };
    quat_mul(quat_mul(turn(2, deg[2]), turn(1, deg[1])), turn(0, deg[0]))
}

pub type Bounds = [Option<(f64, f64)>; 3];

pub fn limited(q: Q, bounds: &Bounds) -> Q {
    let e = euler_degrees(q);
    let held: V3 = [0, 1, 2].map(|k| match bounds[k] {
        Some((lo, hi)) => e[k].clamp(lo, hi),
        None => e[k],
    });
    match held == e {
        true => q,
        false => from_euler_degrees(held),
    }
}

pub struct Aim {
    pub axis: V3,
    pub up: V3,
    pub yaw: Option<(f64, f64)>,
    pub pitch: Option<(f64, f64)>,
}

pub fn aimed(animated: Q, toward: V3, aim: &Aim) -> Q {
    let Some(a) = unit(aim.axis) else {
        return animated;
    };
    let Some(u) = unit(sub(aim.up, scaled(a, dot(aim.up, a)))).or_else(|| unit(perpendicular(a)))
    else {
        return animated;
    };
    let side = cross(u, a);
    let Some(d) = unit(rotate(conjugate(normalized(animated)), toward)) else {
        return animated;
    };
    let clamp = |v: f64, range: Option<(f64, f64)>| match range {
        Some((lo, hi)) => v.clamp(ops::rad(lo), ops::rad(hi)),
        None => v,
    };
    let yaw = clamp(ops::atan2(dot(d, side), dot(d, a)), aim.yaw);
    let pitch = clamp(
        ops::atan2(dot(d, u), ops::hypot(dot(d, a), dot(d, side))),
        aim.pitch,
    );
    let turn = quat_mul(about(u, yaw), about(cross(a, u), pitch));
    normalized(quat_mul(normalized(animated), turn))
}

pub struct Joints {
    pub root: V3,
    pub middle: V3,
    pub end: V3,
}

pub struct Placed {
    pub middle: V3,
    pub end: V3,
    pub short: bool,
    pub degenerate: bool,
}

pub fn degenerate_cone() -> f64 {
    ops::sin(ops::rad(1.0))
}

pub fn reached(joints: &Joints, target: V3, pole: V3, fallback_axis: V3) -> Placed {
    let l1 = length(sub(joints.middle, joints.root));
    let l2 = length(sub(joints.end, joints.middle));
    let to = sub(target, joints.root);
    let dir = unit(to)
        .or_else(|| unit(sub(joints.end, joints.root)))
        .unwrap_or([1.0, 0.0, 0.0]);
    let wanted = length(to);
    let short = wanted > l1 + l2;
    let d = wanted.clamp((l1 - l2).abs(), l1 + l2).max(1e-12);
    let toward_pole = sub(pole, joints.root);
    let off_line = length(cross(dir, toward_pole));
    let raw = crate::gltf::planted("reach2_raw_cross_product");
    let degenerate = !raw && off_line <= degenerate_cone() * length(toward_pole);
    let side = match degenerate {
        false => unit(sub(toward_pole, scaled(dir, dot(toward_pole, dir)))),
        true => unit(cross(dir, fallback_axis)),
    }
    .unwrap_or_else(|| perpendicular(dir));
    let along = (l1 * l1 - l2 * l2 + d * d) / (2.0 * d);
    let height = ops::sqrt((l1 * l1 - along * along).max(0.0));
    Placed {
        middle: add(joints.root, add(scaled(dir, along), scaled(side, height))),
        end: add(joints.root, scaled(dir, d)),
        short,
        degenerate,
    }
}

#[cfg(test)]
mod tests;
