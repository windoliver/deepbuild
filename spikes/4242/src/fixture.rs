use serde_json::{json, Value};

pub const G: f64 = 9.81;
pub const RATE: f64 = 120.0;
pub const SUBSTEPS: usize = 4;
pub const STEPS: u64 = 60;
pub const SEEK_TO: u64 = 30;
pub const EVERY: u64 = 16;
pub const PULLEY_Y: f64 = 2.0;
pub const HALF_APART: f64 = 0.25;
pub const DROP: f64 = 1.0;
pub const RADIUS: f64 = 0.05;
pub const PARTICLE_RADIUS: f64 = 0.01;
pub const PEG_RADIUS: f64 = HALF_APART - PARTICLE_RADIUS;
pub const LIGHT: f64 = 1.0;
pub const RATIOS: [f64; 3] = [2.0, 5.0, 20.0];

pub const GEAR_RATIO: f64 = -0.5;
pub const GEAR_TORQUE: f64 = 1.0;
pub const DRIVER: Disc = Disc { mass: 2.0, radius: 0.2, at: [-0.6, 2.0, 0.0] };
pub const DRIVEN: Disc = Disc { mass: 4.0, radius: 0.4, at: [0.6, 2.0, 0.0] };
pub const DISC_HALF_HEIGHT: f64 = 0.02;

#[derive(Clone, Copy)]
pub struct Disc {
    pub mass: f64,
    pub radius: f64,
    pub at: [f64; 3],
}

impl Disc {
    pub fn inertia(&self) -> f64 {
        0.5 * self.mass * self.radius * self.radius
    }
}

#[derive(Clone, Copy, PartialEq)]
pub enum Side {
    Heavy,
    Light,
}

pub fn answer(heavy: f64) -> f64 {
    (heavy - LIGHT) * G / (heavy + LIGHT)
}

pub fn gear_answer() -> f64 {
    GEAR_RATIO * GEAR_TORQUE / (DRIVER.inertia() + GEAR_RATIO * GEAR_RATIO * DRIVEN.inertia())
}

pub fn ground(side: Side) -> [f64; 3] {
    match side {
        Side::Heavy => [-HALF_APART, PULLEY_Y, 0.0],
        Side::Light => [HALF_APART, PULLEY_Y, 0.0],
    }
}

pub fn start(side: Side) -> [f64; 3] {
    let g = ground(side);
    [g[0], g[1] - DROP, g[2]]
}

pub fn vec3(v: &Value) -> [f64; 3] {
    let n = |i: usize| v[i].as_f64().expect("a number");
    [n(0), n(1), n(2)]
}

pub fn num(v: &Value) -> f64 {
    v.as_f64().expect("a number")
}

#[derive(Clone, Default)]
pub struct Sample {
    pub step: u64,
    pub heavy: [f64; 3],
    pub light: [f64; 3],
    pub heavy_v: [f64; 3],
    pub light_v: [f64; 3],
    pub energy: f64,
    pub rope_energy: f64,
}

fn dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

impl Sample {
    pub fn string(&self) -> f64 {
        dist(self.heavy, ground(Side::Heavy)) + dist(self.light, ground(Side::Light))
    }

    pub fn json(&self) -> Value {
        json!({"t": self.step as f64 / RATE,
               "heavy": {"p": self.heavy, "v": self.heavy_v},
               "light": {"p": self.light, "v": self.light_v},
               "rope_energy_j": self.rope_energy})
    }
}

pub fn pair_energy(m1: f64, heavy: ([f64; 3], [f64; 3]), light: ([f64; 3], [f64; 3])) -> f64 {
    let e = |m: f64, (p, v): ([f64; 3], [f64; 3])| {
        m * (0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + G * p[1])
    };
    e(m1, heavy) + e(LIGHT, light)
}

pub fn before_peg(samples: &[Sample]) -> usize {
    let near = |p: [f64; 3]| ((p[0]).powi(2) + (p[1] - PULLEY_Y).powi(2)).sqrt() < PEG_RADIUS + RADIUS + 0.005;
    samples
        .iter()
        .position(|s| near(s.heavy) || near(s.light))
        .map_or(samples.len() - 1, |k| k - 1)
}

pub fn fitted(points: &[(f64, f64)]) -> f64 {
    let mut s = [0.0f64; 5];
    let mut r = [0.0f64; 3];
    for &(t, y) in points {
        let mut p = 1.0;
        for (k, sk) in s.iter_mut().enumerate() {
            *sk += p;
            if k < 3 {
                r[k] += p * y;
            }
            p *= t;
        }
    }
    let m = [[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]];
    let det = |a: [[f64; 3]; 3]| {
        a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
            - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
            + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
    };
    let mut c = m;
    for row in 0..3 {
        c[row][2] = r[row];
    }
    2.0 * det(c) / det(m)
}

fn reading(m1: f64, samples: &[Sample], last: usize) -> Value {
    let run = &samples[..=last];
    let a = -fitted(&run.iter().map(|s| (s.step as f64 / RATE, s.heavy[1])).collect::<Vec<_>>());
    let expected = answer(m1);
    let l0 = run[0].string();
    let stretch = run.iter().map(|s| (s.string() - l0).abs()).fold(0.0f64, f64::max);
    let fall = run[0].heavy[1] - run[last].heavy[1];
    let released = m1 * G * fall;
    let drift = run[last].energy - run[0].energy;
    let with_rope = drift + run[last].rope_energy - run[0].rope_energy;
    json!({"steps": samples[last].step, "acceleration_m_s2": a, "expected_m_s2": expected,
           "error_percent": 100.0 * (a - expected) / expected, "stretch_mm": stretch * 1000.0,
           "heavy_fall_m": fall, "drift_percent": 100.0 * drift / released,
           "drift_with_rope_percent": 100.0 * with_rope / released})
}

pub fn summary(m1: f64, samples: &[Sample]) -> Value {
    json!({"run": reading(m1, samples, samples.len() - 1), "before_peg": reading(m1, samples, before_peg(samples))})
}

pub fn fnv(mut h: u64, bits: u32) -> u64 {
    for b in bits.to_le_bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h
}

pub const FNV_START: u64 = 0xcbf2_9ce4_8422_2325;
