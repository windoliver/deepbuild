use deep_canvas::ops;

type M3 = [[f64; 3]; 3];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Principal {
    pub moments: [f64; 3],
    pub frame: [f64; 4],
}

impl Principal {
    pub fn diagonal(moments: [f64; 3]) -> Self {
        Principal {
            moments,
            frame: [0.0, 0.0, 0.0, 1.0],
        }
    }
}

const SWEEPS: usize = 64;

pub fn principal(t: [f64; 6]) -> Result<Principal, String> {
    let [xx, yy, zz, xy, xz, yz] = t;
    let mut a = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
    let mut v = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    for _ in 0..SWEEPS {
        if a[0][1] == 0.0 && a[0][2] == 0.0 && a[1][2] == 0.0 {
            break;
        }
        for (p, q) in [(0, 1), (0, 2), (1, 2)] {
            rotate(&mut a, &mut v, p, q);
        }
    }
    let moments = [a[0][0], a[1][1], a[2][2]];
    if moments.iter().any(|m| !(*m > 0.0 && m.is_finite())) {
        return Err(format!(
            "isn't positive definite: its principal moments are {moments:?}"
        ));
    }
    let [lo, mid, hi] = sorted(moments);
    if hi - (lo + mid) > hi * 1e-6 {
        return Err(format!(
            "has principal moments {moments:?}, and no body has one more than the other two together by more than 1 part in 10⁶ of it"
        ));
    }
    if det(&v) < 0.0 {
        for row in &mut v {
            row[2] = -row[2];
        }
    }
    Ok(Principal {
        moments,
        frame: quat(&v),
    })
}

fn sorted(m: [f64; 3]) -> [f64; 3] {
    let mut s = m;
    s.sort_by(f64::total_cmp);
    s
}

fn rotate(a: &mut M3, v: &mut M3, p: usize, q: usize) {
    let apq = a[p][q];
    if apq == 0.0 {
        return;
    }
    if a[p][p] + 1e2 * apq.abs() == a[p][p] && a[q][q] + 1e2 * apq.abs() == a[q][q] {
        a[p][q] = 0.0;
        a[q][p] = 0.0;
        return;
    }
    let theta = (a[q][q] - a[p][p]) / (2.0 * apq);
    let t = theta.signum() / (theta.abs() + ops::sqrt(theta * theta + 1.0));
    let c = 1.0 / ops::sqrt(t * t + 1.0);
    let s = t * c;
    let mut j = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    j[p][p] = c;
    j[q][q] = c;
    j[p][q] = s;
    j[q][p] = -s;
    *a = mul(&transpose(&j), &mul(a, &j));
    a[p][q] = 0.0;
    a[q][p] = 0.0;
    *v = mul(v, &j);
}

fn mul(a: &M3, b: &M3) -> M3 {
    let mut out = [[0.0; 3]; 3];
    for (i, row) in out.iter_mut().enumerate() {
        for (k, cell) in row.iter_mut().enumerate() {
            *cell = a[i][0] * b[0][k] + a[i][1] * b[1][k] + a[i][2] * b[2][k];
        }
    }
    out
}

fn transpose(a: &M3) -> M3 {
    [0, 1, 2].map(|i| [0, 1, 2].map(|k| a[k][i]))
}

fn det(m: &M3) -> f64 {
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
}

fn quat(m: &M3) -> [f64; 4] {
    let trace = m[0][0] + m[1][1] + m[2][2];
    let q = if trace > 0.0 {
        let s = 2.0 * ops::sqrt(trace + 1.0);
        [
            (m[2][1] - m[1][2]) / s,
            (m[0][2] - m[2][0]) / s,
            (m[1][0] - m[0][1]) / s,
            s / 4.0,
        ]
    } else if m[0][0] > m[1][1] && m[0][0] > m[2][2] {
        let s = 2.0 * ops::sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]);
        [
            s / 4.0,
            (m[0][1] + m[1][0]) / s,
            (m[0][2] + m[2][0]) / s,
            (m[2][1] - m[1][2]) / s,
        ]
    } else if m[1][1] > m[2][2] {
        let s = 2.0 * ops::sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]);
        [
            (m[0][1] + m[1][0]) / s,
            s / 4.0,
            (m[1][2] + m[2][1]) / s,
            (m[0][2] - m[2][0]) / s,
        ]
    } else {
        let s = 2.0 * ops::sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]);
        [
            (m[0][2] + m[2][0]) / s,
            (m[1][2] + m[2][1]) / s,
            s / 4.0,
            (m[1][0] - m[0][1]) / s,
        ]
    };
    let n = ops::sqrt(q.iter().map(|x| x * x).sum());
    q.map(|x| x / n)
}

pub fn tensor(p: &Principal) -> [f64; 6] {
    let [x, y, z, w] = p.frame;
    let r = [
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
    ];
    let d = [0, 1, 2].map(|i| [0, 1, 2].map(|k| if i == k { p.moments[i] } else { 0.0 }));
    let m = mul(&r, &mul(&d, &transpose(&r)));
    [m[0][0], m[1][1], m[2][2], m[0][1], m[0][2], m[1][2]]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(a: f64, b: f64) -> bool {
        (a - b).abs() <= 1e-12 * b.abs().max(1.0)
    }

    #[test]
    fn a_tensor_turned_45_degrees_about_z_gives_back_its_moments_and_turn() {
        let p = principal([0.055, 0.055, 0.1, -0.045, 0.0, 0.0]).unwrap();
        let mut m = p.moments;
        m.sort_by(f64::total_cmp);
        for (got, want) in m.iter().zip([0.01, 0.1, 0.1]) {
            assert!(near(*got, want), "{m:?}");
        }
        let back = tensor(&p);
        for (got, want) in back.iter().zip([0.055, 0.055, 0.1, -0.045, 0.0, 0.0]) {
            assert!(near(*got, want), "{back:?}");
        }
    }

    #[test]
    fn a_diagonal_tensor_keeps_its_moments_in_place_and_no_turn() {
        let p = principal([1.0, 2.0, 3.0, 0.0, 0.0, 0.0]).unwrap();
        assert_eq!(p, Principal::diagonal([1.0, 2.0, 3.0]));
    }

    #[test]
    fn a_tensor_no_body_has_is_refused() {
        assert!(principal([0.05, 0.05, 0.1, 0.06, 0.0, 0.0]).is_err());
        assert!(principal([1.0, 1.0, 3.0, 0.0, 0.0, 0.0]).is_err());
        assert!(principal([1.0, 1.0, f64::NAN, 0.0, 0.0, 0.0]).is_err());
    }

    #[test]
    fn every_turned_tensor_comes_back_whole() {
        let mut seed = 0x2545_f491_4f6c_dd1du64;
        let mut next = || {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            (seed >> 11) as f64 / (1u64 << 53) as f64
        };
        for _ in 0..500 {
            let moments = [1.0 + next(), 1.0 + next(), 1.0 + next()];
            let raw = [next() - 0.5, next() - 0.5, next() - 0.5, next() - 0.5];
            let n = ops::sqrt(raw.iter().map(|x| x * x).sum());
            let want = tensor(&Principal {
                moments,
                frame: raw.map(|x| x / n),
            });
            let got = tensor(&principal(want).unwrap());
            for (g, w) in got.iter().zip(want) {
                assert!((g - w).abs() <= 1e-12, "{got:?} {want:?}");
            }
        }
    }
}
