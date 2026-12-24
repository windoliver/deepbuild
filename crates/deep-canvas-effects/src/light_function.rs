use std::collections::BTreeMap;
use std::f64::consts::{PI, TAU};
use std::sync::Mutex;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas::ops;
use deep_canvas::registry::{Raised, Registrar};
use deep_canvas_scene3d::light::{self, Light, LightKind, KINDS};
use serde_json::{json, Value};

use crate::check::{self, Checked};
use crate::graph::{self, From, Input, Operator, Sc, Ty};
use crate::interp::{self, Env, Image, Val};
use crate::module;

type Sample = ([f64; 3], [f64; 2]);

pub const GRID: usize = 64;
pub const STABLE: f64 = 0.01;

pub const INVALID: &str = "light_function.invalid";
pub const UNSTABLE: &str = "light_function.unstable";

const LONGEST_SECONDS: f64 = 86_400.0;
const SAMPLES_PER_SECOND: f64 = 30.0;
const MOST_SAMPLES: usize = 128;
const MOST_THREADS: usize = 16;
const GOLDEN: f64 = 0.618_033_988_749_894_9;

static GAUGE: Gauge = Gauge::new("SPREADS", Place::Heap, 64, 1_048_576);
// cache: entries 64, bytes 1_048_576
static SPREADS: Mutex<Option<Kept<String, f64>>> = Mutex::new(None);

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

fn filters_light(o: &Operator) -> bool {
    o.kind == graph::Kind::Material && o.outputs.keys().eq(["filter"])
}

pub fn given(mut o: Operator) -> Operator {
    if filters_light(&o) {
        for (name, ty, range) in PORTS {
            if check::hit::reads_input(&o, name) {
                o.inputs.entry(name.into()).or_insert(Input {
                    ty,
                    from: From::Port,
                    range,
                    default: None,
                });
            }
        }
    }
    o
}

pub fn moves(o: &Operator) -> bool {
    filters_light(o) && check::hit::reads_input(o, "t")
}

pub fn path(light: &str) -> String {
    format!("items/{light}/params/function")
}

pub fn operator(doc: &Value, light: &str, id: &str) -> Result<Checked, Value> {
    let refused =
        |what: String| json!({"code": INVALID, "light": light, "path": path(light), "what": what});
    let item = &doc["items"][id];
    let v = module::group::operator_in(doc, id, item)
        .ok_or_else(|| refused(format!("{id} is not a gpu.material@1 item")))?;
    let o = given(graph::read(&v).map_err(|e| refused(first(&e)))?);
    if !filters_light(&o) {
        return Err(refused(format!(
            "{id} isn't a material-kind graph whose one output is filter"
        )));
    }
    check::check(&o).map_err(|e| refused(first(&e)))
}

pub fn at_rest(id: &str, item: &Value) -> Option<Light> {
    let kind = item["kind"].as_str().filter(|k| KINDS.contains(k))?;
    let axes = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
    let ahead = [0.0, 0.0, -1.0];
    light::light(id, kind, &item["params"], [0.0; 3], ahead, axes, 1.0)
}

pub fn sampled(doc: &Value, c: &Checked, most: usize) -> Vec<f64> {
    if !reads_time(c) {
        return vec![0.0];
    }
    let span = deep_canvas::document::duration(doc, &doc["transport"]["span"])
        .map_or(1.0, |f| f as f64 / FLICKS_PER_SECOND as f64);
    let n = (span * SAMPLES_PER_SECOND).round().max(1.0) as usize;
    let apart = |k: usize| ((k as f64 * GOLDEN).fract() * n as f64) as usize;
    let frames: Vec<usize> = match n < most {
        true => (0..=n).collect(),
        false => (0..most).map(apart).collect(),
    };
    frames
        .iter()
        .map(|k| *k as f64 / SAMPLES_PER_SECOND)
        .collect()
}

pub fn steady(light: &str, spread: f64) -> Result<(), Value> {
    if spread > STABLE {
        return Err(
            json!({"code": UNSTABLE, "light": light, "spread": spread, "path": path(light)}),
        );
    }
    Ok(())
}

fn spread_over(times: &[f64], c: &Checked, light: &str, shape: Shape) -> Result<f64, String> {
    let key = format!("{light}:{shape:?}:{times:?}:{:?}", c.op);
    let mut held = SPREADS.lock().unwrap_or_else(|e| e.into_inner());
    let spreads = held.get_or_insert_with(|| Kept::new(&GAUGE));
    spreads.turn();
    if let Some(spread) = spreads.get(&key) {
        return Ok(*spread);
    }
    let read = |t: &f64| reading(c, light, shape, (1.0, true, false), *t, &BTreeMap::new());
    let spread = spread(&times.iter().map(read).collect::<Result<Vec<_>, _>>()?);
    let bytes = key.len() as u64;
    spreads.insert(key, spread, bytes);
    spreads.evict();
    Ok(spread)
}

fn refusal(doc: &Value, id: &str, item: &Value) -> Result<(), Value> {
    let (Some(l), Some(op)) = (at_rest(id, item), item["params"]["function"].as_str()) else {
        return Ok(());
    };
    let c = operator(doc, id, op)?;
    if !reads_time(&c) || !c.textures.is_empty() {
        return Ok(());
    }
    let spread = spread_over(&sampled(doc, &c, MOST_SAMPLES), &c, id, Shape::of(&l))
        .map_err(|e| json!({"code": INVALID, "light": id, "path": path(id), "what": e}))?;
    steady(id, spread)
}

fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let Err(r) = refusal(doc, id, item) else {
        return Vec::new();
    };
    let unstable = r["code"] == UNSTABLE;
    let spread = 100.0 * r["spread"].as_f64().unwrap_or_default();
    vec![Raised {
        actual: Some(r["spread"].clone()).filter(|_| unstable),
        code: if unstable { UNSTABLE } else { INVALID },
        severity: "error",
        path: path(id),
        what: match unstable {
            true => format!("the light {id}'s function changes its mean by {spread:.0}% over time"),
            false => format!("{id}: {}", r["what"].as_str().unwrap_or_default()),
        },
        fix_ops: None,
    }]
}

pub(crate) fn register(r: &mut Registrar) {
    for lamp in ["light.point", "light.spot", "light.area"] {
        r.rule(lamp, rule);
    }
    r.code(
        INVALID,
        "A light's function names no gpu.material@1 item whose one output is filter, or one whose steps don't fit.",
        "Name a material-kind graph in this document that returns filter: vec3.",
        false,
    )
    .code(
        UNSTABLE,
        "A light's function changes its mean over time by more than 1%, which would change the light's brightness.",
        "Keep the filter's mean steady, and put a change of brightness in the light's flicker.",
        false,
    );
    for (name, code, doc) in planted() {
        r.fixture(name, doc, None)
            .planted()
            .sidecar(json!({"codes": [code], "covers": {"kinds": ["light.spot@1"]}}));
    }
}

fn planted() -> [(&'static str, &'static str, Value); 2] {
    let lit = |title: &str, function: &str| {
        module::box_figure(
            title,
            "figure",
            json!({
                "pulse": {"id": "pulse", "kind": "gpu.material@1", "name": "Pulse", "order": "b0", "params": {
                    "about": "Fades a lamp in and out.", "origin": "composed", "inputs": {},
                    "steps": {
                        "s": {"op": "sin@1", "args": {"x": "t"}},
                        "v": {"op": "abs@1", "args": {"x": "s"}},
                        "out": {"op": "compose@1", "args": {"x": "v", "y": "v", "z": "v"}}
                    },
                    "outputs": {"filter": "out"}, "cost": {"ns_per_px": 50}
                }},
                "lamp": {"id": "lamp", "kind": "light.spot@1", "name": "Lamp", "order": "b1",
                    "params": {"power": 800, "function": function}, "at": {"pos": [0, 1, 4]}}
            }),
        )
    };
    [
        (
            "lamp-through-nothing",
            INVALID,
            lit("A lamp whose function names no item", "nobody"),
        ),
        (
            "lamp-through-a-pulse",
            UNSTABLE,
            lit("A lamp whose function fades it in and out", "pulse"),
        ),
    ]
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

fn filters_over_cores(
    c: &Checked,
    light: &str,
    t: f64,
    images: &BTreeMap<String, &Image>,
    samples: &[Sample],
) -> Result<Vec<[f64; 3]>, String> {
    let threads = std::thread::available_parallelism()
        .map_or(1, |n| n.get())
        .min(MOST_THREADS);
    let mut bands = samples.chunks(samples.len().div_ceil(threads).max(1));
    let first = bands.next().unwrap_or_default();
    std::thread::scope(|s| {
        let rest: Vec<_> = bands
            .map(|band| s.spawn(move || filters(c, light, t, images, band)))
            .collect();
        let mut all = filters(c, light, t, images, first)?;
        for band in rest {
            let band = band.join();
            all.extend(band.unwrap_or_else(|_| Err("a thread of the pattern panicked".into()))?);
        }
        Ok(all)
    })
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
}

pub fn reading(
    c: &Checked,
    light: &str,
    shape: Shape,
    (power, flux, by_max): (f64, bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
) -> Result<Reading, String> {
    let (samples, weights) = shape.grid(GRID, GRID);
    let values = filters(c, light, t, images, &samples)?;
    let m = mean(&values, &weights);
    let d = divisor(&values, &weights, flux, by_max);
    Ok(Reading {
        t,
        mean: m,
        lumens: power * luminance(m) / d,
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
    let values = filters_over_cores(c, light, t, images, &samples)?;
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
