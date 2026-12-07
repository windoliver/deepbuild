use std::collections::BTreeMap;
use std::f64::consts::{PI, TAU};

use deep_canvas::ops;
use deep_canvas_scene3d::light::{Light, LightKind};
use serde_json::{json, Value};

use crate::check::{self, Checked};
use crate::graph::{self, From, Input, Sc, Ty};
use crate::interp::{self, Env, Image, Val};
use crate::module;

type Sample = ([f64; 3], [f64; 2]);

pub const GRID: usize = 64;
pub const STABLE: f64 = 0.01;

const LONGEST_SECONDS: f64 = 86_400.0;

const PORTS: [(&str, Ty, Option<[f64; 2]>); 4] = [
    ("dir", Ty::V(Sc::F32, 3), Some([-1.0, 1.0])),
    ("uv", Ty::V(Sc::F32, 2), Some([0.0, 1.0])),
    ("t", Ty::F32, Some([0.0, LONGEST_SECONDS])),
    ("seed", Ty::U32, None),
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shape {
    pub kind: LightKind,
    pub cone: [f64; 2],
}

impl Shape {
    pub fn of(l: &Light) -> Shape {
        Shape {
            kind: l.kind,
            cone: l.cone,
        }
    }

    pub fn top(&self) -> f64 {
        match self.kind {
            LightKind::Spot => ops::acos(self.cone[0].clamp(-1.0, 1.0)),
            LightKind::Area => PI / 2.0,
            _ => PI,
        }
    }

    fn weight(&self, theta: f64) -> f64 {
        let c = ops::cos(theta);
        let s = ops::sin(theta);
        match self.kind {
            LightKind::Spot => {
                let t =
                    ((c - self.cone[0]) / (self.cone[1] - self.cone[0]).max(1e-4)).clamp(0.0, 1.0);
                s * t * t
            }
            LightKind::Area => s * c.max(0.0),
            _ => s,
        }
    }

    fn sample(&self, theta: f64, phi: f64) -> Sample {
        let s = ops::sin(theta);
        let dir = [s * ops::cos(phi), s * ops::sin(phi), -ops::cos(theta)];
        let uv = match self.kind {
            LightKind::Point | LightKind::Sun => [phi / TAU, theta / PI],
            _ => {
                let k = match self.kind {
                    LightKind::Spot => ops::tan(self.top()).max(1e-9),
                    _ => 1.0,
                };
                let z = (-dir[2]).max(1e-9) * k;
                [0.5 + 0.5 * dir[0] / z, 0.5 - 0.5 * dir[1] / z]
            }
        };
        (dir, uv)
    }

    fn grid(&self, rows: usize, cols: usize) -> (Vec<Sample>, Vec<f64>) {
        let top = self.top();
        let mut samples = Vec::with_capacity(rows * cols);
        let mut weights = Vec::with_capacity(rows * cols);
        for j in 0..rows {
            let theta = (j as f64 + 0.5) / rows as f64 * top;
            let w = self.weight(theta);
            for i in 0..cols {
                let phi = (i as f64 + 0.5) / cols as f64 * TAU;
                samples.push(self.sample(theta, phi));
                weights.push(w);
            }
        }
        (samples, weights)
    }
}

pub fn luminance(c: [f64; 3]) -> f64 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

pub fn operator(doc: &Value, light: &str, id: &str) -> Result<Checked, Value> {
    let refused = |what: String| json!({"code": "light_function.invalid", "light": light, "path": format!("items/{light}/params/function"), "what": what});
    let item = &doc["items"][id];
    let v = module::operator_of(id, item)
        .ok_or_else(|| refused(format!("{id} is not a gpu.material@1 item")))?;
    let mut o = graph::read(&v).map_err(|e| refused(first(&e)))?;
    if o.kind != graph::Kind::Material || o.outputs.keys().ne(["filter"]) {
        return Err(refused(format!(
            "{id} is a material-kind graph whose one output is filter"
        )));
    }
    for (name, ty, range) in PORTS {
        o.inputs.entry(name.into()).or_insert(Input {
            ty,
            from: From::Port,
            range,
            default: None,
        });
    }
    check::check(&o).map_err(|e| refused(first(&e)))
}

fn first(issues: &[graph::Issue]) -> String {
    issues
        .first()
        .map_or(String::new(), |i| format!("{}: {}", i.code, i.message))
}

pub fn reads_time(c: &Checked) -> bool {
    c.op.inputs.iter().any(|(n, i)| {
        matches!(i.from, From::Time | From::Channel(_) | From::Phase(_))
            || (n == "t" && matches!(i.from, From::Port))
    }) || c.op.steps.values().any(|s| s.op == "t@1")
}

pub fn seed(light: &str) -> u32 {
    light
        .bytes()
        .fold(interp::hash1(0), |h, b| interp::hash1(h ^ u32::from(b)))
}

fn filters(
    c: &Checked,
    light: &str,
    t: f64,
    images: &BTreeMap<String, &Image>,
    samples: &[([f64; 3], [f64; 2])],
) -> Result<Vec<[f64; 3]>, String> {
    let mut inputs = interp::inputs(c, &BTreeMap::new(), &BTreeMap::new());
    let seed = seed(light);
    inputs.insert("t".into(), Val::N(Sc::F32, vec![t]));
    inputs.insert("seed".into(), Val::N(Sc::U32, vec![f64::from(seed)]));
    let env = Env {
        t,
        seed,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs,
        textures: images.clone(),
        normals: [[0.0, 0.0, 1.0]; 3],
    };
    interp::filters::filters(c, &env, samples)
}

fn mean(values: &[[f64; 3]], weights: &[f64]) -> [f64; 3] {
    let total: f64 = weights.iter().sum::<f64>().max(1e-300);
    let mut m = [0.0; 3];
    for (v, w) in values.iter().zip(weights) {
        for k in 0..3 {
            m[k] += v[k] * w;
        }
    }
    m.map(|x| x / total)
}

pub fn grid_mean(
    c: &Checked,
    light: &str,
    shape: Shape,
    t: f64,
    images: &BTreeMap<String, &Image>,
) -> Result<[f64; 3], String> {
    let (samples, weights) = shape.grid(GRID, GRID);
    Ok(mean(&filters(c, light, t, images, &samples)?, &weights))
}

fn divisor(values: &[[f64; 3]], weights: &[f64], flux: bool, by_max: bool) -> f64 {
    if !flux {
        return 1.0;
    }
    let d = match by_max {
        true => values.iter().map(|v| luminance(*v)).fold(0.0, f64::max),
        false => luminance(mean(values, weights)),
    };
    if d > 0.0 {
        d
    } else {
        1.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Reading {
    pub t: f64,
    pub mean: [f64; 3],
    pub lumens: f64,
    pub ms: f64,
}

pub fn reading(
    c: &Checked,
    light: &str,
    shape: Shape,
    (power, flux, by_max): (f64, bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
) -> Result<Reading, String> {
    let started = std::time::Instant::now();
    let (samples, weights) = shape.grid(GRID, GRID);
    let values = filters(c, light, t, images, &samples)?;
    let m = mean(&values, &weights);
    let d = divisor(&values, &weights, flux, by_max);
    Ok(Reading {
        t,
        mean: m,
        lumens: power * luminance(m) / d,
        ms: started.elapsed().as_secs_f64() * 1e3,
    })
}

pub fn spread(readings: &[Reading]) -> f64 {
    let y: Vec<f64> = readings.iter().map(|r| luminance(r.mean)).collect();
    let hi = y.iter().copied().fold(f64::MIN, f64::max);
    let lo = y.iter().copied().fold(f64::MAX, f64::min);
    if hi > 0.0 {
        (hi - lo) / hi
    } else {
        0.0
    }
}

pub fn table(
    c: &Checked,
    light: &str,
    shape: Shape,
    (flux, by_max): (bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
    [width, height]: [usize; 2],
) -> Result<Vec<[f32; 3]>, String> {
    let (samples, weights) = shape.grid(height, width);
    let values = filters(c, light, t, images, &samples)?;
    let d = divisor(&values, &weights, flux, by_max);
    Ok(values
        .iter()
        .map(|v| v.map(|x| (x.max(0.0) / d) as f32))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn op(filter_steps: Value) -> Value {
        json!({"items": {"f": {"id": "f", "kind": "gpu.material@1", "params": {
            "kind": "material", "origin": "composed", "about": "a test filter", "inputs": {},
            "steps": filter_steps, "outputs": {"filter": "out"}, "cost": {"ns_per_px": 50}}}}})
    }

    fn spot() -> Shape {
        Shape {
            kind: LightKind::Spot,
            cone: [ops::cos(45f64.to_radians()), 1.0],
        }
    }

    #[test]
    fn a_half_cone_filter_normalized_by_flux_keeps_the_lumens_and_by_its_peak_loses_half() {
        let doc = op(json!({
            "u": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
            "past": {"op": "gt@1", "args": {"a": "u", "b": 0.5}},
            "on": {"op": "select@1", "args": {"cond": "past", "t": 1.0, "f": 0.0}},
            "out": {"op": "compose@1", "args": {"x": "on", "y": "on", "z": "on"}}
        }));
        let c = operator(&doc, "spot", "f").expect("a light function");
        let images = BTreeMap::new();
        let flux = reading(&c, "spot", spot(), (800.0, true, false), 0.0, &images).unwrap();
        assert!((flux.lumens - 800.0).abs() < 0.8, "{}", flux.lumens);
        let peak = reading(&c, "spot", spot(), (800.0, true, true), 0.0, &images).unwrap();
        assert!((peak.lumens - 400.0).abs() < 8.0, "{}", peak.lumens);
    }

    #[test]
    fn a_filter_pulsing_with_t_spreads_fully_and_a_steady_one_not_at_all() {
        let pulse = op(json!({
            "w": {"op": "mul@1", "args": {"a": "t", "b": TAU}},
            "s": {"op": "sin@1", "args": {"x": "w"}},
            "h": {"op": "mul@1", "args": {"a": "s", "b": 0.5}},
            "v": {"op": "add@1", "args": {"a": "h", "b": 0.5}},
            "out": {"op": "compose@1", "args": {"x": "v", "y": "v", "z": "v"}}
        }));
        let c = operator(&pulse, "spot", "f").expect("a light function");
        assert!(reads_time(&c));
        let images = BTreeMap::new();
        let at = |t| reading(&c, "spot", spot(), (800.0, true, false), t, &images).unwrap();
        let r: Vec<Reading> = [0.0, 0.25, 0.5, 0.75].into_iter().map(at).collect();
        assert!((spread(&r) - 1.0).abs() < 1e-6, "{}", spread(&r));
    }
}
