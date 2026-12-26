use std::f64::consts::PI;

use crate::albedo::{sheen_d, sheen_v};

pub const SIDE: usize = 32;
pub const DFG: usize = 0;
pub const DFG_AVG: usize = SIDE * SIDE * 2;
pub const SHEEN: usize = DFG_AVG + SIDE * 2;
pub const SHEEN_AVG: usize = SHEEN + SIDE * SIDE;
pub const ALBEDO_SIDE: usize = 64;
pub const ALBEDO: usize = SHEEN_AVG + SIDE;
pub const ALBEDO_AVG: usize = ALBEDO + ALBEDO_SIDE * ALBEDO_SIDE;
pub const MS: usize = ALBEDO_AVG + ALBEDO_SIDE;
pub const GLASS_IORS: usize = 17;
pub const GLASS_SIDE: usize = 64;
pub const GLASS: usize = MS + ALBEDO_SIDE * ALBEDO_SIDE * 2;
pub const SLAB_SIDE: usize = 64;
pub const SLABS: usize = GLASS + GLASS_SIDE * GLASS_SIDE * GLASS_IORS * 2;
pub const LEN: usize = SLABS + SLAB_SIDE * SLAB_SIDE * 3;
const GRID: usize = 96;
const SHEEN_RINGS: usize = 64;
const SHEEN_SECTORS: usize = 48;
const GLASS_RINGS: usize = 64;

type V = [f64; 3];

fn norm(v: V) -> V {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    [v[0] / l, v[1] / l, v[2] / l]
}

fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn alpha_of(rough: f64) -> f64 {
    (rough * rough).max(1e-4)
}

pub fn lambda(z: f64, a: f64) -> f64 {
    let c2 = z * z;
    let t2 = (1.0 - c2).max(0.0) / c2.max(1e-12);
    0.5 * ((1.0 + a * a * t2).sqrt() - 1.0)
}

pub fn vndf(wo: V, a: f64, u: [f64; 2]) -> V {
    let v = norm([a * wo[0], a * wo[1], wo[2]]);
    let phi = 2.0 * PI * u[0];
    let z = (1.0 - u[1]) * (1.0 + v[2]) - v[2];
    let s = (1.0 - z * z).clamp(0.0, 1.0).sqrt();
    let h = [s * phi.cos() + v[0], s * phi.sin() + v[1], z + v[2]];
    norm([a * h[0], a * h[1], h[2].max(1e-12)])
}

fn mu_at(i: usize) -> f64 {
    (i as f64 / (SIDE - 1) as f64).max(1e-3)
}

fn rough_at(j: usize) -> f64 {
    j as f64 / (SIDE - 1) as f64
}

fn dfg(mu: f64, rough: f64) -> [f64; 2] {
    let a = alpha_of(rough);
    let wo = [(1.0 - mu * mu).max(0.0).sqrt(), 0.0, mu];
    let (mut sa, mut sb) = (0.0, 0.0);
    for y in 0..GRID {
        for x in 0..GRID {
            let u = [
                (x as f64 + 0.5) / GRID as f64,
                (y as f64 + 0.5) / GRID as f64,
            ];
            let h = vndf(wo, a, u);
            let oh = dot(wo, h);
            let wi = [
                2.0 * oh * h[0] - wo[0],
                2.0 * oh * h[1] - wo[1],
                2.0 * oh * h[2] - wo[2],
            ];
            if wi[2] <= 0.0 || oh <= 0.0 {
                continue;
            }
            let g1 = 1.0 / (1.0 + lambda(mu, a));
            let g2 = 1.0 / (1.0 + lambda(mu, a) + lambda(wi[2], a));
            let w = g2 / g1;
            let fc = (1.0 - oh).max(0.0).powi(5);
            sa += (1.0 - fc) * w;
            sb += fc * w;
        }
    }
    let n = (GRID * GRID) as f64;
    [sa / n, sb / n]
}

fn sheen(mu: f64, rough: f64) -> f64 {
    let a = rough.max(0.07);
    let inv = 1.0 / a;
    let mut sum = 0.0;
    for y in 0..GRID {
        for x in 0..GRID {
            let u = [
                (x as f64 + 0.5) / GRID as f64,
                (y as f64 + 0.5) / GRID as f64,
            ];
            let r = u[0].sqrt();
            let phi = 2.0 * PI * u[1];
            let wi = [r * phi.cos(), r * phi.sin(), (1.0 - u[0]).max(0.0).sqrt()];
            let wo = [(1.0 - mu * mu).max(0.0).sqrt(), 0.0, mu];
            let h = norm([wo[0] + wi[0], wo[1] + wi[1], wo[2] + wi[2]]);
            let s2 = (1.0 - h[2] * h[2]).max(0.0);
            let d = (2.0 + inv) * s2.powf(0.5 * inv) / (2.0 * PI);
            let v = 1.0 / (4.0 * (wi[2] + mu - wi[2] * mu));
            sum += d * v * PI;
        }
    }
    sum / (GRID * GRID) as f64
}

fn slab_sheen(mu: f64, rough: f64) -> f64 {
    let a = rough.max(0.05).powi(2);
    let wo = [(1.0 - mu * mu).max(0.0).sqrt(), 0.0, mu];
    let mut sum = 0.0;
    for y in 0..SHEEN_RINGS {
        let t = (y as f64 + 0.5) / SHEEN_RINGS as f64;
        let iz = t * t * t;
        let r = (1.0 - iz * iz).sqrt();
        let ring: f64 = (0..SHEEN_SECTORS)
            .map(|x| {
                let phi = PI * (x as f64 + 0.5) / SHEEN_SECTORS as f64;
                sheen_d(norm([wo[0] + r * phi.cos(), r * phi.sin(), mu + iz])[2], a)
            })
            .sum();
        sum += ring * sheen_v(mu, iz, a) * iz * 3.0 * t * t;
    }
    sum * 2.0 * PI / (SHEEN_RINGS * SHEEN_SECTORS) as f64
}

fn horizon(wo: V, a: f64, v: V, s: f64, zz: f64) -> [f64; 2] {
    [
        wo[2] * zz * zz + 2.0 * a * wo[0] * zz * v[0] - wo[2] * a * a * (s * s + v[0] * v[0]),
        2.0 * s * (a * wo[0] * zz - wo[2] * a * a * v[0]),
    ]
}

fn kept_at_height(wo: V, a: f64, v: V, z: f64) -> f64 {
    let s = (1.0 - z * z).max(0.0).sqrt();
    let zz = z + v[2];
    let [c, b] = horizon(wo, a, v, s, zz);
    let (mut from, mut to) = (0.0, PI);
    if b == 0.0 {
        if c <= 0.0 {
            return 0.0;
        }
    } else {
        let t = -c / b;
        if (t >= 1.0 && b > 0.0) || (t <= -1.0 && b < 0.0) {
            return 0.0;
        }
        if t.abs() < 1.0 {
            if b > 0.0 {
                to = t.acos();
            } else {
                from = t.acos();
            }
        }
    }
    let masked = 1.0 + lambda(wo[2], a);
    let kept = |phi: f64| {
        let h = norm([
            a * (s * phi.cos() + v[0]),
            a * s * phi.sin(),
            zz.max(1e-300),
        ]);
        let oh = dot(wo, h);
        let iz = 2.0 * oh * h[2] - wo[2];
        if oh <= 0.0 || iz <= 0.0 {
            return 0.0;
        }
        masked / (masked + lambda(iz, a))
    };
    kronrod(&kept, from, to).0 / PI
}

fn albedo(mu: f64, rough: f64) -> f64 {
    let a = alpha_of(rough);
    let wo = [(1.0 - mu * mu).max(0.0).sqrt(), 0.0, mu];
    let v = norm([a * wo[0], 0.0, wo[2]]);
    let f = |u: f64| kept_at_height(wo, a, v, (1.0 - u) * (1.0 + v[2]) - v[2]);
    let mut from = 0.0;
    let mut sum = 0.0;
    for k in 1..=48 {
        let to = 1.0 - 0.5f64.powi(k);
        sum += integrated(&f, from, to, 1e-9 * 0.5f64.powi(k), 0);
        from = to;
    }
    sum + integrated(&f, from, 1.0, 1e-24, 0)
}

const KRONROD_X: [f64; 8] = [
    0.991455371120813,
    0.949107912342759,
    0.864864423359769,
    0.741531185599394,
    0.586087235467691,
    0.405845151377397,
    0.207784955007898,
    0.0,
];
const KRONROD_W: [f64; 8] = [
    0.022935322010529,
    0.063092092629979,
    0.104790010322250,
    0.140653259715525,
    0.169004726639267,
    0.190350578064785,
    0.204432940075298,
    0.209482141084728,
];
const GAUSS_W: [f64; 4] = [
    0.129484966168870,
    0.279705391489277,
    0.381830050505119,
    0.417959183673469,
];

fn kronrod(f: &impl Fn(f64) -> f64, from: f64, to: f64) -> (f64, f64) {
    let c = 0.5 * (from + to);
    let h = 0.5 * (to - from);
    let fc = f(c);
    let (mut k, mut g) = (KRONROD_W[7] * fc, GAUSS_W[3] * fc);
    for i in 0..7 {
        let pair = f(c - h * KRONROD_X[i]) + f(c + h * KRONROD_X[i]);
        k += KRONROD_W[i] * pair;
        if i % 2 == 1 {
            g += GAUSS_W[(i - 1) / 2] * pair;
        }
    }
    (k * h, ((k - g) * h).abs())
}

fn integrated(f: &impl Fn(f64) -> f64, from: f64, to: f64, tol: f64, depth: u32) -> f64 {
    let (k, error) = kronrod(f, from, to);
    if error < tol || depth >= 24 {
        return k;
    }
    let c = 0.5 * (from + to);
    integrated(f, from, c, tol * 0.5, depth + 1) + integrated(f, c, to, tol * 0.5, depth + 1)
}

fn catmull(p: [f64; 4], t: f64) -> f64 {
    p[1] + 0.5
        * t
        * (p[2] - p[0]
            + t * (2.0 * p[0] - 5.0 * p[1] + 4.0 * p[2] - p[3]
                + t * (3.0 * (p[1] - p[2]) + p[3] - p[0])))
}

fn albedo_average(row: &[f64]) -> f64 {
    let n = row.len();
    let at = |i: isize| match i {
        -1 => 2.0 * row[0] - row[1],
        i if i as usize >= n => 2.0 * row[n - 1] - row[n - 2],
        i => row[i as usize],
    };
    let h = 1.0 / (n - 1) as f64;
    let nodes = [
        (0.5 - 0.5 * 0.6f64.sqrt(), 5.0 / 18.0),
        (0.5, 8.0 / 18.0),
        (0.5 + 0.5 * 0.6f64.sqrt(), 5.0 / 18.0),
    ];
    let mut sum = 0.0;
    for i in 0..n - 1 {
        let p = [
            at(i as isize - 1),
            at(i as isize),
            at(i as isize + 1),
            at(i as isize + 2),
        ];
        for (t, w) in nodes {
            sum += w * h * catmull(p, t) * (i as f64 + t) * h;
        }
    }
    2.0 * sum
}

pub fn average(e: &[f64]) -> f64 {
    let h = 1.0 / (SIDE - 1) as f64;
    let mut sum = 0.0;
    for i in 0..SIDE - 1 {
        let (a, b) = (i as f64 * h, (i + 1) as f64 * h);
        sum += h * (e[i] * (2.0 * a + b) + e[i + 1] * (a + 2.0 * b)) / 6.0;
    }
    2.0 * sum
}

fn fresnel(c: f64, eta: f64) -> f64 {
    let g2 = eta * eta - 1.0 + c * c;
    if g2 <= 0.0 {
        return 1.0;
    }
    let g = g2.sqrt();
    let a = (g - c) / (g + c);
    let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
    0.5 * a * a * (1.0 + b * b)
}

fn legendre(n: usize) -> Vec<(f64, f64)> {
    (0..n)
        .map(|i| {
            let mut x = (PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos();
            let mut slope = 1.0;
            for _ in 0..100 {
                let (mut p0, mut p1) = (1.0, x);
                for j in 2..=n {
                    let p2 = ((2 * j - 1) as f64 * x * p1 - (j - 1) as f64 * p0) / j as f64;
                    p0 = p1;
                    p1 = p2;
                }
                slope = n as f64 * (x * p1 - p0) / (x * x - 1.0);
                let step = p1 / slope;
                x -= step;
                if step.abs() < 1e-16 {
                    break;
                }
            }
            ((x + 1.0) * 0.5, 1.0 / ((1.0 - x * x) * slope * slope))
        })
        .collect()
}

struct Glass {
    wo: V,
    a: f64,
    v: V,
    eta: f64,
}

impl Glass {
    fn ring(&self, u: f64) -> [f64; 2] {
        let z = (1.0 - u) * (1.0 + self.v[2]) - self.v[2];
        [(1.0 - z * z).max(0.0).sqrt(), (z + self.v[2]).max(1e-300)]
    }

    fn arcs(&self, u: f64) -> (Vec<f64>, [bool; 2]) {
        let Glass { wo, a, v, eta } = *self;
        let [s, zz] = self.ring(u);
        let [c, b] = horizon(wo, a, v, s, zz);
        let (x, y) = (a * wo[0] * s, a * wo[0] * v[0] + wo[2] * zz);
        let lost = 1.0 - eta * eta;
        let half = x * y - lost * a * a * s * v[0];
        let rest = y * y - lost * (a * a * (s * s + v[0] * v[0]) + zz * zz);
        let root = (half * half - x * x * rest).sqrt();
        let cosines = [-c / b, (-half - root) / (x * x), (-half + root) / (x * x)];
        let turns = (cosines.into_iter())
            .filter(|t| t.abs() < 1.0)
            .map(f64::acos);
        let mut arcs: Vec<f64> = [0.0, PI].into_iter().chain(turns).collect();
        arcs.sort_by(f64::total_cmp);
        (arcs, [c + b > 0.0, x * x + 2.0 * half + rest > 0.0])
    }

    fn kept(&self, [s, zz]: [f64; 2], phi: f64) -> f64 {
        let Glass { wo, a, v, eta } = *self;
        let h = norm([a * (s * phi.cos() + v[0]), a * s * phi.sin(), zz]);
        let oh = dot(wo, h);
        if oh <= 0.0 {
            return 0.0;
        }
        let masked = 1.0 + lambda(wo[2], a);
        let kept = |iz: f64| masked / (masked + lambda(iz, a));
        let f = fresnel(oh, eta);
        let up = 2.0 * oh * h[2] - wo[2];
        let through = 1.0 - (1.0 - oh * oh) / (eta * eta);
        let down = wo[2] / eta - (oh / eta - through.max(0.0).sqrt()) * h[2];
        let reflected = if up > 0.0 { f * kept(up) } else { 0.0 };
        if through > 0.0 && down > 0.0 {
            return reflected + (1.0 - f) * kept(down);
        }
        reflected
    }
}

fn glass_albedo(mu: f64, rough: f64, eta: f64, nodes: &[(f64, f64)]) -> f64 {
    let a = alpha_of(rough);
    let wo = [(1.0 - mu * mu).max(0.0).sqrt(), 0.0, mu];
    let v = norm([a * wo[0], 0.0, wo[2]]);
    let glass = Glass { wo, a, v, eta };
    let shape = |u: f64| {
        let (arcs, at_front) = glass.arcs(u);
        (arcs.len(), at_front)
    };
    let mut ends = vec![0.0];
    for i in 0..GLASS_RINGS {
        let at = |i: usize| (i as f64 / GLASS_RINGS as f64).clamp(1e-9, 1.0 - 1e-9);
        let (mut from, mut to) = (at(i), at(i + 1));
        let before = shape(from);
        if shape(to) == before {
            continue;
        }
        for _ in 0..40 {
            let c = 0.5 * (from + to);
            if shape(c) == before {
                from = c;
            } else {
                to = c;
            }
        }
        ends.push(to);
    }
    ends.push(1.0);
    let mut sum = 0.0;
    for part in ends.array_windows::<2>() {
        let height = part[1] - part[0];
        for &(t, w) in nodes {
            let u = part[0] + height * t * t * (3.0 - 2.0 * t);
            let ring = glass.ring(u);
            for arc in glass.arcs(u).0.array_windows::<2>() {
                let width = arc[1] - arc[0];
                let around: f64 = (nodes.iter())
                    .map(|&(y, wy)| wy * glass.kept(ring, arc[0] + width * y))
                    .sum();
                sum += w * 6.0 * t * (1.0 - t) * height * width * around / PI;
            }
        }
    }
    sum
}

fn in_parallel<T: Send>(n: usize, f: impl Fn(usize) -> T + Sync) -> Vec<T> {
    let workers = std::thread::available_parallelism()
        .map_or(1, |w| w.get())
        .clamp(1, n.max(1));
    let mut out: Vec<Option<T>> = (0..n).map(|_| None).collect();
    std::thread::scope(|scope| {
        let f = &f;
        let handles: Vec<_> = (0..workers)
            .map(|w| {
                scope.spawn(move || {
                    (w..n)
                        .step_by(workers)
                        .map(|j| (j, f(j)))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        for handle in handles {
            for (j, row) in handle.join().expect("a table worker panicked") {
                out[j] = Some(row);
            }
        }
    });
    out.into_iter().flatten().collect()
}

pub fn build() -> Vec<f32> {
    let mut t = vec![0.0f32; LEN];
    let lit = in_parallel(SIDE, |j| {
        let rough = rough_at(j);
        let rows: Vec<[f64; 2]> = (0..SIDE).map(|i| dfg(mu_at(i), rough)).collect();
        let sheens: Vec<f64> = (0..SIDE).map(|i| sheen(mu_at(i), rough)).collect();
        (rows, sheens)
    });
    for (j, (rows, sheens)) in lit.iter().enumerate() {
        for (i, ab) in rows.iter().enumerate() {
            t[DFG + (j * SIDE + i) * 2] = ab[0] as f32;
            t[DFG + (j * SIDE + i) * 2 + 1] = ab[1] as f32;
            t[SHEEN + j * SIDE + i] = sheens[i] as f32;
        }
        let a: Vec<f64> = rows.iter().map(|ab| f64::from(ab[0] as f32)).collect();
        let b: Vec<f64> = rows.iter().map(|ab| f64::from(ab[1] as f32)).collect();
        let s: Vec<f64> = sheens.iter().map(|x| f64::from(*x as f32)).collect();
        t[DFG_AVG + j * 2] = average(&a) as f32;
        t[DFG_AVG + j * 2 + 1] = average(&b) as f32;
        t[SHEEN_AVG + j] = average(&s) as f32;
    }
    let at = |k: usize| k as f64 / (ALBEDO_SIDE - 1) as f64;
    let albedos = in_parallel(ALBEDO_SIDE, |j| {
        let rough = at(j);
        (0..ALBEDO_SIDE)
            .map(|i| f64::from(albedo(at(i).max(1e-3), rough) as f32))
            .collect::<Vec<f64>>()
    });
    for (j, row) in albedos.iter().enumerate() {
        let height = |k: usize| (1.0 - row[k]).max(1e-7) * at(k);
        let mut cumulative = 0.0;
        for k in 0..ALBEDO_SIDE {
            if k > 0 {
                cumulative += (at(k) - at(k - 1)) * 0.5 * (height(k - 1) + height(k));
            }
            t[ALBEDO + j * ALBEDO_SIDE + k] = row[k] as f32;
            t[MS + j * ALBEDO_SIDE * 2 + k] = height(k) as f32;
            t[MS + j * ALBEDO_SIDE * 2 + ALBEDO_SIDE + k] = cumulative as f32;
        }
        t[ALBEDO_AVG + j] = albedo_average(row) as f32;
    }
    let nodes = legendre(16);
    let glass = in_parallel(2 * GLASS_IORS * GLASS_SIDE, |n| {
        let ior = 1.0 + 2.0 * ((n / GLASS_SIDE) % GLASS_IORS) as f64 / (GLASS_IORS - 1) as f64;
        let eta = if n < GLASS_IORS * GLASS_SIDE {
            ior
        } else {
            1.0 / ior
        };
        let part = |k: usize| k as f64 / (GLASS_SIDE - 1) as f64;
        (0..GLASS_SIDE)
            .map(|i| {
                let mu = (0.5 - 0.5 * (PI * part(i)).cos()).max(1e-5);
                glass_albedo(mu, part(n % GLASS_SIDE), eta, &nodes) as f32
            })
            .collect::<Vec<f32>>()
    });
    t[GLASS..SLABS].copy_from_slice(&glass.concat());
    let slabs = in_parallel(SLAB_SIDE, |j| {
        (0..SLAB_SIDE)
            .flat_map(|i| {
                let mu = (at(i) * at(i)).max(1e-5);
                let [a, b] = dfg(mu, at(j));
                [a, b, slab_sheen(mu, at(j))].map(|e| e as f32)
            })
            .collect::<Vec<f32>>()
    });
    t[SLABS..].copy_from_slice(&slabs.concat());
    t
}
