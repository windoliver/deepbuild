use serde_json::Value;

pub(super) type Rows = [[f64; 4]; 3];
pub(super) type M3 = [[f64; 3]; 3];

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Trs {
    pub t: [f64; 3],
    pub r: [f64; 4],
    pub s: [f64; 3],
}

pub(super) const IDENTITY: M3 = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross3(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn scaled(a: [f64; 3], k: f64) -> [f64; 3] {
    a.map(|x| x * k)
}

fn minus(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub(super) fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = dot3(a, a).sqrt();
    if l > 0.0 {
        scaled(a, 1.0 / l)
    } else {
        a
    }
}

pub(super) fn apply(m: &M3, p: [f64; 3]) -> [f64; 3] {
    [dot3(m[0], p), dot3(m[1], p), dot3(m[2], p)]
}

pub(super) fn transpose(m: &M3) -> M3 {
    let mut out = [[0.0; 3]; 3];
    for (r, row) in out.iter_mut().enumerate() {
        for (c, v) in row.iter_mut().enumerate() {
            *v = m[c][r];
        }
    }
    out
}

pub(super) fn is_identity(k: &M3) -> bool {
    (0..3).all(|r| (0..3).all(|c| (k[r][c] - IDENTITY[r][c]).abs() < 1e-12))
}

fn quaternion(q: &M3) -> [f64; 4] {
    let tr = q[0][0] + q[1][1] + q[2][2];
    let v = if tr > 0.0 {
        let s = (tr + 1.0).sqrt() * 2.0;
        [
            (q[2][1] - q[1][2]) / s,
            (q[0][2] - q[2][0]) / s,
            (q[1][0] - q[0][1]) / s,
            0.25 * s,
        ]
    } else if q[0][0] > q[1][1] && q[0][0] > q[2][2] {
        let s = (1.0 + q[0][0] - q[1][1] - q[2][2]).sqrt() * 2.0;
        [
            0.25 * s,
            (q[0][1] + q[1][0]) / s,
            (q[0][2] + q[2][0]) / s,
            (q[2][1] - q[1][2]) / s,
        ]
    } else if q[1][1] > q[2][2] {
        let s = (1.0 + q[1][1] - q[0][0] - q[2][2]).sqrt() * 2.0;
        [
            (q[0][1] + q[1][0]) / s,
            0.25 * s,
            (q[1][2] + q[2][1]) / s,
            (q[0][2] - q[2][0]) / s,
        ]
    } else {
        let s = (1.0 + q[2][2] - q[0][0] - q[1][1]).sqrt() * 2.0;
        [
            (q[0][2] + q[2][0]) / s,
            (q[1][2] + q[2][1]) / s,
            0.25 * s,
            (q[1][0] - q[0][1]) / s,
        ]
    };
    let l = v.iter().map(|x| x * x).sum::<f64>().sqrt();
    let v = v.map(|x| x / l);
    if v[3] < 0.0 {
        v.map(|x| -x)
    } else {
        v
    }
}

pub(super) fn decompose(m: &Rows) -> (Trs, M3) {
    let col = |c: usize| [m[0][c], m[1][c], m[2][c]];
    let (c0, c1, c2) = (col(0), col(1), col(2));
    let r00 = dot3(c0, c0).sqrt();
    let q0 = unit(c0);
    let r01 = dot3(q0, c1);
    let u1 = minus(c1, scaled(q0, r01));
    let r11 = dot3(u1, u1).sqrt();
    let q1 = unit(u1);
    let r02 = dot3(q0, c2);
    let r12 = dot3(q1, c2);
    let u2 = minus(minus(c2, scaled(q0, r02)), scaled(q1, r12));
    let mut r22 = dot3(u2, u2).sqrt();
    let mut q2 = unit(u2);
    let right = cross3(q0, q1);
    if r22 == 0.0 {
        q2 = right;
    } else if dot3(right, q2) < 0.0 {
        q2 = scaled(q2, -1.0);
        r22 = -r22;
    }
    let rot = [
        [q0[0], q1[0], q2[0]],
        [q0[1], q1[1], q2[1]],
        [q0[2], q1[2], q2[2]],
    ];
    let s = [r00, r11, r22];
    let k = [
        [
            1.0,
            if r00 != 0.0 { r01 / r00 } else { 0.0 },
            if r00 != 0.0 { r02 / r00 } else { 0.0 },
        ],
        [0.0, 1.0, if r11 != 0.0 { r12 / r11 } else { 0.0 }],
        [0.0, 0.0, 1.0],
    ];
    let trs = Trs {
        t: [m[0][3], m[1][3], m[2][3]],
        r: quaternion(&rot),
        s,
    };
    (trs, k)
}

pub(super) fn rotation(q: [f64; 4]) -> M3 {
    let [x, y, z, w] = q;
    [
        [
            1.0 - 2.0 * (y * y + z * z),
            2.0 * (x * y - z * w),
            2.0 * (x * z + y * w),
        ],
        [
            2.0 * (x * y + z * w),
            1.0 - 2.0 * (x * x + z * z),
            2.0 * (y * z - x * w),
        ],
        [
            2.0 * (x * z - y * w),
            2.0 * (y * z + x * w),
            1.0 - 2.0 * (x * x + y * y),
        ],
    ]
}

pub(super) fn compose(t: [f64; 3], r: [f64; 4], s: [f64; 3]) -> Rows {
    let q = rotation(r);
    let mut out = [[0.0; 4]; 3];
    for (i, row) in out.iter_mut().enumerate() {
        for (j, v) in row.iter_mut().take(3).enumerate() {
            *v = q[i][j] * s[j];
        }
        row[3] = t[i];
    }
    out
}

pub(super) fn matrix(trs: &Trs) -> Rows {
    compose(trs.t, trs.r, trs.s)
}

pub(super) fn times(a: &Rows, b: &Rows) -> Rows {
    let mut out = [[0.0; 4]; 3];
    for (i, row) in out.iter_mut().enumerate() {
        for (j, v) in row.iter_mut().enumerate() {
            *v =
                (0..3).map(|k| a[i][k] * b[k][j]).sum::<f64>() + if j == 3 { a[i][3] } else { 0.0 };
        }
    }
    out
}

pub(super) fn point(m: &Rows, p: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

pub(super) fn with_residual(m: &Rows, k: &M3) -> Rows {
    let mut out = [[0.0; 4]; 3];
    for (i, row) in out.iter_mut().enumerate() {
        for (j, v) in row.iter_mut().take(3).enumerate() {
            *v = (0..3).map(|x| m[i][x] * k[x][j]).sum();
        }
        row[3] = m[i][3];
    }
    out
}

pub(super) fn dot4(a: [f64; 4], b: [f64; 4]) -> f64 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

pub(super) fn node_local(node: &Value) -> Rows {
    if let Some(m) = node.get("matrix").and_then(Value::as_array) {
        let m: Vec<f64> = m.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect();
        if m.len() == 16 {
            return [0, 1, 2].map(|r| [m[r], m[4 + r], m[8 + r], m[12 + r]]);
        }
    }
    let v = |k: &str, d: &[f64]| -> Vec<f64> {
        node.get(k)
            .and_then(Value::as_array)
            .map(|a| a.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect())
            .unwrap_or_else(|| d.to_vec())
    };
    let t = v("translation", &[0.0; 3]);
    let r = v("rotation", &[0.0, 0.0, 0.0, 1.0]);
    let s = v("scale", &[1.0; 3]);
    compose(
        [t[0], t[1], t[2]],
        [r[0], r[1], r[2], r[3]],
        [s[0], s[1], s[2]],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: &Rows, b: &Rows) -> bool {
        (0..3).all(|r| (0..4).all(|c| (a[r][c] - b[r][c]).abs() < 1e-12))
    }

    #[test]
    fn a_turned_scaled_and_sheared_matrix_decomposes_into_trs_and_a_residual_that_rebuild_it() {
        let turn = compose(
            [1.0, 2.0, 3.0],
            [0.0, 0.5f64.sqrt(), 0.0, 0.5f64.sqrt()],
            [2.0, 3.0, 0.5],
        );
        let shear = [[1.0, 0.36, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
        let m = with_residual(&turn, &shear);
        let (trs, k) = decompose(&m);
        assert!(close(&with_residual(&matrix(&trs), &k), &m));
        assert!((k[0][1] - 0.36).abs() < 1e-12);
        assert!(close(&matrix(&trs), &turn));
    }

    #[test]
    fn a_mirrored_matrix_keeps_a_proper_rotation_and_a_negative_scale() {
        let m = [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, -2.0, 0.0],
        ];
        let (trs, k) = decompose(&m);
        assert!(is_identity(&k));
        assert!(close(&matrix(&trs), &m));
        let q = rotation(trs.r);
        let det = q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1])
            - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0])
            + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
        assert!((det - 1.0).abs() < 1e-12);
    }
}
